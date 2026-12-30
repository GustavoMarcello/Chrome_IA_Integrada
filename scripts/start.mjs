import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const host = '127.0.0.1';
const port = Number.parseInt(process.env.PORT || '8080', 10);
const url = 'http://localhost:' + port;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function safePath(requestUrl) {
  const pathname = decodeURIComponent(new URL(requestUrl, url).pathname);
  const file = resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
  if (file !== root && !file.startsWith(root + sep)) return null;
  return file;
}

const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405).end('Método não permitido');
      return;
    }
    const file = safePath(request.url || '/');
    if (!file || file.includes(sep + 'node_modules' + sep) || file.includes(sep + '.git' + sep)) {
      response.writeHead(403).end('Acesso negado');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end('Não encontrado');
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end(
      error.code === 'ENOENT' ? 'Arquivo não encontrado' : 'Erro interno'
    );
  }
});

server.on('error', (error) => {
  console.error('Não foi possível iniciar o servidor: ' + error.message);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log('');
  console.log('  ✦ Chrome IA Integrada');
  console.log('  ➜  Local: ' + url);
  console.log('  ➜  Ctrl + C para encerrar');
  console.log('');

  if (process.env.NO_BROWSER === '1') return;
  const command = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '""', url] : [url];
  try {
    const browser = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', () => {
      console.log('  Abra manualmente: ' + url);
    });
    browser.unref();
  } catch {
    console.log('  Abra manualmente: ' + url);
  }
});
