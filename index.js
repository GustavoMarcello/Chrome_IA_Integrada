import { AIService, selectCompletedTurns } from './services/aiService.js?v=chat-ui-20261229-8';
import { LanguageService } from './services/languageService.js?v=chat-ui-20261229-8';
import { StorageService } from './services/storageService.js?v=chat-ui-20261229-8';
import { renderMarkdown } from './services/markdownService.js?v=chat-ui-20261229-8';

// Assegura que o monitor de boot reconheça a versão nova do módulo.
document.documentElement.dataset.chatAppVersion = 'chat-ui-20261229-8';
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
const state = {
  projects: [], conversations: [], currentConversationId: null,
  currentProjectId: null, pendingImages: [], generating: false,
  activeConversationId: null, activeMessageId: null,
  abortController: null, capabilities: null,
  settings: { temperature: 0.7, topK: 8, answerLength: 'short' }, modelReady: false,
  objectUrls: []
};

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

function makeNavItem(title, icon, selected, onSelect, onDelete, label) {
  const wrapper = document.createElement('div');
  wrapper.className = 'nav-item' + (selected ? ' selected' : '');
  const main = document.createElement('button');
  main.className = 'nav-main';
  main.type = 'button';
  main.title = title;
  const glyph = document.createElement('span');
  glyph.className = 'nav-icon';
  glyph.textContent = icon;
  const text = document.createElement('span');
  text.className = 'nav-label';
  text.textContent = title;
  main.append(glyph, text);
  main.addEventListener('click', onSelect);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'nav-delete';
  del.title = 'Excluir ' + label;
  del.setAttribute('aria-label', 'Excluir ' + label + ': ' + title);
  del.textContent = '✕';
  del.addEventListener('click', (event) => {
    event.stopPropagation();
    onDelete();
  });
  wrapper.append(main, del);
  return wrapper;
}

