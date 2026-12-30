import { AIProvider } from './AIProvider.js';

export const SAMPLING_MODES = Object.freeze([
  'most-predictable','predictable','slightly-predictable',
  'balanced','slightly-creative','creative','most-creative'
]);

export function approximateSampling(temperature) {
  const value = Math.max(0, Math.min(2, Number(temperature) || 0));
  return SAMPLING_MODES[Math.round(value / 2 * (SAMPLING_MODES.length - 1))];
}

// Todo acesso direto a LanguageModel fica isolado neste adaptador.
export class ChromePromptProvider extends AIProvider {
  constructor() {
    super({ id:'chrome-prompt', label:'Chrome IA local',
      languages:['en','es','de','fr','ja'], images:true });
  }
  get api() { return globalThis.LanguageModel; }
  isAvailable() {
    return typeof this.api?.availability === 'function' &&
      typeof this.api?.create === 'function';
  }
  async availability(options) {
    if (!this.isAvailable()) return 'unavailable';
    return this.api.availability(options);
  }
  async createSession(options) {
    if (!this.isAvailable()) throw new Error('Prompt API indisponível neste Chrome.');
    return this.api.create(options);
  }
  stream(session,messages,options) {
    if (typeof session?.promptStreaming !== 'function') throw new Error('Streaming indisponível.');
    return session.promptStreaming(messages,options);
  }
  destroySession(session) { session?.destroy?.(); }
  samplingOptions(settings, parameters) {
    if (parameters) return {
      temperature: Math.max(0,Math.min(parameters.maxTemperature,settings.temperature)),
      topK: Math.max(1,Math.min(parameters.maxTopK,settings.topK))
    };
    return { samplingMode: approximateSampling(settings.temperature) };
  }
  async numericParameters() {
    if (!globalThis.chrome?.runtime?.id || typeof this.api?.params !== 'function') return null;
    try { return await this.api.params(); } catch { return null; }
  }
}
