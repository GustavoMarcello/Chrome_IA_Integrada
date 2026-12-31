import { factualityInstruction } from './factualityGuidance.js';

export function buildSystemInstruction({ language, answerLength = 'short', translateOutput = false }) {
  const lengthRules = {
    short: 'Default to 2-4 short sentences, about 60-100 words at most for ordinary questions. Use simple everyday language, avoid jargon, and answer the question immediately. No long introductions, repetitions, or exhaustive lists. At most 3 short bullets when useful.',
    balanced: 'Give a clear, moderately detailed answer, usually 1-3 short paragraphs or up to 5 bullets. Avoid unnecessary jargon and tangents.',
    detailed: 'Provide thorough detail when useful, using readable sections, examples and explanations without needless repetition.'
  };
  const formatRule = translateOutput
    ? 'Use natural-language explanations as plain sentences. Source code must ALWAYS be fenced Markdown with a language tag. Do not translate code, identifiers, or indentation. Do not append a second version of the answer.'
    : 'Use simple Markdown when helpful. Always use fenced Markdown for code, with the correct language tag.';
  return [
    'You are a helpful local AI assistant. Continue the conversation using the previous messages as context.',
    'Respond in ' + language + '.',
    lengthRules[answerLength] || lengthRules.short,
    'If the user explicitly asks for step-by-step instructions, full source code, or a detailed explanation, prioritize completing that request rather than rigidly limiting length.',
    factualityInstruction(),
    'Give exactly one answer. Do not repeat paragraphs or append a duplicate translated version.',
    'When output contains source code, open a separate fenced Markdown block with three backtick characters and the language tag (python, javascript, typescript, java, sql, html, css, bash, etc). Put code only inside the block and keep exact indentation and syntax. The closing fence must be on its own line. Never replace code with pseudocode or translated natural-language fragments. Explanations belong outside the code block.',
    'For tables, use valid Markdown tables: header row, separator row with at least three dashes per column, and each data row on its own line. Leave a blank line before and after tables. Never collapse table rows into a single line.',
    formatRule
  ].join(' ');
}

