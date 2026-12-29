/**
 * Divide texto que chega por streaming em frases estáveis para tradução local.
 * Se uma frase nunca terminar, libera um trecho maior após o limite flexível.
 * O buffer não depende do Chrome, permitindo testes de unidade com Node.js.
 */
export class SentenceBuffer {
  constructor({ softLimit = 220, minSoftLimit = 95 } = {}) {
    this.pending = '';
    this.softLimit = softLimit;
    this.minSoftLimit = minSoftLimit;
  }

  push(chunk) {
    this.pending += String(chunk ?? '');
    const ready = [];
    // Pontuação seguida de espaço, fim de bloco ou quebras de linha.
    // Não traduzimos partes menores do que uma frase completa, salvo textos longos.
    while (this.pending) {
      const match = /[.!?。！？](?:["'”’）)]?)(?:[ \t]+|$)|\n+/.exec(this.pending);
      if (match && match.index + match[0].length > 0) {
        const end = match.index + match[0].length;
        ready.push(this.pending.slice(0, end));
        this.pending = this.pending.slice(end);
        continue;
      }
      if (this.pending.length >= this.softLimit) {
        let end = this.pending.lastIndexOf(' ', this.softLimit);
        if (end < this.minSoftLimit) end = this.softLimit;
        else end++;
        ready.push(this.pending.slice(0, end));
        this.pending = this.pending.slice(end);
        continue;
      }
      break;
    }
    return ready.filter((s) => s.trim().length > 0);
  }

  flush() {
    const rest = this.pending;
    this.pending = '';
    return rest;
  }
}

/**
 * Encadeia traduções em ordem: evita embaralhar frases quando a tradução de uma
 * frase anterior termina depois da seguinte. A interface recebe cada resultado.
 */
export class ProgressiveTranslation {
  constructor(translate, onProgress, signal) {
    this.translate = translate;
    this.onProgress = onProgress;
    this.signal = signal;
    this.text = '';
    this.error = null;
    this.queue = Promise.resolve();
    this.count = 0;
  }

  enqueue(source) {
    if (!source.trim()) return;
    this.queue = this.queue.then(async () => {
      if (this.error || this.signal?.aborted) return;
      try {
        const suffix = source.match(/\s+$/)?.[0] || '';
        const translated = await this.translate(source.trim());
        if (this.signal?.aborted) return;
        if (!translated?.trim()) throw new Error('O tradutor retornou uma frase vazia.');
        // Preserva separação entre frases, sem duplicar espaços de forma invisível.
        const separator = suffix || ' ';
        this.text += translated.trimEnd() + separator;
        this.count++;
        this.onProgress(this.text.trimEnd());
      } catch (error) {
        this.error = error;
      }
    });
  }

  async finish() {
    await this.queue;
    if (this.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (this.error) throw this.error;
    return this.text.trimEnd();
  }
}
