import { CHROME_MODEL_ID, MODEL_CATALOG } from '../services/modelCatalog.js';
import { isChatBusy } from './state.js';

export function createModelsPanel({
  dom, state, ai, notify, updateStatus, updateSendButton, updateSettingsUI, closeSettings
}) {
  const panel = dom['models-panel'];
  const toggle = dom['models-toggle'];
  const list = dom['models-list'];
  const progress = dom['models-progress'];
  const downloadControls = dom['model-download-controls'];
  const progressBar = dom['model-download-progress'];
  const cancelButton = dom['model-download-cancel'];
  let downloadController = null;
  let renderVersion = 0;

  cancelButton.addEventListener('click', () => {
    if (!downloadController || downloadController.signal.aborted) return;
    cancelButton.disabled = true;
    downloadController.abort();
  });

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      closeSettings();
      void refresh();
    } else {
      // Ignora respostas de cache de um painel fechado/reaberto.
      renderVersion++;
    }
  };

  async function updateSelectedStatus() {
    try {
      const status = await ai.checkRequirements();
      state.capabilities = status.ready
        ? await ai.getParameterCapabilities().catch(() => null)
        : null;
      updateSettingsUI();
      updateStatus(status.text, status.ready);
      return status;
    } catch (error) {
      state.capabilities = null;
      updateSettingsUI();
      updateStatus('Falha ao verificar o modelo local: ' + error.message, false);
      return { ready: false };
    }
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function action(label, callback, { disabled = false, className = '' } = {}) {
    const button = node('button', className, label);
    button.type = 'button';
    button.disabled = disabled;
    button.addEventListener('click', callback);
    return button;
  }

  async function perform(task) {
    if (isChatBusy(state)) return notify('Conclua a resposta atual antes de alterar o modelo.');
    state.modelLoading = true;
    updateStatus('Preparando modelo…', false);
    updateSendButton();
    refresh();
    try { await task(); }
    catch (error) {
      if (error.name === 'AbortError') {
        progress.textContent = 'Download cancelado.';
      } else {
        progress.textContent = 'Falha: ' + error.message;
        notify('Não foi possível gerenciar o modelo: ' + error.message, 0);
      }
    } finally {
      state.modelLoading = false;
      await updateSelectedStatus();
      updateSendButton();
      refresh();
    }
  }

  async function choose(id) {
    await perform(async () => {
      if (id !== CHROME_MODEL_ID && !await ai.isCached(id)) {
        throw new Error('Faça o download antes de selecionar este modelo.');
      }
      ai.selectModel(id);
      progress.textContent = 'Modelo selecionado: ' + ai.selectedLabel;
    });
  }

  async function download(model) {
    await perform(async () => {
      const gpu = await ai.webAI.hasWebGPU(model.id);
      if (!gpu.ready) throw new Error(gpu.message);
      const quota = await navigator.storage?.estimate?.();
      if (quota?.quota && quota.usage / quota.quota > 0.95) {
        throw new Error('Armazenamento do navegador quase cheio. Libere espaço antes de baixar.');
      }
      progress.textContent = 'Iniciando download de ' + model.name + '…';
      downloadController = new AbortController();
      downloadControls.hidden = false;
      cancelButton.disabled = false;
      progressBar.value = 0;
      try {
        await ai.downloadModel(model.id, ({ progress: value, text }) => {
          const percent = Math.min(100, Math.max(0, Math.round((Number(value) || 0) * 100)));
          progressBar.value = percent;
          progress.textContent = 'Baixando ' + model.name + ': ' + percent + '% ' + String(text || '');
          updateStatus('Baixando modelo: ' + percent + '%', false);
        }, { signal: downloadController.signal });
        ai.selectModel(model.id);
        progress.textContent = model.name + ' instalado. Você pode desconectar a internet e continuar usando este navegador.';
      } finally {
        downloadControls.hidden = true;
        downloadController = null;
      }
    });
  }

  async function remove(model) {
    if (!confirm('Excluir os arquivos locais de ' + model.name + '?')) return;
    await perform(async () => {
      await ai.removeModel(model.id);
      progress.textContent = model.name + ' removido do cache local.';
    });
  }

  async function refresh() {
    const version = ++renderVersion;
    if (panel.hidden) return;
    list.replaceChildren();

    const nativeRow = node('section', 'model-row' + (ai.selectedModel === CHROME_MODEL_ID ? ' selected' : ''));
    nativeRow.append(
      node('div', 'model-row-title', 'Gemini Nano · Chrome'),
      node('div', 'model-row-meta', 'Modelo nativo · aceita imagens · depende do Chrome')
    );
    const nativeActions = node('div', 'model-row-actions');
    nativeActions.append(action(ai.selectedModel === CHROME_MODEL_ID ? 'Em uso' : 'Usar',
      () => choose(CHROME_MODEL_ID), {
        disabled: isChatBusy(state) || ai.selectedModel === CHROME_MODEL_ID
      }));
    nativeRow.appendChild(nativeActions);
    list.appendChild(nativeRow);

    // Desenha todo o catálogo primeiro; consultas ao cache ficam concorrentes
    // sem bloquear as linhas restantes nem a interação do navegador.
    const rows = MODEL_CATALOG.map((model) => {
      const row = node('section', 'model-row' + (ai.selectedModel === model.id ? ' selected' : ''));
      const title = node('div', 'model-row-title');
      title.appendChild(node('strong', '', model.name));
      row.append(title, node('div', 'model-row-meta',
        model.description + ' · VRAM estimada: ' + model.vramGB.toLocaleString('pt-BR') + ' GB · texto'
        + (model.id.startsWith('Qwen3.5-0.8B-') ? ' · Parâmetros limitados para reduzir repetições' : '')));
      const actions = node('div', 'model-row-actions');
      const placeholder = node('span', 'model-row-meta', 'Verificando instalação…');
      actions.appendChild(placeholder);
      row.appendChild(actions);
      list.appendChild(row);
      return { model, actions, placeholder };
    });

    await Promise.all(rows.map(async ({ model, actions, placeholder }) => {
      try {
        const cached = await ai.isCached(model.id);
        if (version !== renderVersion || panel.hidden) return;
        actions.replaceChildren();
        if (cached) {
          actions.appendChild(action(ai.selectedModel === model.id ? 'Em uso' : 'Usar',
            () => choose(model.id), {
              disabled: isChatBusy(state) || ai.selectedModel === model.id,
              className: ai.selectedModel === model.id ? 'model-installed' : ''
            }));
          actions.appendChild(action('Excluir', () => remove(model), {
            disabled: isChatBusy(state), className: 'model-delete'
          }));
        } else {
          actions.appendChild(action('↓ Baixar', () => download(model), {
            disabled: isChatBusy(state)
          }));
        }
      } catch (error) {
        if (version !== renderVersion || panel.hidden) return;
        placeholder.textContent = 'Não foi possível consultar o cache: ' + error.message;
      }
    }));
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  dom['models-close'].addEventListener('click', () => setOpen(false));
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (!panel.hidden && event.key === 'Escape') { setOpen(false); toggle.focus(); }
  });
  return { refresh, setOpen };
}
