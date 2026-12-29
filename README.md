# ✦ Chrome IA Integrada

> Um chat com IA local, organizado e com a sua cara — direto no Chrome, sem chave de API e sem criar uma conta.

Este projeto é um laboratório de **IA integrada ao navegador**. Ele usa a [Prompt API do Chrome](https://developer.chrome.com/docs/ai/prompt-api), executada com um modelo local (Gemini Nano), mais as APIs nativas de detecção de idioma e tradução, quando disponíveis.

![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-f7df1e?logo=javascript&logoColor=black) ![Chrome](https://img.shields.io/badge/Chrome-Built--in%20AI-4285F4?logo=googlechrome&logoColor=white) ![Node](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)

## 🧭 O que você consegue fazer?

- 💬 Criar novas conversas e retomá-las com **contexto de mensagens anteriores**.
- 🗂️ Organizar suas conversas em **projetos** e excluí-los com uma confirmação.
- 💾 Guardar perguntas, respostas e imagens **localmente com IndexedDB**.
- 📋 Colar imagens com **Ctrl + V**, diretamente na caixa de mensagem, ou arrastar imagens para a página.
- 🌍 Detectar o idioma: geração direta em inglês, espanhol, japonês, alemão ou francês, quando suportados; tradução automática de/para português via Translator API.
- 🎛️ Controlar criatividade por níveis na versão web. Para **temperature e Top K reais**, instalar a versão extensão.
- 🛑 Interromper respostas e acompanhar mensagens que chegam em streaming, com animação enquanto o modelo trabalha.
- 📦 Exportar um backup JSON do histórico e projetos, inclusive com as imagens.

**Privacidade:** o modelo executa localmente no navegador. O histórico fica na origem atual do navegador (não é sincronizado com contas); o projeto não cria backend nem envia conversas para servidores. Faça backups com frequência: ao remover dados do site, apagar o perfil ou usar outro computador, o histórico não será transferido automaticamente.

## 1️⃣ Instale o Node.js

1. Acesse [nodejs.org](https://nodejs.org).
2. Baixe a versão **LTS** para o seu sistema operacional.
3. Instale com as opções padrão; no Windows, mantenha o Node.js no PATH.
4. Feche e reabra o terminal do VS Code.
5. Confira as versões:

```powershell
node -v
npm -v
```

Se algum comando não existir, reinicie o VS Code e confira se o Node foi instalado e adicionado ao PATH.

## 2️⃣ Prepare o Chrome

Use o Google Chrome desktop atualizado. No endereço do navegador, verifique:

| Configuração | Endereço | Opção |
|---|---|---|
| Prompt API | `chrome://flags/#prompt-api` | **Enabled Multilingual** |
| Imagens multimodais | `chrome://flags/#prompt-api-multimodal-input` | **Enabled** |

Após alterar flags, clique em **Relaunch** para reiniciar o navegador.

A flag antiga `chrome://flags/#prompt-api-for-gemini-nano` **não existe mais**. Não tente reativá-la.

As APIs **Translator** e **LanguageDetector** estão disponíveis em versões compatíveis do Chrome; em builds específicas, confira o DevTools com `typeof Translator` e `typeof LanguageDetector`. A aplicação mostra um erro informativo quando uma tradução necessária não puder ser executada.

**Requisitos do modelo local:** Windows 10/11, macOS 13+, Linux ou Chromebook Plus compatível; pelo menos 22 GB livres no volume do perfil Chrome; GPU com mais de 4 GB de VRAM **ou** CPU com 16 GB de RAM e 4 núcleos; rede sem limite de dados para o download inicial. Para entrada por áudio, GPU é necessária, embora esta versão priorize texto e imagens. Veja [requisitos completos](https://developer.chrome.com/docs/ai/prompt-api).

## 3️⃣ Clone e rode o projeto

Abra o **PowerShell** ou terminal do VS Code e execute:

```powershell
git clone https://github.com/GustavoMarcello/Chrome_IA_Integrada.git
cd Chrome_IA_Integrada
git fetch origin
git switch feat/chat-local-projetos-interface
npm ci
npm start
```

O comando `npm ci` instala as dependências **exatamente como estão registradas em package-lock.json**. Se a branch já estiver clonada:

```powershell
git switch feat/chat-local-projetos-interface
git pull origin feat/chat-local-projetos-interface
npm ci
npm start
```

Quando o servidor iniciar, ele vai **abrir automaticamente** o navegador padrão. No terminal aparecerá apenas o endereço:

```text
✦ Chrome IA Integrada
➜  Local: http://localhost:8080
➜  Ctrl + C para encerrar
```

Se a janela não abrir, copie o link: **http://localhost:8080**. É importante usar `localhost` (contexto seguro). `http://192.168.x.x:8080` em uma rede local **não é seguro** para a Prompt API. Para encerrar, `Ctrl + C`.

Você pode iniciar sem abrir automaticamente a janela com:

```powershell
$env:NO_BROWSER = "1"
npm start
```

## 4️⃣ Como usar

1. Clique em **Nova conversa**, escreva sua mensagem e envie com Enter (Shift+Enter cria uma nova linha).
2. Copie uma imagem de uma página, arquivo ou captura de tela e pressione **Ctrl + V** na interface. Também pode arrastá-la para o chat.
3. Use **Projetos → +** para criar um espaço de trabalho e conversas vinculadas.
4. Clique nas conversas na barra lateral para abrir todo o histórico. O modelo recebe as mensagens recentes como contexto.
5. Para excluir uma conversa ou projeto, clique no **✕** ao lado do item e confirme. Ao excluir projeto, suas conversas também são excluídas.
6. Use **Exportar backup local** para guardar um arquivo JSON contendo suas conversas, projetos e imagens.

### 🧠 Como o contexto funciona?

O app preserva o **histórico completo** no IndexedDB, mas envia ao modelo somente um recorte recente da conversa (até 24 mensagens ou cerca de 14 mil caracteres, com tentativa de redução quando o modelo sinaliza limite de contexto). O tamanho real de contexto depende do modelo instalado. Portanto, **não há memória infinita do modelo**, mesmo com todo o histórico disponível na tela. Até duas imagens anteriores podem acompanhar o recorte de contexto.

Os projetos organizam as conversas: cada conversa tem seu próprio histórico. Projetos diferentes não compartilham contexto automaticamente.

### 🌐 Português e outros idiomas

A Prompt API suporta oficialmente geração de texto em **inglês, espanhol, japonês, alemão e francês**; suporte adicional ainda está em desenvolvimento. O app tenta geração direta nesses idiomas. Se detectar português (não suportado oficialmente), traduz a pergunta de português para inglês antes da geração, depois traduz a resposta para português. Tradutores e detectores são modelos locais gerenciados pelo Chrome, sujeitos a download/disponibilidade.

### 🎚️ Temperature e Top K

**Na versão web:** o Chrome não disponibiliza `temperature` e `topK` numéricos diretamente. A aplicação mapeia Temperature a até sete níveis `samplingMode`, se disponíveis. Essa opção pode exigir **Sampling Parameters Origin Trial** dependendo da sua versão do navegador; quando indisponível, usa o comportamento padrão do modelo. **Top K fica desabilitado na web**, para não fingir um ajuste que não funciona.

**Na versão extensão:** siga [extension/README.md](extension/README.md) para instalar pelo `chrome://extensions`. Quando o navegador expõe `LanguageModel.params()`, os controles são aplicados realmente à próxima sessão. Não alteram uma resposta já iniciada.

## 🧰 Organização do projeto

```text
Chrome_IA_Integrada/
├── index.html                # Interface principal
├── index.js                  # Estado, eventos e navegação
├── style.css                 # Layout responsivo
├── services/
│   ├── aiService.js          # Prompt API, streaming e contexto
│   ├── languageService.js    # Detecção de idioma e tradução
│   └── storageService.js     # IndexedDB + exportação de backup
├── scripts/start.mjs         # Servidor local + abertura do navegador
├── tests/                    # Testes automatizados sem modelo real
├── extension/
│   ├── background.js         # Abre uma aba da extensão
│   └── README.md             # Instalação como extensão
├── manifest.json             # Manifest V3
└── package.json
```

## 🧪 Testes e diagnóstico

```powershell
npm run check
npm test
```

Esses testes verificam lógica JavaScript e algumas regras de configuração, **não substituem testes reais do modelo no Chrome**. Para verificar o modelo na sua máquina, abra o Console com F12:

```javascript
window.isSecureContext
typeof LanguageModel
await LanguageModel.availability({
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }]
})
typeof Translator
typeof LanguageDetector
```

Se `LanguageModel` estiver ausente, reinicie o Chrome após ativar a flag. Se retornar `unavailable`, confira requisitos de hardware, espaço livre e `chrome://on-device-internals`. Se o servidor não conseguir iniciar, confira se a porta 8080 já está ocupada.

## ⚠️ Limitações

- Não é um substituto integral do ChatGPT: é um projeto educacional com um modelo pequeno e local, sem navegação web ou pesquisa na internet.
- O histórico depende do **perfil do Chrome e da origem** (`localhost` e extensão têm armazenamento separado).
- A aplicação **exporta** backup JSON; importação automática ainda não está implementada.
- A qualidade de respostas, suporte multimodal e idioma dependem da versão do Chrome, modelo e hardware.
- Regras de segurança do navegador e limites de armazenamento podem impedir geração/salvamento. Verifique avisos mostrados na interface.

Feito para aprender como uma aplicação de chat pode funcionar com a **IA integrada ao Chrome**. 🚀

## 🎨 Aparecem botões verdes gigantes ou a tela fica em “Iniciando…”?

Isso significa que a página nova foi combinada com **arquivos JavaScript/CSS antigos em cache**. A partir desta revisão, as URLs dos recursos têm uma identificação de versão, forçando o Chrome a baixar os arquivos compatíveis.

1. Pare o servidor com `Ctrl + C`.
2. Confirme `git branch --show-current` → `feat/chat-local-projetos-interface`.
3. Rode `git pull origin feat/chat-local-projetos-interface`, depois `npm start`.
4. Acesse **http://localhost:8080** e use **Ctrl + Shift + R** uma vez.
5. No Console (F12), verifique `document.documentElement.dataset.chatAppVersion` e `document.documentElement.dataset.chatAppInitialized`.
6. Se persistir, no DevTools > Network marque *Disable cache* enquanto o DevTools estiver aberto e atualize. **Não use a opção de limpar dados do site**, pois isso excluiria o histórico local do IndexedDB.

## ✨ Interface inspirada no Gemini e tradução progressiva

A interface apresenta o nome **Chrome IA Integrada** com um símbolo colorido de quatro pontas no canto superior esquerdo, navegação lateral, caixa de mensagens arredondada e uma saudação centralizada. O ícone é do próprio projeto, inspirado na linguagem visual de ferramentas de IA; este aplicativo não é o produto Gemini hospedado pelo Google.

**Como o português aparece enquanto o modelo trabalha:**

1. A `LanguageDetector` tenta identificar o idioma da pergunta.
2. Se o idioma é suportado nativamente pela Prompt API, a resposta usa `promptStreaming()` e aparece conforme os fragmentos chegam.
3. Para português, o texto da pergunta é traduzido para inglês localmente; o Gemini Nano responde em inglês, também por streaming.
4. O `SentenceBuffer` reúne pedaços até encontrar uma frase completa (ou um trecho longo, caso não haja pontuação).
5. O `ProgressiveTranslation` enfileira traduções `en → pt` em ordem, **sem bloquear a chegada de novas partes do modelo**.
6. Cada frase traduzida é mostrada imediatamente na interface, acompanhada de três pontos animados e uma indicação da etapa atual.
7. Ao terminar o streaming, o último trecho é traduzido e o histórico é salvo no IndexedDB, inclusive com a resposta original do modelo para reutilização de contexto.

**Importante:** o efeito em português é por **frases/trechos**, não verdadeiramente palavra a palavra. A primeira frase pode demorar enquanto modelo e tradutores são baixados, e o indicador de geração sinaliza isso. A interface atualiza os elementos DOM da resposta sem reconstruir as imagens e todo o histórico a cada fragmento.

O projeto tenta iniciar a preparação dos tradutores `pt ↔ en` no clique de envio, pois o Chrome pode exigir interação do usuário para o download inicial. Caso a instalação não seja permitida ou um par de idiomas esteja indisponível, o erro aparece na interface e não exibe inglês como se fosse português.

**Testes:** `npm run check` e `npm test`. Os testes unitários cobrem segmentação, ordem de tradução assíncrona, cancelamento e falhas. Testes reais exigem o Chrome local com Prompt API e Translator API habilitadas.

## ✍️ Respostas curtas e Markdown

Em **⚙ Parâmetros → Tamanho das respostas**, escolha entre:

- **Curta e simples** (padrão): resposta direta, linguagem acessível e, geralmente, até 3 tópicos breves.
- **Equilibrada**: um pouco mais de contexto, sem exageros.
- **Detalhada**: explicação maior para quando você quiser aprofundar.

As instruções são enviadas ao modelo em cada nova resposta. Como se trata de um modelo generativo, o tamanho é uma orientação, não um limite absoluto; quando você pedir código completo ou tutorial detalhado, o modelo tentará atender ao pedido.

O projeto agora **renderiza Markdown** em respostas, inclusive durante o streaming. Suporta títulos, negrito, itálico, listas, links HTTPS, citações e blocos de código. O renderizador é local, sem CDN e sem uso de `innerHTML` para textos da IA, evitando execução de HTML fornecido pelo modelo.

**Tradução progressiva:** quando o Gemini Nano gera em inglês para traduzir a resposta ao português, o prompt interno orienta o modelo a usar frases simples, sem símbolos Markdown, porque a tradução por frases pode quebrar marcações. As respostas diretas dos idiomas nativos e o histórico anterior com Markdown válido continuam renderizando normalmente.

Não limpe os dados do site ou IndexedDB ao atualizar. Rode `git pull` na branch e atualize o Chrome normalmente.

## ⚡ Otimização: modelo carregado apenas quando necessário

O Chrome distingue a **instalação do modelo em disco** do carregamento de uma sessão para uso. Um evento de `downloadprogress` indicando 100% **não prova** que ocorreu novo download — pode ser um evento do processo de inicialização. Agora, o projeto consulta `LanguageModel.availability(options)` e só exibe porcentagem quando o estado for `downloadable` ou `downloading`.

- **`available`**: modelo já instalado; o aplicativo apresenta "Modelo local pronto" e **não mostra barra de download**.
- **`downloadable` / `downloading`**: o aplicativo informa que o Chrome precisa baixar o modelo local e mostra progresso real. Isso normalmente ocorre no primeiro uso; pode ocorrer novamente se o Chrome apagar o modelo ou baixar uma atualização.
- **`unavailable`**: o aplicativo apresenta indisponibilidade e impede o envio até resolver a configuração ou os requisitos do computador.

O projeto agora **mantém uma sessão de `LanguageModel` ativa para a conversa atual** e reaproveita seu histórico nativo em `promptStreaming()`. Isso evita criar a sessão e retraduzir todas as mensagens anteriores **a cada pergunta**. É usada outra sessão quando você troca de conversa, muda idioma, configurações ou modalidade (ex.: passa a usar imagens).

**Limites:** a sessão ativa fica em memória enquanto a aba permanece aberta. Ao atualizar a página, uma nova sessão precisará ser criada a partir do histórico salvo no IndexedDB, mas isso não significa baixar novamente o modelo. O Chrome poderá reduzir o contexto caso o limite de tokens seja atingido. Alterar parâmetros tem efeito na próxima resposta.

A otimização não depende de `localStorage` para fingir que o modelo está instalado: o estado real vem do próprio Chrome. Testes de unidade com uma API simulada cobrem reutilização, primeira instalação e troca de conversa; para validar tempos reais, execute no navegador com o modelo já instalado.

## 🧹 Correção de respostas repetidas

O aplicativo normaliza os fragmentos do `promptStreaming()` para não concatenar repetidamente snapshots completos. Além disso, a instrução interna do modelo pede apenas **uma resposta**, sem acrescentar seções "Tradução:" não solicitadas.

Quando a saída contém uma seção "Tradução:" que repete claramente o texto anterior, a aplicação suprime a segunda cópia. O filtro é conservador: não remove conteúdo quando a tradução foi explicitamente solicitada pelo usuário ou quando o texto posterior é diferente.

Os novos testes verificam streaming incremental, streaming acumulado e o caso de repetição exibido na captura de tela.


## 🗣️ Correção de idioma em perguntas curtas

O Language Detector API do Chrome pode errar em frases curtas. Nesta versão, o idioma é decidido combinando sinais linguísticos do texto e o idioma anterior da conversa, em vez de confiar apenas na classificação isolada do último input.

- "preciso encontrar uma roupa para o fim de ano" → português
- "virada de ano mano" → português, mesmo com classificação incorreta para espanhol
- "sou homem" → português, preservando o contexto
- "hola, quiero ropa" → espanhol quando a mudança de idioma é explícita
- "how can I become a better engineer?" → inglês

A aplicação também ignora turnos com erros ao reconstruir o histórico do modelo e, para erros genéricos do Chrome antes de qualquer texto ser exibido, tenta uma única recuperação da sessão usando um contexto menor. O histórico salvo no IndexedDB permanece intacto. Se a geração já começou, **não** tenta novamente para evitar respostas duplicadas. Se persistir, consulte \`chrome://on-device-internals\`.

Quando uma conversa antiga contém turnos classificados incorretamente (por exemplo, espanhol em vez de português) e a tradução desses turnos falha, o sistema ignora **apenas o par de mensagens incompatível** na sessão nova, preservando o histórico original no IndexedDB e mantendo os demais pares para contexto. Isso evita que uma tradução antiga bloqueie todas as próximas perguntas.

## 🛠️ Histórico não deve exibir “Gerando” ou “Traduzindo” após reabrir

Os estados `streaming` e `progress` agora existem **apenas na memória da página**, durante a requisição ativa. A gravação definitiva da mensagem ocorre após o término da geração, já sem as propriedades temporárias.

Ao iniciar, a aplicação também normaliza os registros antigos salvos com essas propriedades no IndexedDB. **Não apaga texto, fotos, erros nem conversas**. Uma resposta vazia que ficou pendente é identificada como interrompida. A animação é exibida somente se a mensagem corresponder ao ID de geração ativa da conversa atual.

Isso também protege contra atualização da página no meio da geração. A conversa anterior abre como histórico estático, sem chamar novamente o modelo e sem mostrar indicadores antigos.
