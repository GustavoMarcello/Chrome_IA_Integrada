import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

async function sourceFiles(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await sourceFiles(path));
    else if (entry.isFile() && path.endsWith('.js')) result.push(path);
  }
  return result;
}

test('a aplicação nunca usa eval, Function nem HTML arbitrário para mostrar a IA', async () => {
  const paths = ['index.js'];
  for (const dir of ['app', 'services', 'providers', 'ui', 'workers']) {
    paths.push(...await sourceFiles(dir));
  }
  for (const path of paths) {
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /\b(?:eval|Function)\s*\(/,
      'execução dinâmica é proibida: ' + path);
    assert.doesNotMatch(source, /\.innerHTML\s*=|document\.write\s*\(/,
      'construção de HTML insegura é proibida: ' + path);
    assert.doesNotMatch(source, /(?:importScripts\s*\(\s*|import\s*\(\s*)['"]https?:/i,
      'código remoto não autorizado: ' + path);
  }
});

test('HTML executa apenas JavaScript local, sem event handlers inline', async () => {
  const html = await readFile('index.html', 'utf8');
  assert.doesNotMatch(html, /<script\b[^>]+src\s*=\s*['"]https?:/i);
  assert.doesNotMatch(html, /\s(?:onload|onerror|onclick|onmouseover)\s*=/i);
  assert.doesNotMatch(html, /<script\b(?![^>]+src=)[^>]*>/i);
});
