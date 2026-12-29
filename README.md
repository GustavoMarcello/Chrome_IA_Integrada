# Chrome IA Integrada

Demonstração de **IA executada localmente no Chrome** usando a [Prompt API](https://developer.chrome.com/docs/ai/prompt-api), a [Translator API](https://developer.chrome.com/docs/ai/translator-api) e entradas multimodais. O navegador executa um modelo local, sem configurar chave de API de nuvem.

## O que mudou

- A flag antiga chrome://flags/#prompt-api-for-gemini-nano foi removida. Utilize **chrome://flags/#prompt-api**.
- A API atual é `globalThis.LanguageModel`, usando `LanguageModel.availability()`, `LanguageModel.create()` e `session.promptStreaming()`.
- `LanguageModel.params()`, `topK` e `temperature` numéricos são destinados a **extensões** do Chrome, não a este site. Por isso, os controles antigos foram removidos.
- A Prompt API atualmente declara os idiomas de texto suportados. Como português não está na lista oficial do modelo de linguagem, a aplicação traduz **pt → en** antes do prompt e **en → pt** na resposta. Também há modo de entrada em inglês.
- Imagens e áudio são opcionais; a disponibilidade de cada modalidade é verificada ao enviar. Áudio em inglês exige GPU compatível.
- O download do modelo acontece após o clique do usuário (ativação exigida pelo navegador).

## Requisitos

- Chrome desktop atualizado (a Prompt API em páginas web está disponível a partir do Chrome 148).
- Windows 10/11, macOS 13+, Linux ou Chromebook Plus compatível.
- Pelo menos 22 GB de armazenamento livre no volume do perfil Chrome.
- GPU com **mais de 4 GB de VRAM**, ou CPU com pelo menos **16 GB de RAM e 4 núcleos**. Para entrada por áudio, é necessária GPU.
- Rede sem limite de dados no primeiro download do modelo; depois ele pode funcionar offline.
- Servir a aplicação em `localhost` ou em HTTPS; evite abrir o HTML diretamente por `file://`.

## Flags (Chrome 159 da captura)

1. Acesse **chrome://flags/#prompt-api** e selecione **Enabled Multilingual**.
2. Para imagem/áudio, acesse **chrome://flags/#prompt-api-multimodal-input** e selecione **Enabled**.
3. Reinicie o Chrome (Relaunch).
4. **Translator API** e **Language Detector API** estão presentes em versões estáveis do Chrome desde 138; a aplicação usa Translator, mas **não exige Language Detector**. Não é necessário ativar uma terceira flag caso `Translator` já esteja disponível.

A ausência da flag antiga **Prompt API for Gemini Nano** é esperada: não tente ativá-la.

## Executar localmente

Com Node.js e npm instalados:

    git clone https://github.com/GustavoMarcello/Chrome_IA_Integrada.git
    cd Chrome_IA_Integrada
    npm install
    npm start

Abra **http://localhost:8080** (ou a URL indicada pelo servidor).

Selecione o idioma da pergunta, digite uma pergunta e clique em **Enviar**. No primeiro uso, o Chrome poderá baixar o modelo e os pacotes de tradução. Para imagens/áudio, anexe um arquivo e envie. O botão **Parar** interrompe a geração do modelo.

## Diagnóstico no DevTools (F12 > Console)

Execute na página servida por localhost:

    typeof LanguageModel
    await LanguageModel.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }]
    })
    typeof Translator
    await Translator.availability({ sourceLanguage: 'pt', targetLanguage: 'en' })
    await Translator.availability({ sourceLanguage: 'en', targetLanguage: 'pt' })

Resultados esperados: `typeof ... === 'function'` ou `'object'` (dependendo da implementação), e disponibilidade `'available'`, `'downloadable'` ou `'downloading'`. Se retornar `'unavailable'`, veja **chrome://on-device-internals**, versão do Chrome, hardware, espaço livre e possíveis políticas do dispositivo.

Se `typeof LanguageModel` for `'undefined'`, confirme a flag Prompt API e o reinício. Se `typeof Translator` for `'undefined'`, é possível usar o modo de entrada em inglês, mas a tradução final para português também ficará indisponível até o Chrome expor a Translator API.

**Limitações:** O modelo local não deve ser usado como fonte de fatos críticos sem verificação; imagem/áudio podem não ser suportados em todos os dispositivos. A disponibilidade deve sempre ser verificada para a modalidade usada.

Documentação: [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) · [Built-in AI APIs](https://developer.chrome.com/docs/ai/built-in-apis) · [Primeiros passos](https://developer.chrome.com/docs/ai/get-started).

## Se o erro persistir

1. Confirme que está na branch atualizada com `git branch --show-current`.
2. Execute `npm start` e abra o endereço informado pelo servidor, não `index.html` via `file://`.
3. Clique em **Diagnosticar APIs do Chrome** no topo da página e confira os status de texto, imagem, áudio e tradutores.
4. Se `LanguageModel` estiver indefinido, confirme `chrome://flags/#prompt-api` e reinicie completamente o navegador.
5. Se o status for `unavailable`, verifique `chrome://on-device-internals` e os requisitos de hardware e armazenamento.
6. Envie o texto do diagnóstico e a mensagem exata do console para facilitar a investigação.

A versão de 30/12 também corrige o estado de cancelamento, que impedia novas perguntas depois de interromper a geração anterior.

## Execução local e cache (importante)

O comando `npm start` força o servidor a escutar em `127.0.0.1:8080` e desativa o cache HTTP (`-c-1`). Abra **http://localhost:8080** no mesmo computador onde o servidor foi iniciado. Acesse `http://127.0.0.1:8080` se preferir.

**Não use `http://192.168.x.x:8080` sem HTTPS:** IP privado via HTTP não é tratado como origem segura pela Prompt API, mesmo que o Chrome permita abrir a página. Confirme no Console: `window.isSecureContext` deve retornar `true`.

Se aparecer referência a `chrome://flags/#prompt-api-for-gemini-nano` na interface, o navegador está executando **JavaScript antigo**. Pare o servidor, atualize a branch, reinicie `npm start` e pressione **Ctrl+Shift+R** no Chrome. O HTML e os módulos JS passaram a usar versão de recurso para invalidar caches anteriores.

Use `git branch --show-current` para confirmar que está em `fix/chrome-prompt-api-atual`.
