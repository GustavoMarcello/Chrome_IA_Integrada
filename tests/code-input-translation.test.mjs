import test from 'node:test';
import assert from 'node:assert/strict';
import { translateTextPreservingCode } from '../services/translateTextPreservingCode.js';

test('traduz pergunta e deixa Python intacto',async()=>{
  const input='Explique:\n\x60\x60\x60python\ndef hello(nome):\n    return nome\n\x60\x60\x60\nObrigado';
  const seen=[];
  const result=await translateTextPreservingCode(input,async text=>{
    seen.push(text);
    return text==='Explique:'?'Explain:':'Thanks';
  },{aborted:false});
  assert.ok(result.includes('Explain:\n\x60\x60\x60python\n'));
  assert.ok(result.includes('def hello(nome):\n    return nome'));
  assert.ok(result.endsWith('Thanks'));
  assert.ok(!seen.some(text=>text.includes('def hello')));
});

test('se não tem código, traduz original integral sem perder marcação',async()=>{
  let calls=0;
  const src='Olá, **mundo**!';
  const result=await translateTextPreservingCode(src,async text=>{
    calls++;
    assert.equal(text,src);
    return 'Hello, **world**!';
  });
  assert.equal(result,'Hello, **world**!');
  assert.equal(calls,1);
});

test('código em linha com sintaxe forte é protegido mesmo sem fences',async()=>{
  const src='Faça isto:\nconst answer = 42;\n\nDepois teste.';
  const parts=[];
  const result=await translateTextPreservingCode(src,async text=>{
    parts.push(text);
    return text.includes('Faça')?'Do this:':'Then test.';
  });
  assert.ok(result.includes('\x60\x60\x60javascript\nconst answer = 42;\n'));
  assert.ok(!parts.some(x=>x.includes('const answer')));
});

test('abort cancela tradução ainda durante montagem de blocos',async()=>{
  const signal={aborted:false};
  await assert.rejects(
    translateTextPreservingCode('Texto:\n\x60\x60\x60python\nprint("ok")\n\x60\x60\x60',async()=>{
      signal.aborted=true;
      return 'Text:';
    },signal),
    /Cancelado/
  );
});
