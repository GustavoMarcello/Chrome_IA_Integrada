const ALIASES = Object.freeze({
  py:'python',python3:'python',js:'javascript',node:'javascript',nodejs:'javascript',
  jsx:'javascript',mjs:'javascript',ts:'typescript',tsx:'typescript',
  sh:'bash',shell:'bash',zsh:'bash',ps1:'powershell',yml:'yaml',htm:'html',
  xml:'html',csharp:'csharp','c#':'csharp',cpp:'cpp','c++':'cpp',cc:'cpp',
  rs:'rust',golang:'go',rb:'ruby',postgres:'sql',postgresql:'sql',
  dockerfile:'docker',txt:'text',plaintext:'text'
});
const LANGUAGES = new Set([
  'python','javascript','typescript','java','c','cpp','csharp','go','rust',
  'ruby','php','bash','powershell','sql','html','css','json','yaml',
  'markdown','docker','swift','kotlin','dart','r','lua','text'
]);
const LABELS = Object.freeze({
  python:'Python',javascript:'JavaScript',typescript:'TypeScript',java:'Java',
  c:'C',cpp:'C++',csharp:'C#',go:'Go',rust:'Rust',ruby:'Ruby',
  php:'PHP',bash:'Bash',powershell:'PowerShell',sql:'SQL',html:'HTML',
  css:'CSS',json:'JSON',yaml:'YAML',markdown:'Markdown',docker:'Dockerfile',
  swift:'Swift',kotlin:'Kotlin',dart:'Dart',r:'R',lua:'Lua',text:'Texto'
});
export function normalizeCodeLanguage(value) {
  const raw=String(value||'').toLowerCase().trim().replace(/[^a-z0-9+#_-]/g,'');
  const id=ALIASES[raw]||raw;
  return LANGUAGES.has(id)?id:'';
}
export function labelCodeLanguage(language) {
  return LABELS[normalizeCodeLanguage(language)] || 'Código';
}
export function detectCodeLanguage(text) {
  const s=String(text||'').trim();
  if (!s) return '';
  if (/^\s*(?:#!.*\b(?:bash|sh)\b|\$\s+(?:npm|git|python|node)\b)/m.test(s)) return 'bash';
  if (/^\s*(?:def\s+\w+\s*\(|class\s+\w+(?:\([^)]*\))?\s*:|from\s+[\w.]+\s+import\s+|print\s*\(|self\.\w+\s*=)/m.test(s)) return 'python';
  if (/^\s*(?:interface\s+\w+\s*{|type\s+\w+\s*=|(?:const|let)\s+\w+\s*:\s*(?:string|number|boolean)\b)/m.test(s)) return 'typescript';
  if (/^\s*(?:const|let|var)\s+[\w$]+\s*=|^\s*(?:async\s+)?function\s+\w+\s*\(|=>\s*[{(]|console\.(?:log|warn|error)\s*\(/m.test(s)) return 'javascript';
  if (/^\s*(?:public\s+(?:static\s+)?class\s+\w+|System\.out\.println\s*\()/m.test(s)) return 'java';
  if (/^\s*(?:using\s+System\s*;|namespace\s+\w+\s*{|Console\.WriteLine\s*\()/m.test(s)) return 'csharp';
  if (/^\s*(?:#include\s*[<"]|std::|int\s+main\s*\()/m.test(s)) return 'cpp';
  if (/^\s*(?:package\s+main\b|func\s+\w+\s*\(|fmt\.Println\s*\()/m.test(s)) return 'go';
  if (/^\s*(?:fn\s+\w+\s*\(|let\s+mut\s+|println!\s*\()/m.test(s)) return 'rust';
  if (/^\s*(?:SELECT\b.+\bFROM\b|INSERT\s+INTO\b|CREATE\s+TABLE\b|UPDATE\b.+\bSET\b)/im.test(s)) return 'sql';
  if (/^\s*(?:<!DOCTYPE\s+html|<html\b|<(?:div|section|script|p|h[1-6]|body)\b)/im.test(s)) return 'html';
  if (/^\s*[.#]?[a-zA-Z][\w.#\s:>+[\]="'~-]*\s*\{\s*(?:[\w-]+\s*:)?/m.test(s) && /[\w-]+\s*:\s*[^;{}]+;/.test(s)) return 'css';
  if (/^\s*\{\s*"[^"]+"\s*:/.test(s) || /^\s*\[\s*\{\s*"[^"]+"\s*:/.test(s)) return 'json';
  if (/^\s*(?:\$[\w-]+\s*=|Write-Host\s+|Get-[A-Za-z]+\s+)/m.test(s)) return 'powershell';
  if (/^\s*(?:echo\s+|export\s+[A-Z_]+=|npm\s+(?:install|start|test)\b|git\s+\w+\b)/m.test(s)) return 'bash';
  if (/^\s*(?:<\?php|echo\s+\$[\w]+)/m.test(s)) return 'php';
  return '';
}
