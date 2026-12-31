import { findModel } from './modelCatalog.js';
import { WorkerRpcClient } from './workerRpcClient.js';
import { LanguageService } from './languageService.js';
import { sanitizeModelOutput, isCompactQwen, compactQwenInstruction, generationOptionsForModel, webLLMInstruction } from './modelOutput.js';

export class WebLLMService {
  constructor({ workerFactory, languageService = new LanguageService() } = {}) {
    this.languages = languageService;
    this.rpc = new WorkerRpcClient(workerFactory || (() => new Worker(
      new URL('../workers/webllmWorker.js', import.meta.url), { type: 'module' }
    )));
    this.modelId = null;
    this.loadedId = null;
    this.loading = null;
  }

  setModel(id) {
    if (id && !findModel(id)) throw new TypeError('Modelo desconhecido.');
    if (this.modelId !== id && this.loadedId !== id) this.abort();
    this.modelId = id;
  }

  // Mantém a API do serviço pequena e independente do protocolo do Worker.
  request(type, fields = {}, callbacks = {}) {
    return this.rpc.request(type, fields, callbacks);
  }

  abort(reason = new DOMException('Cancelado', 'AbortError')) {
    this.rpc.abortAll(reason);
    this.loadedId = null;
    this.loading = null;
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
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    // Um Worker que falhou nunca representa um modelo ainda carregado.
    if (this.loadedId === id && this.rpc.worker) return;
    if (this.loading) {
      if (this.loading.id !== id) {
        throw new Error('Outro modelo ainda está sendo carregado.');
      }
      return this.loading.promise;
    }

    const promise = this.request('load', { modelId: id }, { onProgress, signal })
      .then(() => { this.loadedId = id; });
    this.loading = { id, promise };
    try {
      await promise;
    } finally {
      if (this.loading?.promise === promise) this.loading = null;
    }
  }

  async removeModel(id) {
    if (!findModel(id)) throw new TypeError('Modelo desconhecido.');
    // Não excluir pesos enquanto existe uma carga simultânea em andamento.
    if (this.loading) await this.loading.promise;
    await this.request('remove', { modelId: id });
    if (this.loadedId === id) this.loadedId = null;
  }

  prepareModel(onStatus = () => {}) {
    if (this.loadedId === this.modelId && this.rpc.worker) return Promise.resolve();
    return this.downloadModel(this.modelId, ({ progress, text }) => {
      onStatus('Carregando modelo WebGPU: ' + Math.round(progress * 100) + '% ' + text);
    });
  }

  async generate({ userMessage, priorMessages, conversationLanguage, settings, signal, onToken, onStatus, modelPreparation }) {
    if (userMessage.images?.length) {
      throw new Error('Este modelo aceita somente texto. Selecione Gemini Nano para enviar imagens.');
    }
    const original = userMessage.text.trim();
    const previousLanguage = [...priorMessages].reverse().find(
      (item) => item.role === 'user' && item.language
    )?.language;
    // A detecção inicia enquanto o carregamento previamente solicitado prossegue.
    const detectedLanguage = await this.languages.detect(original, {
      previousLanguage: previousLanguage || conversationLanguage || null
    });
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    await modelPreparation;
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');

    const compact = isCompactQwen(this.modelId);
    const messages = [
      { role: 'system', content: compact
        ? compactQwenInstruction(detectedLanguage)
        : webLLMInstruction(detectedLanguage, settings.answerLength)
      },
      ...priorMessages.filter((item) =>
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.text === 'string' && item.text.trim()
      ).slice(compact ? -4 : -8).map((item) => ({
        role: item.role,
        content: (item.role === 'assistant'
          ? sanitizeModelOutput(item.text)
          : item.text).slice(0, compact ? 900 : 1300)
      })),
      { role: 'user', content: original }
    ];
    const options = generationOptionsForModel(this.modelId, settings);
    onStatus(compact ? 'Gerando resposta local com proteção contra repetições…'
      : 'Gerando resposta local no WebGPU…');
    let lastVisible = '';
    const result = await this.request('generate', {
      modelId: this.modelId, messages, options
    }, { signal, onToken(value) {
      // Defesa adicional: mesmo que o worker mude, tags não chegam ao chat.
      const visible = sanitizeModelOutput(value, { streaming: true });
      if (visible !== lastVisible) {
        lastVisible = visible;
        onToken(visible);
      }
    } });
    const rawText = typeof result === 'string' ? result : result?.text;
    const text = sanitizeModelOutput(rawText);
    if (!text.trim()) throw new Error(
      'O modelo não conseguiu produzir uma resposta objetiva. Tente novamente ou selecione Qwen3.5 2B.'
    );
    if (lastVisible !== text) onToken(text);
    return {
      text, modelText: text, modelLanguage: detectedLanguage,
      detectedLanguage, samplingApplied: 'numeric',
      repetitionDetected: Boolean(result?.repetitionDetected)
    };
  }
}
