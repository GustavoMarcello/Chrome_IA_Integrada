import { detectCodeLanguage } from './codeLanguage.js';

/** Separador incremental: nenhuma linha de código é enviada ao tradutor. */
export class CodeAwareMarkdownStream {
  constructor() {
    this.pending='';
    this.atLineStart=true;
    this.explicitFence=null;
    this.implicitFence=false;
  }

  push(chunk) {
    this.pending+=String(chunk??'');
    const result=[];
    let end;
    while ((end=this.pending.indexOf('\n'))!==-1) {
      const line=this.pending.slice(0,end+1);
      this.pending=this.pending.slice(end+1);
      result.push(...this.processLine(line));
      this.atLineStart=true;
    }
    // Libera frases de prosa antes do newline, mas conserva possíveis aberturas
    // de fences e inícios de código até a linha ficar completa.
    if (!this.explicitFence && !this.implicitFence && this.pending &&
        (!this.atLineStart || !/^ {0,3}(?:\x60|~|def\b|class\b|from\b|import\b|const\b|let\b|var\b|function\b|#include\b|SELECT\b|CREATE\b|<)/i.test(this.pending))) {
      const sentence=/[.!?](?:["')\]]?)[ \t]+/g;
      let match,last=0;
      while ((match=sentence.exec(this.pending)))last=sentence.lastIndex;
      if(last) {
        result.push({type:'text',text:this.pending.slice(0,last)});
        this.pending=this.pending.slice(last);
        this.atLineStart=false;
      }
    }
    return result;
  }

  processLine(line) {
    const trimmed=line.replace(/\r?\n$/,'');
    const fence=/^\s{0,3}(\x60{3,}|~{3,})\s*([\w+#.-]*)\s*$/.exec(trimmed);
    if(this.explicitFence) {
      const closing=new RegExp('^\\s{0,3}'+this.explicitFence.char+'{'+this.explicitFence.length+',}\\s*$');
      if(closing.test(trimmed))this.explicitFence=null;
      return [{type:'code',text:line}];
    }
    if(this.implicitFence) {
      if(!trimmed.trim()) {
        this.implicitFence=false;
        return [{type:'code',text:'\x60\x60\x60\n'},{type:'text',text:line}];
      }
      return [{type:'code',text:line}];
    }
    if(this.atLineStart && fence) {
      this.explicitFence={char:fence[1][0],length:fence[1].length};
      return [{type:'code',text:line}];
    }
    if(this.atLineStart) {
      const language=detectCodeLanguage(trimmed);
      if(language) {
        this.implicitFence=true;
        return [{type:'code',text:'\x60\x60\x60'+language+'\n'+line}];
      }
    }
    return [{type:'text',text:line}];
  }

  flush() {
    const segments=[];
    if(this.pending) {
      segments.push(...this.processLine(this.pending));
      this.pending='';
    }
    if(this.implicitFence) {
      segments.push({type:'code',text:'\n\x60\x60\x60'});
      this.implicitFence=false;
    }
    return segments;
  }
}
