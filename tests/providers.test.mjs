import test from 'node:test';
import assert from 'node:assert/strict';
import { AIProvider } from '../providers/AIProvider.js';
import { ChromePromptProvider } from '../providers/ChromePromptProvider.js';
import { createProvider,registerProvider,listProviders } from '../providers/providerRegistry.js';

test('padrão é ChromePromptProvider com idiomas declarados',()=>{
  const p=createProvider();
  assert.ok(p instanceof AIProvider);
  assert.equal(p.id,'chrome-prompt');
  assert.equal(p.supportsLanguage('pt'),false);
  assert.ok(p.supportsLanguage('en'));
  assert.ok(listProviders().includes('chrome-prompt'));
});

test('registro permite provedores futuros, sem duplicar IDs',()=>{
  class Mock extends AIProvider {
    constructor(){super({id:'mock-webgpu',label:'Mock',languages:['pt']});}
    async availability(){return 'available';}
    async createSession(){return {};}
    async *stream(){yield 'Olá';}
  }
  registerProvider('mock-webgpu',()=>new Mock());
  assert.ok(createProvider('mock-webgpu').supportsLanguage('pt'));
  assert.throws(()=>registerProvider('mock-webgpu',()=>new Mock()),/registrado/);
});

test('adaptador consulta LanguageModel apenas durante uso',async()=>{
  const p=new ChromePromptProvider();
  const old=globalThis.LanguageModel;
  globalThis.LanguageModel={
    availability:async()=> 'available',
    create:async()=>({promptStreaming:async function*(){yield 'ok';},destroy(){}})
  };
  try{
    assert.equal(await p.availability({}),'available');
    const session=await p.createSession({});
    const chunks=[];
    for await(const chunk of p.stream(session,[],{}))chunks.push(chunk);
    assert.deepEqual(chunks,['ok']);
  }finally{
    if(old===undefined)delete globalThis.LanguageModel;
    else globalThis.LanguageModel=old;
  }
});
