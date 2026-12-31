/**
 * Filtros determinísticos de ciclos, independentes do provedor.
 * Detectam repetições estruturais, não verificam a veracidade das respostas.
 */
export function findRepeatedTail(text, { minWords = 4, maxWords = 72 } = {}) {
  const words = [...String(text ?? '').matchAll(/[\p{L}\p{N}]+/gu)].map(match => ({
    word: match[0].toLocaleLowerCase(), start: match.index
  }));
  const count = words.length;
  if (count < minWords * 3) return null;
  for (let size = Math.min(maxWords, Math.floor(count / 3)); size >= minWords; size--) {
    const first = count - size * 3;
    let repeated = true;
    for (let i = 0; i < size; i++) {
      const word = words[first + i].word;
      if (word !== words[first + size + i].word ||
          word !== words[first + size * 2 + i].word) {
        repeated = false;
        break;
      }
    }
    if (repeated) return { cutAt: words[first + size].start, type: 'repeated-text', repeatedWords: size };
  }
  return null;
}

function romanOrdinal(value) {
  if (!/^[IVXLCDM]{1,8}$/.test(value)) return null;
  const units = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < value.length; i++) {
    const current = units[value[i]];
    const next = units[value[i + 1]] || 0;
    total += current < next ? -current : current;
  }
  return total > 0 ? total : null;
}

function listItem(line) {
  const match = /^\s*(?:[-*+]\s+|\d{1,3}[.)]\s+)(.+?)\s*$/.exec(line);
  if (!match) return null;
  const title = match[1].replace(/\*\*/g, '').replace(/[.,;:!?]+$/, '').trim();
  const tail = /^(.*?)\s+([0-9]{1,3}|[IVXLCDM]{1,8})$/.exec(title);
  const ordinal = tail ? (/^\d+$/.test(tail[2]) ? Number(tail[2]) : romanOrdinal(tail[2])) : null;
  const base = tail && ordinal !== null ? tail[1] : title;
  const key = base.normalize('NFKC').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (key.split(/\s+/).length < 3) return null;
  return { key, ordinal };
}

/**
 * Detecta listas longas de títulos que apenas incrementam um sufixo ordinal,
 * como "Call of Duty: Ghosts II", "Ghosts III", ... "Ghosts XII".
 * Só analisa linhas completas e ignora blocos de código Markdown.
 */
export function findRunawayEnumeratedList(text, { minEntries = 9 } = {}) {
  const source = String(text ?? '');
  const lastBreak = source.lastIndexOf('\n');
  if (lastBreak < 0) return null;
  let inCode = false;
  let run = [];
  let cursor = 0;
  for (const line of source.slice(0, lastBreak + 1).split('\n')) {
    const start = cursor;
    cursor += line.length + 1;
    if (/^\s*(?:\x60{3,}|~{3,})/.test(line)) {
      inCode = !inCode;
      run = [];
      continue;
    }
    if (inCode || !line.trim()) continue;
    const item = listItem(line);
    if (!item) { run = []; continue; }
    const previous = run.at(-1);
    const follows = previous && item.key === previous.key &&
      item.ordinal !== null &&
      (previous.ordinal === null || item.ordinal === previous.ordinal + 1);
    run = follows ? [...run, { ...item, start }] : [{ ...item, start }];
    if (run.length >= minEntries) {
      return { cutAt: run[0].start, type: 'enumerated-list', repeatedLines: run.length };
    }
  }
  return null;
}

export function detectGenerationLoop(text) {
  const repeat = findRepeatedTail(text);
  const list = findRunawayEnumeratedList(text);
  if (!repeat) return list;
  if (!list) return repeat;
  return repeat.cutAt <= list.cutAt ? repeat : list;
}
