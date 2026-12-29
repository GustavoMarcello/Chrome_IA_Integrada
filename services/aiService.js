import { LanguageService } from './languageService.js?v=chat-ui-20261229-4';
import { SentenceBuffer, ProgressiveTranslation } from './translationStreamService.js?v=chat-ui-20261229-4';

export function buildSystemInstruction({ language, answerLength = 'short', translateOutput = false }) {
  const lengthRules = {
    short: 'Default to 2-4 short sentences, about 60-100 words at most for ordinary questions. Use simple everyday language, avoid jargon, and answer the question immediately. No long introductions, repetitions, or exhaustive lists. At most 3 short bullets when useful.',
    balanced: 'Give a clear, moderately detailed answer, usually 1-3 short paragraphs or up to 5 bullets. Avoid unnecessary jargon and tangents.',
    detailed: 'Provide thorough detail when useful, using readable sections, examples and explanations without needless repetition.'
  };
  const formatRule = translateOutput
    ? 'Your response will be translated sentence by sentence to another language. Write normal plain-text sentences with correct punctuation. Do not use Markdown markers such as **, #, backticks or inline code fences, as those will be broken by translation. Use a short numbered list only when necessary.'
    : 'You may use simple Markdown (short headings, bullets, bold or code blocks) only when it makes the answer easier to read. Do not over-format.';
  return [
    'You are a helpful local AI assistant. Continue the conversation using the previous messages as context.',
    'Respond in ' + language + '.',
    lengthRules[answerLength] || lengthRules.short,
    'If the user explicitly asks for step-by-step instructions, full source code, or a detailed explanation, prioritize completing that request rather than rigidly limiting length.',
    'Do not invent facts, URLs, citations or capabilities.',
    formatRule
  ].join(' ');
}

export const SAMPLING_MODES = [
  'most-predictable', 'predictable', 'slightly-predictable',
  'balanced', 'slightly-creative', 'creative', 'most-creative'
];

export function approximateSampling(temperature) {
  const value = Math.max(0, Math.min(2, Number(temperature) || 0));
  return SAMPLING_MODES[Math.round(value / 2 * (SAMPLING_MODES.length - 1))];
}

export function selectRecentContext(messages, maxCharacters = 14000, maxMessages = 24) {
  const chosen = [];
  let characters = 0;
  for (let i = messages.length - 1; i >= 0 && chosen.length < maxMessages; i--) {
    const item = messages[i];
    if (!item?.text && !item?.images?.length) continue;
    const cost = (item.modelText || item.text || '').length + 50;
    if (characters + cost > maxCharacters && chosen.length) break;
    chosen.unshift(item);
    characters += cost;
  }
  // Um histórico válido começa por uma mensagem do usuário, não por uma resposta isolada.
  while (chosen.length && chosen[0].role === 'assistant') chosen.shift();
  // O histórico completo continua salvo; somente a parte recente cabe no contexto do modelo.
  return chosen;
}

export class AIService {
  constructor(languageService = new LanguageService()) {
    this.languages = languageService;
    this.session = null;
    this.extensionParams = null;
    this.isExtension = Boolean(globalThis.chrome?.runtime?.id);
    this.needsDownload = false;
    this.preparationPromise = null;
  }

