import test from 'node:test';
import assert from 'node:assert/strict';
import { CHROME_MODEL_ID, MODEL_CATALOG, findModel, loadSelectedModel, saveSelectedModel } from '../services/modelCatalog.js';
import { ModelRouter } from '../services/modelRouter.js';

test('catálogo usa modelos precompilados e IDs únicos', () => {
  assert.equal(new Set(MODEL_CATALOG.map((model) => model.id)).size, MODEL_CATALOG.length);
  assert.ok(MODEL_CATALOG.some((model) => model.id === 'Qwen3.5-2B-q4f16_1-MLC'));
  assert.ok(MODEL_CATALOG.every((model) => model.vramGB > 0));
});

test('preferência inválida não causa seleção arbitrária', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key,value) => values.set(key,value) };
  assert.equal(loadSelectedModel(storage), CHROME_MODEL_ID);
  saveSelectedModel(MODEL_CATALOG[1].id, storage);
  assert.equal(loadSelectedModel(storage), MODEL_CATALOG[1].id);
  assert.throws(() => saveSelectedModel('https://dominio-externo.test/model',storage));
  storage.setItem('chrome-ia-selected-model', 'unknown');
  assert.equal(loadSelectedModel(storage), CHROME_MODEL_ID);
});

test('router troca provedor e preserva fallback multimodal', () => {
  const calls = [];
  const native = {
    releaseSession: () => calls.push('native-release'), checkRequirements: async () => ({ ready: true }),
    getParameterCapabilities: async () => ({ numeric: false }), supportsImages: () => true,
    prepareModel: () => Promise.resolve(), generate: async () => ({}), abort() {}
  };
  const web = {
    setModel: (id) => calls.push('web-model:' + id), abort: () => calls.push('web-abort'),
    checkRequirements: async () => ({ ready: true }), getParameterCapabilities: async () => ({ numeric: true }),
    prepareModel: () => Promise.resolve(), generate: async () => ({}),
    isCached: async () => true, downloadModel: async () => {}, removeModel: async () => {},
    releaseSession: () => {}
  };
  const storage = { getItem: () => null, setItem: () => {} };
  const router = new ModelRouter(native, web, storage);
  assert.equal(router.supportsImages(), true);
  router.selectModel(MODEL_CATALOG[1].id);
  assert.equal(router.supportsImages(), false);
  assert.equal(router.requiresLanguageTools(), false);
  router.selectModel(CHROME_MODEL_ID);
  assert.equal(router.supportsImages(), true);
  assert.ok(calls.includes('web-model:null'), 'o provedor gerencia o ciclo de vida do modelo');
});


test('router não aborta modelo WebGPU recém-baixado ao selecionar destino', () => {
  const calls = [];
  const native = { releaseSession() { calls.push('release-native'); } };
  const web = {
    loadedId: 'Qwen3.5-4B-q4f16_1-MLC',
    setModel(id) { calls.push('set:' + id); },
    abort() { calls.push('abort'); }
  };
  const storage = { getItem: () => 'Qwen3.5-2B-q4f16_1-MLC', setItem() {} };
  const router = new ModelRouter(native, web, storage);
  router.selectModel('Qwen3.5-4B-q4f16_1-MLC');
  assert.equal(router.selectedModel, web.loadedId);
  assert.ok(!calls.includes('abort'), 'não descartar os pesos que já estão na GPU');
});
