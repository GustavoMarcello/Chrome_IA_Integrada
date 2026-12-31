import test from 'node:test';
import { detectGenerationLoop, findRunawayEnumeratedList } from '../services/generationLoopGuard.js';
import { factualityInstruction } from '../services/factualityGuidance.js';
import { buildSystemInstruction } from '../services/promptBuilder.js';
import assert from 'node:assert/strict';
import {
  sanitizeModelOutput, findRepeatedTail, isCompactQwen,
  generationOptionsForModel, compactQwenInstruction, buildWebLLMRequest,
  ThoughtStreamFilter, webLLMInstruction
} from '../services/modelOutput.js';

test('remove raciocínio entre tags e mantém a resposta final', () => {
  assert.equal(sanitizeModelOutput('<think>Pensando sobre isso.</think>\n\nOlá!'), 'Olá!');
  assert.equal(sanitizeModelOutput('Antes <THINK >segredo</THINK> depois'), 'Antes  depois');
  assert.equal(sanitizeModelOutput('</think>\nResposta'), 'Resposta');
  assert.equal(sanitizeModelOutput('<think>sem fechamento'), '');
});

test('streaming caractere a caractere não vaza fragmentos de tags', () => {
  const raw = '<think>Raciocínio privado.</think>\n\nResposta em português.';
  for (let n = 1; n <= raw.length; n++) {
    const preview = sanitizeModelOutput(raw.slice(0, n), { streaming: true });
    assert.ok(!/raciocínio|<thi|<\/thi|privado/i.test(preview), 'vazamento em ' + n);
    if (n < raw.indexOf('</think>') + '</think>'.length) assert.equal(preview, '');
  }
  assert.equal(sanitizeModelOutput(raw), 'Resposta em português.');
});

test('não altera comparações nem prosa sem tags especiais', () => {
  const answer = 'O valor de x < 10 e y > 2.';
  assert.equal(sanitizeModelOutput(answer), answer);
  assert.equal(sanitizeModelOutput('olá <thi', { streaming: true }), 'olá ');
  assert.equal(sanitizeModelOutput('olá <think', { streaming: false }), 'olá ');
});

test('repetição longa é interrompível sem apagar a primeira cópia', () => {
  const fragment = 'A resposta é que o sol nasce a leste. ';
  const repeated = fragment.repeat(3);
  const loop = findRepeatedTail(repeated);
  assert.ok(loop);
  assert.equal(repeated.slice(0, loop.cutAt).trim(), fragment.trim());
  assert.equal(findRepeatedTail(fragment.repeat(2)), null);
  assert.equal(findRepeatedTail('Um, dois, três e quatro. Depois outro assunto.'), null);
});

test('Qwen 0.8B ignora temperatura legada e modelos maiores aplicam perfis', () => {
  const tiny = 'Qwen3.5-0.8B-q4f16_1-MLC';
  const big = 'Qwen3.5-4B-q4f16_1-MLC';
  assert.equal(isCompactQwen(tiny), true);
  assert.equal(isCompactQwen(big), false);
  const compact = generationOptionsForModel(tiny, { temperature: 1.8, answerLength: 'short' });
  assert.equal(compact.temperature, 0.25);
  assert.ok(compact.repetition_penalty > 1);
  assert.ok(compact.max_tokens < 512);
  assert.deepEqual(generationOptionsForModel(big, { temperature: 1.8, answerLength:'short' }),
    { temperature: 0.45, top_p: 0.9, repetition_penalty: 1.06, max_tokens: 512 });
  assert.match(compactQwenInstruction(), /português brasileiro/i);
  assert.match(compactQwenInstruction(), /não souber/i);
});

