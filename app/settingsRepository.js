import { normalizeSettings } from './state.js';

const KEY='chrome-ia-settings';

export function loadSettings(storage) {
  try { return normalizeSettings(JSON.parse((storage ?? globalThis.localStorage)?.getItem(KEY) || 'null')); }
  catch { return normalizeSettings(null); }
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
