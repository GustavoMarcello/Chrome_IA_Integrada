/**
 * Helpers puros para saída WebLLM: nunca mostrar raciocínio interno.
 * Opera sobre snapshots cumulativos para lidar com tags divididas entre tokens.
 */
const OPEN = /^<think\s*>/i;
const CLOSE = /^<\/think\s*>/i;
const PREFIXES = ['<think>', '</think>'];

function mayBePartialTag(fragment) {
  const candidate = fragment.toLowerCase();
  return PREFIXES.some((tag) => tag.startsWith(candidate)) ||
    /^<\/?think\s+$/.test(candidate);
}

export function sanitizeModelOutput(raw, { streaming = false } = {}) {
  const source = String(raw ?? '');
  let visible = '';
  let inThought = false;
  let removedThought = false;
  let index = 0;
  while (index < source.length) {
    if (source[index] !== '<') {
      if (!inThought) visible += source[index];
      index++;
      continue;
    }
    const remainder = source.slice(index);
    const openTag = OPEN.exec(remainder);
    if (openTag) {
      inThought = true;
      removedThought = true;
      index += openTag[0].length;
      continue;
    }
    const closeTag = CLOSE.exec(remainder);
    if (closeTag) {
      inThought = false;
      removedThought = true;
      index += closeTag[0].length;
      continue;
    }
    if (mayBePartialTag(remainder)) break;
    if (!inThought) visible += '<';
    index++;
  }
  return removedThought ? visible.trimStart() : visible;
}

/**
 * Detecta três cópias consecutivas de 4 a 72 palavras ao final do texto.
 * Use só nos modelos pequenos, preservando a primeira cópia.
 */
export function findRepeatedTail(text, { minWords = 4, maxWords = 72 } = {}) {
  const words = [...String(text ?? '').matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({
    word: match[0].toLocaleLowerCase('pt-BR'), start: match.index
  }));
  const count = words.length;
  if (count < minWords * 3) return null;
  for (let size = Math.min(maxWords, Math.floor(count / 3)); size >= minWords; size--) {
    const first = count - size * 3;
    let repeated = true;
    for (let i = 0; i < size; i++) {
      const word = words[first + i].word;
      if (word !== words[first + size + i].word ||
          word !== words[first + size * 2 + i].word) {
        repeated = false;
        break;
      }
    }
    if (repeated) return { cutAt: words[first + size].start, repeatedWords: size };
  }
  return null;
}

export function isCompactQwen(modelId) {
  return typeof modelId === 'string' && modelId.startsWith('Qwen3.5-0.8B-');
}

export function generationOptionsForModel(modelId, settings = {}) {
  const requested = Number(settings.temperature);
  const temperature = Number.isFinite(requested)
    ? Math.max(0, Math.min(2, requested))
    : 0.7;
  const length = ['short', 'balanced', 'detailed'].includes(settings.answerLength)
    ? settings.answerLength : 'short';
  if (isCompactQwen(modelId)) {
    return {
      temperature: Math.max(0.2, Math.min(0.65, temperature)),
      top_p: 0.9,
      repetition_penalty: 1.12,
      max_tokens: { short: 220, balanced: 340, detailed: 500 }[length]
    };
  }
  return {
    temperature,
    max_tokens: { short: 512, balanced: 768, detailed: 1024 }[length]
  };
}

export function compactQwenInstruction() {
  return [
    'Você é um assistente local. Responda em português brasileiro claro e natural.',
    'Responda diretamente à pergunta. Não repita frases ou parágrafos.',
    'Não mostre raciocínio, análise, tags think ou etapas internas.',
    'Se não souber ou não tiver certeza, diga isso em vez de inventar fatos, fontes, nomes ou números.',
    'Prefira respostas curtas, úteis e objetivas. Use tabelas e código somente quando solicitados.',
    'Quando houver código, use um bloco Markdown com a linguagem correta.'
  ].join(' ');
}

/** Monta somente os parâmetros aceitos pelo WebLLM na versão fixada. */
export function buildWebLLMRequest(modelId, messages, options = {}) {
  return {
    messages,
    stream: true,
    temperature: options.temperature,
    max_tokens: options.max_tokens,
    ...(options.top_p !== undefined ? { top_p: options.top_p } : {}),
    ...(options.repetition_penalty !== undefined
      ? { repetition_penalty: options.repetition_penalty } : {}),
    ...(typeof modelId === 'string' && modelId.startsWith('Qwen3')
      ? { extra_body: { enable_thinking: false } }
      : {})
  };
}
