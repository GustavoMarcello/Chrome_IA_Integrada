import { AIProvider } from './AIProvider.js';
import { automaticTemperatureForModel } from '../services/samplingProfiles.js';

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
    const temperature = automaticTemperatureForModel(this.id, settings?.answerLength);
    if (parameters) {
      // A extensão exige temperature e topK juntos. Sem slider público:
      // usamos o valor conservador do perfil e o defaultTopK real do modelo.
      return {
        temperature: Math.max(0, Math.min(parameters.maxTemperature, temperature)),
        topK: parameters.defaultTopK
      };
    }
    return { samplingMode: approximateSampling(temperature) };
  }
  async numericParameters() {
    if (!globalThis.chrome?.runtime?.id || typeof this.api?.params !== 'function') return null;
    try {
      const params = await this.api.params();
      if (!Number.isFinite(params?.defaultTopK) ||
          params.defaultTopK < 1 || !Number.isFinite(params?.maxTemperature) ||
          params.maxTemperature < 0) return null;
      return params;
    } catch {
      return null;
    }
  }
}