function renderNavigation() {
  dom['project-list'].replaceChildren();
  const all = document.createElement('button');
  all.className = 'nav-main';
  all.type = 'button';
  all.textContent = '⌂  Todas as conversas';
  all.addEventListener('click', () => {
    ai.releaseSession();
    state.currentProjectId = null;
    state.currentConversationId = null;
    closeSidebar();
    renderAll();
  });
  dom['project-list'].appendChild(all);

  for (const project of [...state.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    dom['project-list'].appendChild(makeNavItem(
      project.name, '▤', state.currentProjectId === project.id,
      () => {
        if (state.generating) return notify('Interrompa a geração antes de trocar de projeto.');
        ai.releaseSession();
        state.currentProjectId = project.id;
        state.currentConversationId = null;
        closeSidebar();
        renderAll();
      },
      () => removeProject(project), 'projeto'
    ));
  }

  dom['conversation-list'].replaceChildren();
  const conversations = [...state.conversations]
    .filter((chat) => state.currentProjectId ? chat.projectId === state.currentProjectId : true)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  dom['conversation-count'].textContent = String(conversations.length);
  if (!conversations.length) {
    const empty = document.createElement('p');
    empty.className = 'nav-empty';
    empty.textContent = 'Nenhuma conversa por aqui.';
    dom['conversation-list'].appendChild(empty);
  }
  for (const chat of conversations) {
    dom['conversation-list'].appendChild(makeNavItem(
      chat.title, '▱', state.currentConversationId === chat.id,
      () => {
        if (state.generating) return notify('Interrompa a resposta antes de mudar de conversa.');
        if (state.currentConversationId !== chat.id) ai.releaseSession();
        state.currentConversationId = chat.id;
        state.currentProjectId = chat.projectId ?? null;
        clearPendingImages();
        closeSidebar();
        renderAll();
      },
      () => removeConversation(chat), 'conversa'
    ));
  }

  const activeProject = state.projects.find((project) => project.id === state.currentProjectId);
  dom['current-project-label'].hidden = !activeProject;
  dom['current-project-label'].textContent = activeProject?.name || '';
}

function releaseObjectUrls() {
  state.objectUrls.forEach((url) => URL.revokeObjectURL(url));
  state.objectUrls = [];
}
function makeImage(blob, name, container) {
  const url = URL.createObjectURL(blob);
  state.objectUrls.push(url);
  const img = document.createElement('img');
  img.src = url;
  img.alt = name || 'Imagem da conversa';
  img.title = name || 'Imagem';
  container.appendChild(img);
}
function renderMessages() {
  releaseObjectUrls();
  dom.messages.replaceChildren();
  const chat = currentConversation();
  const empty = !chat?.messages.length;
  document.querySelector('.main-pane').classList.toggle('is-empty', empty);
  if (empty) {
    dom['welcome-view'].hidden = false;
    return;
  }
  dom['welcome-view'].hidden = true;
  for (const message of chat.messages) {
    const article = document.createElement('article');
    const showGenerating = state.generating && message.streaming === true &&
      state.activeConversationId === chat.id && state.activeMessageId === message.id;
    article.className = 'message ' + message.role + (showGenerating ? ' streaming' : '');
    article.dataset.messageId = message.id;
    const who = document.createElement('div');
    who.className = 'message-role';
    who.textContent = message.role === 'user' ? 'Você' : '✦ Chrome IA';
    article.appendChild(who);

    if (message.images?.length) {
      const imageGroup = document.createElement('div');
      imageGroup.className = 'message-images';
      for (const image of message.images) makeImage(image.blob, image.name, imageGroup);
      article.appendChild(imageGroup);
    }

    if (message.text) {
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      if (message.role === 'assistant') {
        bubble.classList.add('markdown-content');
        bubble.replaceChildren(renderMarkdown(message.text));
      } else {
        bubble.textContent = message.text;
      }
      article.appendChild(bubble);
    }
    if (message.role === 'assistant' && showGenerating) {
      const progress = document.createElement('div');
      progress.className = 'generation-status';
      progress.setAttribute('role', 'status');
      const dots = document.createElement('span');
      dots.className = 'thinking-dots';
      dots.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i++) dots.appendChild(document.createElement('i'));
      const label = document.createElement('span');
      label.className = 'generation-label';
      label.textContent = message.progress || 'Gerando resposta…';
      progress.append(dots, label);
      article.appendChild(progress);
    }
    if (message.error || message.partial) {
      const meta = document.createElement('div');
      meta.className = 'message-meta';
      meta.textContent = message.error ? 'Falha na geração' : 'Resposta interrompida';
      article.appendChild(meta);
    }
    dom.messages.appendChild(article);
  }
  dom['chat-stage'].scrollTop = dom['chat-stage'].scrollHeight;
}

function updateStreamingMessage(message) {
  if (!state.generating || state.activeMessageId !== message.id ||
      state.activeConversationId !== state.currentConversationId) return;
  // Atualiza apenas a resposta corrente, sem recriar imagens nem piscar a página.
  const node = [...dom.messages.children].find((item) => item.dataset.messageId === message.id);
  if (!node) return renderMessages();
  const progress = node.querySelector('.generation-label');
  if (progress) progress.textContent = message.progress || 'Gerando resposta…';
  if (message.text) {
    let bubble = node.querySelector('.bubble');
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.classList.add('markdown-content');
      node.insertBefore(bubble, node.querySelector('.generation-status'));

    }
    // O Markdown é reprocessado apenas no balão ativo, sem remontar a conversa.
    bubble.replaceChildren(renderMarkdown(message.text));
  }
  const stage = dom['chat-stage'];
  if (stage.scrollHeight - stage.scrollTop - stage.clientHeight < 180) {
    stage.scrollTop = stage.scrollHeight;
  }
}

function renderAll() {
  renderNavigation();
  renderMessages();
  updateSendButton();
}
function clearPendingImages() {
  state.pendingImages = [];
  renderPendingImages();
}
function renderPendingImages() {
  releasePendingObjectUrls();
  dom['image-tray'].replaceChildren();
  dom['image-tray'].hidden = !state.pendingImages.length;
  for (const [index, image] of state.pendingImages.entries()) {
    const tile = document.createElement('div');
    tile.className = 'image-preview';
    const url = URL.createObjectURL(image.blob);
    pendingObjectUrls.push(url);
    const preview = document.createElement('img');
    preview.src = url;
    preview.alt = image.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Remover imagem';
    remove.addEventListener('click', () => {
      state.pendingImages.splice(index, 1);
      renderPendingImages();
      updateSendButton();
    });
    tile.append(preview, remove);
    dom['image-tray'].appendChild(tile);
  }
  updateSendButton();
}
let pendingObjectUrls = [];
function releasePendingObjectUrls() {
  pendingObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  pendingObjectUrls = [];
}

