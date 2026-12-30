import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('recursos carregam sem versões manuais ou bibliotecas remotas',async()=>{
  const html=await readFile('index.html','utf8');
  const js=await readFile('index.js','utf8');
  assert.match(html,/href="\.\/style\.css"/);
  assert.match(html,/src="\.\/index\.js"/);
  assert.match(html,/src="\.\/scripts\/boot-check\.js"/);
  assert.doesNotMatch(html,/\?v=chat-ui/);
  assert.doesNotMatch(js,/\?v=chat-ui/);
  assert.doesNotMatch(html,/<script[^>]+https?:\/\//);
});
