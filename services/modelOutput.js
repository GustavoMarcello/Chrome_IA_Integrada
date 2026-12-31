/**
 * Helpers puros para saída WebLLM: nunca mostrar raciocínio interno.
 * Opera sobre snapshots cumulativos para lidar com tags divididas entre tokens.
 */
import { generationPresetForModel } from './samplingProfiles.js';
import { factualityInstruction } from './factualityGuidance.js';
export { findRepeatedTail } from './generationLoopGuard.js';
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

export function isCompactQwen(modelId) {
  return typeof modelId === 'string' && modelId.startsWith('Qwen3.5-0.8B-');
}

export function generationOptionsForModel(modelId, settings = {}) {
  // A preferência legada settings.temperature é intencionalmente ignorada:
  // os parâmetros são determinados somente por modelo e tamanho da resposta.
  return generationPresetForModel(modelId, settings.answerLength);
}

export const LANGUAGE_NAMES = Object.freeze({
  pt: 'Brazilian Portuguese', en: 'English', es: 'Spanish', fr: 'French',
  de: 'German', ja: 'Japanese', zh: 'Chinese', ko: 'Korean',
  it: 'Italian', ru: 'Russian', ar: 'Arabic', hi: 'Hindi'
});

export function languageLabel(code) {
  return LANGUAGE_NAMES[code] || (typeof code === 'string' && /^[a-z]{2,3}$/i.test(code)
    ? code.toLowerCase() : 'English');
}

export function compactQwenInstruction(language = 'pt') {
  if (language === 'pt') {
    return [
      'Você é um assistente local. Responda em português brasileiro claro e natural.',
      'Responda diretamente à pergunta. Não repita frases ou parágrafos.',
      'Não mostre raciocínio ou tags think.',
      factualityInstruction('pt', { compact: true }),
      'Se precisar de código, use blocos Markdown com a linguagem correta.'
    ].join(' ');
  }
  return [
    'You are a helpful local assistant.',
    'Respond in ' + languageLabel(language) + ', the language of the latest user question.',
    'Answer directly and concisely. Avoid repetitions and internal reasoning.',
    factualityInstruction(language, { compact: true }),
    'Use fenced Markdown with language tags for code.'
  ].join(' ');
}

/** Instrução concisa para modelos maiores: menor prefill do que o prompt Chrome. */
export function webLLMInstruction(language, answerLength = 'short') {
  const size = {
    short: 'Keep ordinary answers brief.',
    balanced: 'Give enough context, without unnecessary length.',
    detailed: 'Provide details when requested, without repeating yourself.'
  }[answerLength] || 'Keep ordinary answers brief.';
  return [
    'You are a helpful local assistant.',
    'Respond in ' + languageLabel(language) + ', matching the latest user question.',
    'When the user explicitly requests another output language, respect that request.',
    size,
    'Never show internal reasoning.',
    factualityInstruction(language),
    'Use fenced Markdown with language labels for source code.',
    'Use valid Markdown tables, one row per line.'
  ].join(' ');
}

/** Filtra tags think em tempo linear por delta; evita reanalisar a resposta inteira. */
export class ThoughtStreamFilter {
  constructor() {
    this.visible = '';
    this.pending = '';
    this.inThought = false;
    this.removedThought = false;
  }

  push(delta) {
    for (const char of String(delta ?? '')) {
      if (this.pending || char === '<') {
        this.pending += char;
        const open = OPEN.exec(this.pending);
        const close = CLOSE.exec(this.pending);
        if (open) {
          this.inThought = true;
          this.removedThought = true;
          this.pending = '';
        } else if (close) {
          this.inThought = false;
          this.removedThought = true;
          this.pending = '';
        } else if (!mayBePartialTag(this.pending)) {
          if (!this.inThought) this.visible += this.pending;
          this.pending = '';
        }
      } else if (!this.inThought) {
        this.visible += char;
      }
    }
  }

  snapshot() {
    return this.removedThought ? this.visible.trimStart() : this.visible;
  }

  finish() {
    if (!this.inThought && this.pending && !mayBePartialTag(this.pending)) {
      this.visible += this.pending;
    }
    this.pending = '';
    return this.snapshot();
  }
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
