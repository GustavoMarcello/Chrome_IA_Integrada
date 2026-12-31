import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageService } from '../services/storageService.js';

test('fecha conexão obsoleta e abre uma nova após versionchange', async () => {
  const original = globalThis.indexedDB;
  const requests = [];
  let closes = 0;
  globalThis.indexedDB = {
    open() {
      const req = {};
      requests.push(req);
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          close() { closes++; }
        };
        req.onsuccess();
      });
      return req;
    }
  };
  try {
    const storage = new StorageService();
    const first = await storage.open();
    assert.equal(await storage.open(), first);
    assert.equal(requests.length, 1);
    first.onversionchange();
    assert.equal(closes, 1);
    const second = await storage.open();
    assert.notEqual(second, first);
    assert.equal(requests.length, 2);
  } finally {
    if (original === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = original;
  }
});

test('abertura bloqueada não deixa conexão vazada ao completar depois', async () => {
  const original = globalThis.indexedDB;
  let req, closes = 0;
  globalThis.indexedDB = {
    open() {
      req = {};
      queueMicrotask(() => req.onblocked());
      return req;
    }
  };
  try {
    const storage = new StorageService();
    await assert.rejects(storage.open(), /outras abas/);
    req.result = {
      close() { closes++; },
      objectStoreNames: { contains: () => true }
    };
    req.onsuccess();
    assert.equal(closes, 1);
    assert.equal(storage.dbPromise, null);
  } finally {
    if (original === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = original;
  }
});

test('pedido de persistência sem navigator é tratado com fallback', async () => {
  const original = globalThis.navigator;
  try {
    delete globalThis.navigator;
    assert.equal(await new StorageService().requestPersistence(), false);
  } finally {
    if (original !== undefined) globalThis.navigator = original;
  }
});
