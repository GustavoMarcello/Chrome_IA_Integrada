import { LanguageService } from './languageService.js';
import { createProvider } from '../providers/providerRegistry.js';
import { buildSystemInstruction } from './promptBuilder.js';
import { buildInitialHistory } from './conversationContext.js';
import { collectModelResponse } from './responsePipeline.js';
export { buildSystemInstruction } from './promptBuilder.js';
export { selectCompletedTurns, selectRecentContext } from './conversationContext.js';

export { SAMPLING_MODES, approximateSampling } from '../providers/ChromePromptProvider.js';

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
      text: 'Modelo indisponível. Confira a configuração do provedor selecionado.'
    };
    if (this.session) {
      return { ready: true, availability: 'available', text: 'Modelo local pronto' };
    }
    try {
      const availability = await this.provider.availability({
        expectedInputs: [{ type: 'text', languages: [this.provider.defaultLanguage] }],
        expectedOutputs: [{ type: 'text', languages: [this.provider.defaultLanguage] }]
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
        expectedInputs: [{ type: 'text', languages: [this.provider.defaultLanguage] }],
        expectedOutputs: [{ type: 'text', languages: [this.provider.defaultLanguage] }],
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
    return this.provider.samplingOptions(settings, this.extensionParams);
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
    let samplingEnabled = Object.keys(sampling).length > 0;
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
      let targetLanguage = this.provider.supportsLanguage(detectedLanguage) ? detectedLanguage : this.provider.defaultLanguage;

      if (targetLanguage !== 'en' &&
          !(this.sessionRecord?.conversationId === conversationId &&
            this.sessionRecord.targetLanguage === targetLanguage)) {
        try {
          const directOptions = {
            expectedInputs: [
              { type: 'text', languages: [this.provider.defaultLanguage, targetLanguage] },
              ...(userMessage.images?.length || priorMessages.some((m) => m.images?.length)
                ? [{ type: 'image' }] : [])
            ],
            expectedOutputs: [{ type: 'text', languages: [targetLanguage] }]
          };
          if (await this.provider.availability(directOptions) === 'unavailable') targetLanguage = this.provider.defaultLanguage;
        } catch {
          targetLanguage = this.provider.defaultLanguage;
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
        { type: 'text', languages: targetLanguage === this.provider.defaultLanguage ? [this.provider.defaultLanguage] : [this.provider.defaultLanguage, targetLanguage] }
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
        const history = await buildInitialHistory({
          priorMessages, compactHistory, targetLanguage,
          languageService: this.languages, signal, onStatus: translateStatus
        });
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
              initialPrompts: [system, ...history.slice(-2 * Math.max(1, Math.floor(history.length / 4)))]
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

      const {finalText,finalSource,rawResponse} = await collectModelResponse({
        stream: this.provider.stream(
          this.session, [{role:'user',content:promptParts}], {signal}
        ),
        languageService: this.languages, original,
        targetLanguage, detectedLanguage, signal, onToken, onStatus
      });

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
      if (finalSource !== rawResponse) this.releaseSession();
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
