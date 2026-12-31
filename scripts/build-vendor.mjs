import { build } from 'esbuild';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

await mkdir('vendor/webllm', { recursive: true });
await build({
  entryPoints: ['@mlc-ai/web-llm'],
  outfile: 'vendor/webllm/index.js',
  bundle: true, format: 'esm', platform: 'browser',
  target: ['es2022'], minify: true,
  legalComments: 'none'
});

const assets = ['/','/index.html','/index.js','/style.css','/scripts/boot-check.js',
  '/sw.js','/vendor/webllm/index.js','/assets/offline-assets.json'];
for (const dir of ['app','providers','services','ui','workers']) {
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && entry.name.endsWith('.js')) {
        assets.push('/' + path.replaceAll('\\', '/'));
      }
    }
  }
  await walk(dir);
}
await mkdir('assets', { recursive: true });
await writeFile('assets/offline-assets.json', JSON.stringify([...new Set(assets)].sort()), 'utf8');
console.log('WebLLM compilado localmente e recursos offline preparados.');
