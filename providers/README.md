# Contrato de provedores de IA

- AIProvider.js define as capacidades e métodos abstratos.
- ChromePromptProvider.js implementa o modelo local via Prompt API.
- providerRegistry.js instancia e registra provedores sem acoplar o chat ao modelo.

Para adicionar um provedor novo, implemente isAvailable(), availability(options), createSession(options), stream(session,messages,{signal}) e destroySession(session), declare os idiomas e registre uma factory com registerProvider. Instancie AIService com provider: createProvider(id).

Os serviços de idioma, histórico e interface não precisam conhecer a API do modelo. O formato de entrada inicial preserva o formato da Prompt API por compatibilidade; outros adaptadores podem converter o formato internamente.

Segurança: um futuro provedor remoto deve exigir consentimento explícito e usar backend autenticado para guardar segredos. Nunca publique chaves de API em JS estático.
