import { AIService } from './aiService.js';
import { WebLLMService } from './webLLMService.js';
import {
  CHROME_MODEL_ID, findModel, loadSelectedModel, saveSelectedModel, isValidModelId
} from './modelCatalog.js';

export class ModelRouter {
  constructor(nativeAI = new AIService(), webAI = new WebLLMService({ languageService: nativeAI.languages }), storage = globalThis.localStorage) {
    this.nativeAI = nativeAI;
    this.webAI = webAI;
    this.storage = storage;
    this.selectedModel = loadSelectedModel(storage);
    this.webAI.setModel(this.selectedModel === CHROME_MODEL_ID ? null : this.selectedModel);
  }

  get activeAI() { return this.selectedModel === CHROME_MODEL_ID ? this.nativeAI : this.webAI; }
  get selectedLabel() { return findModel(this.selectedModel)?.name || 'Gemini Nano'; }
  supportsImages() { return this.selectedModel === CHROME_MODEL_ID; }
  requiresLanguageTools() { return this.selectedModel === CHROME_MODEL_ID; }
  checkRequirements() { return this.activeAI.checkRequirements(); }
  getParameterCapabilities() { return this.activeAI.getParameterCapabilities(); }
  prepareModel(status) { return this.activeAI.prepareModel(status); }
  generate(request) { return this.activeAI.generate(request); }
  releaseSession() { this.activeAI.releaseSession(); }
  abort() { this.activeAI.abort(); }

  selectModel(id) {
    if (!isValidModelId(id)) throw new TypeError('Modelo desconhecido.');
    if (id === this.selectedModel) return;
    this.nativeAI.releaseSession();
    // O próprio provedor verifica se a GPU já carrega o destino. Abortar
    // incondicionalmente aqui destruía o modelo recém-baixado na troca A→B.
    this.webAI.setModel(id === CHROME_MODEL_ID ? null : id);
    this.selectedModel = id;
    saveSelectedModel(id, this.storage);
  }

  async isCached(id) {
    return id === CHROME_MODEL_ID ? false : this.webAI.isCached(id);
  }

  async downloadModel(id, onProgress, options) {
    if (!findModel(id)) throw new TypeError('Modelo desconhecido.');
    await this.webAI.downloadModel(id, onProgress, options);
  }

  async removeModel(id) {
    if (!findModel(id)) throw new TypeError('Modelo desconhecido.');
    if (id === this.selectedModel) this.selectModel(CHROME_MODEL_ID);
    return this.webAI.removeModel(id);
  }
}
