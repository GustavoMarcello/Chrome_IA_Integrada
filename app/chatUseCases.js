import { selectCompletedTurns } from '../services/conversationContext.js';
import { isChatBusy } from './state.js';

export function createChatUseCases({
  dom,state,storage,ai,languages,notify,renderAll,updateStatus,updateStreamingMessage,
  currentConversation,generateId,now,clearPendingImages,renderPendingImages,updateSendButton
}) {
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
  if (isChatBusy(state) || !state.modelReady) return;
  const text = dom.prompt.value.trim();
  const images = state.pendingImages.map((image) => ({ ...image }));
  if (!text && !images.length) return;
  // Configurações são imutáveis durante este turno, inclusive enquanto a
  // primeira escrita no IndexedDB estiver pendente.
  const settings = { ...state.settings };
  // Esta chamada ocorre diretamente a partir do gesto de envio, antes de awaits.
  let modelPreparation;
  try {
    modelPreparation = Promise.resolve(ai.prepareModel((message) => updateStatus(message)));
  } catch (error) {
    modelPreparation = Promise.reject(error);
  }
  // A preparação precisa começar no gesto de envio (Chrome Built-in AI), mas
  // a persistência IndexedDB acontece antes do await. Registrar o handler já
  // evita unhandledRejection sem esconder erros da geração subsequente.
  void modelPreparation.catch(() => {});
  // Provedores anteriores e simulados continuam usando as ferramentas nativas.
  if (ai.requiresLanguageTools?.() !== false) languages.preparePortuguesePair(text, (message) => updateStatus(message));
  const existingConversation = currentConversation();
  const chat = existingConversation || makeConversation();
  const oldTitle = chat.title;
  const oldUpdatedAt = chat.updatedAt;
  const priorMessages = selectCompletedTurns(chat.messages);
  const userMessage = {
    id: generateId(), role: 'user', text, images, createdAt: now()
  };
  if (!chat.messages.length) chat.title = titleForMessage(userMessage);
  chat.messages.push(userMessage);
  dom.prompt.value = '';
  clearPendingImages();
  // Bloqueia reenvio, navegação e exclusões antes do primeiro await.
  state.submitting = true;
  updateSendButton();
  try {
    await saveChat(chat); // Salvar a pergunta antes de chamar o modelo.
  } catch (error) {
    // Se a pergunta não pôde ser salva, não manter download/inferência em curso.
    ai.abort?.();
    chat.messages.pop();
    chat.title = oldTitle;
    chat.updatedAt = oldUpdatedAt;
    if (!existingConversation) {
      state.conversations = state.conversations.filter(item => item.id !== chat.id);
      state.currentConversationId = null;
    }
    dom.prompt.value = text;
    state.pendingImages = images;
    state.submitting = false;
    renderPendingImages();
    renderAll();
    notify('Falha ao salvar a pergunta: ' + error.message, 0);
    return;
  }

  const assistantMessage = { id: generateId(), role: 'assistant', text: '', createdAt: now(), streaming: true, progress: 'Preparando resposta…' };
  chat.messages.push(assistantMessage);
  state.abortController = new AbortController();
  state.generating = true;
  state.submitting = false;
  state.activeConversationId = chat.id;
  state.activeMessageId = assistantMessage.id;
  const signal = state.abortController.signal;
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
    if (result.repetitionDetected) {
      assistantMessage.partial = true;
      notify('O modelo repetiu um padrão e a geração foi interrompida. A resposta é parcial e pode conter informações incorretas. Reformule a pergunta ou escolha um modelo maior.', 0);
    }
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
    // Transição atômica de geração -> gravação final: nenhuma janela permite
    // novo envio até a resposta concluída estar persistida.
    state.submitting = true;
    state.generating = false;
    state.activeConversationId = null;
    state.activeMessageId = null;
    state.abortController = null;
    // Não armazenar indicadores transitórios no IndexedDB.
    try {
      await saveChat(chat);
    } catch (saveError) {
      notify('Resposta exibida, mas não foi possível salvar: ' + saveError.message, 0);
    } finally {
      state.submitting = false;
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


return { submitChat, makeConversation };
}
