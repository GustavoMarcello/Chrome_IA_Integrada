import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ChromePromptProvider, approximateSampling } from '../providers/ChromePromptProvider.js';
import { normalizeSettings } from '../app/state.js';

test('Top K não aparece na interface nem nas preferências gerais',async()=>{
  const [html,app]=await Promise.all([readFile('index.html','utf8'),readFile('index.js','utf8')]);
  assert.doesNotMatch(html,/\bid="topk"/i);
  assert.doesNotMatch(html,/\bTop K\b/i);
  assert.doesNotMatch(app,/\bdom\.topk\b/);
  assert.deepEqual(normalizeSettings({temperature:1.1,topK:8,answerLength:'short'}),{
    temperature:1.1,answerLength:'short'
  });
});

test('extensão usa defaultTopK fornecido pelo modelo, nunca o 8 fixo',()=>{
  const provider=new ChromePromptProvider();
  const params={defaultTopK:3,maxTopK:128,maxTemperature:2,defaultTemperature:1};
  assert.deepEqual(provider.samplingOptions({temperature:0.8},params),{
    temperature:0.8,topK:3
  });
  assert.equal(provider.samplingOptions({temperature:100},params).temperature,2);
});

test('versão web não inclui Top K e continua aceitando criatividade aproximada',()=>{
  const provider=new ChromePromptProvider();
  assert.deepEqual(provider.samplingOptions({temperature:1.0},null),{
    samplingMode:approximateSampling(1.0)
  });
});

test('parâmetros incompletos não habilitam controle numérico',async()=>{
  const previousChrome=globalThis.chrome;
  const previousModel=globalThis.LanguageModel;
  try {
    globalThis.chrome={runtime:{id:'test-extension'}};
    globalThis.LanguageModel={params:async()=>({maxTemperature:2})};
    const provider=new ChromePromptProvider();
    assert.equal(await provider.numericParameters(),null);
    globalThis.LanguageModel={params:async()=>({defaultTopK:3,maxTopK:128,maxTemperature:2})};
    assert.equal((await provider.numericParameters()).defaultTopK,3);
  }finally{
    if(previousChrome===undefined)delete globalThis.chrome;
    else globalThis.chrome=previousChrome;
    if(previousModel===undefined)delete globalThis.LanguageModel;
    else globalThis.LanguageModel=previousModel;
  }
});
