import { normalizeSettings } from './state.js';

const KEY='chrome-ia-settings';

export function loadSettings(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    const parsed = JSON.parse(target?.getItem(KEY) || 'null');
    const normalized = normalizeSettings(parsed);
    // Limpa configurações obsoletas armazenadas em versões anteriores,
    // inclusive temperature=2; falha de escrita não pode impedir o chat.
    if (parsed && typeof parsed === 'object' &&
        (Object.hasOwn(parsed, 'temperature') || Object.hasOwn(parsed, 'topK'))) {
      try { target?.setItem(KEY, JSON.stringify(normalized)); } catch { /* modo privado */ }
    }
    return normalized;
  } catch {
    return normalizeSettings(null);
  }
}

export function saveSettings(settings, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (!target) return false;
    target.setItem(KEY,JSON.stringify(normalizeSettings(settings)));
    return true;
  } catch {
    // Quota/private mode should not break the chat.
    return false;
  }
}
