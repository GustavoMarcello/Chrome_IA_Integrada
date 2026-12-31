# ✦ Chrome IA Integrada

**Converse com uma IA diretamente no Google Chrome, com histórico local e sem precisar de chave de API.** 🤖

O **Chrome IA Integrada** é um projeto educacional que oferece a [Prompt API do Chrome](https://developer.chrome.com/docs/ai/prompt-api) com **Gemini Nano**, além de modelos independentes executados no navegador por **WebGPU + WebLLM**. A interface funciona como um chat: você faz perguntas, continua conversas, organiza projetos e pode usar a IA **sem internet depois de instalar e baixar os modelos necessários**.

> **Quer testar?** Instale Git, Node.js e Google Chrome, habilite a Prompt API e siga os comandos em [Instalação e execução](#-instalação-e-execução).

## 🧠 Modelos alternativos no WebGPU

Na área **◈ Modelos**, escolha **Gemini Nano (Chrome)** ou baixe modelos de texto independentes usando [WebLLM](https://webllm.mlc.ai/). A instalação exibe **progresso percentual** e permite **cancelar o download**, encerrando o processamento do Web Worker sem afetar as conversas já salvas. O catálogo inicial é:

| Modelo | VRAM estimada | Finalidade |
|---|---:|---|
| Qwen3.5 0.8B | 1,6 GB | Respostas rápidas |
| **Qwen3.5 2B** | **2,2 GB** | Equilíbrio entre qualidade e velocidade |
| Qwen3.5 4B | 3,8 GB | Respostas mais elaboradas |
| Gemma 4 E2B | 3,3 GB | Alternativa Google |
| Qwen3.5 2B compatível | 2,5 GB | GPUs sem shader-f16 |

Os modelos WebGPU rodam em **Web Worker no próprio navegador**. O primeiro uso exige conexão para baixar pesos, biblioteca de inferência e dados do modelo. Depois de instalar, a aplicação reutiliza o cache persistente e **não exige acesso à internet para gerar texto**. O primeiro carregamento do modelo pode demorar, e a velocidade depende da GPU e da memória disponíveis.

**Limitações importantes:** o catálogo WebGPU desta versão gera apenas texto. Para imagens, selecione **Gemini Nano**, caso a Prompt API multimodal esteja disponível no seu Chrome. Não há troca automática para um modelo de visão. A quantidade de VRAM exibida é uma estimativa, não uma medição de hardware. Uma GPU com WebGPU pode não ter memória suficiente para um modelo grande. O navegador pode remover pesos do cache após limpezas de dados, pressão de armazenamento ou troca de origem/porta; nesse caso, é necessário novo download.

**Instalação offline:** na primeira execução conectada à internet, abra o programa, aguarde o cache da interface ser preparado e conclua o download do modelo desejado. O código do WebLLM é compilado localmente durante o \`npm start\`, sem carregar JavaScript de CDN em tempo de execução. Em utilizações futuras, mantenha a mesma origem \`http://localhost:8080\` e inicie o servidor com \`npm start\` (não precisa de internet, desde que as dependências já estejam instaladas). Há também um service worker para abrir a interface offline a partir do cache, sujeito à política de armazenamento do navegador.

**Privacidade:** as mensagens não são enviadas a uma API de inferência. O download inicial utiliza servidores públicos de distribuição de pesos do WebLLM; as conversas permanecem no navegador. Excluir um modelo remove o cache dos arquivos desse modelo, mas não apaga o histórico de conversas.

## 🧭 O que você consegue fazer?

- 💬 Criar conversas e continuar de onde parou, aproveitando o contexto recente.
- 🗂️ Organizar conversas em **projetos** e excluir itens mediante confirmação.
- 💾 Salvar mensagens e imagens **no próprio navegador**, usando IndexedDB.
- ✈️ Usar o chat **offline após o primeiro download** dos modelos de IA e tradução.
- 🖼️ Colar imagens com **Ctrl + V** ou arrastá-las para a página, conforme o suporte do Chrome.
- 🌍 Detectar o idioma e traduzir perguntas e respostas quando necessário.
- ✨ Acompanhar respostas sendo geradas progressivamente, com indicador de atividade.
- 💻 Exibir exemplos de programação em **blocos de código com linguagem reconhecida e cores de sintaxe**, preservando indentação e palavras-chave durante a tradução.
- 🎛️ Ajustar o tamanho das respostas e a criatividade nas configurações disponíveis.
- 📦 **Exportar** um backup JSON com conversas, projetos e imagens.

Não é necessário cadastrar uma conta ou configurar tokens de serviços externos.

## ✅ Antes de começar

Você precisará instalar:

| Programa | Para que serve | Onde baixar |
|---|---|---|
| **Google Chrome** atualizado (computador) | Executar as APIs de IA e os modelos locais | [google.com/chrome](https://www.google.com/chrome/) |
| **Node.js — versão LTS** | Iniciar o servidor local (o npm já vem incluído) | [nodejs.org](https://nodejs.org/) |
| **Git** | Clonar e atualizar o repositório | [git-scm.com](https://git-scm.com/downloads) |
| **VS Code** (opcional) | Abrir o projeto e usar o terminal integrado | [code.visualstudio.com](https://code.visualstudio.com/) |

**Atenção aos requisitos de hardware do Chrome:** a Prompt API requer um computador compatível, pelo menos **22 GB livres** no volume do perfil do Chrome e, em geral, **GPU com mais de 4 GB de VRAM** ou **CPU com pelo menos 16 GB de RAM e 4 núcleos**. Confira os [requisitos oficiais atualizados](https://developer.chrome.com/docs/ai/prompt-api#review-hardware-requirements) antes de começar. O download inicial exige internet, preferencialmente uma conexão sem limite de dados.

### 1. Instale e confira Git e Node.js

Instale os programas pelos links acima. No Windows, use as opções padrão do instalador do Node.js, mantendo a configuração de PATH.

Abra um terminal novo (PowerShell, Git Bash ou terminal do VS Code) e execute:

```bash
node --version
npm --version
git --version
```

Se os três comandos exibirem versões, está tudo certo. Se algum não for reconhecido, feche e reabra o terminal e confira a instalação.

## 🌐 Prepare o Google Chrome

1. Abra o **Chrome** e verifique se está atualizado em `chrome://settings/help`.
2. Na barra de endereços, abra `chrome://flags/#prompt-api`.
3. Defina **Prompt API** como **Enabled Multilingual**.
4. Para usar imagens, abra `chrome://flags/#prompt-api-multimodal-input` e defina **Enabled**.
5. Clique em **Relaunch** para reiniciar o Chrome.

> A flag antiga `chrome://flags/#prompt-api-for-gemini-nano` **não existe mais**. Use `#prompt-api`. A disponibilidade e os nomes das flags podem variar conforme a versão do navegador.

A **Translator API** e a **Language Detector API** são fornecidas pelo Chrome em versões compatíveis. Não é necessário instalar bibliotecas de tradução nem configurar credenciais externas.

## 🚀 Instalação e execução

Com Git, Node.js e Chrome preparados, abra o terminal na pasta em que deseja guardar o projeto.

**1 — Clone o repositório:**

```bash
git clone https://github.com/GustavoMarcello/Chrome_IA_Integrada.git
```

**2 — Entre na pasta:**

```bash
cd Chrome_IA_Integrada
```

**3 — Instale as dependências:**

```bash
npm ci
```

O `npm ci` instala as dependências conforme as versões exatas registradas em `package-lock.json`, preservando a reprodutibilidade. A instalação inicial precisa de internet; os próximos usos podem funcionar offline com as dependências e modelos previamente armazenados.

**4 — Inicie o aplicativo:**

```bash
npm start
```

Você verá uma saída semelhante a:

```text
✦ Chrome IA Integrada
➜  Local: http://localhost:8080
➜  Ctrl + C para encerrar
```

O projeto tenta **abrir automaticamente o navegador padrão**. Se ele não for o Chrome ou se nenhuma janela abrir, abra manualmente **[http://localhost:8080](http://localhost:8080)** no **Google Chrome**.

**Pronto!** 🎉 Você já pode começar a conversar com a IA.

> **Importante:** use o endereço `http://localhost` com a porta exibida no terminal (8080 por padrão). Evite abrir `index.html` diretamente ou acessar por IP da rede: a Prompt API precisa de um contexto seguro. Mantenha `npm start` aberto enquanto utiliza o aplicativo. Para parar, pressione **Ctrl + C**.

### 🔌 Se a porta 8080 estiver ocupada

A porta **8080** é comum em servidores de desenvolvimento, como aplicações Spring Boot, e pode estar em uso por outro projeto. O servidor **não muda de porta automaticamente** para preservar o histórico do navegador.

Primeiro, tente encerrar outra execução do aplicativo com **Ctrl + C**. Se precisar escolher outra porta:

**PowerShell (Windows):**

```powershell
$env:PORT=8081
npm start
```

**Git Bash / Linux / macOS:**

```bash
PORT=8081 npm start
```

Depois, abra o endereço mostrado no terminal, por exemplo `http://localhost:8081`.

> **Atenção ao histórico:** o IndexedDB depende da origem, incluindo a porta. As conversas salvas em `http://localhost:8080` **não aparecem automaticamente** em `http://localhost:8081`; elas continuam armazenadas na origem anterior. Para acessar o mesmo histórico, mantenha o mesmo endereço e porta no Chrome.

### 🤖 Primeiro uso: download do modelo

Na primeira pergunta, o Chrome pode precisar **baixar o Gemini Nano** e, para mensagens em português, os recursos de **detecção e tradução**. Dependendo da conexão e do computador, essa etapa pode demorar.

É normal ver mensagens como **“Preparando modelo local”**, **“Baixando modelo”** ou **“Traduzindo…”**. Aguarde a conclusão e mantenha a conexão com a internet durante esse primeiro uso.

Experimente enviar:

> Explique em três frases como funciona uma inteligência artificial.

Nas próximas conversas, se os modelos estiverem instalados, o Chrome geralmente não precisará baixá-los outra vez. Atualizações do navegador, falta de armazenamento ou remoção dos dados dos modelos podem exigir novo download.

## 📴 Posso usar sem internet?

**Sim, depois da preparação inicial.** Baixe o código e as dependências, execute uma primeira conversa e garanta que o Chrome tenha baixado os modelos de IA e tradução. Depois você pode desconectar a internet e continuar usando a versão local:

```bash
npm start
```

O servidor funciona em `localhost`; não depende de um servidor remoto para gerar respostas. **O Node.js continua necessário para iniciar esta versão web**, mesmo offline. O modelo só responderá sem internet se os recursos necessários já estiverem disponíveis no Chrome.

## 💡 Como usar a interface

- **Nova conversa:** inicie um assunto. Para enviar, pressione **Enter**; para quebrar a linha, **Shift + Enter**.
- **Conversas:** clique em uma conversa na barra lateral para consultar e continuar o histórico.
- **Projetos:** clique em **+** na seção Projetos para criar um. As conversas ficam organizadas dentro dele.
- **Imagens:** copie uma imagem e pressione **Ctrl + V** dentro da página ou arraste uma imagem para o chat.
- **Parâmetros:** escolha apenas o tamanho da resposta. A amostragem (temperatura e demais controles) é ajustada automaticamente para cada modelo; Top K também não aparece nas preferências.
- **Excluir:** use o **✕** ao lado da conversa ou do projeto e confirme a exclusão.
- **Backup:** clique em **Exportar backup local** para salvar um arquivo JSON com seu histórico e suas imagens.

**Onde ficam os dados?** No IndexedDB do navegador, vinculados ao perfil e ao endereço da aplicação. Os projetos não compartilham automaticamente o contexto entre conversas. O histórico completo fica salvo, mas a IA utiliza uma parte recente dele conforme o limite de contexto do modelo.

**Cuide do histórico:** não limpe os dados do site se quiser preservar suas conversas. Faça backups regularmente. Nesta versão, há **exportação**, mas ainda não há importação automática de backup. O histórico da versão web e o da extensão são separados.

## 🛠️ Se algo não funcionar

| Problema | O que verificar |
|---|---|
| `node`, `npm` ou `git` não funciona no terminal | Confirme a instalação, reinicie o terminal e verifique o PATH. |
| A página não abre | Verifique se `npm start` está em execução e abra `http://localhost:8080`. |
| “Prompt API indisponível” ou `LanguageModel` ausente | Atualize o Chrome, habilite `#prompt-api` e reinicie o navegador. |
| O modelo aparece como `unavailable` | Confira hardware, espaço livre e `chrome://on-device-internals`. |
| O primeiro download não começa | Verifique a internet, os requisitos do Chrome e tente enviar uma pergunta pela página. |
| Tradução ou imagens não funcionam | O par de idiomas ou a modalidade pode não estar disponível; verifique se os recursos correspondentes foram baixados. |
| A porta 8080 está ocupada | Encerre a execução anterior com **Ctrl + C** ou configure `PORT=8081` (veja a seção sobre portas). Tenha em mente que o histórico é separado por porta. |

Para verificar as APIs diretamente no navegador, abra a aplicação, pressione **F12 → Console** e execute:

```javascript
typeof LanguageModel
typeof Translator
typeof LanguageDetector
```

Se precisar investigar o download ou a disponibilidade do modelo, abra `chrome://on-device-internals`.

## 🧪 Quer explorar o código?

O projeto foi desenvolvido em JavaScript, usando módulos ES, sem precisar configurar backend, banco de dados externo ou chave de API.

```text
Chrome_IA_Integrada/
├── index.html               # Interface
├── index.js                 # Conversas e interações
├── style.css                # Estilos
├── app/                     # Casos de uso, estado e controles de UI
├── services/                # IA, idioma, histórico, RPC, perfis e Markdown
├── providers/               # Adaptadores da Prompt API e contratos
├── workers/                 # Inferência WebGPU isolada e serializada
├── ui/                      # Renderização da conversa
├── scripts/start.mjs        # Servidor local
├── scripts/build-vendor.mjs # Bundle e manifesto offline
├── sw.js                    # Service Worker do shell offline
├── tests/                   # Testes funcionais e de segurança
├── extension/               # Versão extensão do Chrome
├── manifest.json
├── package-lock.json
└── package.json
```

Para executar os testes do projeto:

```bash
npm run check
npm test
```

Esses testes verificam a lógica do JavaScript, mas **não substituem testes no Chrome com os modelos locais**.

### Para quem quer estudar a arquitetura

- [Visão da arquitetura](docs/ARCHITECTURE.md): separação de módulos, injeção de provedores e fluxo de mensagens.
- [Auditoria e recomendações de segurança](SECURITY.md): medidas implementadas e riscos remanescentes.
- [Contrato dos provedores](providers/README.md): como desenvolver suporte a outro modelo.

O servidor HTTP roda com módulos nativos do Node.js. A inferência WebGPU usa `@mlc-ai/web-llm` e o bundle do navegador é gerado com `esbuild`; ambas as dependências estão fixadas em `package-lock.json`. Use `npm ci` para reproduzir a instalação.

## 📚 Referências

- [Prompt API — Chrome for Developers](https://developer.chrome.com/docs/ai/prompt-api)
- [IA integrada ao Chrome — Primeiros passos](https://developer.chrome.com/docs/ai/get-started)
- [Translator API](https://developer.chrome.com/docs/ai/translator-api)
- [Language Detector API](https://developer.chrome.com/docs/ai/language-detection)

---

**Feito para aprender, experimentar e conversar com IA direto no navegador.** 🚀

*Este é um projeto independente e educacional. A IA local pode cometer erros; não trate respostas como fatos garantidos.*

### Notas de manutenção (WebLLM)

- Versões diretas fixadas: `@mlc-ai/web-llm@0.2.89` e `esbuild@0.28.2`. Antes de atualizar, valide os identificadores no [catálogo oficial](https://webllm.mlc.ai/models/).
- `npm run build:vendor` prepara `vendor/webllm/index.js` e `assets/offline-assets.json` a partir das dependências locais. Esses artefatos são ignorados pelo Git e não expostos além dos caminhos autorizados pelo servidor HTTP.
- O GitHub Actions instala as dependências, audita vulnerabilidades de severidade alta/crítica nas dependências de produção, executa testes, valida a sintaxe e verifica os recursos públicos. Uma instalação em Chrome com WebGPU ainda exige teste manual no hardware real.
- A porta padrão 8080 permanece configurável via `PORT` e **a mudança de porta altera a origem do cache e do histórico**.
- Versões de dependências e políticas de cache podem mudar; não trate o cache do navegador como armazenamento garantido.

### Qualidade das respostas e prevenção de repetições

- Para os modelos Qwen, a aplicação envia `extra_body.enable_thinking = false` ao WebLLM. Mesmo quando um modelo devolve `<think>...</think>`, a aplicação remove esse conteúdo **durante o streaming e antes do salvamento**, sem exibir fragmentos parciais.
- O Qwen3.5 0.8B utiliza um prompt **curto, no idioma detectado da pergunta**, histórico reduzido, limite de tokens específico, `repetition_penalty` e temperaturas automáticas de 0,25 a 0,35 conforme o tamanho da resposta. São medidas para melhorar a estabilidade, não uma garantia de precisão factual.
- Se houver três repetições consecutivas de um mesmo trecho longo, o streaming do 0.8B interrompe a geração e sinaliza a resposta como parcial.
- **Limitação:** modelos pequenos ainda podem inventar informações. Para perguntas técnicas, detalhadas ou factuais, prefira o Qwen3.5 2B ou 4B e confira informações críticas em fontes confiáveis.

**Teste de regressão sugerido no Chrome:**
1. Selecione **Qwen3.5 0.8B** e pergunte em português: "Qual é a capital do Brasil? Responda em uma frase.".
2. Faça uma segunda pergunta em português na mesma conversa, confira se não há repetições e se não aparecem tags de raciocínio.
3. Repita com **Qwen3.5 2B** para comparar clareza. Desligue a internet e repita os testes com modelos já baixados.
4. Confira se uma resposta interrompida por repetição mostra o aviso e não é reutilizada como resposta completa no histórico.

### Idioma automático e desempenho

- Cada pergunta ao WebLLM é identificada individualmente, inclusive quando o usuário alterna português, inglês, espanhol ou outro idioma entre turnos. Para idiomas de escrita não latina (por exemplo japonês, chinês e coreano), o sistema usa pistas do alfabeto; em outros casos utiliza as pistas locais e, quando disponível, o Language Detector do Chrome.
- Os modelos WebGPU respondem diretamente no idioma detectado, sem traduzir a entrada e a saída. O idioma fica associado ao turno no histórico local. Mensagens curtas e ambíguas podem manter o idioma anterior; o usuário pode especificar o idioma quando necessário.
- Para diminuir latência de *prefill*, o contexto enviado aos modelos WebLLM foi reduzido e o prompt de sistema ficou mais curto. O Web Worker agora filtra tags e acumula deltas incrementalmente, agrupando mensagens de streaming; a interface renderiza Markdown em intervalos controlados e evita reconstruir o conteúdo quando ele não mudou.
- Esses ajustes reduzem trabalho no JavaScript e a sensação de travamento, mas a velocidade real de geração de tokens continua dependendo da GPU, da RAM, do modelo selecionado e do tamanho da pergunta e do histórico.

### Temperatura automática por modelo e tamanho

A interface apresenta apenas **Curta e simples**, **Equilibrada** e **Detalhada**. A opção de temperatura manual foi removida para evitar configurações instáveis como 2.0. Temperaturas menores privilegiam a consistência; **Detalhada aumenta o limite de tokens, não a aleatoriedade**.

| Modelo | Curta | Equilibrada | Detalhada |
|---|---:|---:|---:|
| Qwen3.5 0.8B | 0,25 | 0,35 | 0,30 |
| Qwen3.5 2B (ambas as variantes) | 0,35 | 0,45 | 0,35 |
| Qwen3.5 4B | 0,45 | 0,50 | 0,40 |
| Gemma 4 E2B | 0,40 | 0,50 | 0,40 |
| Gemini Nano (Chrome) | 0,30 | 0,40 | 0,30 |

Esses números são perfis conservadores selecionados para o projeto, **não temperaturas oficiais ou garantidamente ideais**: devem ser avaliados com os modelos reais no hardware de destino. No Chrome web sem temperatura numérica, o valor é convertido para o preset de amostragem disponível. A extensão usa o valor numérico somente quando o Chrome oferece esse recurso e respeita o limite máximo do modelo. As preferências antigas de temperatura e Top K são ignoradas e não voltam a ser persistidas após atualizar o tamanho.

### Revisão de arquitetura e segurança

A comunicação com o Web Worker passa por um cliente RPC isolado, que correlaciona IDs de operações, limpa listeners de cancelamento e não mantém requisições pendentes em caso de erro. As operações WebGPU são serializadas; downloads concorrentes do mesmo modelo compartilham uma única carga. Trocar para um modelo já carregado não o descarrega desnecessariamente.

O catálogo consulta o cache sem bloquear a construção das demais linhas. O IndexedDB fecha conexões quando recebe `versionchange` e evita deixar conexões abertas após uma atualização bloqueada. O servidor usa allowlist de arquivos, validação estrita de Host e caminhos reais, CSP, COOP e Permissions-Policy; tabelas Markdown usam classes CSS em vez de estilos inline.

O comando completo para revisar a contribuição é:

```bash
npm ci
npm run check
npm test
npm audit --omit=dev --audit-level=high
npm run build:vendor
```

Os controles são verificados no CI Linux/Windows quando aplicável. A auditoria e os testes não garantem ausência total de vulnerabilidades; inferência WebGPU, disponibilidade de modelos, uso de memória e comportamento offline ainda precisam de verificação manual em Chrome compatível. Consulte [arquitetura](docs/ARCHITECTURE.md) e [política de segurança](SECURITY.md) para as limitações.
