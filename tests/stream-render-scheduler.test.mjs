import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrottledUpdater } from '../services/streamRenderScheduler.js';

test('agrega bursts de tokens e apresenta apenas o snapshot mais recente', () => {
  let time = 0;
  let nextId = 0;
  const scheduled = new Map();
  const paints = [];
  const update = createThrottledUpdater((text) => paints.push(text), {
    intervalMs: 100,
    clock: () => time,
    schedule: (callback, delay) => {
      const id = ++nextId;
      scheduled.set(id, { callback, delay });
      return id;
    },
    unschedule: (id) => scheduled.delete(id)
  });
  update.enqueue('a');
  update.enqueue('ab');
  update.enqueue('abc');
  assert.equal(scheduled.size, 1);
  let task = [...scheduled.values()][0];
  assert.equal(task.delay, 0);
  scheduled.clear(); task.callback();
  assert.deepEqual(paints, ['abc']);

  update.enqueue('abcd');
  update.enqueue('abcde');
  assert.equal(scheduled.size, 1);
  task = [...scheduled.values()][0];
  assert.equal(task.delay, 100);
  time = 100;
  scheduled.clear(); task.callback();
  assert.deepEqual(paints, ['abc', 'abcde']);

  update.enqueue('not shown');
  update.cancel();
  assert.equal(scheduled.size, 0);
  assert.deepEqual(paints, ['abc', 'abcde']);
});
