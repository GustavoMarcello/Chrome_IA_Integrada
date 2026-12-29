import test from 'node:test';
import assert from 'node:assert/strict';
import { approximateSampling, selectRecentContext } from '../services/aiService.js';
import { LanguageService } from '../services/languageService.js';

test('controlador de criatividade mapeia temperature para presets', () => {
  assert.equal(approximateSampling(0), 'most-predictable');
  assert.equal(approximateSampling(1), 'balanced');
  assert.equal(approximateSampling(2), 'most-creative');
  assert.equal(approximateSampling(10), 'most-creative');
});

test('contexto conserva mensagens recentes em ordem', () => {
  const messages = [
    { role: 'user', text: 'primeira' },
    { role: 'assistant', text: 'segunda' },
    { role: 'user', text: 'terceira' }
  ];
  assert.deepEqual(selectRecentContext(messages, 200, 2).map(m => m.text), ['segunda', 'terceira']);
  assert.deepEqual(selectRecentContext([], 200), []);
});

test('idioma português precisa de tradução, inglês e espanhol podem ser diretos', () => {
  const languages = new LanguageService();
  assert.equal(languages.modelLanguage('pt'), 'en');
  assert.equal(languages.modelLanguage('es'), 'es');
  assert.equal(languages.modelLanguage('en'), 'en');
});
