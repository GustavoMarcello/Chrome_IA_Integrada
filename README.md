# ✦ Chrome IA Integrada

**Converse com uma IA diretamente no Google Chrome, com histórico local e sem precisar de chave de API.** 🤖

O **Chrome IA Integrada** é um projeto educacional que usa a [Prompt API do Chrome](https://developer.chrome.com/docs/ai/prompt-api) e o modelo local **Gemini Nano**. A interface funciona como um chat: você faz perguntas, continua conversas, organiza projetos e pode usar a IA **sem internet depois de instalar e baixar os modelos necessários**.

> **Quer testar?** Instale Git, Node.js e Google Chrome, habilite a Prompt API e siga os comandos em [Instalação e execução](#-instalação-e-execução).

## 🧭 O que você consegue fazer?

- 💬 Criar conversas e continuar de onde parou, aproveitando o contexto recente.
- 🗂️ Organizar conversas em **projetos** e excluir itens mediante confirmação.
- 💾 Salvar mensagens e imagens **no próprio navegador**, usando IndexedDB.
- 📴 Usar o chat **offline após o primeiro download** dos modelos de IA e tradução.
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

O `npm ci` usa o `package-lock.json` para instalar as versões previstas pelo projeto. Esse passo precisa de internet na primeira instalação.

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

### 🔄 Como abrir o projeto depois

Depois da instalação inicial, **não precisa repetir o `git clone` nem o `npm ci` toda vez**. Basta abrir um terminal na pasta `Chrome_IA_Integrada` e executar:

```bash
npm start
```

Para **atualizar o código da branch principal** antes de executar, use:

```bash
git switch main
git pull origin main
npm ci
npm start
```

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
- **Parâmetros:** ajuste o tamanho da resposta e a criatividade. O Top K não aparece nas preferências; a versão extensão usa automaticamente o valor padrão informado pelo modelo.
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
├── services/                # IA, idioma, histórico e Markdown
├── scripts/start.mjs        # Servidor local
├── tests/                   # Testes automatizados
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

## 📚 Referências

- [Prompt API — Chrome for Developers](https://developer.chrome.com/docs/ai/prompt-api)
- [IA integrada ao Chrome — Primeiros passos](https://developer.chrome.com/docs/ai/get-started)
- [Translator API](https://developer.chrome.com/docs/ai/translator-api)
- [Language Detector API](https://developer.chrome.com/docs/ai/language-detection)

---

**Feito para aprender, experimentar e conversar com IA direto no navegador.** 🚀

*Este é um projeto independente e educacional. A IA local pode cometer erros; não trate respostas como fatos garantidos.*


## 🏗️ Arquitetura para novos modelos

A aplicação agora tem adaptadores de modelo em `providers/`: contrato `AIProvider`, implementação `ChromePromptProvider` e registro `providerRegistry`. Para conectar outro modelo, consulte [providers/README.md](providers/README.md). O histórico e a interface são independentes do provedor.

## 🛡️ Segurança no primeiro refactor

O servidor local aceita exclusivamente recursos estáticos da aplicação e conexões com Host local, com CSP e proteções de MIME/clickjacking. Não publica arquivos internos, testes ou credenciais. A pasta `node_modules` foi removida do versionamento e não há dependências npm de terceiros necessárias para a versão web: o servidor usa módulos nativos do Node.js. Arquivos privados permanecem locais. Você ainda deve proteger seu perfil Chrome e backups porque o histórico é local e não criptografado pelo app.


### Refactor v1 — para quem quer estudar a arquitetura

- [Visão da arquitetura](docs/ARCHITECTURE.md): separação de módulos, injeção de provedores e fluxo de mensagens.
- [Auditoria e recomendações de segurança](SECURITY.md): medidas implementadas e riscos remanescentes.
- [Contrato dos provedores](providers/README.md): como desenvolver suporte a outro modelo.

O código atual roda somente com os módulos nativos do Node.js; `npm ci` continua disponível para garantir consistência da instalação, mesmo sem pacotes npm de terceiros.


### 💻 Código em respostas da IA

Quando a IA gerar exemplos de programação, a interface identifica a linguagem declarada em Markdown (por exemplo, Python, JavaScript, TypeScript, HTML ou SQL) e exibe um painel com destaque de sintaxe. O modelo é orientado a gerar trechos em blocos de código; existe reconhecimento adicional de padrões claros quando ele não usa Markdown. A tradução para português ocorre apenas na explicação, **não nas linhas do código**, para evitar alterar instruções ou identação.

O reconhecimento automático é heurístico: exemplos ambíguos podem aparecer com o título genérico **Código**. Se o modelo gerar um exemplo incorreto, o painel não corrige a lógica; revise o código antes de executá-lo. Tudo funciona offline, sem bibliotecas de syntax highlighting remotas.
