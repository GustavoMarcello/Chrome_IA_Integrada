# Arquitetura — Chrome IA Integrada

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

services/modelRouter.js ──> providers/ChromePromptProvider.js (Gemini Nano)
  └── services/webLLMService.js ──> services/workerRpcClient.js
      └── workers/webllmWorker.js ──> services/serialTaskQueue.js
          └── vendor/webllm/index.js (bundle esbuild local)

scripts/start.mjs ──> scripts/staticServer.mjs (localhost / arquivos públicos)
sw.js ──> Cache Storage para shell offline (pesos WebLLM têm cache separado)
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
- O servidor HTTP usa apenas Node.js nativo, mas a inferência WebGPU depende de `@mlc-ai/web-llm`, compilado localmente com esbuild. O bundle e o service worker têm ciclos de vida separados do IndexedDB de conversas.
- Os arquivos de histórico locais não saem do navegador pela aplicação atual.

## Validação

Execute npm ci, npm run check e npm test. O GitHub Actions inclui testes HTTP da página e de restrições de arquivos. Funcionalidades de Built-in AI ainda precisam ser verificadas manualmente no Chrome compatível porque dependem de modelo, hardware e downloads do navegador.

## Concorrência e falhas (WebGPU)

O `ModelRouter` roteia a chamada ao provedor selecionado. `WebLLMService` prepara contexto, identifica idioma e decide se precisa carregar o modelo. `WorkerRpcClient` encapsula o protocolo de mensagens, ciclo de vida do Worker, IDs, erros, cancelamento e limpeza de listeners. O `serialTaskQueue` garante ordem para tarefas que usam o mesmo engine WebGPU. Download simultâneo do mesmo modelo é deduplicado, e troca para um modelo já carregado não reinicia o Worker.

O catálogo de modelos é exibido sem esperar uma consulta de cache por vez; resultados de operações anteriores ao fechamento do painel são descartados. A UI apenas consome estados e eventos, sem manipular o engine.

## Segurança

O servidor aplica allowlist de recursos públicos, verificação de Host para evitar DNS rebinding e canonicalização de symlinks contra traversal. A CSP proíbe execução de scripts e estilos inline, mantendo exceção restrita para compilação WebAssembly do WebLLM. O conteúdo gerado é renderizado por DOM seguro, sem HTML arbitrário; as tabelas usam apenas classes CSS estáticas.

O service worker armazena recursos da interface, e pesos do modelo são armazenados pelo WebLLM. O pipeline mantém `npm ci`, testes Node/Windows, auditoria das dependências de produção e validação HTTP.
