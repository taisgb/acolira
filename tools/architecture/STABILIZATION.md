# Encerramento da reestruturação Web

14/11/2026 · `feat/web-modernization` · HEAD `076018501322b092541a3a8e060ef5682a8b236a`.

Reestruturação arquitetural e correções P2 aprovadas pelo responsável para estabilização. Nesta etapa, somente documentação de encerramento foi alterada; nenhuma nova refatoração ou melhoria visual. Código, testes, tokens, assets e alterações anteriores do usuário mantidos. Nenhum commit, staging, merge, push, instalação, Docker, migration ou acesso a dados clínicos reais.

## Revisão e proveniência

Comparação com a `main` local, sem fetch: merge-base `edb23363995c992da465cddc052ed59b4f214f81`, quatro commits exclusivos desta branch e nenhum exclusivo de `main`. Isso não afirma o estado do remoto. Histórico preservado:

| Commit existente | Responsabilidade |
|---|---|
| `c651a1c` | Arquitetura Web/Mobile |
| `ddd3bc3` | Fundação e boundaries |
| `5c15b22` | Planejamento Admin independente |
| `0760185` | Sidebar curva |

O diff commitado tem 21 arquivos. O inventário [stabilization-files.json](stabilization-files.json) registra esses arquivos e, separadamente, todos os pendentes com status, origem e grupo proposto. Arquivos novos ainda não rastreados não aparecem no `git diff --stat` comum.

Fechamento: 269 caminhos pendentes, sendo 116 modificados, 40 excluídos e 113 novos não rastreados; index vazio. Distribuição proposta: C1 cinco, C2 11, C3 232 e C4 21 caminhos. `git diff --stat` rastreado: 156 arquivos, 2.329 inserções e 14.470 exclusões; os 113 novos não estão incluídos nesse volume. A comparação SHA-256 dos arquivos de produção/testes com a entrada desta estabilização não encontrou alterações; somente documentos de encerramento foram atualizados/criados.

Revisados os acréscimos, alterações e exclusões do conjunto pendente. Comparação estrutural de 67 TS/TSX modificados: 59 com alterações limitadas a apresentação/imports após normalização; oito com composição ou semântica revisada explicitamente (Shell, Workspace, RevealFeedbackDialog, ProductFeedback, modelo de espaço profissional, useConfirmDialog, useInputDialog e Button). A extração mantém a API como autoridade de sessão, autorização, consentimento e regras clínicas. Essa análise complementa testes, sem provar equivalência universal de comportamento.

As 40 exclusões correspondem a 17 fachadas legadas (14 TSX e três CSS), três módulos de metas normalizados e 20 folhas globais substituídas. Os três módulos de metas têm renomeação lógica para PascalCase com ajustes de cores semânticas, portanto não são cópias byte a byte. Git ainda mostra exclusões e novos arquivos, sem staging; a detecção final de renomes depende do diff preparado futuramente. Origens e destinos estão no inventário. Os manifestos históricos de migração preservam a rastreabilidade dos seletores e adaptadores.

As 17 alterações estáveis iniciais do usuário foram comparadas com o snapshot anterior, sob a autorização: “São alterações estáveis; pode evoluí-las preservando o conteúdo.” O inventário distingue base do usuário evoluída e conteúdo inalterado, sem atribuir toda a branch a esta execução. `apps/web/AGENTS.md`, lockfile, modelo profissional, SidebarNavItem, adaptive-accent e seu teste conservam os bytes dessa base. AppearanceToggle conserva os bytes em seu destino canônico; AppTopbar foi colocado em shared com evolução já autorizada. Dependências do package.json são as da base do usuário; somente o script assets:check foi acrescentado anteriormente. Nenhuma dependência foi instalada agora.

Sidebar curva de `0760185`, dark mode e personalização foram preservados e exercitados por fixtures. Nenhum arquivo de API/Mobile/contracts/emotion-faces foi modificado. A Home não recebeu nova modernização visual nesta etapa. Admin continua temporariamente na Web, sem criação de apps/admin.

## Validações finais

| Verificação | Resultado |
|---|---|
| Web — suíte unitária completa | 261 aprovados / 34 arquivos |
| Boundaries e configuração | Incluídos na suíte: 17 + nove testes |
| CSS Modules | Compilação em modo pure dos 70 módulos aprovada |
| Design-tokens — suíte completa | 68 aprovados / seis arquivos; typecheck aprovado |
| Assets — suíte completa | 11 aprovados; fixtures temporárias sintéticas |
| Assets reais — check somente leitura | 45 fontes / 27 derivados, integridade aprovada |
| Typecheck Web e Mobile | Aprovados; sem alterar código Mobile |
| ESLint Web | Aprovado, zero warnings |
| Build de produção padrão | Next.js/Turbopack aprovado, incluindo TypeScript e geração estática |
| Navegador — suíte completa | 192 aprovados, zero falhas/skips/flaky; retries desativados |
| Revisão documental | Links locais e distinção entre checkpoints históricos e estado atual conferidos |
| git diff --check | Aprovado no fechamento |