function addImage(file) {
  if (!file.type.startsWith('image/')) return;
  if (state.pendingImages.length >= 4) return notify('Limite de 4 imagens por mensagem.');
  if (file.size > 10 * 1024 * 1024) return notify('Cada imagem deve ter até 10 MB.');
  state.pendingImages.push({
    name: file.name || 'imagem-colada.png',
    type: file.type,
    blob: file
  });
  renderPendingImages();
  notify('Imagem adicionada. Escreva uma mensagem ou envie apenas a imagem.', 3500);
}

function confirmAction(title, description, action) {
  dom['confirm-title'].textContent = title;
  dom['confirm-description'].textContent = description;
  const dialog = dom['confirm-dialog'];
  dialog.showModal();
  const onClose = async () => {
    dialog.removeEventListener('close', onClose);
    if (dialog.returnValue !== 'confirm') return;
    try {
      await action();
    } catch (error) {
      notify('Falha ao excluir: ' + error.message, 0);
    }
  };
  dialog.addEventListener('close', onClose);
}

function removeConversation(chat) {
  if (state.generating) return notify('Interrompa a geração antes de excluir.');
  confirmAction('Excluir conversa?', 'A conversa “' + chat.title + '” e todas as imagens dela serão apagadas deste navegador. Essa ação não pode ser desfeita.', async () => {
    if (state.currentConversationId === chat.id) ai.releaseSession();
    await storage.deleteConversation(chat.id);
    state.conversations = state.conversations.filter((item) => item.id !== chat.id);
    if (state.currentConversationId === chat.id) state.currentConversationId = null;
    renderAll();
    notify('Conversa excluída.');
  });
}
function removeProject(project) {
  if (state.generating) return notify('Interrompa a geração antes de excluir.');
  const children = state.conversations.filter((chat) => chat.projectId === project.id);
  confirmAction('Excluir projeto?', 'O projeto “' + project.name + '” será excluído junto com suas ' + children.length + ' conversa(s). Esta ação é definitiva.', async () => {
    if (state.currentProjectId === project.id) ai.releaseSession();
    for (const chat of children) await storage.deleteConversation(chat.id);
    await storage.deleteProject(project.id);
    state.projects = state.projects.filter((item) => item.id !== project.id);
    state.conversations = state.conversations.filter((item) => item.projectId !== project.id);
    if (state.currentProjectId === project.id) state.currentProjectId = null;
    if (!state.conversations.some((chat) => chat.id === state.currentConversationId)) state.currentConversationId = null;
    renderAll();
    notify('Projeto e conversas excluídos.');
  });
}

function createNewChat() {
  if (state.generating) return notify('Interrompa a geração antes de criar outra conversa.');
  ai.releaseSession();
  clearPendingImages();
  dom.prompt.value = '';
  state.currentConversationId = null;
  closeSidebar();
  renderAll();
  dom.prompt.focus();
}

function makeConversation() {
  const date = now();
  const chat = {
    id: generateId(), projectId: state.currentProjectId,
    title: 'Nova conversa', createdAt: date, updatedAt: date, messages: []
  };
  state.conversations.push(chat);
  state.currentConversationId = chat.id;
  return chat;
}
function titleForMessage(message) {
  const text = (message.text || (message.images?.length ? 'Conversa com imagem' : 'Nova conversa')).trim();
  return text.length > 48 ? text.slice(0, 48).trim() + '…' : text;
}
async function saveChat(chat) {
  chat.updatedAt = now();
  await storage.saveConversation(chat);
}

