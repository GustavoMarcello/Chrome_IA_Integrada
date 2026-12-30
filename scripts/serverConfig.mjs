/**
 * Configuração de porta do servidor HTTP local.
 *
 * Não selecionamos outra porta automaticamente: o IndexedDB pertence à origem,
 * e mudar a porta pode fazer o histórico parecer vazio.
 */
export const DEFAULT_PORT = 8080;

export function resolvePort(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_PORT;
  const normalized = String(value).trim();
  if (!/^\d{1,5}$/.test(normalized)) {
    throw new RangeError('PORT deve ser um número inteiro entre 1 e 65535.');
  }
  const port = Number(normalized);
  if (port < 1 || port > 65535) {
    throw new RangeError('PORT deve ser um número inteiro entre 1 e 65535.');
  }
  return port;
}

export function formatListenError(error, port) {
  if (error?.code === 'EADDRINUSE') {
    return [
      'A porta ' + port + ' já está em uso por outro processo.',
      'Feche a execução anterior (Ctrl + C) ou escolha outra porta:',
      '  PowerShell: $env:PORT=8081; npm start',
      '  Git Bash:   PORT=8081 npm start',
      'Atenção: outra porta utiliza um histórico IndexedDB separado no navegador.'
    ].join('\n');
  }
  if (error?.code === 'EACCES') {
    return 'Sem permissão para usar a porta ' + port + '. Escolha outra porta (ex.: PORT=8081).';
  }
  return 'Não foi possível iniciar o servidor local: ' + (error?.message || 'erro desconhecido');
}
