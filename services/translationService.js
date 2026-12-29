export class TranslationService {
    constructor() {
        this.translators = new Map();
    }

    async translate(text, sourceLanguage, targetLanguage, onStatus = () => {}) {
        if (!text || sourceLanguage === targetLanguage) return text;

        if (!('Translator' in globalThis)) {
            throw new Error('Translator API não encontrada. Para perguntas em português, use Chrome 138+ e verifique a API no console.');
        }

        const options = { sourceLanguage, targetLanguage };
        const key = sourceLanguage + '-' + targetLanguage;
        let translator = this.translators.get(key);

        if (!translator) {
            const availability = await Translator.availability(options);
            if (availability === 'unavailable') {
                throw new Error('Tradução ' + key + ' indisponível no dispositivo.');
            }

            onStatus('Preparando tradutor ' + key + '...');
            translator = await Translator.create({
                ...options,
                monitor(monitor) {
                    monitor.addEventListener('downloadprogress', (event) => {
                        onStatus('Download do tradutor ' + key + ': ' + Math.round(event.loaded * 100) + '%');
                    });
                }
            });
            this.translators.set(key, translator);
        }

        return translator.translate(text);
    }
}
