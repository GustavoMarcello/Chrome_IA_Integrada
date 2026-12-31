import {
  CreateMLCEngine, hasModelInCache, deleteModelAllInfoInCache
} from '../vendor/webllm/index.js';
import { findModel } from '../services/modelCatalog.js';
import { createSerialTaskQueue } from '../services/serialTaskQueue.js';
import { ThoughtStreamFilter, findRepeatedTail, isCompactQwen, buildWebLLMRequest } from '../services/modelOutput.js';

let engine = null;
let loadedId = null;
const send = (id, kind, data = {}) => self.postMessage({ id, kind, ...data });

async function unload() {
  const oldEngine = engine;
  engine = null;
  loadedId = null;
  await oldEngine?.unload();
}

async function handleRequest({ id, type, modelId, messages, options }) {
    if (type === 'cached') {
      if (!findModel(modelId)) throw new Error('Modelo não registrado.');
      send(id, 'result', { value: await hasModelInCache(modelId) });
      return;
    }
    if (type === 'load') {
      if (!findModel(modelId)) throw new Error('Modelo não registrado.');
      if (loadedId !== modelId) {
        await unload();
        engine = await CreateMLCEngine(modelId, {
          initProgressCallback: (report) => send(id, 'progress', {
            progress: Number.isFinite(report.progress) ? report.progress : 0,
            text: String(report.text || '')
          })
        });
        loadedId = modelId;
      }
      send(id, 'result', { value: true });
      return;
    }
    if (type === 'remove') {
      if (!findModel(modelId)) throw new Error('Modelo não registrado.');
      if (loadedId === modelId) await unload();
      await deleteModelAllInfoInCache(modelId);
      send(id, 'result', { value: true });
      return;
    }
    if (type === 'generate') {
      if (!engine || loadedId !== modelId) throw new Error('Modelo não carregado.');
      if (!Array.isArray(messages) || messages.length < 1 || messages.length > 20 ||
          !messages.every((message) => ['system', 'user', 'assistant'].includes(message?.role) &&
            typeof message.content === 'string') ||
          !options || !Number.isInteger(options.max_tokens) || options.max_tokens < 1 ||
          options.max_tokens > 4096) {
        throw new TypeError('Parâmetros de geração inválidos.');
      }
      const stream = await engine.chat.completions.create(
        buildWebLLMRequest(modelId, messages, options)
      );
      // A execução ocorre no worker. Em vez de reenviar/reprocessar a
      // resposta inteira a cada token, acumulamos deltas e publicamos
      // no máximo ~12 atualizações por segundo para liberar a UI.
      const filter = new ThoughtStreamFilter();
      const compact = isCompactQwen(modelId);
      let lastPublished = '';
      let lastPublishedAt = 0;
      let nextRepetitionCheck = 64;
      let repetitionDetected = false;
      let finalText = '';
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta !== 'string' || !delta) continue;
        filter.push(delta);

        // Verificar ciclos em blocos, não em cada token gerado.
        if (compact && filter.visible.length >= nextRepetitionCheck) {
          const current = filter.snapshot();
          const repetition = findRepeatedTail(current);
          nextRepetitionCheck = filter.visible.length + 48;
          if (repetition) {
            finalText = current.slice(0, repetition.cutAt).trimEnd();
            repetitionDetected = true;
            await engine.interruptGenerate();
            break;
          }
        }
        const now = performance.now();
        if (now - lastPublishedAt >= 85) {
          const current = filter.snapshot();
          if (current !== lastPublished) {
            lastPublished = current;
            lastPublishedAt = now;
            send(id, 'token', { value: current });
          }
        }
      }
      if (!repetitionDetected) finalText = filter.finish();
      if (finalText !== lastPublished) send(id, 'token', { value: finalText });
      send(id, 'result', { value: { text: finalText, repetitionDetected } });
      return;
    }
    throw new Error('Operação não permitida.');
}

const enqueue = createSerialTaskQueue();
self.addEventListener('message', (event) => {
  const request = event.data;
  if (!request || !Number.isSafeInteger(request.id) || request.id < 1 ||
      typeof request.type !== 'string') return;
  // Todas as mutações e consultas ao estado do engine são executadas na fila.
  // O canal RPC mantém a correlação entre request.id e resposta.
  enqueue(() => handleRequest(request)).catch((error) => {
    send(request.id, 'error', {
      message: error instanceof Error ? error.message : 'Falha na operação de IA.'
    });
  });
});
