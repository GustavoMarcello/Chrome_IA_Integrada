/**
 * Markdown seguro, sem dependências externas nem HTML arbitrário.
 * Tudo é construído por DOM e textContent, sem innerHTML nem execução de scripts.
 */
import { detectCodeLanguage, normalizeCodeLanguage, labelCodeLanguage } from './codeLanguage.js';
import { appendHighlightedCode } from './syntaxHighlight.js';


/** Recupera tabelas compactadas em uma só linha sem alterar blocos de código. */
export function expandCompactTables(source) {
  let inFence = false;
  return String(source ?? '').split('\n').map((line) => {
    if (/^\s{0,3}(?:\x60{3,}|~{3,})/.test(line)) inFence = !inFence;
    if (inFence || !/\|\s*:?-{3,}:?\s*\|/.test(line) ||
        !/\|\s+\|\s*\S/.test(line)) return line;
    let expanded = line.replace(/\|\s+\|/g, '|\n|');
    const start = expanded.indexOf('|');
    if (start > 0 && /:\s*$/.test(expanded.slice(0, start))) {
      expanded = expanded.slice(0, start).trimEnd() + '\n\n' + expanded.slice(start);
    }
    return expanded;
  }).join('\n');
}

function splitTableRow(line) {
  const value = line.trim();
  if (!value.includes('|')) return null;
  const cells = [];
  let cell = '';
  let escaped = false;
  let inCode = false;
  for (const ch of value) {
    if (escaped) { cell += ch; escaped = false; continue; }
    if (ch === '\\') { cell += ch; escaped = true; continue; }
    if (ch === '\x60') inCode = !inCode;
    if (ch === '|' && !inCode) { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  if (value.startsWith('|')) cells.shift();
  if (value.endsWith('|')) cells.pop();
  return cells.length >= 2 ? cells : null;
}

function parseDividerRow(line, columns) {
  const cells = splitTableRow(line);
  if (!cells || cells.length !== columns ||
      !cells.every((cell) => /^:?-{3,}:?$/.test(cell))) return null;
  return cells.map((cell) => cell.startsWith(':') && cell.endsWith(':')
    ? 'center' : cell.endsWith(':') ? 'right' : 'left');
}

export function parseMarkdownBlocks(input) {
  const lines = expandCompactTables(String(input ?? '').replace(/\r\n?/g, '\n')).split('\n');
  const blocks = [];
  let index = 0;
  const listPattern = /^(\s{0,3})([-+*]|\d+[.)])\s+(.+)$/;
  const isTableHeader = (at) => {
    const header = splitTableRow(lines[at] || '');
    return Boolean(header && parseDividerRow(lines[at + 1] || '', header.length));
  };
  const isBlockStart = (line, at) => (at !== undefined && isTableHeader(at)) ||
    /^\s{0,3}(?:`{3,}|~{3,})/.test(line) ||
    /^\s{0,3}#{1,6}\s+/.test(line) ||
    /^\s{0,3}>\s?/.test(line) ||
    listPattern.test(line) ||
    detectCodeLanguage(line) !== '' ||
    /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    if (isTableHeader(index)) {
      const headers = splitTableRow(lines[index]);
      const align = parseDividerRow(lines[index + 1], headers.length);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].trim()) {
        const cells = splitTableRow(lines[index]);
        if (!cells || cells.length !== headers.length) break;
        rows.push(cells);
        index++;
      }
      blocks.push({ type: 'table', headers, align, rows });
      continue;
    }

    const fence = /^\s{0,3}(`{3,}|~{3,})([^\s]*)\s*$/.exec(line);
    if (fence) {
      index++;
      const body = [];
      const closing = new RegExp('^\\s{0,3}' + (fence[1][0] === '`' ? '`' : '~') + '{' + fence[1].length + ',}\\s*$');
      while (index < lines.length && !closing.test(lines[index])) {
        body.push(lines[index++]);
      }
      if (index < lines.length) index++;
      blocks.push({ type: 'code', language: fence[2].replace(/[^a-z0-9+_-]/gi, ''), text: body.join('\n') });
      continue;
    }

    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      index++;
      continue;
    }

    if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push({ type: 'rule' });
      index++;
      continue;
    }

    if (/^\s{0,3}>\s?/.test(line)) {
      const parts = [];
      while (index < lines.length && /^\s{0,3}>\s?/.test(lines[index])) {
        parts.push(lines[index++].replace(/^\s{0,3}>\s?/, ''));
      }
      blocks.push({ type: 'quote', text: parts.join(' ') });
      continue;
    }

    const list = listPattern.exec(line);
    if (list) {
      const ordered = /^\d/.test(list[2]);
      const start = ordered ? Number.parseInt(list[2], 10) : 1;
      const items = [];
      while (index < lines.length) {
        const found = listPattern.exec(lines[index]);
        if (!found || /^\d/.test(found[2]) !== ordered) break;
        let text = found[3];
        index++;
        while (index < lines.length && /^\s{2,}\S/.test(lines[index]) && !listPattern.test(lines[index])) {
          text += ' ' + lines[index++].trim();
        }
        items.push(text);
      }
      blocks.push({ type: 'list', ordered, start, items });
      continue;
    }

    // Código sem fences: não transformar indentação em prosa.
    const implicitLanguage = detectCodeLanguage(line);
    if (implicitLanguage) {
      const code = [];
      while (index < lines.length && lines[index].trim() &&
          !/^\s{0,3}(?:\x60{3,}|~{3,})/.test(lines[index])) {
        code.push(lines[index++]);
      }
      blocks.push({ type: 'code', language: implicitLanguage, text: code.join('\n') });
      continue;
    }

    const paragraph = [];
    while (index < lines.length && lines[index].trim() && (!paragraph.length || !isBlockStart(lines[index], index))) {
      paragraph.push(lines[index++].trim());
    }
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
    else index++;
  }
  return blocks;
}

