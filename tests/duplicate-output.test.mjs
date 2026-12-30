import test from 'node:test';
import assert from 'node:assert/strict';
import { StreamAccumulator, removeDuplicateTranslation } from '../services/translationStreamService.js';

test('streaming incremental concatena sem repetir', () => {
  const stream = new StreamAccumulator();
  assert.equal(stream.push('Olá'), 'Olá');
  assert.equal(stream.push(' mundo'), ' mundo');
  assert.equal(stream.text, 'Olá mundo');
});

test('streaming cumulativo também é normalizado para deltas', () => {
  const stream = new StreamAccumulator();
  assert.equal(stream.push('Hello'), 'Hello');
  assert.equal(stream.push('Hello world'), ' world');
  assert.equal(stream.push('Hello world!'), '!');
  assert.equal(stream.text, 'Hello world!');
});

test('descarta uma seção Tradução contendo a mesma resposta', () => {
  const intro = 'Se você está procurando um jogo focado em batalhas contra chefes, Monster Hunter Rise é excelente. Você encontra vários monstros com padrões únicos de ataque.\n\n1. Muitos monstros diferentes\n2. Sistema de combate profundo\n3. Progressão gratificante';
  const duplicated = intro + '\n\n----\nTradução:\n\n' + intro;
  assert.equal(removeDuplicateTranslation(duplicated), intro);
  assert.equal(removeDuplicateTranslation(duplicated, { streaming: true }), intro);
  assert.equal(removeDuplicateTranslation(intro + '\n\nTradução:\n'), intro);
});

test('traduções solicitadas e seções distintas são preservadas', () => {
  const original = 'The best way to get started is to practice consistently with small projects.\n\nTranslation:\nComece praticando com pequenos projetos.';
  assert.equal(removeDuplicateTranslation(original, { allowTranslation: true }), original);
  assert.equal(removeDuplicateTranslation(original), original);
});

test('texto sem duplicação é preservado integralmente', () => {
  const text = 'Uma tradução é uma adaptação de texto para outro idioma. Ainda assim, uma resposta normal não deve ser truncada.';
  assert.equal(removeDuplicateTranslation(text), text);
});
