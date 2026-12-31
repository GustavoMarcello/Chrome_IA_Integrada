import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkerRpcClient } from '../services/workerRpcClient.js';

function fakeWorker() {
  const sent = [];
  const worker = {
    onmessage: null, onerror: null, onmessageerror: null, terminated: false,
    postMessage(data) { sent.push(data); },
    terminate() { this.terminated = true; }
  };
  return { worker, sent };
}

test('correlaciona requisições simultâneas sem misturar respostas', async () => {
  const fake = fakeWorker();
  const rpc = new WorkerRpcClient(() => fake.worker);
  const a = rpc.request('cached', { modelId: 'a' });
  const b = rpc.request('cached', { modelId: 'b' });
  assert.equal(fake.sent.length, 2);
  fake.worker.onmessage({ data: { id: fake.sent[1].id, kind: 'result', value: 'b' } });
  fake.worker.onmessage({ data: { id: fake.sent[0].id, kind: 'result', value: 'a' } });
  assert.deepEqual(await Promise.all([a, b]), ['a', 'b']);
  assert.equal(rpc.pending.size, 0);
});

test('cancelar aborta tarefas, libera listeners e ignora respostas atrasadas', async () => {
  const fake = fakeWorker();
  const rpc = new WorkerRpcClient(() => fake.worker);
  const signal = new AbortController();
  const a = rpc.request('generate', {}, { signal: signal.signal });
  const b = rpc.request('cached');
  signal.abort();
  await assert.rejects(a, { name: 'AbortError' });
  await assert.rejects(b, { name: 'AbortError' });
  assert.equal(fake.worker.terminated, true);
  assert.equal(rpc.pending.size, 0);
  fake.worker.onmessage({ data: { id: fake.sent[0].id, kind: 'result', value: 'tarde' } });
  assert.equal(rpc.pending.size, 0);
});

test('erro de postMessage não vaza promise pendente nem derruba worker', async () => {
  const bad = fakeWorker();
  bad.worker.postMessage = () => { throw new DOMException('Not cloneable', 'DataCloneError'); };
  const rpc = new WorkerRpcClient(() => bad.worker);
  await assert.rejects(rpc.request('generate', { bad: () => {} }), { name: 'DataCloneError' });
  assert.equal(rpc.pending.size, 0);
});

test('erro no worker rejeita todas as tarefas e permite recriar worker', async () => {
  const first = fakeWorker(), second = fakeWorker();
  let calls = 0;
  const rpc = new WorkerRpcClient(() => ++calls === 1 ? first.worker : second.worker);
  const a = rpc.request('load');
  first.worker.onerror();
  await assert.rejects(a, /Web Worker/);
  assert.equal(first.worker.terminated, true);
  const b = rpc.request('cached');
  second.worker.onmessage({ data: { id: second.sent[0].id, kind: 'result', value: true } });
  assert.equal(await b, true);
});

test('callback de streaming com erro interrompe worker em vez de travar a UI', async () => {
  const fake = fakeWorker();
  const rpc = new WorkerRpcClient(() => fake.worker);
  const a = rpc.request('generate', {}, { onToken: () => { throw new Error('UI falhou'); } });
  fake.worker.onmessage({ data: { id: fake.sent[0].id, kind: 'token', value: 'texto' } });
  await assert.rejects(a, /UI falhou/);
  assert.equal(fake.worker.terminated, true);
});


test('campos opcionais não podem sobrescrever id ou tipo da operação', async () => {
  const fake = fakeWorker();
  const rpc = new WorkerRpcClient(() => fake.worker);
  const work = rpc.request('cached', { id: -123, type: 'remove', modelId: 'safe' });
  assert.equal(fake.sent[0].type, 'cached');
  assert.ok(fake.sent[0].id > 0);
  fake.worker.onmessage({ data: { id: fake.sent[0].id, kind: 'result', value: true } });
  assert.equal(await work, true);
});
