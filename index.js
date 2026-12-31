import { AIService } from './services/aiService.js';
import { ModelRouter } from './services/modelRouter.js';
import { createModelsPanel } from './app/modelsPanel.js';
import { LanguageService } from './services/languageService.js';
import { StorageService } from './services/storageService.js';
import { createChatView } from './ui/chatView.js';
import { createConversationActions } from './app/conversationActions.js';
import { createChatUseCases } from './app/chatUseCases.js';
import { createAppState, isChatBusy } from './app/state.js';
import { loadSettings, saveSettings } from './app/settingsRepository.js';
import { createSettingsPanelController } from './app/settingsPanel.js';

const byId = (id) => document.getElementById(id);
const dom = Object.fromEntries([
  'sidebar', 'new-chat', 'new-project', 'project-list', 'conversation-list', 'conversation-count',
  'close-sidebar', 'open-sidebar', 'export-backup', 'current-project-label', 'model-status',
  'settings-toggle', 'settings-panel', 'models-toggle', 'models-panel', 'models-close', 'models-list', 'models-progress', 'model-download-controls', 'model-download-progress', 'model-download-cancel',
  'parameter-mode', 'answer-length', 'temperature', 'temperature-value',
  'parameter-notice', 'settings-change-hint', 'chat-stage', 'welcome-view', 'messages',
  'notice', 'chat-form', 'image-tray', 'prompt', 'send-button', 'stop-button',
  'confirm-dialog', 'confirm-title', 'confirm-description', 'project-dialog', 'project-form',
  'project-name'
].map((id) => [id, byId(id)]));

const storage = new StorageService();
const languages = new LanguageService();
const ai = new ModelRouter(new AIService(languages));
const state = createAppState();

function generateId() { return crypto.randomUUID(); }
function now() { return new Date().toISOString(); }
function currentConversation() {
  return state.conversations.find((conversation) => conversation.id === state.currentConversationId) || null;
}
function notify(message, timeout = 6500) {
  dom.notice.textContent = message;
  dom.notice.hidden = !message;
  if (timeout) {
    const expected = message;
    setTimeout(() => { if (dom.notice.textContent === expected) dom.notice.hidden = true; }, timeout);
  }
}
function updateSendButton() {
  dom['send-button'].disabled = isChatBusy(state) || !state.modelReady || !(dom.prompt.value.trim() || state.pendingImages.length);
  dom['send-button'].hidden = state.generating;
  dom['stop-button'].hidden = !state.generating;
}
function updateStatus(text, ready) {
  dom['model-status'].textContent = text;
  dom['model-status'].title = text;
  if (typeof ready === 'boolean') {
    state.modelReady = ready;
    dom.prompt.disabled = !ready;
    updateSendButton();
  }
}
function closeSidebar() { dom.sidebar.classList.remove('sidebar-open'); }



let actions;
const view = createChatView({
  dom,state,ai,notify,currentConversation,updateSendButton,closeSidebar,
  removeConversation: (conversation) => actions.removeConversation(conversation),
  removeProject: (project) => actions.removeProject(project)
});
const { renderAll, updateStreamingMessage, clearPendingImages, renderPendingImages, addImage } = view;
actions = createConversationActions({
  dom,state,storage,ai,notify,renderAll,clearPendingImages,closeSidebar
});
const { removeConversation, removeProject, createNewChat } = actions;
const { submitChat } = createChatUseCases({
  dom,state,storage,ai,languages,notify,renderAll,updateStatus,updateStreamingMessage,
  currentConversation,generateId,now,clearPendingImages,renderPendingImages,updateSendButton
});


async function exportBackup() {
  try {
    const content = await storage.exportBackup(state.conversations, state.projects);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chrome-ia-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify('Backup gerado. Guarde o arquivo em local seguro.');
  } catch (error) {
    notify('Falha ao exportar backup: ' + error.message, 0);
  }
}

