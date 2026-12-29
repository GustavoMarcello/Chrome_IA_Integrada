/**
 * Conversas persistidas devem conter apenas dados duráveis.
 * Indicadores de geração, porcentagens e spinner existem somente durante
 * uma execução ativa. Esses dados não podem sobreviver ao refresh/navegação.
 */
export function normalizeSavedMessage(message) {
  const { streaming, progress, ...saved } = message;
  if (streaming && saved.role === 'assistant' &&
      !saved.error && !saved.partial && !String(saved.text || '').trim()) {
    return { ...saved, text: 'Resposta interrompida.', partial: true };
  }
  return saved;
}

export function normalizeSavedConversation(conversation) {
  return {
    ...conversation,
    messages: (conversation.messages || []).map(normalizeSavedMessage)
  };
}

export function hasStaleGenerationState(conversation) {
  return (conversation.messages || []).some(
    (message) => Object.hasOwn(message, 'streaming') ||
      Object.hasOwn(message, 'progress')
  );
}
