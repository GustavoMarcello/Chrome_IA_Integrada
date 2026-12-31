import { renderMarkdown } from '../services/markdownService.js';
import { sanitizeModelOutput } from '../services/modelOutput.js';
import { createThrottledUpdater } from '../services/streamRenderScheduler.js';
import { isChatBusy } from '../app/state.js';

export function createChatView({dom,state,ai,notify,currentConversation,updateSendButton,closeSidebar,removeConversation,removeProject}) {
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
    if (isChatBusy(state)) return notify('Finalize o envio atual antes de trocar de conversa.');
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
        if (isChatBusy(state)) return notify('Finalize o envio atual antes de trocar de projeto.');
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
        if (isChatBusy(state)) return notify('Finalize o envio atual antes de trocar de conversa.');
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
        // Conversas antigas podem conter cabeçalhos de raciocínio já gravados.
        // O texto original continua preservado; apenas a apresentação é limpa.
        const legacyThought = /^\s*<\/?think(?:\s|>)/i.test(message.text);
        bubble.replaceChildren(renderMarkdown(
          legacyThought ? sanitizeModelOutput(message.text, { streaming: showGenerating })
            : message.text
        ));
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

const renderedMarkdown = new WeakMap();

function currentStreamNode(message) {
  if (!state.generating || state.activeMessageId !== message.id ||
      state.activeConversationId !== state.currentConversationId) return null;
  return [...dom.messages.children].find((item) => item.dataset.messageId === message.id) || null;
}

function paintStreamingMessage(message) {
  const node = currentStreamNode(message);
  if (!node) return;
  if (!message.text) return;
  let bubble = node.querySelector('.bubble');
  if (!bubble) {
    bubble = document.createElement('div');
    bubble.className = 'bubble markdown-content';
    node.insertBefore(bubble, node.querySelector('.generation-status'));
  }
  const legacyThought = /^\s*<\/?think(?:\s|>)/i.test(message.text);
  const text = legacyThought
    ? sanitizeModelOutput(message.text, { streaming: true })
    : message.text;
  if (renderedMarkdown.get(bubble) === text) return;
  // Recria o DOM seguro somente quando o texto mudou, no máximo 10 fps.
  bubble.replaceChildren(renderMarkdown(text));
  renderedMarkdown.set(bubble, text);
  const stage = dom['chat-stage'];
  if (stage.scrollHeight - stage.scrollTop - stage.clientHeight < 180) {
    stage.scrollTop = stage.scrollHeight;
  }
}

const streamPaint = createThrottledUpdater(paintStreamingMessage, { intervalMs: 100 });

function updateStreamingMessage(message) {
  const node = currentStreamNode(message);
  if (!node) return;
  const progress = node.querySelector('.generation-label');
  if (progress && progress.textContent !== (message.progress || 'Gerando resposta…')) {
    progress.textContent = message.progress || 'Gerando resposta…';
  }
  if (message.text) streamPaint.enqueue(message);
}

function renderAll() {
  // Evita um repaint atrasado depois de concluir, trocar ou remover conversa.
  streamPaint.cancel();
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
  if (!ai.supportsImages()) {
    return notify('Este modelo aceita somente texto. Selecione Gemini Nano em Modelos para analisar imagens.', 6500);
  }
  const allowedTypes = new Set(['image/png','image/jpeg','image/webp']);
  if (!allowedTypes.has(file.type)) {
    return notify('Use imagens PNG, JPEG ou WebP. SVG não é permitido.', 6000);
  }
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


return { renderAll, renderMessages, renderNavigation, updateStreamingMessage,
  renderPendingImages, clearPendingImages, addImage, releaseObjectUrls, releasePendingObjectUrls };
}
