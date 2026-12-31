import test from 'node:test';
import assert from 'node:assert/strict';
import { createSerialTaskQueue } from '../services/serialTaskQueue.js';

test('tarefas WebGPU são serializadas por ordem de chegada', async () => {
  const enqueue = createSerialTaskQueue();
  const events = [];
  let release;
  const first = enqueue(async () => {
    events.push('começou primeira');
    await new Promise((resolve) => { release = resolve; });
    events.push('terminou primeira');
  });
  const second = enqueue(async () => { events.push('segunda'); });
  await Promise.resolve();
  assert.deepEqual(events, ['começou primeira']);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['começou primeira', 'terminou primeira', 'segunda']);
});

test('falha não bloqueia fila', async () => {
  const enqueue = createSerialTaskQueue();
  const bad = enqueue(() => Promise.reject(new Error('falhou')));
  const good = enqueue(() => 42);
  await assert.rejects(bad, /falhou/);
  assert.equal(await good, 42);
});
