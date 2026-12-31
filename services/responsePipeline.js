import { SentenceBuffer, ProgressiveTranslation, StreamAccumulator, removeDuplicateTranslation } from './translationStreamService.js';
import { CodeAwareMarkdownStream } from './codeAwareMarkdownStream.js';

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
  for await (const chunk of stream) {
    if (signal.aborted) throw new DOMException('Cancelado','AbortError');
    if (progressive?.error) throw progressive.error;
    const delta = accumulator.push(chunk);
    if (!delta) continue;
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
  const response=accumulator.text;
  if (!response.trim()) throw new Error('O modelo não retornou resposta.');

  const finalSource=removeDuplicateTranslation(response,{allowTranslation:wantsTranslation,streaming:false});
  let finalText=finalSource;
  if (progressive) {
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
  return {finalText,finalSource,rawResponse:response};
}
