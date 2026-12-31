import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PORT, resolvePort, formatListenError } from '../scripts/serverConfig.mjs';

test('porta permanece 8080 sem configuração explícita para preservar a origem', () => {
  assert.equal(DEFAULT_PORT,8080);
  assert.equal(resolvePort(undefined),8080);
  assert.equal(resolvePort(''),8080);
  assert.equal(resolvePort('8080'),8080);
});

test('aceita porta alternativa solicitada pelo usuário',()=>{
  assert.equal(resolvePort('8081'),8081);
  assert.equal(resolvePort(' 5173 '),5173);
  assert.equal(resolvePort('65535'),65535);
});

test('rejeita valores de PORT inválidos, sem abrir porta aleatória',()=>{
  for(const value of ['0','65536','-1','9000x','8080.5','abc',' ']) {
    assert.throws(()=>resolvePort(value),/PORT deve ser/);
  }
});

test('erro de porta ocupada informa resolução e risco para IndexedDB',()=>{
  const message=formatListenError({code:'EADDRINUSE'},8080);
  assert.match(message,/8080 já está em uso/);
  assert.match(message,/PowerShell/);
  assert.match(message,/Git Bash/);
  assert.match(message,/IndexedDB separado/);
});

test('erro inesperado não simula conflito de porta',()=>{
  assert.match(formatListenError({code:'EIO',message:'disk'},8080),/disk/);
});
