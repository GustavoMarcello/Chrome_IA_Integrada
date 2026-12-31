export const DEFAULT_SETTINGS = Object.freeze({
  answerLength: 'short'
});

export function createAppState() {
  return {
    projects: [], conversations: [], currentConversationId: null,
    modelLoading: false,
    currentProjectId: null, pendingImages: [], generating: false, submitting: false,
    activeConversationId: null, activeMessageId: null,
    abortController: null, capabilities: null,
    settings: { ...DEFAULT_SETTINGS }, modelReady: false,
    objectUrls: []
  };
}

export function normalizeSettings(input) {
  if (!input || typeof input !== 'object') return { ...DEFAULT_SETTINGS };
  // Remove configurações legadas de temperatura (inclusive 2.0) e topK.
  return {
    answerLength: ['short', 'balanced', 'detailed'].includes(input.answerLength)
      ? input.answerLength
      : DEFAULT_SETTINGS.answerLength
  };
}

/** Busy from the first persistent write until the generation is finalized. */
export function isChatBusy(state) {
  return Boolean(state.submitting || state.generating || state.modelLoading);
}
