export const CHROME_MODEL_ID = 'chrome-prompt';

export const MODEL_CATALOG = Object.freeze([
  Object.freeze({ id: 'Qwen3.5-0.8B-q4f16_1-MLC', name: 'Qwen3.5 0.8B', description: 'Rápido e compacto', vramGB: 1.6, requiresF16: true }),
  Object.freeze({ id: 'Qwen3.5-2B-q4f16_1-MLC', name: 'Qwen3.5 2B', description: 'Equilibrado · recomendado', vramGB: 2.2, requiresF16: true }),
  Object.freeze({ id: 'Qwen3.5-4B-q4f16_1-MLC', name: 'Qwen3.5 4B', description: 'Respostas e código mais elaborados', vramGB: 3.8, requiresF16: true }),
  Object.freeze({ id: 'gemma-4-E2B-it-q4f16_1-MLC', name: 'Gemma 4 E2B', description: 'Alternativa Google', vramGB: 3.3, requiresF16: true }),
  Object.freeze({ id: 'Qwen3.5-2B-q4f32_1-MLC', name: 'Qwen3.5 2B · compatível', description: 'GPU sem shader-f16', vramGB: 2.5, requiresF16: false })
]);

const KEY = 'chrome-ia-selected-model';

export function findModel(id) {
  return MODEL_CATALOG.find((model) => model.id === id) || null;
}

export function isValidModelId(id) {
  return id === CHROME_MODEL_ID || Boolean(findModel(id));
}

export function loadSelectedModel(storage = globalThis.localStorage) {
  try {
    const id = storage?.getItem(KEY);
    return isValidModelId(id) ? id : CHROME_MODEL_ID;
  } catch {
    return CHROME_MODEL_ID;
  }
}

export function saveSelectedModel(id, storage = globalThis.localStorage) {
  if (!isValidModelId(id)) throw new TypeError('Modelo desconhecido.');
  try { storage?.setItem(KEY, id); return true; }
  catch { return false; }
}
