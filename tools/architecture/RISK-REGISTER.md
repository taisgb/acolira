# Registro de riscos

Baseline: auditorias anteriores na branch `feat/web-modernization`, commit `edb2336`, formalizadas em 13/11/2026. Revalidar o item antes de atuar; não presumir estado de outro worktree. Severidade indica prioridade, não comprova incidente. Nenhuma validação integrada foi executada nesta documentação.

Atualização documental sobre `ddd3bc3`: a extração Admin foi aprovada como direção. Seus riscos abaixo são prospectivos; não são vulnerabilidades comprovadas de uma aplicação já criada. A pendência de typecheck e o aviso de encerramento Vitest da fundação Web permanecem como histórico no [plano](MIGRATION-PLAN.md). O estado atual das verificações locais está em [STABILIZATION.md](STABILIZATION.md): typechecks aprovados e nenhum aviso de handles na execução final; isso não declara correção de um problema independente de encerramento.

## Segurança operacional P1 — trilha separada

| ID | Estado / evidência | Risco | Mitigação e validação necessárias |
|---|---|---|---|
| OP-01 | FATO: [smoke-live.mjs](../../apps/web/scripts/smoke-live.mjs) altera senhas de roles globais | Interferência no cluster compartilhado | Cluster exclusivo comprovado; nenhuma mudança de credenciais compartilhadas; falhas simuladas |
| OP-02 | FATO: [helper de integração API](../../apps/api/test/integration/helpers/database.ts) altera roles e executa teardown destrutivo | Banco local com nome de teste não comprova exclusividade de cluster | Guardas de propriedade/isolamento antes de DDL/DML; preservar suíte |
| OP-03 | RISCO: Dockerfiles usam `COPY . .`; `.dockerignore` ausente na base auditada | Segredos/arquivos privados podem entrar no contexto/imagem | Versionar política de contexto; verificar conteúdo sem expor segredos |
| OP-04 | FATO: [build-library.mjs](../../apps/api/scripts/build-library.mjs) e [build-library-v11.mjs](../../apps/api/scripts/build-library-v11.mjs) escrevem migrations existentes | Reutilização pode regravar histórico | Proibir sobrescrita; saídas futuras aditivas; testes de imutabilidade |

PENDENTE: a correção em `codex/isolate-web-smoke-postgres` não está integrada à base. A revisão anterior apontou BFF externo não comprovado, ausência de tratamento de interrupções, criação ambígua do container e perda do erro original durante limpeza. Não considerar OP-01 encerrado nem executar o smoke com base apenas na existência desse worktree. OP-02 exige tratamento próprio.

## Modernização e compatibilidade

