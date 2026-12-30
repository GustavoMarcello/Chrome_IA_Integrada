import test from 'node:test';
import assert from 'node:assert/strict';
import { SentenceBuffer, ProgressiveTranslation } from '../services/translationStreamService.js';

test('segmentador preserva frases cujos tokens chegam divididos', () => {
  const splitter = new SentenceBuffer();
  assert.deepEqual(splitter.push('Hello, how'), []);
  assert.deepEqual(splitter.push(' are you? This is'), ['Hello, how are you? ']);
  assert.deepEqual(splitter.push(' a test.'), ['This is a test.']);
  assert.equal(splitter.flush(), '');
});

test('segmenta texto longo sem pontuação para evitar espera indefinida', () => {
  const splitter = new SentenceBuffer({ softLimit: 25, minSoftLimit: 10 });
  const pieces = splitter.push('a very long sequence of words without punctuation');
  assert.ok(pieces.length >= 1);
  assert.equal(pieces.join('') + splitter.flush(), 'a very long sequence of words without punctuation');
});

test('traduções são exibidas em ordem, ainda que sejam assíncronas', async () => {
  const states = [];
  const translator = new ProgressiveTranslation(
    async (sentence) => {
      await Promise.resolve();
      return sentence === 'Hello.' ? 'Olá.' : 'Como vai?';
    }, (partial) => states.push(partial), { aborted: false }
  );
  translator.enqueue('Hello. ');
  translator.enqueue('How are you?');
  assert.equal(await translator.finish(), 'Olá. Como vai?');
  assert.deepEqual(states, ['Olá.', 'Olá. Como vai?']);
});

test('falha de tradução interrompe sem publicar inglês como português', async () => {
  const translator = new ProgressiveTranslation(async () => {
    throw new Error('Tradutor indisponível');
  }, () => {}, { aborted: false });
  translator.enqueue('Hello.');
  await assert.rejects(translator.finish(), /Tradutor indisponível/);
});

test('interrupção impede publicação de novos trechos', async () => {
  const signal = { aborted: false };
  let published = 0;
  const translator = new ProgressiveTranslation(async () => {
    signal.aborted = true;
    return 'Olá';
  }, () => { published++; }, signal);
  translator.enqueue('Hello');
  await assert.rejects(translator.finish(), /Cancelado/);
  assert.equal(published, 0);
});
