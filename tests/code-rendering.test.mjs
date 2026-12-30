import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdownBlocks, renderMarkdown } from '../services/markdownService.js';
import { appendHighlightedCode } from '../services/syntaxHighlight.js';

function fakeDocument() {
  const created=[];
  const element=(tag)=>{
    created.push(tag);
    return {
      tag,children:[],textContent:'',className:'',
      appendChild(node){this.children.push(node);}
    };
  };
  return {
    created,
    createElement:element,
    createTextNode:(text)=>({text}),
    createDocumentFragment:()=>element('fragment')
  };
}
function findText(node) {
  if('text' in node) return node.text;
  if(node.children.length) return node.children.map(findText).join('');
  return node.textContent||'';
}

test('Python explícito mostra linguagem, cores e mantém código copiável',()=>{
  const doc=fakeDocument();
  const source='class Usuario:\n    def __init__(self, nome):\n        self.nome = "Ana"';
  const root=renderMarkdown('\x60\x60\x60python\n'+source+'\n\x60\x60\x60',doc);
  const card=root.children[0];
  assert.equal(card.className,'code-panel');
  assert.equal(card.children[0].textContent,'Python');
  const code=card.children[1].children[0];
  assert.equal(code.className,'language-python');
  assert.equal(findText(code),source);
  assert.ok(code.children.some(x=>x.className==='syntax-keyword'));
});

test('detecta linguagem no bloco Markdown quando o modelo omite etiqueta',()=>{
  const doc=fakeDocument();
  const root=renderMarkdown('\x60\x60\x60\nconst x = 3;\n\x60\x60\x60',doc);
  assert.equal(root.children[0].children[0].textContent,'JavaScript');
});

test('detecta snippets sem Markdown e mantém explicações em parágrafos',()=>{
  const blocks=parseMarkdownBlocks('Exemplo:\n\ndef hello(nome):\n    return nome\n\nFim.');
  assert.deepEqual(blocks.map(x=>x.type),['paragraph','code','paragraph']);
  assert.equal(blocks[1].language,'python');
  assert.equal(blocks[1].text,'def hello(nome):\n    return nome');
});

test('nunca cria scripts HTML mesmo em blocos com tags executáveis',()=>{
  const doc=fakeDocument();
  const root=renderMarkdown('\x60\x60\x60html\n<script>alert("x")</script>\n\x60\x60\x60',doc);
  assert.equal(root.children[0].children[0].textContent,'HTML');
  assert.equal(doc.created.includes('script'),false);
});

test('realce não altera fonte SQL e funciona totalmente offline',()=>{
  const doc=fakeDocument();
  const el=doc.createElement('code');
  const sql='SELECT id FROM users WHERE id = 123;';
  appendHighlightedCode(el,sql,'sql',doc);
  assert.equal(findText(el),sql);
  assert.ok(el.children.some(x=>x.className==='syntax-keyword'));
});
