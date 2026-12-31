import test from 'node:test';
import assert from 'node:assert/strict';
import { WebLLMService } from '../services/webLLMService.js';

const MODEL = 'Qwen3.5-2B-q4f16_1-MLC';

function createFakeWorker() {
  const sent = [];
  const worker = {
    terminated: false, onmessage: null,
    postMessage(request) {
      sent.push(request);
      queueMicrotask(() => {
        if (worker.terminated) return;
        const respond = (kind, value) =>
          worker.onmessage?.({ data: { id: request.id, kind, value } });
        if (request.type === 'cached') respond('result', true);
        else if (request.type === 'load') {
          worker.onmessage?.({ data: { id: request.id, kind: 'progress', progress: .5, text: '50%' } });
          respond('result', true);
        } else if (request.type === 'generate') {
          worker.onmessage?.({ data: { id: request.id, kind: 'token', value: 'Olá' } });
          respond('result', 'Olá');
        } else if (request.type === 'remove') respond('result', true);
      });
    },
    terminate() { this.terminated = true; }
  };
  return { worker, sent };
}

test('worker simulado verifica cache, acompanha download e faz streaming', async () => {
  const fake = createFakeWorker();
  const service = new WebLLMService({ workerFactory: () => fake.worker });
  service.setModel(MODEL);
  assert.equal(await service.isCached(MODEL), true);
  const progress = [];
  await service.downloadModel(MODEL, (report) => progress.push(report.progress));
  assert.deepEqual(progress, [.5]);
  assert.equal(service.loadedId, MODEL);
  const tokens = [];
  const result = await service.generate({
    userMessage: { text: 'Oi' }, priorMessages: [], settings: { temperature: .7 },
    signal: new AbortController().signal,
    modelPreparation: Promise.resolve(), onToken: (chunk) => tokens.push(chunk),
    onStatus: () => {}
  });
  assert.equal(result.text, 'Olá');
  assert.deepEqual(tokens, ['Olá']);
  assert.ok(fake.sent.some((item) => item.type === 'generate' && item.options.temperature === .7));
});

test('abortar cancela pendências e termina o worker para liberar recursos', async () => {
  const worker = { postMessage() {}, terminate() { this.terminated = true; } };
  const service = new WebLLMService({ workerFactory: () => worker });
  const request = service.request('cached', { modelId: MODEL });
  service.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(worker.terminated, true);
  assert.equal(service.pending.size, 0);
});

test('não envia imagens para modelos de texto', async () => {
  const service = new WebLLMService({ workerFactory: () => createFakeWorker().worker });
  service.setModel(MODEL);
  await assert.rejects(service.generate({
    userMessage: { text: 'Imagem', images: [{ type: 'image/png' }] },
    priorMessages: [], settings: {}, modelPreparation: Promise.resolve()
  }), /somente texto/);
});


test('cancelamento da transferência encerra o worker e rejeita com AbortError', async () => {
  const fake = { terminated: false, postMessage() {}, terminate() { this.terminated = true; } };
  const service = new WebLLMService({ workerFactory: () => fake });
  service.setModel(MODEL);
  const controller = new AbortController();
  const result = service.downloadModel(MODEL, () => {}, { signal: controller.signal });
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(fake.terminated, true);
});
