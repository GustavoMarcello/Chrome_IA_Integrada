import { LanguageService } from './languageService.js';
import { createProvider } from '../providers/providerRegistry.js';
import { SentenceBuffer, ProgressiveTranslation, StreamAccumulator, removeDuplicateTranslation } from './translationStreamService.js';

export function buildSystemInstruction({ language, answerLength = 'short', translateOutput = false }) {
  const lengthRules = {
    short: 'Default to 2-4 short sentences, about 60-100 words at most for ordinary questions. Use simple everyday language, avoid jargon, and answer the question immediately. No long introductions, repetitions, or exhaustive lists. At most 3 short bullets when useful.',
    balanced: 'Give a clear, moderately detailed answer, usually 1-3 short paragraphs or up to 5 bullets. Avoid unnecessary jargon and tangents.',
    detailed: 'Provide thorough detail when useful, using readable sections, examples and explanations without needless repetition.'
  };
  const formatRule = translateOutput
    ? 'Write plain, natural sentences with normal punctuation. Avoid Markdown markers such as **, # and backticks. Do not include a second version of the answer.'
    : 'You may use simple Markdown (short headings, bullets, bold or code blocks) only when it helps readability. Do not over-format.';
  return [
    'You are a helpful local AI assistant. Continue the conversation using the previous messages as context.',
    'Respond in ' + language + '.',
    lengthRules[answerLength] || lengthRules.short,
    'If the user explicitly asks for step-by-step instructions, full source code, or a detailed explanation, prioritize completing that request rather than rigidly limiting length.',
    'Do not invent facts, URLs, citations or capabilities.',
    'Give exactly one answer. Do not repeat paragraphs, do not append a translation, and do not add sections labeled Translation, Tradução, Translated version, or similar unless the user explicitly requested a translation.',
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

/** Apenas turnos completos devem integrar initialPrompts e a sessão em cache. */
export function selectCompletedTurns(messages) {
  const completed = [];
  let pending = null;
  for (const item of messages || []) {
    if (item.role === 'user') {
      pending = item;
    } else if (item.role === 'assistant' && pending) {
      if (!item.error && !item.partial && typeof item.text === 'string' && item.text.trim()) {
        completed.push(pending, item);
      }
      pending = null;
    }
  }
  return completed;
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
  constructor(languageService = new LanguageService(), { provider = createProvider() } = {}) {
    this.languages = languageService;
    this.provider = provider;
    this.session = null;
    this.sessionRecord = null;
    this.extensionParams = null;
    this.isExtension = Boolean(globalThis.chrome?.runtime?.id);
    this.needsDownload = false;
    this.preparationPromise = null;
  }

  releaseSession() {
    const previous = this.session;
    this.session = null;
    this.sessionRecord = null;
    try { this.provider.destroySession(previous); } catch { /* Sessão já encerrada */ }
  }

  async checkRequirements() {
    if (!globalThis.isSecureContext) return {
      ready: false, availability: 'unavailable',
      text: 'Use http://localhost:8080 ou HTTPS para acessar a IA local.'
    };
    if (!this.provider.isAvailable()) return {
      ready: false, availability: 'unavailable',
      text: 'Prompt API não encontrada. Ative chrome://flags/#prompt-api e reinicie o Chrome.'
    };
    if (this.session) {
      return { ready: true, availability: 'available', text: 'Modelo local pronto' };
    }
    try {
      const availability = await this.provider.availability({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }]
      });
      this.needsDownload = availability === 'downloadable' || availability === 'downloading';
      return {
        ready: availability !== 'unavailable',
        availability,
        text: availability === 'available'
          ? 'Modelo local instalado e pronto'
          : availability === 'unavailable'
            ? 'Modelo indisponível neste computador'
            : 'Primeiro uso: o Chrome precisa baixar o modelo de IA local. Depois, normalmente será reutilizado sem novo download.'
      };
    } catch (error) {
      return { ready: false, availability: 'unavailable',
        text: 'Falha ao verificar o modelo: ' + error.message };
    }
  }

  prepareModel(onStatus = () => {}) {
    // Somente iniciar download antecipado se o Chrome realmente indicou
    // que o modelo ainda não está pronto. Iniciar no clique do usuário.
    if (!this.needsDownload || this.session) return Promise.resolve();
    if (!this.preparationPromise) {
      onStatus('Primeiro uso: preparando o download do modelo local. Nos próximos usos, normalmente não será necessário.');
      this.preparationPromise = this.provider.createSession({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            const percent = Math.round(event.loaded * 100);
            onStatus('Primeiro download do modelo local: ' + percent + '%');
          });
        }
      }).then((temporarySession) => {
        this.provider.destroySession(temporarySession);
        this.needsDownload = false;
        this.preparationPromise = null;
        onStatus('Download concluído. Preparando sua resposta…');
      }).catch((error) => {
        this.preparationPromise = null;
        throw error;
      });
      this.preparationPromise.catch(() => {});
    }
    return this.preparationPromise;
  }

  async getParameterCapabilities() {
    const params = await this.provider.numericParameters();
    this.extensionParams = params;
    return { numeric: Boolean(params), params };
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

  canReuseSession({ conversationId, configKey, priorMessages }) {
    if (!this.session || !this.sessionRecord || !conversationId) return false;
    const lastAssistant = [...priorMessages].reverse().find((m) => m.role === 'assistant');
    return this.sessionRecord.conversationId === conversationId
      && this.sessionRecord.configKey === configKey
      && this.sessionRecord.messageCount === priorMessages.length
      && this.sessionRecord.lastAssistantId === lastAssistant?.id;
  }

  async chooseOptions(baseOptions, settings) {
    const sampling = this.getSamplingOptions(settings);
    let options = { ...baseOptions, ...sampling };
    let samplingEnabled = true;
    let availability;
    try {
      availability = await this.provider.availability(options);
      if (availability === 'unavailable' && this.extensionParams) {
        throw new Error('O modelo ou os parâmetros configurados estão indisponíveis.');
      }
      if (availability === 'unavailable') {
        options = baseOptions;
        samplingEnabled = false;
        availability = await this.provider.availability(options);
      }
    } catch (error) {
      if (this.extensionParams) throw error;
      options = baseOptions;
      samplingEnabled = false;
      availability = await this.provider.availability(options);
    }
    if (availability === 'unavailable') {
      throw new Error('O Chrome não oferece este modelo para o idioma ou modalidade da mensagem.');
    }
    return { options, availability, samplingEnabled };
  }

  async generate(request) {
    let emitted = false;
    const track = (value, ...extra) => {
      if (typeof value === 'string' && value.trim()) emitted = true;
      request.onToken(value, ...extra);
    };
    try {
      return await this.generateOnce({ ...request, onToken: track });
    } catch (error) {
      const generic = error?.name === 'UnknownError' ||
        /other generic failures occurred/i.test(error?.message || '');
      if (!generic || request.signal?.aborted || emitted) throw error;
      // Chromium pode falhar ao executar uma sessão de modelo sem mensagem
      // específica. Recriamos a sessão UMA vez, com menos histórico.
      this.releaseSession();
      request.onStatus('O Chrome interrompeu a geração. Recuperando a sessão local…');
      try {
        return await this.generateOnce({ ...request, onToken: track, compactHistory: true });
      } catch (retryError) {
        if (retryError?.name === 'UnknownError') {
          throw new Error('O modelo local do Chrome falhou novamente. Abra chrome://on-device-internals para verificar o diagnóstico e tente recarregar a página.');
        }
        throw retryError;
      }
    }
  }

  async generateOnce({
    conversationId, assistantMessageId, userMessage, priorMessages, settings,
    signal, onToken, onStatus, modelPreparation, compactHistory = false, conversationLanguage
  }) {
    if (!this.provider.isAvailable()) throw new Error('Provedor de IA indisponível.');

    try {
      const original = userMessage.text ||
        (userMessage.images?.length ? 'Descreva esta imagem e ajude com ela.' : '');
      const lastKnownLanguage = [...priorMessages].reverse().find(
        (m) => m.role === 'user' && m.language
      )?.language;
      const detectedLanguage = await this.languages.detect(original, {
        previousLanguage: lastKnownLanguage || conversationLanguage
      });
      let targetLanguage = this.provider.supportsLanguage(detectedLanguage) ? detectedLanguage : 'en';

      if (targetLanguage !== 'en' &&
          !(this.sessionRecord?.conversationId === conversationId &&
            this.sessionRecord.targetLanguage === targetLanguage)) {
        try {
          const directOptions = {
            expectedInputs: [
              { type: 'text', languages: ['en', targetLanguage] },
              ...(userMessage.images?.length || priorMessages.some((m) => m.images?.length)
                ? [{ type: 'image' }] : [])
            ],
            expectedOutputs: [{ type: 'text', languages: [targetLanguage] }]
          };
          if (await this.provider.availability(directOptions) === 'unavailable') targetLanguage = 'en';
        } catch {
          targetLanguage = 'en';
        }
      }

      if (modelPreparation) await modelPreparation;
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');

      const translateStatus = (message) => onStatus(message);
      const question = detectedLanguage === targetLanguage
        ? original
        : await this.languages.translate(
            original, detectedLanguage, targetLanguage, translateStatus, signal
          );
      userMessage.modelText = question;
      userMessage.modelLanguage = targetLanguage;

      const hasImages = Boolean(
        userMessage.images?.length || priorMessages.some((message) => message.images?.length)
      );
      if (hasImages && !this.provider.supportsImages()) {
        throw new Error('O modelo selecionado não aceita imagens.');
      }
      const expectedInputs = [
        { type: 'text', languages: targetLanguage === 'en' ? ['en'] : ['en', targetLanguage] }
      ];
      if (hasImages) expectedInputs.push({ type: 'image' });
      const baseOptions = {
        expectedInputs,
        expectedOutputs: [{ type: 'text', languages: [targetLanguage] }]
      };
      const configKey = JSON.stringify({
        providerId: this.provider.id, targetLanguage, hasImages,
        temperature: settings.temperature, topK: settings.topK,
        answerLength: settings.answerLength || 'short'
      });
      const reuse = !compactHistory &&
        this.canReuseSession({ conversationId, configKey, priorMessages });
      let samplingEnabled = Boolean(this.sessionRecord?.samplingEnabled);

      if (reuse) {
        onStatus('Continuando conversa com o modelo já carregado…');
      } else {
        // Carregar o histórico só quando mudam as configurações, a conversa ou a modalidade.
        this.releaseSession();
        const recent = selectRecentContext(
          selectCompletedTurns(priorMessages),
          compactHistory ? 5000 : 14000,
          compactHistory ? 8 : 24
        );
        const history = [];
        let historicImages = 0;
        for (let index = 0; index + 1 < recent.length; index += 2) {
          // O histórico deve conter pares completos. Se um turno antigo
          // estiver em idioma não suportado ou falhar na tradução, ignoramos
          // somente esse par, sem deixar uma mensagem solta no modelo.
          const pair = recent.slice(index, index + 2);
          const entries = [];
          let imagesInPair = 0;
          try {
            for (const message of pair) {
              if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
              const text = await this.languages.translateHistoricalMessage(
                message, targetLanguage, translateStatus, signal
              );
              if (!text && !message.images?.length) throw new Error('Turno sem texto ou imagem');
              const parts = [{ type: 'text', value: text || 'Image attached.' }];
              if (message.role === 'user' && historicImages + imagesInPair < 2) {
                for (const image of (message.images || [])) {
                  if (historicImages + imagesInPair >= 2) break;
                  parts.push({ type: 'image', value: image.blob });
                  imagesInPair++;
                }
              }
              entries.push({ role: message.role, content: parts.length === 1 ? parts[0].value : parts });
            }
            history.push(...entries);
            historicImages += imagesInPair;
          } catch (error) {
            if (signal.aborted || error.name === 'AbortError') throw error;
            // Evita que uma mensagem antiga (ex.: espanhol detectado errado)
            // impeça o usuário de continuar a conversa atual.
            console.warn('Turno anterior incompatível ignorado ao recuperar contexto:', error);
            onStatus('Recuperando contexto: uma mensagem antiga foi ignorada…');
          }
        }
        const { options: modelOptions, availability, samplingEnabled: enabled } =
          await this.chooseOptions(baseOptions, settings);
        samplingEnabled = enabled;
        const requiresDownload = availability === 'downloadable' || availability === 'downloading';
        if (requiresDownload) {
          onStatus('O Chrome precisa baixar recursos do modelo local. Normalmente isso só acontece no primeiro uso ou após atualizações.');
        } else {
          onStatus('Modelo já instalado. Abrindo sessão da conversa…');
        }

        const system = {
          role: 'system',
          content: buildSystemInstruction({
            language: this.languages.label(targetLanguage),
            answerLength: settings.answerLength || 'short',
            translateOutput: detectedLanguage !== targetLanguage
          })
        };
        const options = {
          ...modelOptions,
          initialPrompts: [system, ...history],
          // Não vincular o sinal de uma única mensagem à sessão persistente.
          ...(requiresDownload ? {
            monitor(monitor) {
              monitor.addEventListener('downloadprogress', (event) => {
                onStatus('Baixando recursos do modelo: ' + Math.round(event.loaded * 100) + '%');
              });
            }
          } : {})
        };
        try {
          this.session = await this.provider.createSession(options);
        } catch (error) {
          if (error.name === 'QuotaExceededError' && history.length > 1) {
            onStatus('Ajustando o histórico ao limite de memória do modelo…');
            this.session = await this.provider.createSession({
              ...options,
              initialPrompts: [system, ...history.slice(-Math.floor(history.length / 2))]
            });
          } else if (!this.extensionParams && modelOptions.samplingMode && error.name === 'TypeError') {
            samplingEnabled = false;
            const fallback = { ...options };
            delete fallback.samplingMode;
            this.session = await this.provider.createSession(fallback);
          } else {
            throw error;
          }
        }
        if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
        this.needsDownload = false;
        this.sessionRecord = {
          conversationId, targetLanguage, configKey,
          messageCount: priorMessages.length, lastAssistantId:
            [...priorMessages].reverse().find((m) => m.role === 'assistant')?.id,
          samplingEnabled
        };
      }

      const promptParts = [{ type: 'text', value: question }];
      for (const image of userMessage.images || []) {
        promptParts.push({ type: 'image', value: image.blob });
      }

      let lastDisplayed = '';
      const publish = (value) => {
        if (value !== lastDisplayed) {
          lastDisplayed = value;
          onToken(value, true);
        }
      };
      const needsTranslation = detectedLanguage !== targetLanguage;
      onStatus(needsTranslation ? 'Gerando e traduzindo a resposta…'
        : 'Gerando resposta em ' + this.languages.label(targetLanguage) + '…');

      const sentenceBuffer = new SentenceBuffer();
      const progressive = needsTranslation
        ? new ProgressiveTranslation(
            async (piece) => this.languages.translate(
              piece, targetLanguage, detectedLanguage, translateStatus, signal
            ),
            (partial) => {
              if (signal.aborted) return;
              publish(removeDuplicateTranslation(partial, {
                allowTranslation: wantsTranslation, streaming: true
              }));
              onStatus('Gerando e traduzindo resposta…');
            },
            signal
          )
        : null;

      const accumulator = new StreamAccumulator();
      const wantsTranslation = /\b(translate|translation|traduza|traduzir|tradução|traducao|traduce|traducción)\b/i.test(original);
      let response = '';
      const stream = this.provider.stream(
        this.session, [{ role: 'user', content: promptParts }], { signal }
      );
      for await (const chunk of stream) {
        if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
        if (progressive?.error) throw progressive.error;
        // Diferentes versões da API podem fornecer deltas ou snapshots.
        // Trabalhar com o incremento evita concatenar o texto inteiro repetidamente.
        const delta = accumulator.push(chunk);
        response = accumulator.text;
        if (!delta) continue;
        if (progressive) {
          for (const sentence of sentenceBuffer.push(delta)) progressive.enqueue(sentence);
        } else {
          publish(removeDuplicateTranslation(response, { allowTranslation: wantsTranslation, streaming: true }));
        }
      }
      if (!response.trim()) throw new Error('O modelo não retornou resposta.');

      // Alguns modelos pequenos anexam uma segunda cópia precedida por
      // "Tradução:" mesmo sem o usuário solicitar tradução.
      const finalSource = removeDuplicateTranslation(response, {
        allowTranslation: wantsTranslation, streaming: false
      });
      let finalText = finalSource;
      if (progressive) {
        const remainder = sentenceBuffer.flush();
        if (remainder.trim()) progressive.enqueue(remainder);
        onStatus('Concluindo a tradução…');
        finalText = removeDuplicateTranslation(await progressive.finish(), {
          allowTranslation: wantsTranslation, streaming: false
        });
      }
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
      publish(finalText);

      // A Prompt API mantém o contexto do turno no objeto de sessão.
      // O histórico inteiro permanece salvo no IndexedDB para recarga futura.
      this.sessionRecord = {
        conversationId, targetLanguage, configKey,
        messageCount: priorMessages.length + 2,
        lastAssistantId: assistantMessageId, samplingEnabled
      };
      // O histórico vivo do modelo contém a saída original. Se o modelo
      // gerou duas cópias, reconstruímos a sessão no próximo turno a partir
      // da resposta limpa salva no IndexedDB, sem contaminar as próximas respostas.
      if (finalSource !== response) this.releaseSession();
      return {
        text: finalText,
        modelText: finalSource,
        modelLanguage: targetLanguage,
        detectedLanguage,
        samplingApplied: this.extensionParams ? 'numeric' :
          samplingEnabled ? 'preset' : 'default'
      };
    } catch (error) {
      // Em cancelamentos e erros, o estado da sessão pode ficar incompleto.
      this.releaseSession();
      throw error;
    }
  }

  abort() { this.releaseSession(); }
}