Comandos efetivos: Web `vitest run --maxWorkers=1`, `tsc --noEmit --incremental false` e `eslint . --max-warnings 0`; tokens `vitest run` e `tsc --noEmit`; Mobile `tsc --noEmit --incremental false`; assets `node --test tools/assets/manifest.test.mjs` e `node tools/assets/sync-assets.mjs --check`; Web `next build`; Playwright completo com configuração local isolada. Os binários utilizados são os já disponíveis em cada workspace, sem instalação.

A primeira execução unitária, concorrente com build pesado, atingiu o timeout de 30 segundos no beforeAll de carregamento ESLint (252 testes passaram, nove não executados). A reexecução completa serializada passou sem mudar testes, timeouts ou asserções. Nenhum aviso de handles abertos apareceu na execução final; não foi feita correção independente desse tema.

Build, typechecks e testes Node receberam ambiente reduzido, sem credenciais herdadas, valores dotenv desativados e HTTP/HTTPS/fetch de saída bloqueados. Navegador usou Chrome com resolução restrita a loopback, processo Next exclusivo em `127.0.0.1:5197`, API upstream inválida de loopback, fixtures sintéticas e interceptação de APIs. A porta foi verificada antes de iniciar; nenhuma conexão a servidor compartilhado. O servidor próprio foi encerrado após conferir PID, linha de comando, worktree e porta. Não foram executados smoke-live, migrations, PostgreSQL, Docker ou chamadas clínicas reais.

Cobertura de navegador inclui perfis profissional/paciente/Admin, rotas, drawer, teclado/foco, responsividade, claro/escuro, personalização, diálogos e contraste destrutivo normal/hover. Testes de assets incluem symlinks/junctions internos, externos e pendentes, hardlinks e preflight antes de qualquer escrita; somente diretórios sintéticos são escritos pelos testes. O check de assets reais é somente leitura.

## O que versionar e o que excluir

O inventário anexo é a lista completa proposta para futura preparação Git, incluindo exclusões. Nenhum arquivo foi adicionado ao index. Incluir módulos e testes novos junto aos consumidores; não preparar somente o diff rastreado. `tokens.generated.css` é um artefato intencionalmente versionado e validado contra seu gerador; o lockfile preexistente também deve acompanhar o consumidor de @animateicons/react.

Excluir da preparação: `.local/architecture-implementation/**` (backups do usuário, snapshots, harnesses, logs, PID, capturas e resultados), `.next/`, `node_modules/`, `test-results/`, `playwright-report/`, caches e `*.tsbuildinfo`. Esses caminhos estão ignorados; foram preservados localmente. Não versionar variáveis de ambiente, chaves ou dados privados. Não foram encontrados temporários inesperados entre os novos arquivos propostos. `apps/web/AGENTS.md` já é rastreado; sua alteração é do usuário, deve ser preservada e identificada na revisão.

## Proposta de commits, sem execução

| Ordem | Mensagem sugerida | Conjunto e dependência |
|---|---|---|
| C1 | feat(tokens): consolidate adaptive appearance semantics | Pacote design-tokens: exports, aparência, adaptive-accent e respectivos testes. Aditivo para consumidores existentes. |
| C2 | chore(assets): establish canonical sources and integrity guards | Manifesto, seis fontes terapêuticas/README e ferramentas com testes de regressão. Mantém URLs e cópias públicas/nativas. |
| C3 | refactor(web): consolidate feature architecture and appearance | Todos os pendentes da Web, exceto AGENTS.md, mais lockfile. Shell/sidebar/aparência, composição, módulos, gerador/bridge de tokens, exclusões, fixtures e regressões ficam juntos. Depende de C1 e C2. |
| C4 | docs(architecture): record implementation and stabilization | Todos os documentos/manifestos em tools/architecture e instruções preexistentes do usuário em apps/web/AGENTS.md, com autoria explicitamente reconhecida. |

Não recriar o commit de sidebar já existente nem separar TSX/CSS, remoções/imports, geração/tokens, testes/correções ou dependência/lockfile em commits inconsistentes. Testes acompanham a responsabilidade que protegem; separar um quinto commit apenas de testes fragmentaria essas dependências. A divisão é uma proposta fundamentada em dependências; os estados intermediários não foram materializados ou compilados. Após autorização, validar cada conjunto antes de registrar seu commit, sem reescrever o histórico aprovado.