test('request Qwen desativa raciocínio no WebLLM; outros modelos não recebem a flag', () => {
  const options = generationOptionsForModel('Qwen3.5-0.8B-q4f16_1-MLC', {});
  const qwen = buildWebLLMRequest('Qwen3.5-0.8B-q4f16_1-MLC',
    [{ role: 'user', content: 'Olá' }], options);
  assert.equal(qwen.extra_body.enable_thinking, false);
  assert.equal(qwen.repetition_penalty, 1.12);
  assert.equal(qwen.top_p, 0.85);
  const gemma = buildWebLLMRequest('gemma-4-E2B-it-q4f16_1-MLC', [], {});
  assert.equal(gemma.extra_body, undefined);
});


test('filtro incremental oculta tags divididas entre dezenas de deltas', () => {
  const raw = '<think>Segredo: análise oculta</think>\n\nFinal em inglês: Hello!';
  const filter = new ThoughtStreamFilter();
  for (const char of raw) {
    filter.push(char);
    assert.doesNotMatch(filter.snapshot(), /<thi|Segredo|análise oculta|<\/thi/i);
  }
  assert.equal(filter.finish(), 'Final em inglês: Hello!');
});

test('filtro incremental preserva Markdown e comparações legítimas', () => {
  const raw = 'x < y\n\n' + String.fromCharCode(96).repeat(3) +
    'js\nconst a = 1 < 2;\n' + String.fromCharCode(96).repeat(3) + '\n';
  const filter = new ThoughtStreamFilter();
  for (let i = 0; i < raw.length; i += 3) filter.push(raw.slice(i, i + 3));
  assert.equal(filter.finish(), raw);
});

test('filtro incremental não exibe conteúdo após think sem fechamento', () => {
  const filter = new ThoughtStreamFilter();
  filter.push('<thi');
  assert.equal(filter.snapshot(), '');
  filter.push('nk>texto confidencial');
  assert.equal(filter.finish(), '');
});

test('prompts compactos usam o idioma atual sem traduzir tudo para português', () => {
  assert.match(compactQwenInstruction('en'), /Respond in English/);
  assert.doesNotMatch(compactQwenInstruction('en'), /Responda em português/);
  assert.match(compactQwenInstruction('pt'), /português brasileiro/);
  assert.match(webLLMInstruction('es'), /Respond in Spanish/);
  assert.match(webLLMInstruction('fr'), /Respond in French/);
});


test('bloqueia sequência de continuações inventadas com ordinais crescentes', () => {
  const prefix = '- Call of Duty: Advanced Warfare III\n- Call of Duty: Infinite Warfare\n';
  const generated = prefix + [
    'Call of Duty: Ghosts',
    ...['II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'].map(s => 'Call of Duty: Ghosts ' + s)
  ].map(title => '- ' + title + '\n').join('');
  const detected = detectGenerationLoop(generated);
  assert.equal(detected?.type, 'enumerated-list');
  assert.equal(generated.slice(0, detected.cutAt), prefix);
});

test('preserva listas distintas, sequências curtas e código Markdown', () => {
  const series = ['I','II','III','IV','V','VI','VII','VIII'].map(s => '- Final Fantasy ' + s + '\n').join('');
  assert.equal(findRunawayEnumeratedList(series), null);
  assert.equal(findRunawayEnumeratedList('- Call of Duty: Ghosts II\n- Call of Duty: Ghosts III'), null);
  const fence = String.fromCharCode(96).repeat(3);
  assert.equal(findRunawayEnumeratedList(fence + 'text\n' +
    Array.from({length: 12}, (_,i) => '- Call of Duty: Ghosts ' + (i + 1) + '\n').join('') +
    fence + '\n'), null);
  assert.equal(findRunawayEnumeratedList('- Metal Gear Solid 2\n- God of War 2\n- Resident Evil 4\n'), null);
});

test('todos os provedores recebem instruções para não inventar e perguntar quando necessário', () => {
  for (const content of [
    compactQwenInstruction('pt'),
    compactQwenInstruction('en'),
    webLLMInstruction('en'),
    buildSystemInstruction({language: 'English'})
  ]) {
    assert.match(content, /invent|fabricat/i);
    assert.match(content, /pergunta|question/i);
    assert.match(content, /lista|list/i);
  }
  assert.match(factualityInstruction(), /uncertain/);
});
