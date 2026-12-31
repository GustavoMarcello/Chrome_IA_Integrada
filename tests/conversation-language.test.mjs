import test from 'node:test';
import assert from 'node:assert/strict';
import { LanguageService } from '../services/languageService.js';
import { AIService, selectCompletedTurns } from '../services/aiService.js';

function withDetector(results) {
  const old = globalThis.LanguageDetector;
  globalThis.LanguageDetector = {
    availability: async () => 'available',
    create: async () => ({ detect: async () => results })
  };
  return () => {
    if (old === undefined) delete globalThis.LanguageDetector;
    else globalThis.LanguageDetector = old;
  };
}

test('não confunde virada de ano mano com espanhol, mesmo se detector retornar espanhol', async () => {
  const restore = withDetector([{ detectedLanguage: 'es', confidence: 0.99 }]);
  try {
    const service = new LanguageService();
    assert.equal(await service.detect('preciso encontrar uma roupa para o fim de ano'), 'pt');
    assert.equal(await service.detect('virada de ano mano', {previousLanguage:'pt'}), 'pt');
    assert.equal(await service.detect('sou homem', {previousLanguage:'es'}), 'pt');
  } finally { restore(); }
});

test('resposta curta ambígua mantém idioma anterior', async () => {
  const restore = withDetector([{ detectedLanguage: 'es', confidence: 0.99 }]);
  try {
    const service = new LanguageService();
    assert.equal(await service.detect('azul', {previousLanguage:'pt'}), 'pt');
  } finally { restore(); }
});

test('mudança explícita de idioma prevalece sobre idioma anterior', async () => {
  const restore = withDetector([{ detectedLanguage: 'pt', confidence: 0.8 }]);
  try {
    const service = new LanguageService();
    assert.equal(await service.detect('hola quiero ropa', {previousLanguage:'pt'}), 'es');
    assert.equal(await service.detect('how can I become a better AI engineer?', {previousLanguage:'pt'}), 'en');
  } finally { restore(); }
});

test('ignora turnos incompletos ou que falharam ao montar contexto', () => {
  const turns = [
    { id:'u1', role:'user', text:'preciso de uma roupa' },
    { id:'a1', role:'assistant', text:'Qual é o evento?' },
    { id:'u2', role:'user', text:'sou homem' },
    { id:'a2', role:'assistant', text:'Erro: UnknownError', error:true },
    { id:'u3', role:'user', text:'é para festa' }
  ];
  assert.deepEqual(selectCompletedTurns(turns).map(m=>m.id),['u1','a1']);
});

function mockChrome(failAfterText = false) {
  const old = globalThis.LanguageModel;
  let creates = 0, prompts = 0;
  globalThis.LanguageModel = {
    availability: async () => 'available',
    create: async () => {
      creates++;
      return {
        promptStreaming: async function* () {
          prompts++;
          if (prompts === 1) {
            if (failAfterText) yield 'Partial';
            const error = new Error('Other generic failures occurred.');
            error.name = 'UnknownError';
            throw error;
          }
          yield 'Answer';
        },
        destroy() {}
      };
    }
  };
  return {
    get creates() { return creates; },
    get prompts() { return prompts; },
    restore() {
      if (old === undefined) delete globalThis.LanguageModel;
      else globalThis.LanguageModel = old;
    }
  };
}
const fakeLanguages = {
  detect: async () => 'en',
  modelLanguage: (lang) => lang,
  label: (lang) => lang,
  translate: async (text) => text,
  translateHistoricalMessage: async (message) => message.text
};
function request(tokens) {
  return {
    conversationId:'chat1',assistantMessageId:'a1',
    conversationLanguage:'pt',
    userMessage:{role:'user',text:'Hello',images:[]},
    priorMessages:[],
    settings:{temperature:0.7,answerLength:'short'},
    signal:new AbortController().signal,
    onToken: (text) => tokens.push(text),
    onStatus:()=>{},
    modelPreparation:Promise.resolve()
  };
}

