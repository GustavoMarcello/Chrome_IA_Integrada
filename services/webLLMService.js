import { findModel } from './modelCatalog.js';
import { buildSystemInstruction } from './promptBuilder.js';

export class WebLLMService {
  constructor({ workerFactory } = {}) {
    this.workerFactory = workerFactory || (() => new Worker(
      new URL('../workers/webllmWorker.js', import.meta.url), { type: 'module' }
    ));
    this.modelId = null;
    this.loadedId = null;
    this.worker = null;
    this.nextRequestId = 0;
    this.pending = new Map();
  }

  setModel(id) {
    if (id && !findModel(id)) throw new TypeError('Modelo desconhecido.');
    if (this.modelId !== id && this.loadedId !== id) this.abort();
    this.modelId = id;
  }

  getWorker() {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.onmessage = ({ data }) => {
      const task = this.pending.get(data?.id);
      if (!task) return;
      if (data.kind === 'progress') return task.onProgress?.(data);
      if (data.kind === 'token') return task.onToken?.(data.value);
      this.pending.delete(data.id);
      if (data.kind === 'error') task.reject(new Error(data.message || 'Erro WebLLM.'));
      else task.resolve(data.value);
    };
    worker.onerror = () => this.abort(new Error('Falha ao executar o WebLLM. Confira os arquivos instalados.'));
    this.worker = worker;
    return worker;
  }

  request(type, fields = {}, { onProgress, onToken, signal } = {}) {
    if (signal?.aborted) return Promise.reject(new DOMException('Cancelado', 'AbortError'));
    return new Promise((resolve, reject) => {
      const id = ++this.nextRequestId;
      const worker = this.getWorker();
      const cleanup = () => signal?.removeEventListener('abort', cancel);
      const cancel = () => this.abort(new DOMException('Cancelado', 'AbortError'));
      this.pending.set(id, {
        onProgress, onToken,
        resolve: (value) => { cleanup(); resolve(value); },
        reject: (error) => { cleanup(); reject(error); }
      });
      signal?.addEventListener('abort', cancel, { once: true });
      worker.postMessage({ id, type, ...fields });
    });
  }

  abort(reason = new DOMException('Cancelado', 'AbortError')) {
    this.worker?.terminate();
    this.worker = null;
    this.loadedId = null;
    const tasks = [...this.pending.values()];
    this.pending.clear();
    for (const task of tasks) task.reject(reason);
  }

  releaseSession() {
    // Cada request WebLLM recebe o contexto explícito; não há sessão viva.
  }

  async hasWebGPU(modelId = this.modelId) {
    if (!globalThis.isSecureContext || !globalThis.navigator?.gpu) {
      return { ready: false, message: 'Este navegador não oferece WebGPU em contexto seguro.' };
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { ready: false, message: 'Nenhuma GPU compatível com WebGPU foi encontrada.' };
    const model = findModel(modelId);
    if (model?.requiresF16 && !adapter.features.has('shader-f16')) {
      return { ready: false, message: 'Esta GPU não oferece shader-f16. Selecione o Qwen 2B compatível.' };
    }
    return { ready: true, adapter };
  }

  async checkRequirements() {
    try {
      const gpu = await this.hasWebGPU();
      if (!gpu.ready) return { ready: false, availability: 'unavailable', text: gpu.message };
      const cached = await this.isCached(this.modelId);
      return {
        ready: cached,
        availability: cached ? 'available' : 'downloadable',
        text: cached ? 'Modelo WebGPU instalado e pronto' : 'Baixe o modelo em Gerenciar modelos para conversar.'
      };
    } catch (error) {
      return { ready: false, availability: 'unavailable', text: 'WebLLM indisponível: ' + error.message };
    }
  }

  async getParameterCapabilities() {
    return { numeric: true, params: null };
  }

  async isCached(id) {
    if (!findModel(id)) return false;
    return this.request('cached', { modelId: id });
  }

  async downloadModel(id, onProgress = () => {}, { signal } = {}) {
    if (!findModel(id)) throw new TypeError('Modelo desconhecido.');
    if (this.loadedId === id) return;
    await this.request('load', { modelId: id }, { onProgress, signal });
    this.loadedId = id;
  }

  async removeModel(id) {
    if (!findModel(id)) throw new TypeError('Modelo desconhecido.');
    if (this.loadedId === id) this.abort();
    return this.request('remove', { modelId: id });
  }

  prepareModel(onStatus = () => {}) {
    if (this.loadedId === this.modelId) return Promise.resolve();
    return this.downloadModel(this.modelId, ({ progress, text }) => {
      onStatus('Carregando modelo WebGPU: ' + Math.round(progress * 100) + '% ' + text);
    });
  }

  async generate({ userMessage, priorMessages, settings, signal, onToken, onStatus, modelPreparation }) {
    if (userMessage.images?.length) {
      throw new Error('Este modelo aceita somente texto. Selecione Gemini Nano para enviar imagens.');
    }
    await modelPreparation;
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const original = userMessage.text.trim();
    const messages = [
      { role: 'system', content: buildSystemInstruction({
        language: 'Português brasileiro', answerLength: settings.answerLength || 'short'
      }) },
      ...priorMessages.filter((item) => (item.role === 'user' || item.role === 'assistant') &&
        typeof item.text === 'string' && item.text.trim()).slice(-12).map((item) => ({
        role: item.role, content: item.text.slice(0, 2400)
      })),
      { role: 'user', content: original }
    ];
    const maxTokens = { short: 512, balanced: 768, detailed: 1024 }[settings.answerLength] || 512;
    onStatus('Gerando resposta local no WebGPU…');
    const text = await this.request('generate', {
      modelId: this.modelId, messages,
      options: { temperature: settings.temperature, max_tokens: maxTokens }
    }, { signal, onToken });
    if (!text.trim()) throw new Error('O modelo não retornou resposta.');
    return {
      text, modelText: text, modelLanguage: 'pt',
      detectedLanguage: 'pt', samplingApplied: 'numeric'
    };
  }
}
