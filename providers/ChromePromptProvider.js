import { AIProvider } from './AIProvider.js';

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
  async numericParameters() {
    if (!globalThis.chrome?.runtime?.id || typeof this.api?.params !== 'function') return null;
    try { return await this.api.params(); } catch { return null; }
  }
}
