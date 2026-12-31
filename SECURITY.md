# Segurança — Chrome IA Integrada

Este documento descreve o modelo de ameaças, as medidas adotadas no refactor v1 e os riscos que permanecem. O aplicativo é um **chat local**, não um serviço de autenticação nem uma API pública.

## Superfícies auditadas

| Área | Risco identificado | Tratamento nesta versão |
| --- | --- | --- |
| Servidor HTTP local | Servir arquivos internos, manifestos, dependências ou configurações | Allowlist de recursos públicos; requisições fora da lista retornam 404. |
| Servidor HTTP local | DNS rebinding ou host inesperado | Bind em 127.0.0.1 e validação explícita do cabeçalho Host. |
| Servidor HTTP local | Traversal e symlinks | Validação de URL, bloqueio de segmentos inválidos e checagem por realpath. |
| Navegador | Execução de HTML vindo das respostas | Markdown convertido em elementos DOM usando textContent; não usa innerHTML para conteúdo de IA. |
| Navegador | Carregamento de código ou mídia não previsto | Política CSP, nosniff, X-Frame-Options DENY, CORP same-origin e Referrer-Policy no-referrer. |
| Dependências | node_modules commitado no repositório (centenas de arquivos) | Removido do Git. Servidor usa Node.js nativo, sem dependências npm de produção. |
| Imagens | SVG ativo ou uploads ilimitados | Novas imagens aceitam PNG/JPEG/WebP, até 4 por envio e 10 MB por arquivo. |
| Histórico | Excluir projeto e apagar parcialmente conversas se houver falha | Exclusão cascata com uma transação IndexedDB readwrite, com rollback em falhas. |
| Configurações | localStorage indisponível interromper interface | Leitura/gravação encapsuladas com fallback. |
| Provedores futuros | Chaves remotas expostas no cliente | Contrato de provedor documenta uso obrigatório de backend autenticado para segredos. |

## Limites e riscos residuais

- **Dados locais não são criptografados pelo aplicativo.** O histórico e backups JSON contêm perguntas, respostas e imagens e podem ser acessados por alguém com acesso ao perfil do navegador ou ao arquivo de exportação. Use um perfil protegido e cuide dos backups.
- **Não há autenticação para o processo localhost.** O servidor escuta apenas o loopback e oferece recursos estáticos, sem endpoints de leitura/escrita de conversas. Outros programas locais podem alcançar os mesmos recursos públicos.
- **Modelos podem errar, inventar fatos ou seguir instruções maliciosas em documentos enviados.** Nenhuma resposta de IA deve ser executada como comando sem revisão humana.
- **Dados de IndexedDB não são backups automáticos.** A limpeza do perfil ou a desinstalação podem destruir o histórico. Exportar backups regularmente é responsabilidade do usuário.
- **Sem garantia de sandbox para provedores externos ainda não implementados.** Um provedor remoto só deve ser integrado com consentimento explícito e revisão de políticas de envio de dados e armazenamento.
- **Uso acumulado do IndexedDB** pode alcançar o limite de armazenamento do navegador. O app trata falhas de escrita; monitoramento automático, compactação e importação de backup ficam para versões futuras.

## Política de desenvolvimento

- Nunca commitar tokens, credenciais, .env nem a pasta node_modules.
- Manter todos os modelos e provedores passando pela interface de AIProvider.
- Não usar eval, Function, innerHTML para renderizar texto gerado pelo modelo ou importações remotas não auditadas.
- Executar npm run check e npm test antes de merge.
- Testar manualmente o Chrome real, incluindo download, tradução, imagem, contexto e interrupção.
- Dependências novas exigem revisão de licença, manutenção, superfície de ataque e impacto offline.

O servidor de desenvolvimento não deve ser exposto publicamente (não altere 127.0.0.1 para 0.0.0.0 sem revisão completa).

### WebGPU e WebAssembly (WebLLM)

O provedor opcional WebLLM executa WebAssembly no navegador e necessita da diretiva restrita `script-src 'self' 'wasm-unsafe-eval'`. Não é utilizado `unsafe-eval`, nem scripts remotos ou CDNs em tempo de execução. O `connect-src` permite somente as origens públicas necessárias para baixar arquivos do modelo (Hugging Face e bibliotecas oficiais). O servidor continua acessível apenas por `localhost`.
