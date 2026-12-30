import test from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from '../services/aiService.js';

function fakeLanguages() {
  return {
    detect: async () => 'en',
    modelLanguage: (value) => value,
    label: (value) => value,
    translate: async (value) => value,
    translateHistoricalMessage: async (message) => message.modelText || message.text
  };
}

function mockModel(initial = 'available') {
  let status = initial;
  const data = { creates: 0, destroys: 0, prompts: 0, options: [], availableCalls: 0 };
  const previous = globalThis.LanguageModel;
  const previousSecure = globalThis.isSecureContext;
  // Node.js não fornece isSecureContext; os testes simulam localhost seguro.
  globalThis.isSecureContext = true;
  globalThis.LanguageModel = {
    availability: async () => {
      data.availableCalls++;
      return status;
    },
    create: async (options) => {
      data.creates++;
      data.options.push(options);
      if (options.monitor) {
        options.monitor({
          addEventListener(type, callback) {
            if (type === 'downloadprogress') callback({ loaded: 1 });
          }
        });
      }
      status = 'available';
      return {
        samplingMode: options.samplingMode,
        promptStreaming: async function* () {
          data.prompts++;
          yield 'Hello';
          yield ' again.';
        },
        destroy() { data.destroys++; }
      };
    }
  };
  return {
    data,
    restore() {
      if (previous === undefined) delete globalThis.LanguageModel;
      else globalThis.LanguageModel = previous;
      if (previousSecure === undefined) delete globalThis.isSecureContext;
      else globalThis.isSecureContext = previousSecure;
    }
  };
}

function turn({ conversationId = 'c1', assistantMessageId, priorMessages = [], status = [] }) {
  return {
    conversationId, assistantMessageId,
    userMessage: { role: 'user', text: 'Hello', images: [] },
    priorMessages,
    settings: { temperature: .7, topK: 8, answerLength: 'short' },
    signal: { aborted: false },
    modelPreparation: Promise.resolve(),
    onToken: () => {},
    onStatus: (message) => status.push(message)
  };
}

test('modelo disponível: duas perguntas na mesma conversa compartilham uma sessão', async () => {
  const mock = mockModel();
  try {
    const ai = new AIService(fakeLanguages());
    const check = await ai.checkRequirements();
    assert.equal(check.availability, 'available');
    assert.equal(ai.needsDownload, false);
    await ai.prepareModel();
    assert.equal(mock.data.creates, 0);

    await ai.generate(turn({ assistantMessageId: 'a1' }));
    const previous = [
      { id: 'u1', role: 'user', text: 'Hello' },
      { id: 'a1', role: 'assistant', text: 'Hello again.' }
    ];
    const messages = [];
    await ai.generate(turn({ assistantMessageId: 'a2', priorMessages: previous, status: messages }));
    assert.equal(mock.data.creates, 1, 'uma única criação de sessão');
    assert.equal(mock.data.prompts, 2, 'duas perguntas na sessão existente');
    assert.equal(mock.data.destroys, 0, 'mantém modelo carregado até trocar de conversa');
    assert.ok(messages.some((m) => m.includes('Continuando conversa')));
    assert.ok(!messages.some((m) => m.includes('Baixando')));
    assert.equal(mock.data.options[0].monitor, undefined, 'não registra monitor de download se disponível');
    ai.releaseSession();
    assert.equal(mock.data.destroys, 1);
  } finally { mock.restore(); }
});

test('troca de conversa abre sessão sem simular novo download', async () => {
  const mock = mockModel();
  try {
    const ai = new AIService(fakeLanguages());
    await ai.generate(turn({ conversationId: 'c1', assistantMessageId: 'a1' }));
    const messages = [];
    await ai.generate(turn({ conversationId: 'c2', assistantMessageId: 'b1', status: messages }));
    assert.equal(mock.data.creates, 2);
    assert.equal(mock.data.destroys, 1);
    assert.ok(!messages.some((m) => m.includes('Baixando')));
    ai.releaseSession();
  } finally { mock.restore(); }
});

test('primeiro uso: informa download uma vez, depois usa modelo disponível', async () => {
  const mock = mockModel('downloadable');
  try {
    const ai = new AIService(fakeLanguages());
    const initial = await ai.checkRequirements();
    assert.equal(initial.availability, 'downloadable');
    assert.equal(ai.needsDownload, true);
    assert.match(initial.text, /Primeiro uso/);

    const progress = [];
    const preparation = ai.prepareModel((message) => progress.push(message));
    await preparation;
    assert.equal(mock.data.creates, 1, 'inicialização do primeiro download');
    assert.equal(ai.needsDownload, false);
    assert.equal(ai.preparationPromise, null);
    assert.ok(progress.some((m) => /download/i.test(m)));
    const normal = [];
    await ai.generate(turn({ assistantMessageId: 'a1', status: normal }));
    await ai.prepareModel();
    assert.equal(mock.data.creates, 2, 'modelo de conversa criado somente uma vez');
    assert.ok(!normal.some((m) => m.includes('Baixando modelo:')));
    assert.equal((await ai.checkRequirements()).availability, 'available');
    ai.releaseSession();
  } finally { mock.restore(); }
});

test('configuração diferente reinicia sessão, sem novo download', async () => {
  const mock = mockModel();
  try {
    const ai = new AIService(fakeLanguages());
    await ai.generate(turn({ assistantMessageId: 'a1' }));
    const previous = [
      { id: 'u1', role: 'user', text: 'Hello' },
      { id: 'a1', role: 'assistant', text: 'Hello again.' }
    ];
    const t = turn({ assistantMessageId: 'a2', priorMessages: previous });
    t.settings.answerLength = 'detailed';
    await ai.generate(t);
    assert.equal(mock.data.creates, 2);
    assert.equal(mock.data.destroys, 1);
    ai.releaseSession();
  } finally { mock.restore(); }
});