test('UnknownError antes do primeiro token gera uma única tentativa de recuperação', async () => {
  const mock = mockChrome();
  try {
    const tokens = [];
    const ai = new AIService(fakeLanguages);
    const result = await ai.generate(request(tokens));
    assert.equal(result.text,'Answer');
    assert.equal(mock.creates,2);
    assert.equal(mock.prompts,2);
    assert.deepEqual(tokens,['Answer']);
    ai.releaseSession();
  } finally { mock.restore(); }
});

test('não reinicia geração após já ter mostrado texto ao usuário', async () => {
  const mock = mockChrome(true);
  try {
    const tokens = [];
    const ai = new AIService(fakeLanguages);
    await assert.rejects(ai.generate(request(tokens)),/Other generic failures/);
    assert.equal(mock.creates,1);
    assert.deepEqual(tokens,['Partial']);
  } finally { mock.restore(); }
});


test('histórico com tradução antiga indisponível não bloqueia conversa atual', async () => {
  const mock = mockChrome();
  try {
    // Pular a falha genérica forçada no primeiro prompt para este teste.
    // Aqui validamos apenas que a construção do histórico elimina o par inválido.
    let createOptions;
    const originalCreate = globalThis.LanguageModel.create;
    globalThis.LanguageModel.create = async (options) => {
      createOptions = options;
      return {
        promptStreaming: async function* () { yield 'OK'; },
        destroy() {}
      };
    };
    const languages = {
      ...fakeLanguages,
      translateHistoricalMessage: async (message) => {
        if (message.modelLanguage === 'es') throw new Error('Tradução es->en indisponível');
        return message.modelText || message.text;
      }
    };
    const ai = new AIService(languages);
    const input = request([]);
    input.priorMessages = [
      { id:'u1',role:'user',text:'Clothes for New Year',modelLanguage:'en' },
      { id:'a1',role:'assistant',text:'What is the occasion?',modelLanguage:'en' },
      { id:'u2',role:'user',text:'virada de ano mano',modelLanguage:'es' },
      { id:'a2',role:'assistant',text:'Fiesta para fin de año',modelLanguage:'es' }
    ];
    const result = await ai.generate(input);
    assert.equal(result.text,'OK');
    assert.equal(createOptions.initialPrompts.length,3, 'system + one complete earlier pair');
    assert.equal(createOptions.initialPrompts[1].role,'user');
    assert.equal(createOptions.initialPrompts[2].role,'assistant');
    ai.releaseSession();
    globalThis.LanguageModel.create = originalCreate;
  } finally { mock.restore(); }
});


test('WebLLM reconhece mudança de idioma sem LanguageDetector instalado', async () => {
  const prior = globalThis.LanguageDetector;
  delete globalThis.LanguageDetector;
  try {
    const service = new LanguageService();
    assert.equal(await service.detect('What is the difference between AI and ML?', { previousLanguage: 'pt' }), 'en');
    assert.equal(await service.detect('Tell me a joke', { previousLanguage: 'pt' }), 'en');
    assert.equal(await service.detect('Hi!', { previousLanguage: 'pt' }), 'en');
    assert.equal(await service.detect('Who is Alan Turing?', { previousLanguage: 'pt' }), 'en');
    assert.equal(await service.detect('Explain quantum computing', { previousLanguage: 'pt' }), 'en');
    assert.equal(await service.detect('Qual é a capital do Brasil?', { previousLanguage: 'en' }), 'pt');
    assert.equal(await service.detect('Olá!', { previousLanguage: 'en' }), 'pt');
    assert.equal(await service.detect('Hola!', { previousLanguage: 'pt' }), 'es');
    assert.equal(await service.detect('Bonjour!', { previousLanguage: 'pt' }), 'fr');
    assert.equal(await service.detect('Hallo!', { previousLanguage: 'pt' }), 'de');
    assert.equal(await service.detect('Ciao!', { previousLanguage: 'pt' }), 'it');
    assert.equal(await service.detect('こんにちは、元気ですか？', { previousLanguage: 'pt' }), 'ja');
  } finally {
    if (prior === undefined) delete globalThis.LanguageDetector;
    else globalThis.LanguageDetector = prior;
  }
});