function updateSettingsUI() {
  dom['answer-length'].value = state.settings.answerLength || 'short';
  dom.temperature.value = state.settings.temperature;
  dom['temperature-value'].value = state.settings.temperature;
  const numeric = Boolean(state.capabilities?.numeric);
  dom['parameter-mode'].textContent = ai.requiresLanguageTools()
    ? (numeric ? 'Extensão • Temperature numérica' : 'Chrome • criatividade aproximada')
    : 'WebGPU • Temperature numérica';
  dom['parameter-notice'].textContent = numeric
    ? 'A Temperature será aplicada à próxima resposta. Os demais parâmetros são gerenciados pelo modelo.'
    : 'A Prompt API do Chrome usa o nível de criatividade mais próximo quando disponível. As alterações valem para a próxima resposta.';
}
function initializeEvents() {
  dom['new-chat'].addEventListener('click', createNewChat);
  dom['open-sidebar'].addEventListener('click', () => dom.sidebar.classList.add('sidebar-open'));
  dom['close-sidebar'].addEventListener('click', closeSidebar);
  dom['export-backup'].addEventListener('click', exportBackup);
  const settingsPanel = createSettingsPanelController({
    panel: dom['settings-panel'],
    toggle: dom['settings-toggle'],
    changeHint: dom['settings-change-hint'],
    doc: document,
    isGenerating: () => state.generating
  });
  createModelsPanel({
    dom, state, ai, notify, updateStatus, updateSendButton, updateSettingsUI,
    closeSettings: () => settingsPanel.setOpen(false)
  });

  function changeSetting(key, value) {
    if (state.settings[key] === value) return;
    state.settings[key] = value;
    const persisted = saveSettings(state.settings);
    updateSettingsUI();
    settingsPanel.notifySettingsChanged({ persisted });
  }

  dom['answer-length'].addEventListener('change', () => {
    changeSetting('answerLength', dom['answer-length'].value);
  });
  dom.temperature.addEventListener('input', () => {
    changeSetting('temperature', Number(dom.temperature.value));
  });
  dom.prompt.addEventListener('input', updateSendButton);
  dom.prompt.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!isChatBusy(state) && state.modelReady) submitChat();
    }
  });
  dom['chat-form'].addEventListener('submit', (event) => {
    event.preventDefault();
    submitChat();
  });
  dom['stop-button'].addEventListener('click', () => {
    state.abortController?.abort();
    ai.abort();
    updateStatus('Interrompendo resposta…');
  });
  document.addEventListener('paste', (event) => {
    // Nunca interceptar colagem em inputs de configuração ou nos diálogos.
    if (event.target?.closest('dialog') || event.target?.closest('.settings-panel')) return;
    const files = [...(event.clipboardData?.items || [])]
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile()).filter(Boolean);
    if (files.length) {
      event.preventDefault();
      for (const file of files) addImage(file);
      dom.prompt.focus();
    }
  });
  document.addEventListener('dragover', (event) => {
    if ([...(event.dataTransfer?.types || [])].includes('Files')) event.preventDefault();
  });
  document.addEventListener('drop', (event) => {
    const files = [...(event.dataTransfer?.files || [])].filter((file) => file.type.startsWith('image/'));
    if (files.length) {
      event.preventDefault();
      for (const file of files) addImage(file);
      dom.prompt.focus();
    }
  });

  dom['new-project'].addEventListener('click', () => {
    if (isChatBusy(state)) return notify('Finalize o envio atual antes de criar um projeto.');
    dom['project-name'].value = '';
    dom['project-dialog'].showModal();
    dom['project-name'].focus();
  });
  dom['project-form'].addEventListener('submit', async (event) => {
    // O formulário pertence ao dialog; fechar manualmente somente após salvar.
    event.preventDefault();
    if (isChatBusy(state)) return notify('Finalize o envio atual antes de criar um projeto.');
    const name = dom['project-name'].value.trim();
    if (!name) return;
    const date = now();
    const project = { id: generateId(), name, createdAt: date, updatedAt: date };
    try {
      await storage.saveProject(project);
      ai.releaseSession();
      state.projects.push(project);
      state.currentProjectId = project.id;
      state.currentConversationId = null;
      dom['project-dialog'].close();
      closeSidebar();
      renderAll();
    } catch (error) { notify('Não foi possível criar projeto: ' + error.message, 0); }
  });
  // Cancelar no diálogo de novo projeto não pode enviar o formulário.
  dom['project-form'].querySelector('[value="cancel"]').addEventListener('click', (event) => {
    event.preventDefault();
    dom['project-dialog'].close();
  });
}

async function main() {
  const progress = byId('model-status');
  if (progress) progress.textContent = 'Carregando histórico…';
  initializeEvents();
  state.settings = loadSettings();

  try {
    [state.projects, state.conversations] = await Promise.all([
      storage.getProjects(), storage.getConversations()
    ]);
    await storage.requestPersistence().catch(() => false);
  } catch (error) {
    notify('Histórico local indisponível: ' + error.message, 0);
    updateStatus('Falha no histórico local', false);
    return;
  }
  renderAll();
  const result = await ai.checkRequirements();
  state.capabilities = result.ready ? await ai.getParameterCapabilities() : { numeric: false };
  updateSettingsUI();
  updateStatus(result.text, result.ready);
  if (ai.requiresLanguageTools() && result.ready && result.availability !== 'available') {
    notify('Primeiro uso: o Chrome precisa baixar o modelo local. Depois de instalado, normalmente não será necessário repetir o download (exceto após atualizações ou remoção dos dados).', 0);
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Cache offline da interface indisponível:', error);
    });
  }
  document.documentElement.dataset.chatAppInitialized = 'true';
}

main().catch((error) => {
  console.error('Falha ao iniciar:', error);
  notify('Erro de inicialização: ' + error.message, 0);
  updateStatus('Falha ao iniciar', false);
});
