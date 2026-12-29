import { AIService } from './services/aiService.js';
import { TranslationService } from './services/translationService.js';
import { View } from './views/view.js';
import { FormController } from './controllers/formController.js';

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

    const result = await aiService.checkRequirements();
    view.setStatus(result.message);
    view.setReady(result.ready);
})();
