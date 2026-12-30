import { spawn } from 'node:child_process';
import { createStaticServer } from './staticServer.mjs';

const port = Number(process.env.PORT || 8080);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
  console.error('PORT deve ser um número entre 1 e 65535.');
  process.exit(1);
}

const url = 'http://localhost:' + port;
const server = createStaticServer({ root: process.cwd(), port });

server.on('error', (error) => {
  console.error('Não foi possível iniciar: ' + error.message);
  process.exitCode = 1;
});

server.listen(port, '127.0.0.1', () => {
  console.log('\n  ✦ Chrome IA Integrada');
  console.log('  ➜  Local: ' + url);
  console.log('  ➜  Ctrl + C para encerrar\n');
  if (process.env.NO_BROWSER === '1') return;

  const command = process.platform === 'win32' ? 'cmd'
    : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/d', '/c', 'start', '""', url] : [url];
  const child = spawn(command, args, {
    detached: true, stdio: 'ignore', windowsHide: true
  });
  child.once('error', () => console.log('  Abra manualmente: ' + url));
  child.unref();
});
