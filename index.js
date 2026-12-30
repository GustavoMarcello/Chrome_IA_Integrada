import { AIService } from './services/aiService.js';
import { LanguageService } from './services/languageService.js';
import { StorageService } from './services/storageService.js';
import { createChatView } from './ui/chatView.js';
import { createConversationActions } from './app/conversationActions.js';
import { createChatUseCases } from './app/chatUseCases.js';
import { createAppState, normalizeSettings } from './app/state.js';

const byId = (id) => document.getElementById(id);
const dom = Object.fromEntries([
  'sidebar', 'new-chat', 'new-project', 'project-list', 'conversation-list', 'conversation-count',
  'close-sidebar', 'open-sidebar', 'export-backup', 'current-project-label', 'model-status',
  'settings-toggle', 'settings-panel', 'parameter-mode', 'answer-length', 'temperature', 'temperature-value',
  'topk', 'topk-value', 'parameter-notice', 'chat-stage', 'welcome-view', 'messages',
  'notice', 'chat-form', 'image-tray', 'prompt', 'send-button', 'stop-button',
  'confirm-dialog', 'confirm-title', 'confirm-description', 'project-dialog', 'project-form',
  'project-name'
].map((id) => [id, byId(id)]));

const storage = new StorageService();
const languages = new LanguageService();
const ai = new AIService(languages);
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
  dom['send-button'].disabled = state.generating || !state.modelReady || !(dom.prompt.value.trim() || state.pendingImages.length);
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
  currentConversation,generateId,now,clearPendingImages,renderPendingImages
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
  dom.topk.value = state.settings.topK;
  dom['temperature-value'].value = state.settings.temperature;
  dom['topk-value'].value = state.settings.topK;
  const numeric = Boolean(state.capabilities?.numeric);
  dom.topk.disabled = !numeric;
  dom['parameter-mode'].textContent = numeric ? 'Extensão • parâmetros numéricos' : 'Web • criatividade aproximada';
  dom['parameter-notice'].textContent = numeric
    ? 'Temperature e Top K numéricos serão aplicados à próxima resposta.'
    : 'A página web usa o nível de criatividade mais próximo de Temperature quando disponível. Top K é somente leitura aqui: para controle numérico, instale a versão extensão. Atualizações valem para a próxima resposta.';
}
function initializeEvents() {
  dom['new-chat'].addEventListener('click', createNewChat);
  dom['open-sidebar'].addEventListener('click', () => dom.sidebar.classList.add('sidebar-open'));
  dom['close-sidebar'].addEventListener('click', closeSidebar);
  dom['export-backup'].addEventListener('click', exportBackup);
  dom['settings-toggle'].addEventListener('click', () => {
    dom['settings-panel'].hidden = !dom['settings-panel'].hidden;
    dom['settings-toggle'].setAttribute('aria-expanded', String(!dom['settings-panel'].hidden));
  });

  dom['answer-length'].addEventListener('change', () => {
    state.settings.answerLength = dom['answer-length'].value;
    localStorage.setItem('chrome-ia-settings', JSON.stringify(state.settings));
    updateSettingsUI();
  });
  dom.temperature.addEventListener('input', () => {
    state.settings.temperature = Number(dom.temperature.value);
    localStorage.setItem('chrome-ia-settings', JSON.stringify(state.settings));
    updateSettingsUI();
  });
  dom.topk.addEventListener('input', () => {
    state.settings.topK = Number(dom.topk.value);
    localStorage.setItem('chrome-ia-settings', JSON.stringify(state.settings));
    updateSettingsUI();
  });
  dom.prompt.addEventListener('input', updateSendButton);
  dom.prompt.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!state.generating && state.modelReady) submitChat();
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
    if (state.generating) return notify('Interrompa a geração antes de criar um projeto.');
    dom['project-name'].value = '';
    dom['project-dialog'].showModal();
    dom['project-name'].focus();
  });
  dom['project-form'].addEventListener('submit', async (event) => {
    // O formulário pertence ao dialog; fechar manualmente somente após salvar.
    event.preventDefault();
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
  try {
    state.settings = normalizeSettings(JSON.parse(localStorage.getItem('chrome-ia-settings') || 'null'));
  } catch {
    state.settings = normalizeSettings(null);
  }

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
  if (result.ready && result.availability !== 'available') {
    notify('Primeiro uso: o Chrome precisa baixar o modelo local. Depois de instalado, normalmente não será necessário repetir o download (exceto após atualizações ou remoção dos dados).', 0);
  }
  document.documentElement.dataset.chatAppInitialized = 'true';
}

main().catch((error) => {
  console.error('Falha ao iniciar:', error);
  notify('Erro de inicialização: ' + error.message, 0);
  updateStatus('Falha ao iniciar', false);
});
