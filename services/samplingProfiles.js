/**
 * Perfis conservadores de inferência, definidos pelo código.
 * "Detalhada" aumenta a quantidade de tokens, mas não a aleatoriedade:
 * manter ou reduzir temperature evita perda de coerência em textos longos.
 * São valores iniciais de engenharia para validação em hardware real,
 * não métricas universais ou parâmetros oficiais dos fabricantes.
 */
export const ANSWER_LENGTHS = Object.freeze(['short', 'balanced', 'detailed']);

const PROFILES = Object.freeze({
  chrome: Object.freeze({
    temperatures: Object.freeze({ short: 0.3, balanced: 0.4, detailed: 0.3 })
  }),
  qwen08: Object.freeze({
    temperatures: Object.freeze({ short: 0.25, balanced: 0.35, detailed: 0.3 }),
    top_p: 0.85, repetition_penalty: 1.12,
    tokens: Object.freeze({ short: 220, balanced: 340, detailed: 500 })
  }),
  qwen2: Object.freeze({
    temperatures: Object.freeze({ short: 0.35, balanced: 0.45, detailed: 0.35 }),
    top_p: 0.9, repetition_penalty: 1.08,
    tokens: Object.freeze({ short: 512, balanced: 768, detailed: 1024 })
  }),
  qwen4: Object.freeze({
    temperatures: Object.freeze({ short: 0.45, balanced: 0.5, detailed: 0.4 }),
    top_p: 0.9, repetition_penalty: 1.06,
    tokens: Object.freeze({ short: 512, balanced: 768, detailed: 1024 })
  }),
  gemma4: Object.freeze({
    temperatures: Object.freeze({ short: 0.4, balanced: 0.5, detailed: 0.4 }),
    top_p: 0.9, repetition_penalty: 1.06,
    tokens: Object.freeze({ short: 512, balanced: 768, detailed: 1024 })
  })
});

export function normalizeAnswerLength(value) {
  return ANSWER_LENGTHS.includes(value) ? value : 'short';
}

export function profileForModel(modelId) {
  if (modelId === 'chrome-prompt') return PROFILES.chrome;
  if (typeof modelId !== 'string') throw new TypeError('Modelo inválido.');
  if (modelId.startsWith('Qwen3.5-0.8B-')) return PROFILES.qwen08;
  if (modelId.startsWith('Qwen3.5-2B-')) return PROFILES.qwen2;
  if (modelId.startsWith('Qwen3.5-4B-')) return PROFILES.qwen4;
  if (modelId.startsWith('gemma-4-E2B-')) return PROFILES.gemma4;
  throw new TypeError('Modelo sem perfil de geração.');
}

export function automaticTemperatureForModel(modelId, answerLength) {
  const profile = profileForModel(modelId);
  return profile.temperatures[normalizeAnswerLength(answerLength)];
}

export function generationPresetForModel(modelId, answerLength) {
  const profile = profileForModel(modelId);
  if (!profile.tokens) throw new TypeError('Provedor sem opções numéricas WebLLM.');
  const length = normalizeAnswerLength(answerLength);
  return {
    temperature: profile.temperatures[length],
    top_p: profile.top_p,
    repetition_penalty: profile.repetition_penalty,
    max_tokens: profile.tokens[length]
  };
}
