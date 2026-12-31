import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_CATALOG } from '../services/modelCatalog.js';
import { generationPresetForModel, automaticTemperatureForModel, ANSWER_LENGTHS } from '../services/samplingProfiles.js';
import { generationOptionsForModel } from '../services/modelOutput.js';
import { normalizeSettings } from '../app/state.js';

const expected = {
  'Qwen3.5-0.8B-q4f16_1-MLC': [0.25, 0.35, 0.3],
  'Qwen3.5-2B-q4f16_1-MLC': [0.35, 0.45, 0.35],
  'Qwen3.5-4B-q4f16_1-MLC': [0.45, 0.5, 0.4],
  'gemma-4-E2B-it-q4f16_1-MLC': [0.4, 0.5, 0.4],
  'Qwen3.5-2B-q4f32_1-MLC': [0.35, 0.45, 0.35]
};

test('cada modelo cadastrado recebe três temperaturas estáveis e seguras', () => {
  assert.deepEqual(MODEL_CATALOG.map((model) => model.id), Object.keys(expected));
  for (const model of MODEL_CATALOG) {
    const numbers = ANSWER_LENGTHS.map((size) => generationPresetForModel(model.id, size));
    assert.deepEqual(numbers.map((profile) => profile.temperature), expected[model.id]);
    assert.ok(numbers.every((profile) =>
      profile.temperature > 0 && profile.temperature <= 0.5 &&
      profile.top_p <= 0.9 &&
      profile.repetition_penalty >= 1.06 && profile.repetition_penalty <= 1.12
    ));
    assert.ok(numbers[0].max_tokens < numbers[1].max_tokens);
    assert.ok(numbers[1].max_tokens < numbers[2].max_tokens);
    assert.ok(numbers[2].temperature <= numbers[1].temperature);
  }
});

test('temperatura 2 salva anteriormente jamais chega à inferência', () => {
  const settings = normalizeSettings({ temperature: 2, answerLength: 'detailed' });
  assert.deepEqual(settings, { answerLength: 'detailed' });
  for (const model of MODEL_CATALOG) {
    assert.deepEqual(
      generationOptionsForModel(model.id, { ...settings, temperature: 2 }),
      generationOptionsForModel(model.id, settings)
    );
  }
  assert.equal(automaticTemperatureForModel('chrome-prompt', 'detailed'), 0.3);
});

test('tamanhos inválidos são tratados como curtos, perfis desconhecidos falham', () => {
  const name = MODEL_CATALOG[0].id;
  assert.deepEqual(generationPresetForModel(name, 'untrusted'),
    generationPresetForModel(name, 'short'));
  assert.throws(() => generationPresetForModel('any-other-model', 'short'), /perfil/);
});
