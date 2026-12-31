import { SentenceBuffer, ProgressiveTranslation, StreamAccumulator, removeDuplicateTranslation } from './translationStreamService.js';
import { CodeAwareMarkdownStream } from './codeAwareMarkdownStream.js';
import { detectGenerationLoop } from './generationLoopGuard.js';

/** Executa o pós-processamento de streaming independentemente do provedor. */
export async function collectModelResponse({
  stream, languageService, original, targetLanguage, detectedLanguage,
  signal, onToken, onStatus
}) {
  let lastDisplayed = '';
  const publish = (value) => {
    if (value !== lastDisplayed) {
      lastDisplayed = value;
      onToken(value, true);
    }
  };
  const wantsTranslation = /\b(translate|translation|traduza|traduzir|tradução|traducao|traduce|traducción)\b/i.test(original);
  const needsTranslation = detectedLanguage !== targetLanguage;
  onStatus(needsTranslation ? 'Gerando e traduzindo a resposta…' : 'Gerando resposta…');

  const sentenceBuffer = new SentenceBuffer();
  const codeStream = new CodeAwareMarkdownStream();
  const progressive = needsTranslation
    ? new ProgressiveTranslation(
        (piece) => languageService.translate(piece,targetLanguage,detectedLanguage,onStatus,signal),
        (partial) => {
          if (signal.aborted) return;
          publish(removeDuplicateTranslation(partial,{allowTranslation:wantsTranslation,streaming:true}));
          onStatus('Gerando e traduzindo resposta…');
        },
        signal
      )
    : null;

  const accumulator = new StreamAccumulator();
  let repetition = null;
  let nextLoopCheck = 80;
  for await (const chunk of stream) {
    if (signal.aborted) throw new DOMException('Cancelado','AbortError');
    if (progressive?.error) throw progressive.error;
    const delta = accumulator.push(chunk);
    if (!delta) continue;
    if (accumulator.text.length >= nextLoopCheck) {
      repetition = detectGenerationLoop(accumulator.text);
      nextLoopCheck = accumulator.text.length + 64;
      if (repetition) break;
    }
    if (progressive) {
      for (const part of codeStream.push(delta)) {
        if (part.type === 'code') {
          const rest = sentenceBuffer.flush();
          if (rest.trim()) progressive.enqueue(rest);
          progressive.enqueueRaw(part.text);
        } else {
          for (const sentence of sentenceBuffer.push(part.text)) progressive.enqueue(sentence);
        }
      }
    } else {
      publish(removeDuplicateTranslation(accumulator.text,{allowTranslation:wantsTranslation,streaming:true}));
    }
  }
  const response=repetition
    ? accumulator.text.slice(0, repetition.cutAt).trimEnd()
    : accumulator.text;
  if (!response.trim()) {
    if (repetition) throw new Error('O modelo entrou em um ciclo sem produzir uma resposta confiável. Reformule a pergunta ou escolha um modelo maior.');
    throw new Error('O modelo não retornou resposta.');
  }

  const finalSource=removeDuplicateTranslation(response,{allowTranslation:wantsTranslation,streaming:false});
  let finalText=finalSource;
  if (progressive && repetition) {
    // Descartamos a tradução incremental, que pode conter trechos inválidos.
    await progressive.finish();
    finalText = await languageService.translate(finalSource, targetLanguage, detectedLanguage, onStatus, signal);
  } else if (progressive) {
    for (const part of codeStream.flush()) {
      if (part.type === 'code') {
        const rest = sentenceBuffer.flush();
        if (rest.trim()) progressive.enqueue(rest);
        progressive.enqueueRaw(part.text);
      } else {
        for (const sentence of sentenceBuffer.push(part.text)) progressive.enqueue(sentence);
      }
    }
    const remainder=sentenceBuffer.flush();
    if (remainder.trim()) progressive.enqueue(remainder);
    onStatus('Concluindo a tradução…');
    finalText=removeDuplicateTranslation(await progressive.finish(),{allowTranslation:wantsTranslation,streaming:false});
  }
  if (signal.aborted) throw new DOMException('Cancelado','AbortError');
  publish(finalText);
  return {finalText,finalSource,rawResponse:accumulator.text,
    repetitionDetected: Boolean(repetition)};
}
