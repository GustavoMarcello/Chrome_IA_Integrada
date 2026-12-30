// Diagnóstico leve de falhas de inicialização. Não manipula o estado da IA.
(() => {
  const show = (message) => {
    const status = document.getElementById('model-status');
    const notice = document.getElementById('notice');
    if (status) status.textContent = 'Falha ao iniciar';
    if (notice) {
      notice.textContent = message;
      notice.hidden = false;
    }
  };
  const notReady = () => document.documentElement.dataset.chatAppInitialized !== 'true';
  window.addEventListener('error', event => {
    if (notReady()) show('Erro ao iniciar: ' + (event.message || 'Falha ao carregar módulo.') + ' (F12 para detalhes)');
  });
  window.addEventListener('unhandledrejection', event => {
    if (notReady()) show('Falha na inicialização: ' + (event.reason?.message || 'Erro inesperado.'));
  });
  window.setTimeout(() => {
    if (notReady()) show('A inicialização não terminou. Abra o Console (F12) para identificar o problema.');
  }, 12000);
})();
