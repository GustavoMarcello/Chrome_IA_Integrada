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
  assert.ok(fake.sent.some((item) => item.type === 'generate' && item.options.temperature === .35));
});

test('abortar cancela pendências e termina o worker para liberar recursos', async () => {
  const worker = { postMessage() {}, terminate() { this.terminated = true; } };
  const service = new WebLLMService({ workerFactory: () => worker });
  const request = service.request('cached', { modelId: MODEL });
  service.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(worker.terminated, true);
  assert.equal(service.rpc.pending.size, 0);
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


test('serviço filtra raciocínio mesmo com tokens parciais do worker', async () => {
  const raw = '<think>texto secreto</think>\n\nResposta final.';
  const worker = {
    onmessage: null,
    postMessage(request) {
      queueMicrotask(() => {
        if (request.type !== 'generate') return;
        for (let index = 1; index <= raw.length; index++) {
          this.onmessage?.({ data: {
            id: request.id, kind: 'token', value: raw.slice(0, index)
          } });
        }
        this.onmessage?.({ data: {
          id: request.id, kind: 'result', value: { text: raw, repetitionDetected: false }
        } });
      });
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel('Qwen3.5-0.8B-q4f16_1-MLC');
  const tokens = [];
  const result = await service.generate({
    userMessage: { text: 'Responda em português' },
    priorMessages: [], settings: { temperature: 1.6 },
    signal: new AbortController().signal, modelPreparation: Promise.resolve(),
    onToken: (value) => tokens.push(value), onStatus: () => {}
  });
  assert.equal(result.text, 'Resposta final.');
  assert.equal(result.modelText, 'Resposta final.');
  assert.ok(tokens.length > 0);
  assert.ok(tokens.every((value) => !/think|secreto/i.test(value)));
});

test('0.8B limita histórico e configura o sampling para português', async () => {
  const sent = [];
  const fake = {
    onmessage: null,
    postMessage(request) {
      sent.push(request);
      queueMicrotask(() => this.onmessage?.({ data: {
        id: request.id, kind: 'result', value: { text: 'Certo.', repetitionDetected: true }
      } }));
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => fake });
  service.setModel('Qwen3.5-0.8B-q4f16_1-MLC');
  const priorMessages = Array.from({ length: 16 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user', text: 'Pergunta ' + i + ' ' + 'x'.repeat(2000)
  }));
  const result = await service.generate({
    userMessage: { text: 'Qual é a capital do Brasil?' },
    priorMessages, settings: { temperature: 2, answerLength: 'short' },
    signal: new AbortController().signal, modelPreparation: Promise.resolve(),
    onToken: () => {}, onStatus: () => {}
  });
  const req = sent.find((item) => item.type === 'generate');
  assert.equal(req.messages.length, 6);
  assert.ok(req.messages.slice(1, -1).every((item) => item.content.length <= 900));
  assert.match(req.messages[0].content, /português brasileiro/i);
  assert.ok(req.options.repetition_penalty > 1);
  assert.equal(req.options.temperature, 0.25);
  assert.equal(result.repetitionDetected, true);
  assert.equal(result.text, 'Certo.');
});


test('WebLLM acompanha cada pergunta, alternando inglês, português e espanhol', async () => {
  const requests = [];
  const worker = {
    onmessage: null,
    postMessage(req) {
      if (req.type !== 'generate') return;
      requests.push(req);
      queueMicrotask(() => this.onmessage({
        data: { id: req.id, kind: 'result', value: { text: 'Resposta', repetitionDetected: false } }
      }));
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  const settings = { temperature: 0.7, answerLength: 'short' };
  const ask = (text, priorMessages = []) => service.generate({
    userMessage: { text }, priorMessages, settings,
    signal: new AbortController().signal,
    modelPreparation: Promise.resolve(), onToken: () => {}, onStatus: () => {}
  });

  const english = await ask('What is machine learning?', [{
    role: 'user', text: 'Qual é a sua função?', language: 'pt'
  }]);
  assert.equal(english.detectedLanguage, 'en');
  assert.equal(english.modelLanguage, 'en');
  assert.match(requests[0].messages[0].content, /Respond in English/);

  const portuguese = await ask('Qual é a capital do Brasil?', [{
    role: 'user', text: 'What is machine learning?', language: 'en'
  }]);
  assert.equal(portuguese.detectedLanguage, 'pt');
  assert.match(requests[1].messages[0].content, /Respond in Brazilian Portuguese/);

  const spanish = await ask('Hola, quiero aprender programación.', [{
    role: 'user', text: 'Qual é a capital do Brasil?', language: 'pt'
  }]);
  assert.equal(spanish.detectedLanguage, 'es');
  assert.match(requests[2].messages[0].content, /Respond in Spanish/);
});

test('Qwen 0.8B não força português ao receber uma pergunta em inglês', async () => {
  const requests = [];
  const worker = {
    onmessage: null,
    postMessage(req) {
      if (req.type !== 'generate') return;
      requests.push(req);
      queueMicrotask(() => this.onmessage({
        data: { id: req.id, kind: 'result', value: { text: 'Hello!', repetitionDetected: false } }
      }));
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel('Qwen3.5-0.8B-q4f16_1-MLC');
  const response = await service.generate({
    userMessage: { text: 'Tell me a joke in English' },
    priorMessages: [], settings: { temperature: 0.9 },
    modelPreparation: Promise.resolve(), onToken: () => {}, onStatus: () => {}
  });
  assert.equal(response.detectedLanguage, 'en');
  assert.match(requests[0].messages[0].content, /Respond in English/);
  assert.ok(requests[0].messages[0].content.length < 500);
  assert.equal(requests[0].options.temperature, 0.25);
});

test('histórico longo é limitado na inferência, mas não na memória salva', async () => {
  const sent = [];
  const worker = {
    onmessage: null,
    postMessage(req) {
      if (req.type === 'generate') {
        sent.push(req);
        queueMicrotask(() => this.onmessage({
          data: { id: req.id, kind: 'result', value: 'OK' }
        }));
      }
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  const priorMessages = Array.from({ length: 24 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    text: 'Very long response: ' + 'x'.repeat(3500)
  }));
  await service.generate({
    userMessage: { text: 'What is a language model?' },
    priorMessages, settings: { temperature: 0.4 },
    modelPreparation: Promise.resolve(), onToken: () => {}, onStatus: () => {}
  });
  const prompt = sent[0].messages;
  assert.equal(prompt.length, 10);
  assert.ok(prompt.slice(1, -1).every((message) => message.content.length <= 1300));
  assert.equal(priorMessages[0].text, 'Very long response: ' + 'x'.repeat(3500));
});


test('mensagem curta ambígua pode herdar idioma da conversa, sem forçar pt', async () => {
  const worker = {
    onmessage: null,
    postMessage(req) {
      if (req.type === 'generate') {
        queueMicrotask(() => this.onmessage({
          data: { id: req.id, kind: 'result', value: 'Blue is a color.' }
        }));
      }
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  const response = await service.generate({
    conversationLanguage: 'en',
    userMessage: { text: 'blue' }, priorMessages: [],
    settings: { temperature: 0.7 },
    modelPreparation: Promise.resolve(), onToken: () => {}, onStatus: () => {}
  });
  assert.equal(response.detectedLanguage, 'en');
});


test('cargas simultâneas do mesmo modelo compartilham uma única requisição', async () => {
  const dispatched = [];
  const worker = {
    onmessage: null,
    postMessage(message) { dispatched.push(message); },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  const first = service.downloadModel(MODEL);
  const second = service.downloadModel(MODEL);
  assert.equal(dispatched.filter(({ type }) => type === 'load').length, 1);
  worker.onmessage({ data: { id: dispatched[0].id, kind: 'result', value: true } });
  await Promise.all([first, second]);
  assert.equal(service.loadedId, MODEL);
  assert.equal(service.loading, null);
});

test('não inicia carga de outro modelo em paralelo', async () => {
  const dispatched = [];
  const worker = {
    onmessage: null,
    postMessage(message) { dispatched.push(message); },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  const first = service.downloadModel(MODEL);
  await assert.rejects(
    service.downloadModel('Qwen3.5-4B-q4f16_1-MLC'),
    /Outro modelo ainda está sendo carregado/
  );
  worker.onmessage({ data: { id: dispatched[0].id, kind: 'result', value: true } });
  await first;
});

test('worker encerrado nunca conta como modelo carregado', async () => {
  const dispatched = [];
  const worker = {
    onmessage: null,
    postMessage(message) {
      dispatched.push(message);
      queueMicrotask(() => this.onmessage({
        data: { id: message.id, kind: 'result', value: true }
      }));
    },
    terminate() {}
  };
  const service = new WebLLMService({ workerFactory: () => worker });
  service.setModel(MODEL);
  await service.downloadModel(MODEL);
  service.rpc.abortAll(new Error('falha GPU'));
  await service.downloadModel(MODEL);
  assert.equal(dispatched.filter(({ type }) => type === 'load').length, 2);
});
