/**
 * Canal RPC de Web Worker: cada requisição possui um ID, listeners de
 * cancelamento e finalização, tratamento de erros e limpeza determinística.
 * Cancelar uma operação encerra o Worker para interromper inferência WebGPU.
 */
export class WorkerRpcClient {
  constructor(workerFactory) {
    if (typeof workerFactory !== 'function') throw new TypeError('workerFactory obrigatório.');
    this.workerFactory = workerFactory;
    this.worker = null;
    this.pending = new Map();
    this.nextId = 0;
  }

  getWorker() {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.onmessage = ({ data }) => this.handleMessage(data);
    worker.onerror = () => this.abortAll(new Error('Falha no Web Worker de inferência.'));
    worker.onmessageerror = () => this.abortAll(new Error('Mensagem inválida recebida do Web Worker.'));
    this.worker = worker;
    return worker;
  }

  handleMessage(data) {
    if (!data || !Number.isSafeInteger(data.id)) return;
    const task = this.pending.get(data.id);
    if (!task) return; // Resposta tardia após cancelamento.
    if (data.kind === 'progress' || data.kind === 'token') {
      try {
        if (data.kind === 'progress') task.onProgress?.(data);
        else task.onToken?.(data.value);
      } catch (error) {
        this.abortAll(error);
      }
      return;
    }
    if (data.kind !== 'error' && data.kind !== 'result') {
      this.abortAll(new Error('Resposta desconhecida do Web Worker.'));
      return;
    }
    this.pending.delete(data.id);
    task.cleanup();
    if (data.kind === 'error') {
      task.reject(new Error(typeof data.message === 'string' ? data.message : 'Falha no WebLLM.'));
    } else {
      task.resolve(data.value);
    }
  }

  request(type, fields = {}, { onProgress, onToken, signal } = {}) {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Cancelado', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = this.getWorker();
      } catch (error) {
        reject(error);
        return;
      }
      const id = ++this.nextId;
      if (!Number.isSafeInteger(id)) {
        this.abortAll(new Error('Limite de identificadores de mensagens atingido.'));
        reject(new Error('Canal de inferência precisa ser reiniciado.'));
        return;
      }
      const cancel = () => this.abortAll(new DOMException('Cancelado', 'AbortError'));
      const cleanup = () => signal?.removeEventListener('abort', cancel);
      this.pending.set(id, { resolve, reject, cleanup, onProgress, onToken });
      signal?.addEventListener('abort', cancel, { once: true });
      try {
        // fields só é gerado por módulos internos, nunca por dados arbitrários de UI.
        // O envelope prevalece mesmo se alguém adicionar um campo conflitante.
        worker.postMessage({ ...fields, id, type });
      } catch (error) {
        this.pending.delete(id);
        cleanup();
        reject(error);
      }
    });
  }

  abortAll(reason = new DOMException('Cancelado', 'AbortError')) {
    const worker = this.worker;
    this.worker = null;
    try { worker?.terminate(); } catch { /* Worker já encerrado */ }
    const tasks = [...this.pending.values()];
    this.pending.clear();
    for (const task of tasks) {
      task.cleanup();
      task.reject(reason);
    }
  }
}
