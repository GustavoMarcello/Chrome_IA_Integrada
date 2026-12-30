# Versão como extensão do Chrome

Para ajustar a **temperature numérica**, o Chrome documenta esse controle apenas no contexto de extensões. O Top K não é exposto na interface: a extensão utiliza o valor padrão retornado pelo próprio modelo. Este repositório traz um manifesto MV3 na raiz e um service worker que abre a interface como aba dedicada, preservando os mesmos módulos e a mesma interface.

## Instalação local
1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione **a pasta raiz do repositório** (onde está `manifest.json`).
5. Clique no ícone da extensão, ou **Detalhes > Opções da extensão**, para abrir o chat.

O histórico da extensão fica no IndexedDB da origem `chrome-extension://` e, portanto, é **separado** do histórico de `http://localhost:8080`. Use a exportação de backup na versão web para arquivar seus dados. A extensão não lê dados de outras abas e não depende de serviços externos.

A disponibilidade dos parâmetros depende da versão e das políticas do Chrome. Quando `LanguageModel.params()` não estiver disponível, o aplicativo tentará usar o modo de criatividade aproximada da versão web, quando permitido.

**Limitação:** a extensão não foi testada em um Chrome real neste ambiente. Valide os parâmetros nas ferramentas de desenvolvedor e confira `chrome://on-device-internals`.