  async checkRequirements() {
    if (!globalThis.isSecureContext) return {
      ready: false,
      text: 'Use http://localhost:8080 (ou HTTPS). O modelo exige contexto seguro.'
    };
    if (!('LanguageModel' in globalThis)) return {
      ready: false,
      text: 'Prompt API não encontrada. Ative chrome://flags/#prompt-api e reinicie o Chrome.'
    };
    try {
      const availability = await LanguageModel.availability({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }]
      });
      this.needsDownload = availability === 'downloadable' || availability === 'downloading';
      return {
        ready: availability !== 'unavailable',
        text: availability === 'available' ? 'Modelo local pronto' :
          availability === 'unavailable' ? 'Modelo indisponível neste computador' :
          'Modelo ' + availability + ' — o download pode começar no primeiro envio'
      };
    } catch (error) {
      return { ready: false, text: 'Falha ao consultar modelo: ' + error.message };
    }
  }

  prepareModel(onStatus = () => {}) {
    // Começa a criação no clique do usuário: o Chrome exige ativação do usuário
    // para iniciar o primeiro download, antes de operações assíncronas de storage/tradução.
    if (!this.needsDownload) return Promise.resolve();
    if (!this.preparationPromise) {
      this.preparationPromise = LanguageModel.create({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            onStatus('Baixando modelo local: ' + Math.round(event.loaded * 100) + '%');
          });
        }
      }).then((session) => {
        session.destroy();
        this.needsDownload = false;
      }).catch((error) => {
        this.preparationPromise = null;
        throw error;
      });
      // Evita rejeição não tratada antes de generate() aguardar o resultado.
      this.preparationPromise.catch(() => {});
    }
    return this.preparationPromise;
  }

  async getParameterCapabilities() {
    if (this.isExtension && typeof LanguageModel?.params === 'function') {
      try {
        this.extensionParams = await LanguageModel.params();
        return { numeric: true, params: this.extensionParams };
      } catch (error) {
        console.warn('Parâmetros numéricos indisponíveis:', error.message);
      }
    }
    return { numeric: false, params: null };
  }

  getSamplingOptions(settings) {
    if (this.extensionParams) {
      const params = this.extensionParams;
      return {
        temperature: Math.max(0, Math.min(params.maxTemperature, settings.temperature)),
        topK: Math.max(1, Math.min(params.maxTopK, settings.topK))
      };
    }
    return { samplingMode: approximateSampling(settings.temperature) };
  }

  async generate({ userMessage, priorMessages, settings, signal, onToken, onStatus, modelPreparation }) {
    if (!('LanguageModel' in globalThis)) throw new Error('Prompt API indisponível.');
    const original = userMessage.text || (userMessage.images?.length ? 'Descreva esta imagem e ajude com ela.' : '');
    const detectedLanguage = await this.languages.detect(original);
    let targetLanguage = this.languages.modelLanguage(detectedLanguage);
    if (targetLanguage !== 'en') {
      try {
        const directOptions = {
          expectedInputs: [
            { type: 'text', languages: ['en', targetLanguage] },
            ...(userMessage.images?.length || priorMessages.some(m => m.images?.length) ? [{ type: 'image' }] : [])
          ],
          expectedOutputs: [{ type: 'text', languages: [targetLanguage] }]
        };
        if (await LanguageModel.availability(directOptions) === 'unavailable') {
          targetLanguage = 'en';
        }
      } catch {
        targetLanguage = 'en';
      }
    }
    if (modelPreparation) await modelPreparation;
    const translateStatus = (text) => onStatus(text);
    const question = detectedLanguage === targetLanguage
      ? original
      : await this.languages.translate(original, detectedLanguage, targetLanguage, translateStatus, signal);

    userMessage.modelText = question;
    userMessage.modelLanguage = targetLanguage;

    const recent = selectRecentContext(priorMessages);
    const history = [];
    // Reaproveita até duas imagens recentes; o restante fica no histórico visual e textual.
    let historicImages = 0;
    for (const message of recent) {
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
      const text = await this.languages.translateHistoricalMessage(message, targetLanguage, translateStatus, signal);
      if (!text && !message.images?.length) continue;
      const parts = [{ type: 'text', value: text || 'Image attached.' }];
      if (message.role === 'user' && historicImages < 2) {
        for (const image of (message.images || [])) {
          if (historicImages >= 2) break;
          parts.push({ type: 'image', value: image.blob });
          historicImages++;
        }
      }
      history.push({ role: message.role, content: parts.length === 1 ? parts[0].value : parts });
    }

    const hasImages = Boolean(userMessage.images?.length || historicImages);
    const expectedInputs = [{ type: 'text', languages: targetLanguage === 'en' ? ['en'] : ['en', targetLanguage] }];
    if (hasImages) expectedInputs.push({ type: 'image' });
    const expectedOutputs = [{ type: 'text', languages: [targetLanguage] }];
    const baseOptions = { expectedInputs, expectedOutputs };
    const sampling = this.getSamplingOptions(settings);

    let availabilityOptions = { ...baseOptions, ...sampling };
    let samplingEnabled = true;
    try {
      const availability = await LanguageModel.availability(availabilityOptions);
      if (availability === 'unavailable' && !this.extensionParams) {
        availabilityOptions = baseOptions;
        samplingEnabled = false;
      } else if (availability === 'unavailable') {
        throw new Error('Modelo ou idioma indisponível. Confira os requisitos e as flags.');
      }
    } catch (error) {
      if (this.extensionParams) throw error;
      availabilityOptions = baseOptions;
      samplingEnabled = false;
    }

    const initialPrompts = [
      {
        role: 'system',
        content: buildSystemInstruction({
          language: this.languages.label(targetLanguage),
          answerLength: settings.answerLength || 'short',
          translateOutput: detectedLanguage !== targetLanguage
        })
      },
      ...history
    ];

    const promptParts = [{ type: 'text', value: question }];
    for (const image of userMessage.images || []) promptParts.push({ type: 'image', value: image.blob });
    let response = '';

    try {
      onStatus('Preparando modelo local…');
      const options = {
        ...availabilityOptions,
        initialPrompts,
        signal,
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            onStatus('Baixando modelo: ' + Math.round(event.loaded * 100) + '%');
          });
        }
      };
      try {
        this.session = await LanguageModel.create(options);
      } catch (error) {
        if (error.name !== 'QuotaExceededError' || history.length < 2) throw error;
        // Conversas grandes continuam no IndexedDB; reduz-se só o contexto do modelo.
        onStatus('Ajustando histórico ao limite de contexto do modelo…');
        this.session = await LanguageModel.create({
          ...options,
          initialPrompts: [initialPrompts[0], ...history.slice(-Math.floor(history.length / 2))]
        });
      }
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');

      const needsTranslation = detectedLanguage !== targetLanguage;
      onStatus(needsTranslation
        ? 'Gerando resposta e traduzindo frases…'
        : 'Gerando resposta em ' + this.languages.label(targetLanguage) + '…');

      // O promptStreaming devolve partes em ordem. Não é possível exibir português
      // token por token com o Gemini Nano; traduzimos cada frase assim que completa.
      const sentenceBuffer = new SentenceBuffer();
      const progressive = needsTranslation
        ? new ProgressiveTranslation(
            async (piece) => this.languages.translate(
              piece, targetLanguage, detectedLanguage, translateStatus, signal
            ),
            (partial) => {
              if (signal.aborted) return;
              onToken(partial, true);
              onStatus('Gerando e traduzindo resposta…');
            },
            signal
          )
        : null;

      const stream = this.session.promptStreaming(
        [{ role: 'user', content: promptParts }], { signal }
      );
      for await (const chunk of stream) {
        if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
        if (progressive?.error) throw progressive.error;
        response += chunk;
        if (progressive) {
          // Traduções são agendadas sem bloquear a leitura do modelo.
          for (const sentence of sentenceBuffer.push(chunk)) {
            progressive.enqueue(sentence);
          }
        } else {
          onToken(response, true);
        }
      }
      if (!response.trim()) throw new Error('O modelo não retornou resposta.');
      let finalText = response;
      if (progressive) {
        const remainder = sentenceBuffer.flush();
        if (remainder.trim()) progressive.enqueue(remainder);
        onStatus('Concluindo a tradução…');
        finalText = await progressive.finish();
      }
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
      onToken(finalText, true);
      return {
        text: finalText,
        modelText: response,
        modelLanguage: targetLanguage,
        detectedLanguage,
        samplingApplied: this.extensionParams ? 'numeric' :
          samplingEnabled && this.session.samplingMode !== undefined ? 'preset' : 'default'
      };
    } finally {
      this.session?.destroy();
      this.session = null;
    }
  }

  abort() {
    try { this.session?.destroy(); } catch { /* modelo já finalizado */ }
    this.session = null;
  }
}
