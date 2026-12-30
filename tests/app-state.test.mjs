import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppState,normalizeSettings,isChatBusy } from '../app/state.js';

test('novo estado é independente por instância',()=>{
  const first=createAppState(),second=createAppState();
  first.projects.push({id:'1'});
  assert.deepEqual(second.projects,[]);
});
test('preferências inválidas são normalizadas',()=>{
  assert.deepEqual(normalizeSettings({temperature:Infinity,topK:'invalid',answerLength:'hack'}),
    {temperature:.7,topK:8,answerLength:'short'});
  assert.deepEqual(normalizeSettings({temperature:5,topK:200,answerLength:'detailed'}),
    {temperature:2,topK:40,answerLength:'detailed'});
});

test('estado busy deriva de gravação e geração, sem incrementar contadores',()=>{
  const current=createAppState();
  assert.equal(isChatBusy(current),false);
  current.submitting=true;
  assert.equal(isChatBusy(current),true);
  current.submitting=false;
  current.generating=true;
  assert.equal(isChatBusy(current),true);
  current.generating=false;
  assert.equal(isChatBusy(current),false);
});
