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

  async detect(text) {
    if (!text.trim()) return (navigator.language || 'pt').split('-')[0].toLowerCase();
    if ('LanguageDetector' in globalThis) {
      try {
        if (!this.detector) {
          const availability = await LanguageDetector.availability();
          if (availability !== 'unavailable') {
            this.detector = await LanguageDetector.create();
          }
        }
        if (this.detector) {
          const detected = await this.detector.detect(text);
          const choice = detected
            .filter((entry) => Number.isFinite(entry.confidence))
            .sort((a, b) => b.confidence - a.confidence)[0];
          if (choice && choice.confidence >= 0.35 && choice.detectedLanguage !== 'und') {
            return choice.detectedLanguage.toLowerCase().split('-')[0];
          }
        }
      } catch (error) {
        console.warn('Detecção de idioma indisponível:', error.message);
      }
    }
    // Fallback básico; textos curtos ambíguos assumem o idioma do navegador.
    if (/[ãõç]/i.test(text) || /\b(você|vocês|obrigad[oa]|quero|poderia|estou|imagem|conversa|como|qual|porque)\b/i.test(text)) return 'pt';
    if (/\b(hello|please|what|how|why|thanks|explain|write)\b/i.test(text)) return 'en';
    if (/\b(hola|gracias|usted|quiero|cómo|qué)\b/i.test(text)) return 'es';
    return (navigator.language || 'pt').split('-')[0].toLowerCase();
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
    const output = await translator.translate(text);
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