| ID | Estado / severidade | Evidência e consequência | Mitigação / teste |
|---|---|---|---|
| AR-01 | FATO / P2 | [Workspace](../../apps/web/src/app/_components/Workspace.tsx) concentra sessão, identidade, fuso e rotas | Extração incremental; deep links e perfis |
| AR-02 | FATO / P2 | [Shell](../../apps/web/src/app/_components/Shell.tsx) concentra navegação, tema, foco e logout | Separar integração/apresentação; drawer e teclado |
| AR-03 | FATO / P2 | [globals.css](../../apps/web/src/app/globals.css) carrega regras de consumidores cruzados | Migrar seletores por consumidor; comparação visual |
| AR-04 | MITIGADO na fundação `ddd3bc3` / P2 | [components.json](../../apps/web/components.json) alinhado com shared; [boundaries](../../apps/web/test/unit/feature-boundaries.test.ts) e [testes de configuração](../../apps/web/test/unit/architecture-config.test.ts) ampliados | Preservar as regras durante futuras integrações; pendências globais de validação não equivalem a homologação do novo Admin |
| PR-01 | FATO / P2 | [ToolSessionView](../../apps/web/src/features/patient/tools/screens/ToolSessionView.tsx) retém rascunhos em mapa de módulo | Escopo por conta e limpeza de logout; não foi demonstrada exposição visual entre contas |
| PR-02 | RISCO / P2 | [Item](../../apps/web/src/features/patient/session-notes/components/Item.tsx) e [PatientDetail](../../apps/web/src/features/professional/patients/screens/PatientDetail.tsx) podem receber áudio após limpeza | Cancelar/descartar resultado tardio; testar navegação lenta |
| AX-01 | FATO / P2 | [SessionItems](../../apps/web/src/features/patient/session-notes/screens/SessionItems.tsx) tem tabs incompletas | Associação com painéis e teclado; testar acessibilidade |
| MB-01 | FATO / P2 | [RemoteAudio.native](../../apps/mobile/src/shared/media/RemoteAudio.native.tsx) importa componente de feature | Inverter apresentação por props; validar reprodução nativa |
| CT-01 | FATO / P2 | [rotas-openapi.json](../../rotas-openapi.json) é snapshot anterior ao [OpenAPI versionado](../../apps/api/openapi/openapi.json) | Declarar fonte canônica; verificar geração em etapa autorizada |
| CT-02 | FATO / P3 | Testes de [design-tokens](../../packages/design-tokens/test/design-tokens.test.ts) importam Mobile | Separar teste interno e integração de consumidores |
| BR-01 | RISCO / P2 | Sidebar curva e aparência local alteram Shell/estilos; bases de dependência diferem | Delimitar versão a integrar; preservar atualizações; testes visuais e de navegação |
| AS-01 | RISCO / P2 | URLs públicas, CID e recursos Android possuem consumidores externos/nativos | [Governança de assets](ASSET-GOVERNANCE.md); compatibilidade e builds |
| PF-01 | PENDENTE / P3 | Imports estáticos centralizados podem aumentar carregamento | Medir bundle antes de dividir; não alegar ganho sem medição |
| DS-01 | PENDENTE / P2 | Dark mode ainda não homologado em todas as superfícies | Definir escopo e verificar contraste/personalização |

## Extração Admin — riscos prospectivos e gates

Severidade é prioridade proposta para o planejamento. Não existe aceite de publicação apenas pela documentação. A política detalhada e as evidências atuais estão em [ADMIN-ARCHITECTURE.md](ADMIN-ARCHITECTURE.md).

| ID | Prioridade / risco | Mitigação e evidência exigida antes do corte |
|---|---|---|
| AD-01 | P1 — Confusão de sessão e perda de MFA ao extrair o handler compartilhado | Fluxo ADMIN próprio, cookies host-only e testes negativos de MFA/refresh/revogação; não usar login comum como fallback |
| AD-02 | P1 — Origem administrativa aceita por confiança Web, wildcard profissional ou CORS ampliado | Origin exata por BFF, CSRF e ingress/headers confiáveis; testar subdomínios same-site hostis; CORS não é autorização e BFF não requer cookies cross-origin |
| AD-03 | P1 — Novo frontend tratado como autoridade de privilégio ou bypass de RLS | API mantém papel, sessão/MFA e políticas; testar acesso direto indevido e ausência de acesso clínico adicional; nenhum BFF acessa banco |
| AD-04 | P1 — Dados privados em cache, build, logs ou revelação indevida de feedback | Preservar no-store e fluxo auditado; validar bundle/CDN/telemetria sem credenciais, mídia clínica ou texto revelado |
| AD-05 | P2 — Links antigos, recuperação, conta ADMIN e redirects quebrados ou usados para transportar tokens | Matriz de rotas/origens e aliases; preservar fluxos antigos até validação/expiração; retorno permitido explícito; novo login sem transferência de sessão |
| AD-06 | P2 — Logout global e sessões concorrentes com efeitos diferentes do esperado | Documentar semântica autoritativa atual, testar sessões Web/Admin/Mobile e expiração; nenhum SSO implícito |
| AD-07 | P2 — App descoberta pelo pnpm mas omitida dos gates/builds/deploy | Scripts agregados e CI explícitos, configuração/artefato próprios e rollback validado; revisar DNS/TLS/ingress e dependências compartilhadas |
| AD-08 | P2 — CSS/layout/BFF ainda importados da Web ou assets com URLs antigas removidos | Fronteiras por aplicação, módulos locais e fontes canônicas; compatibilidade de URLs/email/cache antes de retirar cópias |
| AD-09 | P2 — Conflitos com modernização Web e submissões duplicadas na coexistência | Branch/etapa específicas, dono por rota e corte reversível; coordenar Workspace/Shell/auth/estilos; não executar ambos os handlers para a mesma ação |