## Riscos residuais e próximo gate

- CSS global transversal continua como exceção documentada; não foi eliminado nem ampliado por nova refatoração nesta etapa.
- Fixtures não homologam API real, MFA/RLS, consentimentos, infraestrutura, deploy ou acessibilidade humana com leitor de tela. Essas validações exigem ambiente dedicado e escopo próprio.
- Cold start da configuração ESLint apresentou sensibilidade a concorrência pesada; execução serial final passou sem relaxar gates.
- P1 operacional do smoke PostgreSQL permanece separado: ALTER ROLE ainda existe nesta base; nenhum teste correspondente foi executado ou integrado aqui.
- O conjunto pendente é grande e contém arquivos novos indispensáveis. Usar o inventário para evitar commits incompletos; revalidar a base de integração e alterações concorrentes antes de qualquer integração futura.

Baseline local aprovado pelas verificações executadas, pronto para revisão da preparação Git e autorização de commits. Nenhuma nova modernização visual foi iniciada. Integração/publicação permanecem ações separadas e não autorizadas nesta etapa.



## Integracao da Onda 4 - 14/11/2026

- Branch: integration/web-onda-4.
- Base da modernizacao: dc221f6.
- MERGE_HEAD: 6a3d0b3.
- Conflitos resolvidos e arquitetura por features preservada.
- Recuperacao de contas e concessoes administrativas de planos integradas.
- CSS Modules colocados em seus proprietarios canonicos.
- Dialogos compartilhados e restauracao de foco corrigida.
- Testes de aparencia independentes da porta local.

### Evidencias de validacao

| Verificacao | Resultado |
|---|---|
| API - unitarios | 462/462 |
| Web - unitarios e arquitetura | 278/278 |
| Web - E2E | 207/207 |
| Design Tokens | 68/68 |
| Mobile - recuperacao de conta | 2/2 |
| Total de testes | 1017 aprovados |
| Assets | 45 fontes e 27 derivados |
| TypeScript e ESLint | Aprovados |
| Build Web - Turbopack | Aprovado |
| Build API | Aprovado |
| Git diff --check | Aprovado |

Testes Web executados com mocks e servidor local isolado.
Testes unitarios API executados com bloqueio temporario de
conexoes de saida via sockets Node.js.

Permanecem pendentes a homologacao visual humana, a validacao
com PostgreSQL isolado e as migrations 0073, 0074 e 0075.

Este checkpoint nao representa autorizacao de deploy,
publicacao ou merge na main.

## Continuação operacional — 17/11/2026

Base atual do PR #12: `d11d54e` (inclui PR #15). Correções `46d01bc`/`be125b2` e estabilização de 16/11 já integradas; não foram duplicadas. Main remota: `6a3d0b3`; ambos os HEADs têm Actions aprovado. O workspace original em `main` local `edb2336` tinha quatro alterações do usuário, preservadas. Trabalho novo em `codex/beta-readiness-20261117`, worktree `.local/beta-readiness-20261117`.

Revalidação encontrou P1 na prova física de isolamento do PostgreSQL, limpeza de setup/interrupção e persistência tardia dos rascunhos após limpeza. Correções mínimas e regressões estão nesta branch; detalhes/classificação em [RISK-REGISTER.md](RISK-REGISTER.md), procedimento em [BETA-READINESS.md](BETA-READINESS.md). Nenhuma migration histórica foi modificada.

O CI verde da base não aprova os novos patches. Docker Desktop local respondeu inicialmente com indisponibilidade/erro 500 e timeout; posteriormente ficou operacional. Canários reais: 26 excluídos e 4 arquivos necessários preservados. A primeira integração recusou o metadata legado de `--tmpfs`; a leitura foi corrigida com regressão e a suíte foi reiniciada em outro container descartável. Nenhum teste destrutivo foi executado contra outro PostgreSQL. Resultados finais em [BETA-REVIEW-20261117.md](BETA-REVIEW-20261117.md). Staging e dispositivos permanecem externos. Sem aprovação para dados reais, merge ou deploy.

Fechamento local: 18 testes da guarda, 25 unitários direcionados, 5 Playwright, lint/TS/build API/Web, OpenAPI e contratos mobile aprovados. Integração: 545 aprovados antes de queda do Docker, 65 restantes aprovados em repetição direcionada; todos os 610 cenários cobertos, sem execução integral única verde. Containers próprios removidos. Falha/interrupção POSIX fica para CI Linux; smoke real, infraestrutura e dispositivos continuam no gate #13. Backlog #14 atualizado com PR-01 elevado a P1 e aviso residual P2 de encerramento Vite.
