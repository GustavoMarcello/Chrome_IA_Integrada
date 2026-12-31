import { CodeAwareMarkdownStream } from './codeAwareMarkdownStream.js';

/**
 * Tradução de perguntas e histórico: preserva blocos de código,
 * indentação e tokens sintáticos. Nunca passa snippets pelo tradutor.
 */
export async function translateTextPreservingCode(input, translatePart, signal) {
  const text=String(input??'');
  if (!text.trim()) return text;
  const splitter=new CodeAwareMarkdownStream();
  const segments=[...splitter.push(text),...splitter.flush()];
  if (!segments.some(part=>part.type==='code')) return translatePart(text);

  const groups=[];
  for (const segment of segments) {
    const previous=groups[groups.length-1];
    if (previous?.type===segment.type) previous.text+=segment.text;
    else groups.push({...segment});
  }
  let translated='';
  for (const part of groups) {
    if (signal?.aborted) throw new DOMException('Cancelado','AbortError');
    if (part.type==='code' || !part.text.trim()) {
      translated+=part.text;
      continue;
    }
    const prefix=part.text.match(/^\s*/)?.[0]||'';
    const suffix=part.text.match(/\s*$/)?.[0]||'';
    const body=part.text.slice(prefix.length,part.text.length-suffix.length);
    translated+=prefix+(body ? await translatePart(body) : '')+suffix;
    if (signal?.aborted) throw new DOMException('Cancelado','AbortError');
  }
  return translated;
}