Compartilhar API/PostgreSQL mantém acoplamento de disponibilidade, carga e evolução de contratos. Publicação independente exige mudanças compatíveis, observabilidade por aplicação e validação de indisponibilidade; não implica isolamento físico dos dados nem autoriza novos privilégios.

## Regras para encerrar um risco

Registrar patch, branch/commit, testes, limites e aceite do responsável. Presença de código ou teste por string não equivale a validação operacional. Falha de cleanup, interrupção e infraestrutura indisponível precisam aparecer no resultado. Nunca marcar como corrigido algo existente somente em outro worktree ou ainda dependente de integração.

## Atualização de evidência — 14/11/2026

- AR-01/AR-02 mitigados estruturalmente: hooks de sessão/fuso e drawer, WorkspaceRoutes, configuração de navegação e layouts compartilhados extraídos; regras de API/autorização não foram alteradas.
- AR-03 mitigado parcialmente: grande redução medida das folhas globais; exceções transversais permanecem explícitas e não devem receber regras novas de páginas.
- DS-01: semântica global implementada e cenários sintéticos claro/escuro/personalização em validação; homologação visual humana não é substituída por testes.
- AS-01: hashes e consumidores gerenciados em manifesto; URLs públicas, CID, variantes divergentes e Android preservados. Os dois SVGs institucionais têm hash de inventário dos bytes e hash LF separado para portabilidade Git; isso não prova duplicação binária por normalização.
- OP-01 confirmado ainda na base desta branch: smoke-live.mjs contém ALTER ROLE. Nenhum smoke foi executado ou corrigido nesta modernização; não presumir integração da correção P1 de outro worktree.
- Typecheck Web e Mobile foram executados neste ambiente com dependências presentes. Resultados históricos de módulos ausentes não são o estado atual; não houve instalação de dependências nesta execução.
- Alterações estáveis do usuário foram explicitamente autorizadas para evolução. AGENTS.md, lockfile e dependências preexistentes devem ser preservados na revisão; não restaurar versões antigas sobre eles.
- Build Turbopack inicial ficou sem progresso no sandbox. Na estabilização, o build padrão Turbopack passou em execução isolada com valores dotenv desativados, sem credenciais herdadas e HTTP/fetch de saída bloqueados; 192 testes de navegador passaram sobre esse build. A limitação de validação do compilador está encerrada, sem declaração de deploy ou performance.

PR-01/PR-02, AX-01, contexto Docker e geradores de migrations não foram corrigidos nem homologados por esta reorganização. Permanecem nos responsáveis e trilhas já registrados.

## Encerramento da estabilização — 14/11/2026

Reestruturação e correções P2 aprovadas pelo responsável para esta etapa. Web: 261 testes; tokens: 68; ferramenta de assets: 11; navegador isolado: 192, sem falhas, skips ou retries. Typechecks Web/Mobile/tokens, lint Web e integridade de 45 fontes/27 derivados aprovados. Limites, proveniência e plano Git em [STABILIZATION.md](STABILIZATION.md).

Uma primeira execução unitária concorrente com build pesado atingiu o timeout de 30 segundos no carregamento da configuração ESLint. A suíte completa, serializada sem build concorrente, passou mantendo timeout e asserções. Há sensibilidade a recursos no cold start; não confundir a repetição bem-sucedida com correção desse risco de infraestrutura.

P2 de contraste destrutivo e de aliases físicos de assets mitigados com regressões automatizadas; aprovação não encerra os P1 operacionais acima. Nenhum commit, merge, push ou teste contra API/PostgreSQL reais nesta etapa.



## Integracao da Onda 4 - 14/11/2026

