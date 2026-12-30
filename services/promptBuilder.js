export function buildSystemInstruction({ language, answerLength = 'short', translateOutput = false }) {
  const lengthRules = {
    short: 'Default to 2-4 short sentences, about 60-100 words at most for ordinary questions. Use simple everyday language, avoid jargon, and answer the question immediately. No long introductions, repetitions, or exhaustive lists. At most 3 short bullets when useful.',
    balanced: 'Give a clear, moderately detailed answer, usually 1-3 short paragraphs or up to 5 bullets. Avoid unnecessary jargon and tangents.',
    detailed: 'Provide thorough detail when useful, using readable sections, examples and explanations without needless repetition.'
  };
  const formatRule = translateOutput
    ? 'Write plain, natural sentences with normal punctuation. Avoid Markdown markers such as **, # and backticks. Do not include a second version of the answer.'
    : 'You may use simple Markdown (short headings, bullets, bold or code blocks) only when it helps readability. Do not over-format.';
  return [
    'You are a helpful local AI assistant. Continue the conversation using the previous messages as context.',
    'Respond in ' + language + '.',
    lengthRules[answerLength] || lengthRules.short,
    'If the user explicitly asks for step-by-step instructions, full source code, or a detailed explanation, prioritize completing that request rather than rigidly limiting length.',
    'Do not invent facts, URLs, citations or capabilities.',
    'Give exactly one answer. Do not repeat paragraphs, do not append a translation, and do not add sections labeled Translation, Tradução, Translated version, or similar unless the user explicitly requested a translation.',
    formatRule
  ].join(' ');
}

