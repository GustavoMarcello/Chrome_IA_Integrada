import { languageHint, scriptLanguageHint, detectedLanguage } from './languageHints.js';
import { translateTextPreservingCode } from './translateTextPreservingCode.js';
const DIRECT_LANGUAGES = new Set(['en', 'es', 'ja', 'de', 'fr']);
const NAMES = { en: 'inglês', pt: 'português', es: 'espanhol', ja: 'japonês', de: 'alemão', fr: 'francês' };

export class LanguageService {
  constructor() {
    this.translators = new Map();
    this.pendingTranslators = new Map();
    this.detector = null;
  }

  label(language) { return NAMES[language] || language; }
  canGenerateDirectly(language) { return DIRECT_LANGUAGES.has(language); }
  modelLanguage(language) { return this.canGenerateDirectly(language) ? language : 'en'; }

  async detect(text, { previousLanguage = null } = {}) {
    const input = String(text || '').trim();
    const fallback = detectedLanguage(previousLanguage) ||
      detectedLanguage(globalThis.navigator?.language) || 'pt';
    if (!input) return fallback;
    // Escritas não latinas têm sinais fortes sem carregar o detector do Chrome.
    const script = scriptLanguageHint(input);
    if (script) return script;

    // Mensagens curtas e coloquiais são pouco confiáveis no detector estatístico.
    // Marcas claras de português, espanhol ou inglês prevalecem sobre a pontuação.
    const hint = languageHint(input);
    if (hint && (hint.strength >= 3 || hint.wordCount <= 10)) return hint.language;

    const shortMessage = input.split(/\s+/).length <= 10;
    if ('LanguageDetector' in globalThis) {
      try {
        if (!this.detector) {
          const availability = await LanguageDetector.availability();
          if (availability !== 'unavailable') this.detector = await LanguageDetector.create();
        }
        if (this.detector) {
          const results = await this.detector.detect(input);
          const best = [...results]
            .filter((entry) => Number.isFinite(entry.confidence))
            .sort((a,b)=>b.confidence-a.confidence)[0];
          const chosen = detectedLanguage(best?.detectedLanguage);
          if (chosen && best.confidence >= (shortMessage ? 0.9 : 0.65)) {
            // Para respostas curtas, uma divergência do idioma já usado
            // precisa de um indício linguístico explícito.
            if (shortMessage && chosen !== fallback && !hint) return fallback;
            return chosen;
          }
        }
      } catch (error) {
        console.warn('Detecção de idioma indisponível:', error.message);
      }
    }
    return hint?.language || fallback;
  }

  /**
   * A criação de modelos pode exigir ativação transitória do usuário. Quando
   * o usuário envia a mensagem, antecipamos o carregamento pt↔en sem awaits.
   */
  preparePortuguesePair(text, onStatus = () => {}) {
    if (!('Translator' in globalThis)) return;
    const locale = (navigator.language || '').toLowerCase();
    const portuguese = /[ãõç]/i.test(text) ||
      /\b(você|quero|poderia|estou|como|qual|explique|obrigad[oa])\b/i.test(text) ||
      locale.startsWith('pt');
    if (!portuguese) return;
    this.getTranslator('pt', 'en', onStatus).catch(() => {});
    this.getTranslator('en', 'pt', onStatus).catch(() => {});
  }

  getTranslator(from, to, onStatus = () => {}) {
    const key = from + ':' + to;
    if (this.translators.has(key)) return Promise.resolve(this.translators.get(key));
    if (this.pendingTranslators.has(key)) return this.pendingTranslators.get(key);
    if (!('Translator' in globalThis)) {
      return Promise.reject(new Error('A Translator API não está disponível neste Chrome.'));
    }

    const create = Translator.create({
      sourceLanguage: from,
      targetLanguage: to,
      monitor(monitor) {
        monitor.addEventListener('downloadprogress', (event) => {
          onStatus('Baixando tradutor: ' + Math.round(event.loaded * 100) + '%');
        });
      }
    });
    const pending = create.then((translator) => {
      this.translators.set(key, translator);
      this.pendingTranslators.delete(key);
      return translator;
    }, (error) => {
      this.pendingTranslators.delete(key);
      throw error;
    });
    this.pendingTranslators.set(key, pending);
    return pending;
  }

  async translate(text, from, to, onStatus = () => {}, signal) {
    if (!text || from === to) return text;
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (!('Translator' in globalThis)) {
      throw new Error('A Translator API não está disponível para traduzir ' + this.label(from) + ' → ' + this.label(to) + '.');
    }
    onStatus('Traduzindo ' + this.label(from) + ' → ' + this.label(to) + '…');
    const translator = await this.getTranslator(from, to, onStatus);
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const output = await translateTextPreservingCode(text, piece => translator.translate(piece), signal);
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    return output;
  }

  async translateHistoricalMessage(message, target, onStatus, signal) {
    if (message.modelLanguage === target && message.modelText) return message.modelText;
    const origin = message.modelLanguage || await this.detect(message.text || '');
    const source = message.modelText && message.modelLanguage ? message.modelText : message.text;
    if (!source) return '';
    return this.translate(source, origin, target, onStatus, signal);
  }
}

export { DIRECT_LANGUAGES };
