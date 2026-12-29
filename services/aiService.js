export class AIService {
    constructor() {
        this.session = null;
        this.abortController = null;
    }

    getOptions(file = null) {
        const expectedInputs = [{ type: 'text', languages: ['en'] }];

        if (file) {
            const mediaType = file.type.split('/')[0];
            if (!['image', 'audio'].includes(mediaType)) {
                throw new Error('Formato de arquivo não suportado. Envie uma imagem ou áudio.');
            }
            expectedInputs.push({ type: mediaType });
        }

        return {
            expectedInputs,
            expectedOutputs: [{ type: 'text', languages: ['en'] }]
        };
    }

    async checkRequirements() {
        if (!window.isSecureContext) {
            return {
                ready: false,
                message: 'Abra a aplicação em http://localhost:8080 ou HTTPS. A Prompt API exige um contexto seguro.'
            };
        }

        if (!('LanguageModel' in globalThis)) {
            return {
                ready: false,
                message: 'Prompt API indisponível. Verifique chrome://flags/#prompt-api (Enabled Multilingual), reinicie o Chrome e recarregue a página.'
            };
        }

        try {
            const availability = await LanguageModel.availability(this.getOptions());
            if (availability === 'unavailable') {
                return {
                    ready: false,
                    message: 'O modelo está indisponível neste dispositivo ou perfil. Verifique hardware, espaço em disco, políticas e chrome://on-device-internals.'
                };
            }

            const modelStatus = availability === 'available'
                ? 'Modelo pronto para uso.'
                : 'Modelo ' + availability + '. Clique em Enviar para autorizar o download/inicialização.';
            const translationStatus = 'Translator' in globalThis
                ? 'Tradução português/inglês disponível para verificação no primeiro envio.'
                : 'Translator API ausente: use o modo Inglês ou verifique a versão/configuração do Chrome.';
            return { ready: true, message: modelStatus + ' ' + translationStatus };
        } catch (error) {
            return { ready: false, message: 'Falha na verificação da Prompt API: ' + error.message };
        }
    }

    async *generate(question, file = null, onStatus = () => {}) {
        this.abortController = new AbortController();
        const signal = this.abortController.signal;
        const options = this.getOptions(file);

        try {
            const availability = await LanguageModel.availability(options);
            if (availability === 'unavailable') {
                throw new Error(
                    file
                        ? 'Este modelo não suporta o arquivo selecionado. Confira a flag Prompt API Multimodal Input e os requisitos de hardware.'
                        : 'O modelo não está disponível neste dispositivo.'
                );
            }

            onStatus(availability === 'available'
                ? 'Preparando modelo local...'
                : 'Baixando ou preparando o modelo local...');

            this.session = await LanguageModel.create({
                ...options,
                signal,
                initialPrompts: [
                    {
                        role: 'system',
                        content: 'You are a helpful assistant. Respond clearly, in English, using plain text.'
                    }
                ],
                monitor(monitor) {
                    monitor.addEventListener('downloadprogress', (event) => {
                        onStatus('Download do modelo: ' + Math.round(event.loaded * 100) + '%');
                    });
                }
            });

            if (signal.aborted) return;

            const content = [{ type: 'text', value: question }];
            if (file) {
                content.push({ type: file.type.split('/')[0], value: file });
            }

            onStatus('Gerando resposta...');
            const stream = this.session.promptStreaming(
                [{ role: 'user', content }],
                { signal }
            );

            for await (const chunk of stream) {
                if (signal.aborted) break;
                yield chunk;
            }
        } finally {
            this.session?.destroy();
            this.session = null;
        }
    }

    abort() {
        this.abortController?.abort();
        this.session?.destroy();
    }

    isAborted() {
        return Boolean(this.abortController?.signal.aborted);
    }
}