/** Tokeniza apenas os elementos inline mais comuns, mantendo a segurança do DOM. */
export function parseInlineTokens(input, depth = 0) {
  const str = String(input ?? '');
  const tokens = [];
  let cursor = 0;
  const append = (text) => {
    if (!text) return;
    if (tokens[tokens.length - 1]?.type === 'text') tokens[tokens.length - 1].text += text;
    else tokens.push({ type: 'text', text });
  };
  while (cursor < str.length) {
    const remaining = str.slice(cursor);
    const escaped = /^\\([\\*_`\[\]()~])/.exec(remaining);
    if (escaped) {
      append(escaped[1]);
      cursor += escaped[0].length;
      continue;
    }
    if (remaining.startsWith('`')) {
      const closing = remaining.indexOf('`', 1);
      if (closing > 1) {
        tokens.push({ type: 'code', text: remaining.slice(1, closing) });
        cursor += closing + 1;
        continue;
      }
    }

    const link = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/i.exec(remaining);
    if (link) {
      tokens.push({ type: 'link', text: link[1], href: link[2] });
      cursor += link[0].length;
      continue;
    }

    if (depth < 4) {
      const markers = [['**', 'strong'], ['__', 'strong'], ['~~', 'strike'], ['*', 'em'], ['_', 'em']];
      let consumed = false;
      for (const [mark, type] of markers) {
        if (!remaining.startsWith(mark)) continue;
        if (mark.length === 1 && remaining.startsWith(mark + mark)) continue;
        if (mark === '_' && cursor > 0 && /[\w]/.test(str[cursor - 1])) continue;
        const close = remaining.indexOf(mark, mark.length);
        if (close <= mark.length) continue;
        const inside = remaining.slice(mark.length, close);
        if (!inside.trim() || /\s$/.test(inside)) continue;
        tokens.push({ type, children: parseInlineTokens(inside, depth + 1) });
        cursor += close + mark.length;
        consumed = true;
        break;
      }
      if (consumed) continue;
    }

    append(str[cursor]);
    cursor++;
  }
  return tokens;
}

function renderInline(parent, tokens, doc) {
  for (const token of tokens) {
    if (token.type === 'text') {
      parent.appendChild(doc.createTextNode(token.text));
      continue;
    }
    if (token.type === 'code') {
      const code = doc.createElement('code');
      code.textContent = token.text;
      parent.appendChild(code);
      continue;
    }
    if (token.type === 'link') {
      const anchor = doc.createElement('a');
      anchor.href = token.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = token.text;
      parent.appendChild(anchor);
      continue;
    }
    const tag = { strong: 'strong', em: 'em', strike: 'del' }[token.type];
    if (!tag) continue;
    const element = doc.createElement(tag);
    renderInline(element, token.children, doc);
    parent.appendChild(element);
  }
}

/** Retorna um DocumentFragment; nunca insere HTML vindo do modelo. */
export function renderMarkdown(source, doc = document) {
  const fragment = doc.createDocumentFragment();
  for (const block of parseMarkdownBlocks(source)) {
    let node;
    switch (block.type) {
      case 'heading':
        node = doc.createElement('h' + Math.min(block.level, 4));
        renderInline(node, parseInlineTokens(block.text), doc);
        break;
      case 'code': {
        const language = normalizeCodeLanguage(block.language) ||
          detectCodeLanguage(block.text);
        node = doc.createElement('div');
        node.className = 'code-panel';
        const header = doc.createElement('div');
        header.className = 'code-panel-header';
        header.textContent = language
          ? labelCodeLanguage(language)
          : (block.language ? String(block.language).slice(0, 24) : 'Código');
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        if (language) code.className = 'language-' + language;
        appendHighlightedCode(code, block.text, language, doc);
        pre.appendChild(code);
        node.appendChild(header);
        node.appendChild(pre);
        break;
      }
      case 'table': {
        node = doc.createElement('div');
        node.className = 'table-scroll';
        const table = doc.createElement('table');
        const head = doc.createElement('thead');
        const headerRow = doc.createElement('tr');
        for (const [i, value] of block.headers.entries()) {
          const th = doc.createElement('th');
          th.className = 'align-' + block.align[i];
          renderInline(th, parseInlineTokens(value), doc);
          headerRow.appendChild(th);
        }
        head.appendChild(headerRow);
        table.appendChild(head);
        const body = doc.createElement('tbody');
        for (const cells of block.rows) {
          const row = doc.createElement('tr');
          for (const [i, value] of cells.entries()) {
            const td = doc.createElement('td');
            td.className = 'align-' + block.align[i];
            renderInline(td, parseInlineTokens(value), doc);
            row.appendChild(td);
          }
          body.appendChild(row);
        }
        table.appendChild(body);
        node.appendChild(table);
        break;
      }
      case 'list':
        node = doc.createElement(block.ordered ? 'ol' : 'ul');
        if (block.ordered && block.start !== 1) node.start = block.start;
        for (const item of block.items) {
          const li = doc.createElement('li');
          renderInline(li, parseInlineTokens(item), doc);
          node.appendChild(li);
        }
        break;
      case 'quote':
        node = doc.createElement('blockquote');
        renderInline(node, parseInlineTokens(block.text), doc);
        break;
      case 'rule':
        node = doc.createElement('hr');
        break;
      default:
        node = doc.createElement('p');
        renderInline(node, parseInlineTokens(block.text), doc);
    }
    fragment.appendChild(node);
  }
  return fragment;
}
