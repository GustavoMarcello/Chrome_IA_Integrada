/**
 * Highlighting offline com DOM seguro (sem innerHTML, eval ou bibliotecas).
 * O texto-fonte é mantido integralmente, inclusive identação e caracteres.
 */
const KEYWORDS = new Set([
  'async','await','break','case','catch','class','const','continue','def','del',
  'do','else','elif','enum','except','export','extends','false','False','finally',
  'for','from','func','function','if','import','in','interface','is','lambda',
  'let','match','new','None','null','package','pass','private','protected',
  'public','raise','return','self','static','struct','super','switch','then',
  'this','throw','true','True','try','type','typeof','using','var','void',
  'while','with','yield','SELECT','FROM','WHERE','INSERT','INTO','UPDATE',
  'DELETE','CREATE','TABLE','JOIN','ON','AND','OR','ORDER','BY','GROUP',
  'LIMIT','VALUES','AS','NOT','NULL','select','from','where','insert','into',
  'update','delete','create','table','join','on','and','or','order','by',
  'group','limit','values','as','not'
]);
function tokenPattern(language) {
  const comments = language === 'sql' ? '--[^\\n]*|/\\*[\\s\\S]*?\\*/'
    : ['python','bash','powershell','ruby','yaml'].includes(language)
      ? '#[^\\n]*'
      : '//[^\\n]*|/\\*[\\s\\S]*?\\*/';
  const strings = '"(?:\\\\.|[^"\\\\])*"|\\x27(?:\\\\.|[^\\x27\\\\])*\\x27';
  const tags = language === 'html' ? '<\\/?[a-zA-Z][\\w:-]*' : '(?!)';
  return new RegExp('('+comments+')|('+strings+')|('+tags+')|\\b([A-Za-z_$][\\w$]*)\\b|\\b(\\d+(?:\\.\\d+)?)\\b','g');
}
export function appendHighlightedCode(parent, source, language, doc) {
  const value=String(source??'');
  const pattern=tokenPattern(language);
  let previous=0, match;
  const plain=(part)=>{if(part)parent.appendChild(doc.createTextNode(part));};
  while((match=pattern.exec(value))) {
    plain(value.slice(previous,match.index));
    const raw=match[0];
    const kind=match[1]?'comment':match[2]?'string':match[3]?'tag':
      match[5]?'number':KEYWORDS.has(raw)?'keyword':'';
    if(kind) {
      const span=doc.createElement('span');
      span.className='syntax-'+kind;
      span.textContent=raw;
      parent.appendChild(span);
    } else plain(raw);
    previous=pattern.lastIndex;
  }
  plain(value.slice(previous));
}
