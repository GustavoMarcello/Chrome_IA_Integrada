import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppState, isChatBusy } from '../app/state.js';
import { createChatUseCases } from '../app/chatUseCases.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function setup({ existingChat = null, finalSaveGate = null } = {}) {
  const firstSave = deferred();
  const state = createAppState();
  state.modelReady = true;
  state.settings = { temperature: 0.7, topK: 8, answerLength: 'short' };
  state.pendingImages = [];
  state.conversations = existingChat ? [existingChat] : [];
  state.currentConversationId = existingChat?.id ?? null;

  let sequence = 0;
  let saves = 0;
  let generations = 0;
  let capturedSettings;
  const events = [];
  const dom = {
    prompt: { value: 'Olá' },
    notice: { textContent: '' }
  };
  const storage = {
    async saveConversation() {
      saves++;
      if (saves === 1) await firstSave.promise;
      if (saves === 2 && finalSaveGate) await finalSaveGate.promise;
    }
  };
  const ai = {
    prepareModel: () => Promise.resolve(),
    async generate({ settings, userMessage }) {
      generations++;
      capturedSettings = settings;
      return {
        text: 'Resposta',
        modelText: 'Resposta',
        modelLanguage: 'pt',
        detectedLanguage: 'pt',
        samplingApplied: 'default'
      };
    },
    releaseSession() {}
  };
  const service = createChatUseCases({
    dom, state, storage, ai,
    languages: { preparePortuguesePair() {} },
    notify: (...args) => events.push(['notice', ...args]),
    renderAll: () => events.push(['renderAll']),
    updateStatus: () => {},
    updateStreamingMessage: () => {},
    currentConversation: () => state.conversations.find(chat => chat.id === state.currentConversationId) || null,
    generateId: () => 'id-' + (++sequence),
    now: () => '2026-12-30T00:00:00.000Z',
    clearPendingImages: () => { state.pendingImages = []; },
    renderPendingImages: () => {},
    updateSendButton: () => events.push(['updateSendButton'])
  });
  return {
    state, firstSave, dom, service, events,
    get saves() { return saves; },
    get generations() { return generations; },
    get capturedSettings() { return capturedSettings; }
  };
}

test('reserva o envio antes do primeiro await e impede duplo clique', async () => {
  const ctx = setup();
  const first = ctx.service.submitChat();
  assert.equal(isChatBusy(ctx.state), true);
  assert.equal(ctx.state.submitting, true);
  assert.equal(ctx.saves, 1);
  await ctx.service.submitChat();
  assert.equal(ctx.saves, 1, 'não deve duplicar a pergunta enquanto IndexedDB está pendente');
  assert.equal(ctx.state.conversations.length, 1);
  assert.equal(ctx.state.conversations[0].messages.length, 1);
  ctx.firstSave.resolve();
  await first;
  assert.equal(ctx.generations, 1);
  assert.equal(ctx.saves, 2, 'a pergunta e a resposta são persistidas em momentos distintos');
  assert.deepEqual(ctx.state.conversations[0].messages.map(m => m.role), ['user','assistant']);
  assert.equal(isChatBusy(ctx.state), false);
});

test('parâmetros da resposta são capturados no clique, não após gravação', async () => {
  const ctx = setup();
  const running = ctx.service.submitChat();
  ctx.state.settings.temperature = 1.8;
  ctx.state.settings.answerLength = 'detailed';
  ctx.firstSave.resolve();
  await running;
  assert.equal(ctx.capturedSettings.temperature, 0.7);
  assert.equal(ctx.capturedSettings.answerLength, 'short');
});

test('erro ao salvar a primeira pergunta remove conversa temporária e restaura texto', async () => {
  const ctx = setup();
  const running = ctx.service.submitChat();
  ctx.firstSave.reject(new Error('quota'));
  await running;
  assert.equal(ctx.generations, 0);
  assert.equal(ctx.state.conversations.length, 0);
  assert.equal(ctx.state.currentConversationId, null);
  assert.equal(ctx.state.submitting, false);
  assert.equal(ctx.dom.prompt.value, 'Olá');
  assert.ok(ctx.events.some(item => item[0] === 'notice' && /quota/.test(item[1])));
});

test('erro ao salvar em conversa existente preserva histórico e título', async () => {
  const chat = {
    id: 'existing', projectId: null, title: 'Conversa anterior',
    createdAt: 'old', updatedAt: 'old',
    messages: [{ id:'u0', role:'user', text:'Anterior' }, {id:'a0',role:'assistant',text:'Ok'}]
  };
  const ctx = setup({ existingChat: chat });
  const running = ctx.service.submitChat();
  ctx.firstSave.reject(new Error('sem espaço'));
  await running;
  assert.equal(ctx.state.conversations.length, 1);
  assert.equal(chat.title, 'Conversa anterior');
  assert.equal(chat.updatedAt, 'old');
  assert.deepEqual(chat.messages.map(x => x.id), ['u0','a0']);
  assert.equal(ctx.state.submitting, false);
});

test('não aceita novo envio enquanto a resposta concluída ainda está sendo salva', async () => {
  const finalSaveGate = deferred();
  const ctx = setup({ finalSaveGate });
  const running = ctx.service.submitChat();
  ctx.firstSave.resolve();
  for (let i = 0; i < 30 && ctx.saves < 2; i++) await Promise.resolve();
  assert.equal(ctx.saves, 2, 'a geração deve chegar à persistência final');
  assert.equal(ctx.state.generating, false);
  assert.equal(ctx.state.submitting, true, 'o lock continua durante a escrita final');
  await ctx.service.submitChat();
  assert.equal(ctx.generations, 1);
  assert.equal(ctx.saves, 2);
  finalSaveGate.resolve();
  await running;
  assert.equal(isChatBusy(ctx.state), false);
});
