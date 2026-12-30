import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('HTML carrega CSS e JS com a mesma versão para evitar cache anterior', async () => {
  const html = await readFile('index.html', 'utf8');
  const stylesheet = html.match(/href="\.\/style\.css\?v=([^"]+)"/);
  const module = html.match(/src="\.\/index\.js\?v=([^"]+)"/);
  const monitor = html.match(/src="\.\/scripts\/boot-check\.js\?v=([^"]+)"/);
  assert.ok(stylesheet, 'stylesheet cache-busting missing');
  assert.ok(module, 'module cache-busting missing');
  assert.ok(monitor, 'boot monitor missing');
  assert.equal(stylesheet[1], module[1]);
  assert.equal(stylesheet[1], monitor[1]);
  const js = await readFile('index.js', 'utf8');
  const ai = await readFile('services/aiService.js', 'utf8');
  assert.match(js, /services\/aiService\.js\?v=chat-ui-/);
  assert.match(ai, /languageService\.js\?v=chat-ui-/);
});
