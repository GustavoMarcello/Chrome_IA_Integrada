import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, relative, extname, sep } from 'node:path';

const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
});

const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.xethub.hf.co https://raw.githubusercontent.com https://*.githubusercontent.com",
    "worker-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
});

// Nunca servir manifests, arquivos .env, testes, scripts Node, Git ou dependências.
export function isPublicAsset(pathname) {
  if (pathname === '/') return true;
  if (['/index.html', '/index.js', '/style.css', '/sw.js',
    '/vendor/webllm/index.js', '/assets/offline-assets.json'].includes(pathname)) return true;
  return /^\/(?:services|providers|app|ui|workers)\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.js$/.test(pathname) ||
    /^\/scripts\/boot-check\.js$/.test(pathname) ||
    /^\/assets\/[a-zA-Z0-9_-]+\.(?:png|webp|svg|ico)$/.test(pathname);
}

export function parseLocalAsset(requestUrl) {
  let path;
  try {
    path = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (path.includes('\0') || path.includes('\\') || path.includes('%') ||
      path.split('/').includes('..') || !isPublicAsset(path)) return null;
  return path === '/' ? '/index.html' : path;
}

export function isAllowedHost(host, port) {
  return host === 'localhost:' + port || host === '127.0.0.1:' + port ||
    // O host sempre contém porta, inclusive em testes com porta aleatória.
    host === '[::1]:' + port;
}

function respond(res, status, message, extra = {}) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    ...extra
  });
  res.end(message);
}

export function createStaticServer({ root = process.cwd(), port = 8080 } = {}) {
  const rootPath = resolve(root);
  return createServer(async (request, res) => {
    const method = request.method || 'GET';
    if (!['GET', 'HEAD'].includes(method)) return respond(res, 405, 'Método não permitido', { Allow: 'GET, HEAD' });
    if (!isAllowedHost(request.headers.host || '', port)) return respond(res, 403, 'Host não permitido');
    const asset = parseLocalAsset(request.url || '/');
    if (!asset) return respond(res, 404, 'Arquivo não encontrado');

    try {
      const resolved = resolve(rootPath, '.' + asset);
      // Canonicalize both paths: Windows can map the TEMP directory through a
      // junction or an alias whose real path differs from the configured root.
      // Comparing only the asset's real path against a non-canonical root
      // falsely rejects legitimate files (403 instead of 200).
      const [realRoot, actual] = await Promise.all([realpath(rootPath), realpath(resolved)]);
      const rel = relative(realRoot, actual);
      if (rel.startsWith('..' + sep) || rel === '..' || rel.startsWith(sep)) {
        return respond(res, 403, 'Acesso negado');
      }
      const details = await stat(actual);
      if (!details.isFile()) return respond(res, 404, 'Arquivo não encontrado');
      const body = await readFile(actual);
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': TYPES[extname(actual)] || 'application/octet-stream',
        'Content-Length': body.byteLength
      });
      res.end(method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
        return respond(res, 404, 'Arquivo não encontrado');
      }
      // Não revelar caminhos absolutos ou stack traces HTTP.
      console.error('Falha ao servir recurso estático:', error.code || error.name);
      return respond(res, 500, 'Falha interna');
    }
  });
}
