import {
  CreateMLCEngine, hasModelInCache, deleteModelAllInfoInCache
} from '../vendor/webllm/index.js';
import { findModel } from '../services/modelCatalog.js';
import { sanitizeModelOutput, findRepeatedTail, isCompactQwen, buildWebLLMRequest } from '../services/modelOutput.js';

let engine = null;
let loadedId = null;
const send = (id, kind, data = {}) => self.postMessage({ id, kind, ...data });

async function unload() {
  if (engine) await engine.unload();
  engine = null;
  loadedId = null;
}

self.addEventListener('message', (event) => {
  const { id, type, modelId, messages, options } = event.data || {};
  if (!Number.isSafeInteger(id)) return;
  (async () => {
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
      const stream = await engine.chat.completions.create(
        buildWebLLMRequest(modelId, messages, options)
      );
      let raw = '';
      let lastVisible = '';
      let repetitionDetected = false;
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta !== 'string' || !delta) continue;
        raw += delta;
        let visible = sanitizeModelOutput(raw, { streaming: true });
        const repetition = isCompactQwen(modelId) ? findRepeatedTail(visible) : null;
        if (repetition) {
          visible = visible.slice(0, repetition.cutAt).trimEnd();
          repetitionDetected = true;
        }
        if (visible !== lastVisible) {
          lastVisible = visible;
          send(id, 'token', { value: visible });
        }
        if (repetitionDetected) {
          await engine.interruptGenerate();
          break;
        }
      }
      const finalText = repetitionDetected ? lastVisible : sanitizeModelOutput(raw);
      if (finalText !== lastVisible) send(id, 'token', { value: finalText });
      send(id, 'result', { value: { text: finalText, repetitionDetected } });
      return;
    }
    throw new Error('Operação não permitida.');
  })().catch((error) => send(id, 'error', {
    message: error instanceof Error ? error.message : 'Falha na operação de IA.'
  }));
});