async function submitChat() {
  if (state.generating || !state.modelReady) return;
  const text = dom.prompt.value.trim();
  const images = state.pendingImages.map((image) => ({ ...image }));
  if (!text && !images.length) return;
  // Esta chamada ocorre diretamente a partir do gesto de envio, antes de awaits.
  const modelPreparation = ai.prepareModel((message) => updateStatus(message));
  languages.preparePortuguesePair(text, (message) => updateStatus(message));
  const chat = currentConversation() || makeConversation();
  const priorMessages = selectCompletedTurns(chat.messages);
  const userMessage = {
    id: generateId(), role: 'user', text, images, createdAt: now()
  };
  if (!chat.messages.length) chat.title = titleForMessage(userMessage);
  chat.messages.push(userMessage);
  dom.prompt.value = '';
  clearPendingImages();
  try {
    await saveChat(chat); // Salvar a pergunta antes de chamar o modelo.
  } catch (error) {
    chat.messages.pop();
    dom.prompt.value = text;
    state.pendingImages = images;
    renderPendingImages();
    notify('Falha ao salvar a pergunta: ' + error.message, 0);
    return;
  }

  const assistantMessage = { id: generateId(), role: 'assistant', text: '', createdAt: now(), streaming: true, progress: 'Preparando resposta…' };
  chat.messages.push(assistantMessage);
  state.abortController = new AbortController();
  state.generating = true;
  state.activeConversationId = chat.id;
  state.activeMessageId = assistantMessage.id;
  const signal = state.abortController.signal;
  const settings = { ...state.settings };
  renderAll();

  try {
    const result = await ai.generate({
      conversationId: chat.id, conversationLanguage: chat.language,
      assistantMessageId: assistantMessage.id,
      userMessage, priorMessages, settings, signal, modelPreparation,
      onToken(value) {
        assistantMessage.text = value;
        updateStreamingMessage(assistantMessage);
      },
      onStatus(message) {
        assistantMessage.progress = message;
        updateStatus(message);
        updateStreamingMessage(assistantMessage);
      }
    });
    if (signal.aborted) throw new DOMException('Interrompido', 'AbortError');
    assistantMessage.text = result.text;
    assistantMessage.modelText = result.modelText;
    assistantMessage.modelLanguage = result.modelLanguage;
    assistantMessage.detectedLanguage = result.detectedLanguage;
    assistantMessage.samplingApplied = result.samplingApplied;
    assistantMessage.language = result.detectedLanguage;
    userMessage.language = result.detectedLanguage;
    chat.language = result.detectedLanguage;
    // O salvamento definitivo ocorre no finally após finalizar a animação.
  } catch (error) {
    ai.releaseSession();
    assistantMessage.partial = error.name === 'AbortError' || signal.aborted;
    assistantMessage.error = !assistantMessage.partial;
    if (!assistantMessage.text.trim()) assistantMessage.text = assistantMessage.partial
      ? 'Geração interrompida.' : 'Erro: ' + error.message;
    if (!assistantMessage.partial) notify('Falha do modelo: ' + error.message, 0);
    console.error('Erro de geração:', error);
  } finally {
    assistantMessage.streaming = false;
    delete assistantMessage.progress;
    state.generating = false;
    state.activeConversationId = null;
    state.activeMessageId = null;
    state.abortController = null;
    // IMPORTANTE: persistir apenas após concluir o turno. Evita salvar
    // "streaming: true" e "Traduzindo..." no IndexedDB.
    try {
      await saveChat(chat);
    } catch (saveError) {
      notify('Resposta exibida, mas não foi possível salvar: ' + saveError.message, 0);
    }
    // Não destruímos a sessão após uma resposta bem-sucedida:
    // ela já contém o contexto e será reutilizada na próxima pergunta.
    updateStatus('Modelo local pronto', true);
    if (!assistantMessage.error && !assistantMessage.partial &&
        dom.notice.textContent.startsWith('Primeiro uso:')) {
      notify('', 0);
    }
    renderAll();
  }
}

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
    const savedSettings = JSON.parse(localStorage.getItem('chrome-ia-settings') || 'null');
    if (savedSettings && Number.isFinite(savedSettings.temperature) && Number.isFinite(savedSettings.topK)) {
      state.settings = {
        temperature: Math.max(0, Math.min(2, savedSettings.temperature)),
        topK: Math.max(1, Math.min(40, savedSettings.topK)),
        answerLength: ['short', 'balanced', 'detailed'].includes(savedSettings.answerLength)
          ? savedSettings.answerLength : 'short'
      };
    }
  } catch { /* preferências corrompidas são ignoradas */ }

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
