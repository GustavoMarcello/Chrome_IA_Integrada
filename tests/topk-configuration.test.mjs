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
    answerLength:'short'
  });
  assert.doesNotMatch(html, /id="temperature"/i);
  assert.doesNotMatch(app, /dom\.temperature\b/);
});

test('extensão usa defaultTopK e temperatura automática, sem overrides antigos',()=>{
  const provider=new ChromePromptProvider();
  const params={defaultTopK:3,maxTopK:128,maxTemperature:2,defaultTemperature:1};
  assert.deepEqual(provider.samplingOptions({temperature:2,answerLength:'short'},params),{
    temperature:0.3,topK:3
  });
  assert.deepEqual(provider.samplingOptions({temperature:2,answerLength:'balanced'},params),{
    temperature:0.4,topK:3
  });
  assert.equal(provider.samplingOptions({answerLength:'short'},{
    ...params,maxTemperature:0.2
  }).temperature,0.2);
});

test('versão web usa amostragem automática conforme tamanho escolhido',()=>{
  const provider=new ChromePromptProvider();
  assert.deepEqual(provider.samplingOptions({temperature:2,answerLength:'detailed'},null),{
    samplingMode:approximateSampling(0.3)
  });
  assert.deepEqual(provider.samplingOptions({answerLength:'balanced'},null),{
    samplingMode:approximateSampling(0.4)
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
