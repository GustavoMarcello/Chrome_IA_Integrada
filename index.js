import { AIService } from './services/aiService.js?v=20261229-3';
import { TranslationService } from './services/translationService.js?v=20261229-3';
import { View } from './views/view.js?v=20261229-3';
import { FormController } from './controllers/formController.js?v=20261229-3';

(async function main() {
    const aiService = new AIService();
    const translationService = new TranslationService();
    const view = new View();
    const controller = new FormController(aiService, translationService, view);

    view.setYear();
    controller.setupEventListeners();
    view.onDiagnosticsClick(async () => {
        view.setDiagnostics('Consultando as APIs...');
        try {
            view.setDiagnostics(await aiService.diagnostics());
        } catch (error) {
            view.setDiagnostics('Erro de diagnóstico: ' + error.name + ': ' + error.message);
        }
    });
    view.setReady(false);
    view.setStatus('Verificando APIs integradas do Chrome...');

    try {
        const result = await aiService.checkRequirements();
        view.setStatus(result.message);
        view.setReady(result.ready);
    } catch (error) {
        console.error('Falha ao inicializar Chrome IA Integrada:', error);
        view.setStatus('Falha ao iniciar: ' + error.name + ': ' + error.message);
        view.setReady(false);
    }
})();