- BR-01: compatibilidade estrutural validada por testes automatizados.
- DS-01: regressao de aparencia e contraste aprovada; homologacao visual pendente.
- OP-01 e OP-02: permanecem abertos.
- OP-03 e OP-04: sem novas evidencias de encerramento.
- Migrations 0073, 0074 e 0075 aguardam validacao em PostgreSQL isolado.
- Testes com mocks nao comprovam isolamento RLS ou autorizacao real.
- Nenhum aceite de producao concedido neste checkpoint.

## Estabilizacao do Beta - 16/11/2026 (branch `fix/beta-stabilization`, base `be125b2`)

- Base: CI do PR #12 em `be125b2` verde em todos os gates (lint, TS, unit, integracao, mobile, build, Playwright, OpenAPI, audit, Gitleaks). `46d01bc` e `be125b2` confirmados.
- OP-01/OP-02 (P1): CORRIGIDO NO CODIGO. Smoke e helpers de integracao exigem `ACOLIRA_DISPOSABLE_POSTGRES=1` e cluster apenas com bancos `acolira_test*`/`acolira_restore_*` e roles `acolira_migrator`/`acolira_app` antes de qualquer DDL/ALTER ROLE. Testes negativos com cliente simulado provam recusa sem SQL de escrita. Limpeza do smoke resiliente e com SIGINT/SIGTERM. Pendente: execucao do CI nesta branch.
- PR-01 (P2): CORRIGIDO. Rascunhos limpos em logout e troca de conta.
- PR-02 (P2): CORRIGIDO. Audio tardio revogado apos desmontagem, troca de paciente ou paginacao.
- OP-03 (P1): politica ampliada (chaves SSH, SQLite). Validacao com canarios PENDENTE: Docker indisponivel no ambiente desta execucao.
- Geradores 0015/0034: recusam sobrescrita divergente; reproduzem os arquivos atuais byte a byte (verificado em copia isolada).
- `tools/beta-readiness-local.mjs` restaurado espelhando o CI. `.env.example` e `docs/` seguem fora do versionamento por decisao anterior (`46e35ee`); decisao da responsavel.
- Residual P2: URL assinada de audio (`audio-url`) vale 60 s mesmo apos revogacao do vinculo; e-mails sem teste explicito de ausencia de conteudo clinico; privacidade do bucket R2 depende de auditoria manual.
- Nao executado aqui: integracao/E2E local (sem PostgreSQL descartavel), staging, backup/restauracao real, e-mail real, dispositivos.

## Revalidação de 17/11/2026 — base `d11d54e`

