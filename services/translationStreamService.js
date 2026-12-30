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

  /**
   * Código cru: não passar pela Translator API nem remover indentação.
   * Usa a mesma fila para manter a ordem entre prosa traduzida e código.
   */
  enqueueRaw(source) {
    if (!source) return;
    this.queue = this.queue.then(() => {
      if (this.error || this.signal?.aborted) return;
      this.text += source;
      this.onProgress(this.text);
    });
  }

  async finish() {
    await this.queue;
    if (this.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (this.error) throw this.error;
    return this.text.trimEnd();
  }
}

/**
 * A versão atual da Prompt API entrega incrementos, mas builds antigos
 * devolveram snapshots acumulados. Aceitamos ambos sem duplicar a saída.
 */
export class StreamAccumulator {
  constructor() {
    this.text = '';
    this.mode = 'unknown';
  }

  push(chunk) {
    const value = String(chunk ?? '');
    if (!value) return '';
    if (this.text.length >= 3 && value.startsWith(this.text) && value.length > this.text.length) {
      const delta = value.slice(this.text.length);
      this.text = value;
      this.mode = 'snapshot';
      return delta;
    }
    if (this.mode === 'snapshot' && this.text.length >= 3 && this.text.startsWith(value)) return '';
    this.text += value;
    if (this.mode === 'snapshot') this.mode = 'delta';
    return value;
  }
}

/** Restringe o filtro a uma seção de tradução claramente repetida.
 * Não apaga conteúdo apenas por existir a palavra "tradução".
 */
export function removeDuplicateTranslation(input, { allowTranslation = false, streaming = false } = {}) {
  const text = String(input ?? '');
  if (allowTranslation || text.length < 85) return text;

  // A marcação precisa estar sozinha em uma linha; uma explicação normal
  // como "Tradução: é o processo..." não é tratada como duplicação.
  const label = /(?:^|\n)[ \t]*(?:(?:-{3,}|_{3,})[ \t]*\n[ \t]*)?(?:\*\*)?(?:tradução|traducao|translation|translated version)(?:\*\*)?[ \t]*:[ \t]*(?:\n|$)/gim;
  let match;
  while ((match = label.exec(text)) !== null) {
    const before = text.slice(0, match.index).replace(/[ \t\r\n-]+$/, '').trim();
    const after = text.slice(match.index + match[0].length).trim();
    if (before.length < 70) continue;
    const clean = (value) => value.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\*_#`~\[\](){}:;.,!?–—-]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const a = clean(before);
    const b = clean(after);
    if (a.length < 60) continue;
    if (!b) return before; // Remove um cabeçalho solto no fim da resposta.
    if (b.length >= 20 && a.startsWith(b.slice(0, Math.min(b.length, 75)))) return before;
    // Não mascarar uma seção distinta, mesmo que seja titulada Tradução.
  }
  return text;
}
