export class FormController {
    constructor(aiService, translationService, view) {
        this.aiService = aiService;
        this.translationService = translationService;
        this.view = view;
        this.isGenerating = false;
    }

    setupEventListeners() {
        this.view.onFileChange((event) => this.view.handleFilePreview(event));
        this.view.onFileButtonClick(() => this.view.triggerFileInput());
        this.view.onFormSubmit((event) => {
            event.preventDefault();

            if (this.isGenerating) {
                this.aiService.abort();
                this.view.setOutput('Geração interrompida.');
                return;
            }
            this.handleSubmit();
        });
    }

    async handleSubmit() {
        const file = this.view.getFile();
        const text = this.view.getQuestionText().trim();
        if (!text && !file) {
            this.view.setOutput('Digite uma pergunta ou selecione um arquivo.');
            return;
        }

        const selectedLanguage = this.view.getInputLanguage();
        const question = text || (file.type.startsWith('audio/')
            ? 'Transcribe and summarize this audio.'
            : 'Describe this image in detail.');

        this.isGenerating = true;
        const signal = this.aiService.beginRequest();
        this.view.setButtonToStopMode();

        try {
            let englishQuestion = question;
            if (text && selectedLanguage === 'pt') {
                englishQuestion = await this.translationService.translate(
                    question, 'pt', 'en', (message) => this.view.setOutput(message)
                );
            }

            if (signal.aborted) return;

            let response = '';
            for await (const chunk of this.aiService.generate(
                englishQuestion, file, (message) => this.view.setOutput(message), signal
            )) {
                response += chunk;
                this.view.setOutput(response);
            }

            if (signal.aborted) return;
            if (!response.trim()) {
                throw new Error('O modelo não retornou conteúdo.');
            }

            this.view.setOutput('Traduzindo resposta para português...');
            const portugueseResponse = await this.translationService.translate(
                response, 'en', 'pt', (message) => this.view.setOutput(message)
            );
            if (!signal.aborted) {
                this.view.setOutput(portugueseResponse);
            }
        } catch (error) {
            if (error.name === 'AbortError' || signal.aborted) {
                this.view.setOutput('Geração interrompida.');
            } else {
                console.error('Falha ao processar pergunta:', error);
                this.view.setOutput('Erro: ' + error.message);
            }
        } finally {
            this.isGenerating = false;
            this.view.setButtonToSendMode();
        }
    }
}
