export class AIService {
    constructor() {
        this.session = null;
        this.abortController = null;
    }

    beginRequest() {
        this.abortController?.abort();
        this.abortController = new AbortController();
        return this.abortController.signal;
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

    async diagnostics() {
        const lines = [
            'URL: ' + location.href,
            'Contexto seguro: ' + String(window.isSecureContext),
            'Navegador: ' + navigator.userAgent,
            'LanguageModel: ' + typeof globalThis.LanguageModel,
            'Translator: ' + typeof globalThis.Translator,
            'Ativação do usuário: ' + String(navigator.userActivation?.isActive ?? 'desconhecido')
        ];

        if ('LanguageModel' in globalThis) {
            const checks = [
                ['Texto (inglês)', this.getOptions()],
                ['Imagem', this.getOptions(new File([], 'test.png', { type: 'image/png' }))],
                ['Áudio', this.getOptions(new File([], 'test.wav', { type: 'audio/wav' }))]
            ];
            for (const [label, options] of checks) {
                try {
                    lines.push('Prompt API - ' + label + ': ' + await LanguageModel.availability(options));
                } catch (error) {
                    lines.push('Prompt API - ' + label + ': ' + error.name + ': ' + error.message);
                }
            }
        } else {
            lines.push('Ação: habilite chrome://flags/#prompt-api (Enabled Multilingual) e reinicie o Chrome.');
        }

        if ('Translator' in globalThis) {
            for (const [sourceLanguage, targetLanguage] of [['pt', 'en'], ['en', 'pt']]) {
                try {
                    const status = await Translator.availability({ sourceLanguage, targetLanguage });
                    lines.push('Tradutor ' + sourceLanguage + ' → ' + targetLanguage + ': ' + status);
                } catch (error) {
                    lines.push('Tradutor ' + sourceLanguage + ' → ' + targetLanguage + ': ' + error.name + ': ' + error.message);
                }
            }
        }
        lines.push('Logs do modelo: chrome://on-device-internals');
        return lines.join('\n');
    }

    async *generate(question, file = null, onStatus = () => {}, signal = this.abortController?.signal) {
        if (!signal) throw new Error('Nenhuma solicitação de geração foi iniciada.');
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
