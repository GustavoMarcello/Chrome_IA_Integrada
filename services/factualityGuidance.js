/**
 * Instruções compartilhadas pelos provedores de inferência.
 * Não substituem verificação factual: o modelo pode não ter fontes online.
 */
export function factualityInstruction(language = 'en', { compact = false } = {}) {
  if (compact && language === 'pt') {
    return 'Não invente jogos, continuações, plataformas, datas, fontes nem outros fatos. ' +
      'Se não souber ou não tiver certeza, diga isso e faça uma pergunta objetiva para esclarecer o que falta; não complete listas com palpites. ' +
      'Se faltar informação essencial, faça uma pergunta objetiva.';
  }
  if (compact) {
    return 'Do not invent titles, sequels, platforms, dates, sources or facts. ' +
      'If uncertain, say so and ask one focused question when clarification could help; never pad lists with guesses. ' +
      'Ask one clear question when essential information is missing.';
  }
  return 'Never fabricate facts, titles, sequels, release platforms, dates, sources, URLs, citations or capabilities. ' +
    'For lists, include only entries you know with reasonable confidence meet the requested criteria; never pad a list with invented examples. ' +
    'If uncertain or unable to verify a fact, explicitly acknowledge it and ask the user a focused question when clarification could resolve it. ' +
    'When essential details are missing, ask one focused clarifying question; otherwise provide only the reliable part of the answer.';
}
