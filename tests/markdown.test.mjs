import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdownBlocks, parseInlineTokens, renderMarkdown } from '../services/markdownService.js';

test('parágrafos, títulos, listas e código de múltiplas linhas são identificados', () => {
  const blocks = parseMarkdownBlocks('# Título\n\nTexto **forte**.\n\n- Primeiro\n- Segundo\n\n```js\nconst x = 1;\n```');
  assert.deepEqual(blocks.map(b => b.type), ['heading', 'paragraph', 'list', 'code']);
  assert.deepEqual(blocks[2].items, ['Primeiro', 'Segundo']);
  assert.equal(blocks[3].text, 'const x = 1;');
});
test('Markdown inline preserva negrito, itálico, código e links seguros', () => {
  const nodes = parseInlineTokens('Um **negrito** e *itálico*, `x` [Docs](https://example.com)');
  assert.ok(nodes.some(n => n.type === 'strong'));
  assert.ok(nodes.some(n => n.type === 'em'));
  assert.ok(nodes.some(n => n.type === 'code'));
  assert.ok(nodes.some(n => n.type === 'link'));
});
test('nunca converte javascript: em links clicáveis', () => {
  const tokens = parseInlineTokens('[clique](javascript:alert(1))');
  assert.ok(!tokens.some(token => token.type === 'link'));
});
test('não injeta HTML arbitrário: usa apenas elementos DOM e textContent', () => {
  const mk = (tag) => ({
    tag, children: [], attributes: {}, textContent: '', appendChild(n) { this.children.push(n); },
    set href(v) { this.attributes.href = v; }, set target(v) { this.attributes.target = v; },
    set rel(v) { this.attributes.rel = v; }, set className(v) { this.attributes.className = v; }
  });
  const fakeDoc = { createElement: mk, createTextNode: (text) => ({ text }), createDocumentFragment: () => mk('fragment') };
  const doc = renderMarkdown('**Oi** <script>alert(1)</script>\n\n[Site](https://example.com)', fakeDoc);
  assert.equal(doc.tag, 'fragment');
  assert.ok(doc.children.length >= 2);
  assert.ok(!JSON.stringify(doc).includes('"tag":"script"'));
  assert.ok(JSON.stringify(doc).includes('script'));
});
test('bloco em streaming sem fechamento não quebra o parser', () => {
  const blocks = parseMarkdownBlocks('Resposta\n\n```python\nprint("oi")');
  assert.equal(blocks[1].type, 'code');
  assert.equal(blocks[1].text, 'print("oi")');
});


test('renderiza tabela Markdown válida com alinhamento e células inline', () => {
  const blocks = parseMarkdownBlocks('| Nome | Descrição |\n| :--- | ---: |\n| **Alice** | 5 |\n| Bob | 8 |');
  assert.deepEqual(blocks.map((b) => b.type), ['table']);
  assert.deepEqual(blocks[0].headers, ['Nome', 'Descrição']);
  assert.deepEqual(blocks[0].align, ['left', 'right']);
  assert.deepEqual(blocks[0].rows, [['**Alice**', '5'], ['Bob', '8']]);
});

test('corrige tabela compactada em uma linha e preserva texto inicial', () => {
  const blocks = parseMarkdownBlocks('Veja os elementos: | Elemento | Descrição | | --- | --- | | Pessoas | Pai e mãe | | Produto | **Queijo** |');
  assert.deepEqual(blocks.map((b) => b.type), ['paragraph', 'table']);
  assert.equal(blocks[1].rows.length, 2);
  assert.equal(blocks[1].rows[1][1], '**Queijo**');
});

test('não interpreta pipes de prosa como tabela', () => {
  assert.deepEqual(parseMarkdownBlocks('O operador a | b funciona.').map(b=>b.type), ['paragraph']);
});


test('renderiza tabela real pelo DOM sem interpretar HTML arbitrário', () => {
  const mk = (tag) => ({
    tag, style: {}, children: [], attributes: {}, textContent: '',
    appendChild(n) { this.children.push(n); },
    set className(v) { this.attributes.className = v; }
  });
  const fakeDoc = {
    createElement: mk,
    createTextNode: (text) => ({ text }),
    createDocumentFragment: () => mk('fragment')
  };
  const doc = renderMarkdown('| A | B |\n| --- | --- |\n| <img src=x onerror=alert(1)> | **seguro** |', fakeDoc);
  const outer = doc.children[0];
  assert.equal(outer.attributes.className, 'table-scroll');
  assert.equal(outer.children[0].tag, 'table');
  assert.equal(outer.children[0].children[0].tag, 'thead');
  assert.equal(outer.children[0].children[1].tag, 'tbody');
  const header = outer.children[0].children[0].children[0];
  assert.equal(header.children[0].attributes.className, 'align-left');
  assert.equal(header.children[1].attributes.className, 'align-left');
  assert.equal(header.children[0].style.textAlign, undefined, 'CSP proíbe estilos inline');
  assert.ok(!JSON.stringify(doc).includes('"tag":"img"'));
  assert.ok(JSON.stringify(doc).includes('onerror=alert(1)'));
});
