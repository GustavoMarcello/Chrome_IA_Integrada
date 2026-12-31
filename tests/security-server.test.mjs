import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createStaticServer, parseLocalAsset, isPublicAsset, isAllowedHost } from '../scripts/staticServer.mjs';

test('somente arquivos públicos explícitos são permitidos', () => {
  for (const path of ['/', '/index.js', '/style.css', '/services/aiService.js', '/providers/chrome/ChromePromptProvider.js', '/scripts/boot-check.js', '/workers/webllmWorker.js', '/vendor/webllm/index.js', '/sw.js', '/assets/offline-assets.json']) {
    assert.equal(isPublicAsset(path), true, path);
  }
  for (const path of ['/README.md', '/package.json', '/package-lock.json', '/manifest.json',
    '/.git/config', '/.env', '/tests/model.test.mjs', '/scripts/start.mjs',
    '/node_modules/pkg/index.js', '/vendor/private.js', '/assets/private.json', '/services/../../../secret', '/favicon.svg']) {
    assert.equal(isPublicAsset(path), false, path);
  }
});

test('rejeita traversal, escapes e caracteres ambíguos', () => {
  for (const url of ['/services/%2e%2e/package.json', '/services/../package.json',
    '/services/%5csecret.js', '/services/%252e%252e/private.js', '/%00',
    '/services/not-js.html', '/services/%2f/private.js']) {
    assert.equal(parseLocalAsset(url), null, url);
  }
});

test('restringe Host para evitar DNS rebinding', () => {
  assert.equal(isAllowedHost('localhost:8080', 8080), true);
  assert.equal(isAllowedHost('127.0.0.1:8080', 8080), true);
  assert.equal(isAllowedHost('evil.example:8080', 8080), false);
});

async function send(port, path, host = 'localhost:' + port) {
  return new Promise((resolve, reject) => {
    const req = request({hostname:'127.0.0.1', port, path, headers: {Host:host}}, res => {
      const body = [];
      res.on('data', chunk => body.push(chunk));
      res.on('end', () => resolve({status: res.statusCode, headers:res.headers, body:Buffer.concat(body).toString()}));
    });
    req.on('error',reject);
    req.end();
  });
}

test('HTTP não expõe dependências ou configurações', async () => {
  const root = await mkdtemp(join(tmpdir(), 'chrome-ia-server-'));
  const port = 43721;
  const server = createStaticServer({ root, port });

  try {
    await mkdir(join(root, 'services'));
    await writeFile(join(root, 'index.html'), '<main>OK</main>');
    await writeFile(join(root, 'services', 'public.js'), 'export const ok=true');
    await writeFile(join(root, 'package.json'), '{"secret":true}');

    await new Promise((resolve, reject) =>
      server.listen(port, '127.0.0.1', resolve).once('error', reject)
    );

    const ok = await send(port, '/');
    assert.equal(ok.status, 200);
    assert.match(ok.body, /OK/);
    assert.match(ok.headers['content-security-policy'], /default-src 'none'/);
    assert.match(ok.headers['content-security-policy'], /script-src 'self' 'wasm-unsafe-eval'/);
    assert.doesNotMatch(ok.headers['content-security-policy'], /(?:^| )'unsafe-eval'/);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(ok.headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(ok.headers['cross-origin-resource-policy'], 'same-origin');
    assert.match(ok.headers['permissions-policy'], /camera=\(\), microphone=\(\)/);
    assert.doesNotMatch(ok.headers['content-security-policy'], /'unsafe-inline'/);
    assert.equal((await send(port, '/package.json')).status, 404);
    assert.equal((await send(port, '/index.html', 'attacker.example:43721')).status, 403);
    assert.equal((await send(port, '/services/public.js')).status, 200);
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test('HTTP serve arquivos sob uma raiz simbólica sem enfraquecer o isolamento', async (t) => {
  const backing = await mkdtemp(join(tmpdir(), 'chrome-ia-physical-'));
  const aliasParent = await mkdtemp(join(tmpdir(), 'chrome-ia-alias-'));
  const alias = join(aliasParent, 'public-root');
  const port = 43723;
  let server;

  try {
    await writeFile(join(backing, 'index.html'), '<main>Raiz válida</main>');
    await writeFile(join(backing, 'package.json'), '{"private":true}');

    try {
      // junctions on Windows normally work without Developer Mode or admin rights.
      await symlink(backing, alias, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error.code)) {
        t.skip('O ambiente não permite criar links simbólicos para diretórios.');
        return;
      }
      throw error;
    }

    server = createStaticServer({ root: alias, port });
    await new Promise((resolve, reject) =>
      server.listen(port, '127.0.0.1', resolve).once('error', reject)
    );

    const ok = await send(port, '/');
    assert.equal(ok.status, 200, 'uma raiz canônica equivalente deve ser aceita');
    assert.match(ok.body, /Raiz válida/);
    assert.equal((await send(port, '/package.json')).status, 404);
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await rm(aliasParent, { recursive: true, force: true });
    await rm(backing, { recursive: true, force: true });
  }
});

test('HTTP bloqueia symlinks para arquivos fora da raiz', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'chrome-ia-server-'));
  const outside = await mkdtemp(join(tmpdir(), 'chrome-ia-outside-'));
  const port = 43722;
  const server = createStaticServer({ root, port });

  try {
    await mkdir(join(root, 'services'));
    await writeFile(join(outside, 'private.js'), 'PRIVATE');

    try {
      await symlink(
        join(outside, 'private.js'),
        join(root, 'services', 'leak.js'),
        'file'
      );
    } catch (error) {
      // Windows sem Developer Mode ou permissão de symlink costuma lançar EPERM.
      // Só este cenário é ignorado; os demais testes HTTP continuam obrigatórios.
      if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error.code)) {
        t.skip('O sistema não permite criar symlinks sem privilégios especiais.');
        return;
      }
      throw error;
    }

    await new Promise((resolve, reject) =>
      server.listen(port, '127.0.0.1', resolve).once('error', reject)
    );
    assert.equal((await send(port, '/services/leak.js')).status, 403);
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