- CI do HEAD do PR #12: [run 43940948422](https://github.com/taisgb/acolira/actions/runs/43940948422), todos os gates aprovados. Main remota `6a3d0b3`: [run 43425375577](https://github.com/taisgb/acolira/actions/runs/43425375577), aprovado. Esses resultados não validam alterações posteriores da branch `codex/beta-readiness-20261117`.
- OP-01/02, P1: a proteção anterior confirmava declaração e catálogos, mas não o ciclo de vida físico do cluster. Agora exige container PostgreSQL 17 identificado, label de descarte, tmpfs sem volumes/binds persistentes, porta loopback correspondente e igualdade do `system_identifier` obtido por Docker e pela conexão. Banco com nomes de teste sozinho continua insuficiente. Novos testes reais de recusa aprovados na integração; CI do novo SHA ainda obrigatório.
- OP-01/02, P1: pools parcialmente inicializados são encerrados em falhas; rollback exportado exige pool criado pelo helper verificado; teardown revalida o cluster. Interrupção do smoke espera o setup em curso antes de limpar; erros de limpeza produzem saída de falha. Runner local possui cluster próprio e remoção em `finally`; testes de interrupção POSIX ficam para CI Linux. Instabilidade do daemon exigiu limpeza posterior do ID próprio, concluída.
- PR-01 elevado a P1 para esta entrega: sequência sintética confirmou que `clear()` seguido de conclusão assíncrona podia repovoar o mapa com rascunho da conta anterior. Escopos de geração agora recusam gravações/leitura/exclusão pelo contexto invalidado. Não foi demonstrada exposição visual entre contas. Regressão comportamental cobre resposta tardia e proteção do rascunho da conta seguinte.
- PR-02, P2: correção anterior de áudio tardio preservada; sem nova exposição demonstrada nesta revisão. Homologação com navegação lenta, dispositivos e bucket real permanece no gate #13.
- OP-03, P1: canários sintéticos adicionados ao CI e ao readiness. Política cobre também diretórios de credenciais e dumps SQL avulsos, com exceções explícitas para migrations e bootstrap. `.npmrc` raiz só é permitido com as duas configurações públicas atuais, verificadas pelo teste. Após indisponibilidade inicial, Docker respondeu: 26 canários excluídos e 4 arquivos necessários preservados na imagem scratch exportada. Imagens de release e configuração implantada ainda dependem de aceite próprio.
- OP-04: proteção contra sobrescrita divergente já integrada em `48dbb44`, preservada; migrations históricas não alteradas. 0073/0074/0075 presentes, com regressões reais de rollback/reaplicação no CI da base.
- P2/P3 existentes continuam no backlog #14: URLs de áudio já emitidas (60 s), verificação de privacidade no provedor, conteúdo de notificações/e-mails e acessibilidade/dispositivos, fonte canônica de OpenAPI e comandos históricos ausentes. Nenhuma extração Admin, modernização Mobile, alteração comercial ou nova funcionalidade foi iniciada.
- Roteiro essencial de configuração/homologação recuperado em [BETA-READINESS.md](BETA-READINESS.md). Não recria `.env.example` nem documentação privada. Staging, HTTPS, KMS, e-mail real, monitoramento e restauração operacional continuam sem aceite externo.
- Validação local final: 18 guardas Node + 25 unitários direcionados + 5 Playwright aprovados; TypeScript/lint/build API/Web, OpenAPI sem diff e contratos mobile aprovados. Integração real: 545 passaram, queda do daemon interrompeu 65; esses 65 passaram em novo cluster. Todos os containers próprios foram removidos, incluindo a limpeza manual por ID após recuperação do daemon. Não houve uma única execução integral verde local; CI no novo SHA continua obrigatório.
- P2 / VT-01 registrado na issue #14: timeout de encerramento Vite no Windows após unitários aprovados/exit 0. Não corrigido por não impedir os gates e por não reproduzir falha no CI da base. Dois testes reais POSIX de interrupção/falha do runner ficam no CI Linux; execução local Windows não os comprova.

## Consolidacao - 18/11/2026 (branch `fix/beta-consolidation`, base `codex/beta-readiness-20261117` @ `3b3a531`)

- Base: as tres correcoes do Codex (PR-01 por geracao em `5cd8712`, guarda de container PostgreSQL e canarios Docker em `e67f926`, docs em `3b3a531`). A branch `fix/beta-gate-verification` foi absorvida; seus commits de `.dockerignore` e de documentacao ficam substituidos por este.
- H-01 (P1): incluido (`60e7c30`, cherry-pick de `df42f96`). Nao estava na branch do Codex.
- OP-03: acrescentados `**/*.pgdump` e `**/secrets`, com canarios no `docker-context-canary.mjs`.
- Verificado aqui: Web tsc/lint/290 unit (inclui `pending-drafts` e regressao H-01); API tsc/470 unit; `tools/disposable-postgres.test.mjs` 18/18.
- Recusa esperada, sem Docker: a integracao recusa um PostgreSQL 17 local sem container identificado ("Dedicated ACOLIRA_POSTGRES_CONTAINER ID required"), antes de qualquer `ALTER ROLE`; os 2 testes de ciclo de vida e o canario Docker exigem Docker. Integracao, ciclo de vida, canarios, backup/restauracao e E2E dependem do CI.
- Ponto de atencao para o CI: a guarda exige `Config.Image === 'postgres:17'` e apenas montagens tmpfs no servico; confirmar no primeiro run.
