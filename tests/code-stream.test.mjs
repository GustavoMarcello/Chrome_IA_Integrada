import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCodeLanguage, normalizeCodeLanguage } from '../services/codeLanguage.js';
import { CodeAwareMarkdownStream } from '../services/codeAwareMarkdownStream.js';
import { collectModelResponse } from '../services/responsePipeline.js';
import { buildSystemInstruction } from '../services/promptBuilder.js';

test('identifica linguagens comuns sem confundir prosa', () => {
  assert.equal(detectCodeLanguage('class Usuario:\n    def __init__(self):'), 'python');
  assert.equal(detectCodeLanguage('const nome = "Ana";'), 'javascript');
  assert.equal(detectCodeLanguage('SELECT id FROM pessoas;'), 'sql');
  assert.equal(detectCodeLanguage('<div>Oi</div>'), 'html');
  assert.equal(detectCodeLanguage('Um exemplo de código é útil.'), '');
  assert.equal(normalizeCodeLanguage('c++'), 'cpp');
  assert.equal(normalizeCodeLanguage('py'), 'python');
  assert.equal(normalizeCodeLanguage('js'), 'javascript');
});

test('preserva blocos Python sem traduzi-los, com fence fragmentada em chunks', async () => {
  const chunks=[
    'Here is an example:\n\x60',
    '\x60','\x60py','thon\ncla','ss Usuario:\n',
    '    def __init__(self, nome):\n',
    '        self.nome = nome\n\x60\x60','\x60\nYou can test it.'
  ];
  async function* stream() {for(const chunk of chunks)yield chunk;}
  const translated=[];
  const result=await collectModelResponse({
    stream:stream(),original:'mostre um exemplo Python',targetLanguage:'en',detectedLanguage:'pt',
    languageService:{translate:async(text)=>{
      translated.push(text);
      return text.includes('Here is')?'Aqui está um exemplo:':'Você pode testar.';
    }},
    signal:{aborted:false},onToken:()=>{},onStatus:()=>{}
  });
  assert.equal(result.rawResponse,chunks.join(''));
  assert.ok(result.finalText.includes('class Usuario:\n    def __init__(self, nome):\n        self.nome = nome'));
  assert.ok(result.finalText.includes('\x60\x60\x60python\n'));
  assert.ok(translated.length>=1);
  assert.ok(!translated.some(x=>x.includes('self.')||x.includes('def __init__')));
});

test('envolve automaticamente linhas Python sem fence e preserva a sintaxe',async()=>{
  async function* stream(){
    yield 'Example:\n';
    yield 'def saudacao(nome):\n';
    yield '    return f"Oi {nome}"\n';
    yield '\nThis function greets the user.';
  }
  const translated=[];
  const result=await collectModelResponse({
    stream:stream(),original:'escreva função Python',targetLanguage:'en',detectedLanguage:'pt',
    languageService:{translate:async(text)=>{
      translated.push(text);
      return text.includes('Example')?'Exemplo:':'Esta função cumprimenta o usuário.';
    }},
    signal:{aborted:false},onToken:()=>{},onStatus:()=>{}
  });
  assert.ok(result.finalText.includes('\x60\x60\x60python\n'));
  assert.ok(result.finalText.includes('def saudacao(nome):\n    return f"Oi {nome}"'));
  assert.ok(!translated.some(x=>x.includes('def saudacao')||x.includes('return f')));
});

test('prompt exige Markdown de código inclusive em respostas traduzidas',()=>{
  const prompt=buildSystemInstruction({language:'English',translateOutput:true});
  assert.match(prompt,/fenced Markdown/i);
  assert.match(prompt,/exact indentation/i);
  assert.doesNotMatch(prompt,/Avoid Markdown markers such as/);
});

test('separação de código Markdown mantém exatamente os caracteres recebidos',()=>{
  const stream=new CodeAwareMarkdownStream();
  const result=[
    ...stream.push('Before.\n\x60\x60'),
    ...stream.push('\x60js\nconst x = 1;\n\x60\x60\x60\nAfter'),
    ...stream.flush()
  ];
  assert.equal(result.map(s=>s.text).join(''),'Before.\n\x60\x60\x60js\nconst x = 1;\n\x60\x60\x60\nAfter');
  assert.equal(result.filter(s=>s.type==='code').map(s=>s.text).join(''),'\x60\x60\x60js\nconst x = 1;\n\x60\x60\x60\n');
});


test('pipeline Chrome interrompe sequência artificial e devolve resposta parcial', async () => {
  const prefix = 'Jogos que me lembro:\n- Gran Turismo 4\n';
  const loop = Array.from({length: 14}, (_,i) => '- Call of Duty: Ghosts ' + (i + 2) + '\n').join('');
  async function* stream() {
    const text = prefix + loop;
    for (let i = 0; i < text.length; i += 25) yield text.slice(i, i + 25);
  }
  const updates = [];
  const result = await collectModelResponse({
    stream: stream(), original: 'Liste jogos de PS2',
    targetLanguage: 'pt', detectedLanguage: 'pt',
    languageService: {}, signal: {aborted: false},
    onToken: text => updates.push(text), onStatus: () => {}
  });
  assert.equal(result.repetitionDetected, true);
  assert.equal(result.finalText, prefix.trimEnd());
  assert.equal(updates.at(-1), prefix.trimEnd());
});
