# Arquitetura — refactor v1

## Objetivo

Separar o núcleo de conversação dos detalhes do Gemini Nano, mantendo a interface conhecida e o formato de histórico atual. A troca de modelo não deve obrigar a reescrever navegação, tradução, armazenamento ou renderização.

## Fluxo principal

~~~text
index.js (bootstrap e eventos)
  ├── app/state.js + app/settingsRepository.js
  ├── app/conversationActions.js (nova conversa, projeto, exclusão)
  ├── app/chatUseCases.js (enviar, cancelar, salvar)
  │    ├── services/storageService.js ──> IndexedDB
  │    └── services/aiService.js
  │         ├── services/conversationContext.js
  │         ├── services/promptBuilder.js
  │         ├── services/responsePipeline.js
  │         │    └── services/translationStreamService.js
  │         ├── services/languageService.js
  │         │    └── services/languageHints.js
  │         └── providers/providerRegistry.js
  │              └── providers/ChromePromptProvider.js
  │                   └── Chrome LanguageModel API
  └── ui/chatView.js
       └── services/markdownService.js (DOM seguro)

scripts/start.mjs ──> scripts/staticServer.mjs (localhost / arquivos públicos)
~~~

## Responsabilidades

- **ui/**: DOM, renderização, previews e animações. Não chama a API do modelo diretamente.
- **app/**: estado, navegação, operações de conversa e preferências. Não conhece a API do Chrome.
- **services/**: lógica de aplicação, preparo do contexto, persistência, idioma, tradução e normalização de streaming.
- **providers/**: interface de inferência e adaptadores concretos. Apenas ChromePromptProvider acessa LanguageModel.
- **scripts/**: servidor estático com allowlist e comandos de execução.
- **tests/**: testes de contrato, comportamento, segurança e execução básica do servidor.

## Adicionando outro modelo

Consulte providers/README.md. Uma implementação deve declarar suas modalidades, idiomas e idioma padrão e fornecer availability(), createSession(), stream() e destroySession(). O serviço AIService recebe a implementação por injeção de dependência.

A API não obriga o novo modelo a traduzir para inglês: se ele suportar português, respostas podem ser geradas diretamente em português.

## Persistência e compatibilidade

O nome do IndexedDB e os stores existentes (conversations e projects) **não foram alterados**. Nenhuma migração destrutiva é necessária. O armazenamento remove somente os estados transitórios de geração antes de salvar; textos, imagens e metadados duráveis são preservados.

O contexto completo fica persistido, mas cada nova sessão recebe um recorte recente, preservando turnos completos para não misturar perguntas e respostas. A sessão ativa é reutilizada durante uma conversa; não é compartilhada entre projetos.

## Desempenho e manutenção

- Nenhum cache buster manual como ?v=chat-ui-...: o servidor envia Cache-Control: no-store.
- O provedor local é preparado sob demanda, não baixado a cada pergunta.
- O processamento de streaming e tradução foi isolado para permitir testes independentes.
- O CSS foi consolidado em uma única folha organizada por componentes, sem camadas de overrides acumulados.
- Não existem dependências de runtime de terceiros no servidor; o Node.js nativo é suficiente.
- Os arquivos de histórico locais não saem do navegador pela aplicação atual.

## Validação

Execute npm ci, npm run check e npm test. O GitHub Actions inclui testes HTTP da página e de restrições de arquivos. Funcionalidades de Built-in AI ainda precisam ser verificadas manualmente no Chrome compatível porque dependem de modelo, hardware e downloads do navegador.
