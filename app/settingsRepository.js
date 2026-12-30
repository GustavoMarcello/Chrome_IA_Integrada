import { normalizeSettings } from './state.js';

const KEY='chrome-ia-settings';

export function loadSettings(storage = globalThis.localStorage) {
  try { return normalizeSettings(JSON.parse(storage?.getItem(KEY) || 'null')); }
  catch { return normalizeSettings(null); }
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY,JSON.stringify(normalizeSettings(settings)));
    return true;
  } catch {
    // Quota/private mode should not break the chat.
    return false;
  }
}
