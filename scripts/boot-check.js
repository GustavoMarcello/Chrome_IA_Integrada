// Monitor de inicialização, carregado antes do módulo principal.
// Falhas de importação não são capturadas pelo catch interno do main().
(() => {
  const version = 'chat-ui-20261229-4';
  const show = (message) => {
    const status = document.getElementById('model-status');
    const notice = document.getElementById('notice');
    if (status) status.textContent = 'Falha de inicialização';
    if (notice) {
      notice.textContent = message;
      notice.hidden = false;
    }
  };
  window.addEventListener('error', (event) => {
    if (document.documentElement.dataset.chatAppInitialized === 'true') return;
    const message = event.message || 'Erro ao carregar arquivo JavaScript.';
    show('Erro ao iniciar: ' + message + '. Abra o Console (F12) para detalhes.');
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (document.documentElement.dataset.chatAppInitialized === 'true') return;
    show('Erro durante inicialização: ' + (event.reason?.message || String(event.reason)));
  });
  window.setTimeout(() => {
    if (document.documentElement.dataset.chatAppVersion !== version) {
      show('O módulo novo não foi carregado. Recarregue com Ctrl + Shift + R e confira a aba Network.');
    } else if (document.documentElement.dataset.chatAppInitialized !== 'true') {
      const status = document.getElementById('model-status');
      if (status && status.textContent === 'Iniciando…') {
        show('A inicialização não terminou. Confira erros no Console (F12).');
      }
    }
  }, 7000);
})();
