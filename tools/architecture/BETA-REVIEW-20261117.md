# Revisão do Beta — 17/11/2026

## Revisões e diagnóstico

- Branch de trabalho: `codex/beta-readiness-20261117`, criada de `origin/feat/web-modernization`/PR #12 em `d11d54ea921337a8c53409d795aafa93a5d5a21c`.
- Main remota: `6a3d0b332a63df4c5bca0066f25feac77dd9ccd6`. Workspace original: main local `edb2336`, quatro alterações preexistentes preservadas (`.gitignore`, `apps/mobile/.gitignore`, `apps/web/AGENTS.md`, `Shell.tsx`).
- Consultados: main, modernização, PR #12, issues #13/#14, AGENTS, registro de riscos, estabilização, migrations e Actions. `46d01bc` e `be125b2` são ancestrais da base atual. PR #15 já incorporou guardas de banco, limpeza inicial de rascunhos/áudio, proteção dos geradores e readiness; nenhum desses commits foi reaplicado.
- CI da base: [43940948422](https://github.com/taisgb/acolira/actions/runs/43940948422), job `verify`/133557972342, todos os passos aprovados. Main: [43425375577](https://github.com/taisgb/acolira/actions/runs/43425375577), aprovado. Esses resultados não aprovam os novos commits locais.

## Problemas e correções

| Prioridade | Diagnóstico confirmado | Resultado desta revisão |
|---|---|---|
| P0 | Nenhuma exposição ou falha crítica comprovada na auditoria direcionada | Não equivale a auditoria completa de infraestrutura ou ausência absoluta de vulnerabilidades. |
| P1 / OP-01/02 | Flag e nomes de objetos não comprovavam descarte físico; operações de role continuavam globais | Guarda compartilhada exige container identificado PostgreSQL 17, label, armazenamento tmpfs sem persistência, porta local e identidade de cluster coincidente. Falha fechada; verificações anteriores preservadas. CI usa o próprio ID de serviço. |
| P1 / OP-01/02 | Falha de setup podia deixar pools abertos; sinal podia limpar antes da criação do banco terminar; erro de limpeza podia terminar com sucesso | Pools encerrados em setup falho; rollback exige pool verificado; teardown revalida cluster. Smoke espera setup e sinaliza falha de cleanup. Runner local cria/remove seu próprio cluster. |
| P1 / PR-01 | `clear()` seguido de conclusão tardia podia reinserir rascunho clínico em memória após logout | Reprodução sintética anterior retornou uma entrada residual. Escopo por geração agora recusa operações do contexto invalidado, incluindo exclusão de rascunho da conta seguinte. Sem exposição visual entre contas demonstrada. |
| P1 / OP-03 | Canários e imagens ainda sem aceite; política não cobria dumps SQL avulsos/diretórios convencionais de credenciais | Política ampliada; teste exporta somente contexto sintético e passa a ser gate obrigatório. 26 canários excluídos e quatro arquivos necessários preservados na execução real; imagens de release continuam sem aceite. |
| P1 / operacional | README referenciava `.env.example` ausente e faltava roteiro operacional essencial versionado | README corrigido e [BETA-READINESS.md](BETA-READINESS.md) adicionado com fontes de configuração, testes seguros, restauração, monitoramento e resposta a incidentes. |
| P2 / PR-02 e privacidade | Guardas de áudio tardio já integradas; URLs já emitidas têm validade residual de 60 s; privacidade de storage e dispositivos exige verificação externa | Código anterior preservado. Backlog #14 e registro de riscos mantêm essas limitações. Nenhuma nova exposição demonstrada. |
| P2/P3 / manutenção | Histórico de OpenAPI/documentação, acessibilidade e otimizações continuam no backlog existente | Sem refatoração, dependências, identidade visual, mudanças comerciais ou nova funcionalidade. |

## Evidências de segurança e contratos

Na base aprovada pelo CI, `auth` cobre revogação/reuso de refresh, sessão expirada, IDOR e bloqueio; `admin` cobre MFA, projeções operacionais e negação de conteúdo clínico; `care` cobre RLS, vínculo ativo, consentimento específico e acesso cruzado; `billing` cobre limites e acesso ao áudio; `beta-journey` cobre a jornada sintética do Beta. Logs da API têm serializers permitidos/redaction e teste de conteúdo sensível em `config-logger`. Não foram alteradas essas regras nem a regra de notas compartilhadas da próxima sessão.

Migrations 0073/0074/0075 estão presentes e possuem regressões de rollback/reaplicação nos testes de recuperação, impedimentos e concessões. `database` valida histórico/checksums e RLS; `push-backup-restore` restaura e compara tabelas. O CI da base executou a integração com PostgreSQL 17. Nenhum SQL histórico foi alterado nesta revisão. Proteção dos geradores em `48dbb44` permanece intacta; não foram executados sobre arquivos históricos.

## Validação do patch local

Nenhum resultado verde da base é atribuído automaticamente ao patch. Evidências locais:

- Guarda de container: 18 testes Node aprovados, com recusa de volumes/binds, container incorreto, portas públicas (inclusive publicação adicional), cluster diferente, opções de conexão e Docker indisponível; somente SQL de leitura é permitido na validação. Inclui o metadata real de `--tmpfs` em `HostConfig.Tmpfs`.
- Unitários direcionados: API 14/14; Web 11/11. Exit 0; ambos emitiram aviso de timeout no encerramento do Vite após as asserções passarem (risco residual P2 local). Não houve alteração de timeout, retries ou asserções.
- TypeScript e ESLint API/Web: aprovados após corrigir uma conversão de tipo no novo teste.
- Builds API e Web/Turbopack: aprovados. OpenAPI gerado e comparado sem diff. Contratos mobile: 68, zero ausentes; ferramentas: 40/342 etapas, zero não suportadas. Testes/typecheck mobile e demais unitários/audit/Gitleaks têm evidência no CI da base; não foram repetidos localmente, pois suas fontes e dependências não mudaram.
- Playwright direcionado: 5/5 em `audit-regressions.spec.ts`, Chromium e servidor Next novo no loopback com upstream bloqueado; edição durante gravação lenta, falha de save, fluxo condicional, feedback e CSP. Não houve retries.
- PostgreSQL 17 real: 545 testes passaram na execução completa; o daemon desapareceu e interrompeu cinco arquivos (65 testes não executados). Após recuperação, somente esses cinco arquivos foram repetidos em novo container: 65/65 passaram. Total: todos os 610 cenários exercitados com sucesso, sem afirmar uma única execução integral verde. Inclui migrations 0073–0075, RLS, autorização, MFA, jornadas Beta, backup/restauração e os dois novos testes reais de recusa de cluster com objetos estrangeiros.
- Reprodução dirigida de rascunho tardio: falha antes; aprovada após a correção, com dados sintéticos.
- Sintaxe dos scripts e `git diff --check`: aprovados.
- Docker real: indisponível inicialmente; após iniciar Desktop, erro 500 e timeout de 120 s no primeiro build de canários. Posteriormente operacional: 26 canários excluídos, quatro arquivos necessários preservados na imagem scratch exportada. Temporários sintéticos removidos pelo `finally`. Isso valida a política com os canários, sem aprovar imagens de release/configuração implantada.
- Limpeza: primeiro container recusado (`84eca5…`) removido pelo runner e ausência confirmada; segundo (`6d2b2f…`) exigiu remoção exata após recuperação do daemon, concluída; repetição (`fd91ed…`) removida pelo `finally`. Nenhuma limpeza global foi usada. Dois testes POSIX reais de falha/interrupção foram adicionados ao CI Linux; não executados no Windows. Interrupção do smoke e homologação browser→API real continuam pendentes. Nenhum teste foi executado contra cluster compartilhado.

## Arquivos e rastreabilidade

Commits locais, sem push:

- `5cd8712` — recusar rascunhos tardios após limpeza de conta.
- `e67f926` — verificar PostgreSQL descartável, limpeza, testes negativos e contexto Docker.
- O commit de documentação que contém este relatório registra o fechamento e os limites da etapa.

Arquivos modificados/adicionados:

- Frontend: `apps/web/src/features/patient/tools/pendingDrafts.ts`, `apps/web/src/features/patient/tools/screens/ToolSessionView.tsx`, `apps/web/test/unit/pending-drafts.test.ts`.
- Integração API: `apps/api/test/integration/helpers/database.ts`, `apps/api/test/integration/database.test.ts`, `apps/api/test/integration/disposable-cluster.test.ts`.
- Unitários API: `apps/api/test/unit/integration-database-guard.test.ts`, `apps/api/test/unit/integration-database-cleanup.test.ts`.
- Smoke/guarda Web: `apps/web/scripts/disposable-postgres.mjs`, `apps/web/scripts/smoke-live.mjs`, `apps/web/test/unit/disposable-postgres.test.mjs`.
- Operação/CI: `.dockerignore`, `.github/workflows/ci.yml`, `tools/beta-readiness-local.mjs`, `tools/disposable-postgres.mjs`, `tools/disposable-postgres.d.mts`, `tools/disposable-postgres.test.mjs`, `tools/disposable-postgres-lifecycle.test.mjs`, `tools/docker-context-canary.mjs`, `tools/test-isolated-postgres.mjs`.
- Documentação: `README.md`, `tools/architecture/RISK-REGISTER.md`, `tools/architecture/STABILIZATION.md`, `tools/architecture/BETA-READINESS.md`, `tools/architecture/BETA-REVIEW-20261117.md`.

Sem alteração de migrations, OpenAPI, lockfile ou dependências. Issue #14 atualizada com PR-01 elevado a P1 e VT-01 residual; não foram encerrados gates. Sem push, merge ou deploy.

## Pendências e parecer

**Etapa não aprovada para dados reais.** Faltam CI no novo SHA, testes POSIX de interrupção, smoke browser→API real e aceite das imagens de release. Staging dedicado, HTTPS/segredos/KMS, bucket privado, e-mail real, monitoramento, recuperação operacional e dispositivos permanecem no gate #13. O daemon local mostrou instabilidade e a integração precisou de repetição direcionada; testes sintéticos e um CI anterior não substituem as evidências pendentes.

Próxima ação: revisar os commits locais e autorizar publicação da branch para o CI; em paralelo disponibilizar Docker Linux/staging dedicado para executar o roteiro com dados sintéticos. Backlog não impeditivo permanece na issue #14; nenhuma nova onda de modernização é proposta.
