import {
  CreateMLCEngine, hasModelInCache, deleteModelAllInfoInCache
} from '../vendor/webllm/index.js';
import { findModel } from '../services/modelCatalog.js';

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
      const stream = await engine.chat.completions.create({
        messages, stream: true, temperature: options.temperature,
        max_tokens: options.max_tokens
      });
      let text = '';
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta) {
          text += delta;
          send(id, 'token', { value: text });
        }
      }
      send(id, 'result', { value: text });
      return;
    }
    throw new Error('Operação não permitida.');
  })().catch((error) => send(id, 'error', {
    message: error instanceof Error ? error.message : 'Falha na operação de IA.'
  }));
});
