import { isChatBusy } from './state.js';

export function createConversationActions({dom,state,storage,ai,notify,renderAll,clearPendingImages,closeSidebar}) {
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
  if (isChatBusy(state)) return notify('Finalize o envio atual antes de excluir.');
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
  if (isChatBusy(state)) return notify('Finalize o envio atual antes de excluir.');
  const children = state.conversations.filter((chat) => chat.projectId === project.id);
  confirmAction('Excluir projeto?', 'O projeto “' + project.name + '” será excluído junto com suas ' + children.length + ' conversa(s). Esta ação é definitiva.', async () => {
    if (state.currentProjectId === project.id) ai.releaseSession();
    await storage.deleteProjectCascade(project.id);
    state.projects = state.projects.filter((item) => item.id !== project.id);
    state.conversations = state.conversations.filter((item) => item.projectId !== project.id);
    if (state.currentProjectId === project.id) state.currentProjectId = null;
    if (!state.conversations.some((chat) => chat.id === state.currentConversationId)) state.currentConversationId = null;
    renderAll();
    notify('Projeto e conversas excluídos.');
  });
}

function createNewChat() {
  if (isChatBusy(state)) return notify('Finalize o envio atual antes de criar outra conversa.');
  ai.releaseSession();
  clearPendingImages();
  dom.prompt.value = '';
  state.currentConversationId = null;
  closeSidebar();
  renderAll();
  dom.prompt.focus();
}


return { confirmAction, removeConversation, removeProject, createNewChat };
}
