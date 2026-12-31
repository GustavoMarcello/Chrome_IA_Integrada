import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings,saveSettings } from '../app/settingsRepository.js';

test('preferências são armazenadas e recuperadas de forma normalizada',()=>{
  let raw=null;
  const mock={getItem:()=>raw,setItem:(_,value)=>raw=value};
  assert.equal(saveSettings({temperature:2.8,topK:999,answerLength:'short'},mock),true);
  assert.deepEqual(loadSettings(mock),{answerLength:'short'});
  assert.ok(!JSON.parse(raw).topK, 'topK legado não é persistido novamente');
  assert.ok(!Object.hasOwn(JSON.parse(raw), 'temperature'), 'temperatura legada não é persistida novamente');
});
test('falha ao gravar preferencias não derruba o chat',()=>{
  const mock={getItem(){throw new Error('storage disabled')},setItem(){throw new Error('quota exceeded')}};
  assert.equal(saveSettings({},mock),false);
  assert.equal(loadSettings(mock).answerLength,'short');
});


test('carregamento migra temperatura 2.0 já persistida para tamanho apenas', () => {
  let raw = JSON.stringify({ temperature: 2, topK: 8, answerLength: 'detailed' });
  const storage = {
    getItem: () => raw,
    setItem: (_, value) => { raw = value; }
  };
  assert.deepEqual(loadSettings(storage), { answerLength: 'detailed' });
  assert.deepEqual(JSON.parse(raw), { answerLength: 'detailed' });
});
