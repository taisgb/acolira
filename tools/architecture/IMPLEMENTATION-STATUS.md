# Implementação arquitetural Web — resultado e revisão

**Estado atual:** reestruturação e correções P2 aprovadas para estabilização. A execução de encerramento, com suítes completas reexecutadas e build padrão Turbopack aprovado, está em [STABILIZATION.md](STABILIZATION.md). Os checkpoints e snapshots Git abaixo são históricos; suas contagens não substituem o inventário final vinculado nesse relatório.

Execução de 14/11/2026 no worktree `D:\Projetos\GB DES\acolira-v0.28\.local\web-modernization`, branch `feat/web-modernization`, HEAD `0760185`. Sem commit, merge ou push. Atualização: os dois achados P2 da homologação foram corrigidos; veja a seção final de correções, que distingue os testes reexecutados dos checkpoints anteriores. A API, banco, migrations e código Mobile não foram modificados. Não foram executados smoke PostgreSQL, migrations, Docker, geradores de migrations ou instalação de dependências.

## Resumo e limites

A Web mantém Feature-Based + Screens em todas as áreas existentes. A implementação reorganizou composição, hooks, navegação e layout; colocou estilos junto aos proprietários; consolidou aparência e diálogos; estabeleceu fontes/derivados verificáveis de assets; retirou fachadas e folhas substituídas sem consumidores. Preservou sidebar, rotas, endpoints, permissões, fluxos clínicos e trabalho estável do usuário.

**Exceção explícita:** há CSS global de compatibilidade ainda preservado, listado em [GLOBAL-STYLE-EXCEPTIONS.md](GLOBAL-STYLE-EXCEPTIONS.md). A migração não é apresentada como eliminação de toda regra específica global. A nova composição de produto da Home profissional não foi redesenhada nem usada para alterar monitoramento. Admin independente e modernização Mobile continuam fases próprias.

## Antes e depois

| Critério equivalente | Antes | Implementado |
|---|---:|---:|
| Arquivos físicos em src | 205 | 241 |
| TSX | 106 | 97 |
| CSS Modules | 11 | 70 |
| CSS globais (inclui app/globals e gerado) | 44 | 24 |
| Linhas de CSS global | 14460 | 2440 |
| Fachadas TSX em src/components | 14 | 0 |
| Screens TSX | 30 | 31 |

Contagem recursiva somente dos arquivos físicos de `apps/web/src`, sem dependências/caches; linhas por quebra de linha. Baseline capturado antes das alterações desta execução, incluindo os arquivos estáveis locais do usuário. CSS global caiu de 14.460 para 2.440 linhas (83,1%); não confundir esse volume com tamanho de bundle transferido. Não foi medido ganho de performance de rede.

Antes: dispatcher Workspace com sessão/fuso/rotas, Shell com configuração/foco/layout, folhas globais sucessivas e 14 fachadas TSX. Depois: integração Next preservada, responsabilidades separadas e módulos colocados. A [árvore completa real](WEB-TREE.md) acompanha esta entrega; não representa diretórios vazios ou aplicações futuras já criadas.

## Checkpoints internos

| Onda | Classificação final | Evidência / limite |
|---|---|---|
| A — Fundação | Implementada | Aliases prévios preservados; testes AST, CSS e fronteiras ampliados |
| B — Layouts/navegação/aparência | Implementada | Composição, frame, topbar, drawer, preferências e sidebar preservada |
| C — Design System | Implementada no escopo existente | Primitivas canônicas, módulos e diálogos consolidados; sem biblioteca nova |
| D — Profissional | Implementada estruturalmente | Features/screens mantidas, estilos colocados e contratos preservados |
| E — Paciente | Implementada estruturalmente | Fluxos, screens e módulos; notas, metas, ferramentas e mídia preservadas |
| F — Áreas comuns | Implementada | Auth, conta, convites, feedback e estados; diálogos testados |
| G — Assets/compartilhamento | Implementada com compatibilidade | Fontes/derivados gerenciados, pacote de tokens aditivo, sem mover consumidores nativos/API |
| H — Consolidação | Implementada com exceções explícitas | Fachadas/folhas substituídas retiradas; CSS transversal residual preservado |
| Extração Admin / modernização Mobile | Fora do escopo | Etapas e branches próprias, sem código criado/refatorado aqui |
| P1 operacional / integração real | Não executada nesta tarefa | Smoke/DB/Docker/geradores não acionados |

## Features e telas

Features-raiz existentes: `account`, `admin`, `auth`, `emotions`, `feedback`, `goals`, `invitations`, `patient`, `professional`, `professional-space`, `therapeutic-tools`. Profissional e paciente mantêm seus subdomínios; Admin continua temporariamente na Web. As 31 screens estão nas respectivas features. O único novo wrapper de tela é SessionNotesPage, que tira do dispatcher a composição já existente de título e notas, sem mudar compartilhamento/áudio.

Telas e componentes de auth, conta, espaço profissional, pacientes, perfil, relatórios, registros, metas, ferramentas, convites, assinatura, feedback e administração receberam estilos próprios colocados quando existiam seletores isoláveis. As regras de negócio existentes não foram extraídas artificialmente nem reimplementadas para preencher pastas. Os contratos e modelos clínicos permanecem os atuais.

## Componentes, hooks e modelos

| Responsabilidade | Proprietário implementado | Resultado |
|---|---|---|
| Sessão do workspace | features/auth/hooks/useWorkspaceSession.ts | Estado e chamadas existentes extraídos, sem nova autoridade de autenticação |
| Fuso da conta | features/account/hooks/useAccountTimeZone.ts | Sincronização e lifecycle por conta preservados |
| Resolução de screens | app/_components/WorkspaceRoutes.tsx | Mesmos paths, papéis, aliases e fallback |
| Configuração de navegação | app/_components/workspace-navigation.ts | Destinos e estado ativo testáveis |
| Navegação Admin | features/admin/model/navigation.ts | Domínio administrativo identificável para extração futura |
| Frame | shared/layout/WorkspaceFrame | Estrutura, main e footer genéricos |
| Cabeçalho | shared/layout/AppTopbar | Base estável do usuário preservada e colocada |
| Layout de acesso | shared/layout/EntryLayout | Slots compartilhados de autenticação/recuperação sem lógica de sessão |
| Drawer | shared/hooks/useNavigationDrawer.ts | Foco, Tab, Escape, resize, rota e scroll |
| Aparência | shared/hooks/useAppearance.ts + design-tokens/src/appearance.ts | Preferência por conta/host, documento, storage indisponível e semântica independente |
| Diálogos | shared/ui/Dialog | Foco, Escape, backdrop, scroll e retorno comuns; confirmações, entrada, feedback e revelação usam a primitiva |
| Seletor de aparência | shared/ui/AppearanceToggle | Desktop e mobile preservados, evitando controle duplicado visível |
| Classes de compatibilidade | shared/lib/css-modules.ts | Binding de módulos sem quebrar seletores transversais |

Button, Card, Header, Empty, ErrorState, Loading, Message, Pager, Status, SensitiveForm, navegação e mídia existentes continuam canônicos em shared. Não foram criados componentes artificiais para todos os itens possíveis de um Design System. Facetas de domínio, como metas/ferramentas/pacientes, continuam em suas features.

O diálogo de conclusão de ferramenta preserva seu lifecycle e compõe o backdrop canônico. O diálogo editorial das emoções preserva seu contrato próprio. A consolidação não tornou primitivas dependentes de dados clínicos.

## Estilos, aparência e sidebar

Há 70 CSS Modules físicos. O manifesto [web-style-migration.json](web-style-migration.json) registra 63 proprietários migrados e origens históricas; outras folhas colocadas já existiam. Os três nomes legados de módulos de metas foram normalizados, sem dupla fonte canônica. Vinte folhas globais vazias/substituídas foram removidas; fontes ativas ficaram nos módulos, animações e keyframes das faces foram colocados juntos.

As declarações migradas têm âncora local; withStyles mantém marcadores de compatibilidade para slots, estados, personalização e testes. CSS global restante inclui reset/tokens/temas/fundamentos e exceções transversais. Novas páginas não devem ampliar essas exceções. Nenhuma grande folha global foi apenas renomeada para um módulo único.

Aparência clara/escura usa design-tokens; a preferência pertence à conta/host e chega à raiz do documento. Superfícies, formulários, cards, estados e diálogos herdam o tema. A navegação inferior do paciente acompanha a superfície em dark mode. O Admin mantém seu layout claro atual. HEX de identidade e foreground contrastante permanecem independentes de aparência e das cores oficiais das emoções. Valores legíveis de ação adjacentes não substituem o HEX salvo.

A sidebar curva de 0760185 foi preservada. Não foi buscada outra versão em worktrees/branches. Compacto, expansão, armazenamento por conta, menus, navegação de paciente/profissional/Admin, drawer, foco, reduced motion e forced colors foram verificados por navegador. Cabeçalho, aparência e ícones animados já pertenciam à base estável do usuário.

## Assets, duplicações e compartilhamento

[assets/manifest.json](../../assets/manifest.json): 45 fontes gerenciadas, dimensões/bytes/hash e 27 derivados equivalentes. Seis ilustrações comuns agora têm fonte em assets/therapeutic-tools. Marca institucional continua em assets/brand. Os consumidores Web/Mobile/API mantiveram caminhos, URLs públicas, require, allowlist CID e conteúdo. Planejamento/relaxamento divergentes, Android, onboarding, previews e possíveis residuais foram preservados conforme categoria.

`node tools/assets/sync-assets.mjs --check` é somente leitura; `--write` é explícito e não foi usado em assets reais. O verificador valida todas as fontes/destinos antes de escrever, rejeita traversal, symlinks externos, destinos duplicados e fonte alterada sem revisão. SVG institucional registra hash de checkout e hash LF separado, evitando falso drift CRLF/LF sem chamar isso de duplicação binária. Sete testes usam apenas fixtures temporárias, incluindo junction externa ao root sintético.

Não há pacote novo. Design-tokens recebeu semântica aditiva de aparência; contratos, renderizadores e geometria oficial das emoções não foram alterados. Cópias de datas/fusos ainda protegidas por equivalência aguardam formalização compatível de exports; não foi introduzida importação direta entre implementações das aplicações.

Foram retiradas 17 fachadas internas (14 TSX e três CSS), registradas em [removed-web-adapters.json](removed-web-adapters.json). Testes de emoções/metas passaram a importar os proprietários canônicos, mantendo suas asserções. Não há adaptador restante em src/components. Compatibilidade restante consiste em classes/seletores e no dispatcher conservado, não em duas implementações de UI.

## Proveniência e proteção do trabalho do usuário

A autorização explícita foi: “São alterações estáveis; pode evoluí-las preservando o conteúdo.” O snapshot local anterior contém os 17 arquivos modificados/não rastreados e seus hashes, sem segredos. AppTopbar/AppearanceToggle foram movidos para shared preservando conteúdo e evoluindo apenas o necessário. AGENTS.md, lockfile e modelo profissional original mantêm exatamente o hash da base do usuário. O diff Git inclui alterações anteriores deles; elas não devem ser atribuídas a esta execução nem descartadas.

Comparação estrutural em leitura de 52 TSX modificados de features: 47 com mudanças apenas de apresentação/imports após normalização; três com renomeação de import de módulos de metas e dois com extração de lifecycle de diálogo revisada. Esta verificação complementa os testes; não substitui revisão humana de semântica.

## Validação executada

| Verificação segura | Resultado |
|---|---|
| Baseline TypeScript Web | Passou antes das alterações |
| Baseline unitário | 211 passaram; 30 falharam na expectativa antiga de seis variáveis; nove não executados após timeout ESLint |
| Typecheck Web | Passou; sem any, ts-ignore ou exclusão genérica |
| ESLint Web | Passou com zero warnings |
| Unitários Web / arquitetura / boundaries / CSS | 261 testes passaram, 34 arquivos |
| Tokens compartilhados | 65 testes passaram, seis arquivos; typecheck do pacote passou |
| Typecheck Mobile | Passou, sem modificar código Mobile |
| Verificação de assets | 45 fontes / 27 derivados passaram |
| Testes da ferramenta de assets | Sete passaram; teste de symlink precisou execução fora do sandbox, somente em fixtures |
| Build de produção | Next/Webpack passou; dotenv sem valores, sem credenciais herdadas, HTTP/fetch bloqueados |
| Navegador completo | 190 passaram com mocks, Chrome, trace off e processo exclusivo de loopback |
| Responsividade/aparência final | 75 testes passaram após os ajustes finais; teste adicional de Tab/Shift+Tab passou |
| git diff --check | Passou após as alterações; verificação documental final registrada abaixo |

O baseline de 30 falhas foi resolvido atualizando o contrato explícito de oito variáveis já presente na base estável, preservando asserções anteriores e adicionando marca/contraste. O timeout de cold start ESLint não reapareceu com dois workers; não foram relaxados timeouts nem removidos testes. Aviso de handles abertos não reapareceu nas execuções finais; não há correção independente declarada.

Na primeira execução completa houve seis falhas de DNS bloqueado para subdomínio local e uma asserção antiga sobre a posição do crédito Acolira. O harness passou a mapear somente *.localhost para loopback; a asserção verifica o crédito acessível no topbar estável. A reexecução completa passou. O novo teste de feedback detectou falta de bloqueio de scroll, corrigida com a primitiva comum e validada posteriormente. Testes não contatam serviços compartilhados.

Conferência visual: capturas sintéticas profissionais clara/escura, paciente mobile escuro e login em .local/architecture-implementation, sem pacientes reais. Acessibilidade verificada por nomes/roles, teclado, foco, drawers, diálogos, tabs, forced colors e movimento reduzido; não foi executada auditoria com leitor de tela ou homologação humana completa.

## Pendências e riscos residuais

- Exceções globais descritas; redução futura exige consumidores transversais e comparação renderizada. Não declarar CSS global eliminado.
- Homologação visual humana e integração com API real permanecem necessárias. Não houve PostgreSQL, teste integrado real, Docker ou validação de deploy.
- Turbopack ficou sem progresso no sandbox; o build comprovado é Webpack. Não houve medição de bundle/performance ou promessa de ganho.
- Smoke-live.mjs ainda contém ALTER ROLE nesta base; correção P1 de isolamento é trilha separada e não foi integrada nem executada aqui. Geradores, contexto Docker e riscos independentes de mídia/dados não foram reabertos como correções desta tarefa.
- API/MFA/RLS/consentimento não são validados integralmente por mocks Web; permanecem autoritativos no backend.
- Aplicação Admin independente não existe ainda. Navegação/feature administrativas estão identificadas; sessão/BFF/cookies/domínio/deploy exigem etapa própria.
- Mobile segue funcional e sem refatoração. Deve adotar a mesma organização por feature em branch própria, usando estilos nativos e tokens/contratos puros, sem imports da Web.
- Revisar os patches por responsabilidade, preservando a base estável do usuário. Não integrar automaticamente o conjunto por ser grande.

O servidor Next exclusivo foi encerrado após validação de seu PID e comando; os navegadores também foram fechados. Nenhum servidor compartilhado foi reutilizado.

## Reversão e próxima ação

Reverter juntos import/componente/módulo do lote afetado e restaurar declarações globais apenas quando necessário, sem duplicar as fontes. Fontes/derivados de assets preservam caminhos antigos; retorno usa os artefatos anteriores, sem rollback de banco. Usar o snapshot de proveniência para distinguir alterações do usuário das desta execução. Não aplicar reset/clean/restauração indiscriminada.

Próxima ação: revisão humana do diff e das capturas, com aceite explícito das exceções documentadas; depois validar integração em infraestrutura dedicada. Commit, merge e push dependem de autorização separada.

## Estado Git da entrega

Saída de git diff --stat, contra o HEAD, inclui modificações preexistentes do usuário. Arquivos novos ainda não rastreados não entram nessa estatística; constam no status e nos manifestos. Não houve staging.

```text
 apps/web/AGENTS.md                                 |   33 +
 apps/web/package.json                              |    4 +-
 apps/web/scripts/tokens-css.ts                     |    3 +-
 apps/web/src/app/_components/Shell.module.css      |  533 ++++++++-
 apps/web/src/app/_components/Shell.tsx             |  300 ++---
 apps/web/src/app/_components/Workspace.tsx         |  166 +--
 apps/web/src/app/globals.css                       |   20 +-
 apps/web/src/components/care-goal-editor.tsx       |    3 -
 apps/web/src/components/common.tsx                 |   20 -
 apps/web/src/components/emotion-explanation.tsx    |    3 -
 apps/web/src/components/emotion-face.tsx           |    2 -
 apps/web/src/components/emotion-glyph.tsx          |    2 -
 .../src/components/goal-daily-checkin.module.css   |    2 -
 apps/web/src/components/goal-daily-checkin.tsx     |    3 -
 apps/web/src/components/goal-evolution.module.css  |    2 -
 apps/web/src/components/goal-evolution.tsx         |    3 -
 apps/web/src/components/library.tsx                |    3 -
 apps/web/src/components/patient.tsx                |    7 -
 .../professional-goals-dashboard.module.css        |    2 -
 .../components/professional-goals-dashboard.tsx    |    3 -
 apps/web/src/components/professional-space.tsx     |    3 -
 apps/web/src/components/professional.tsx           |    3 -
 apps/web/src/components/tools.tsx                  |    9 -
 apps/web/src/components/ui/button.tsx              |    2 -
 apps/web/src/features/account/screens/Account.tsx  |   80 +-
 .../features/admin/components/AdminActionMenu.tsx  |    6 +-
 .../src/features/admin/components/AdminCell.tsx    |    4 +-
 .../src/features/admin/components/AdminPage.tsx    |   24 +-
 .../features/admin/dashboard/screens/AdminHome.tsx |   40 +-
 .../feedback/components/RevealFeedbackDialog.tsx   |   63 +-
 .../admin/feedback/screens/AdminFeedback.tsx       |   28 +-
 .../features/admin/financial/screens/Finance.tsx   |   20 +-
 .../invitations/components/BetaInvitationForm.tsx  |   10 +-
 .../admin/operations/screens/Operations.tsx        |   38 +-
 apps/web/src/features/auth/screens/Auth.tsx        |   91 +-
 apps/web/src/features/auth/screens/LinkAction.tsx  |   26 +-
 .../features/auth/screens/PasswordResetScreen.tsx  |   53 +-
 .../emotions/components/ContextCategories.tsx      |   16 +-
 .../emotions/components/EmotionExplanation.tsx     |   48 +-
 .../features/emotions/components/EmotionFace.tsx   |   22 +-
 .../feedback/components/ProductFeedback.tsx        |   97 +-
 .../features/goals/components/CareGoalEditor.tsx   |   38 +-
 .../features/goals/components/GoalDailyCheckin.tsx |    2 +-
 .../features/goals/components/GoalEvolution.tsx    |    2 +-
 .../goals/components/goal-daily-checkin.module.css |  231 ----
 .../goals/components/goal-evolution.module.css     |   17 -
 apps/web/src/features/goals/screens/CareGoals.tsx  |   68 +-
 .../features/invitations/screens/Invitation.tsx    |   52 +-
 .../components/RecordEditForm.tsx                  |   30 +-
 .../emotional-history/components/Records.tsx       |   50 +-
 .../patient/emotional-history/screens/History.tsx  |    6 +-
 .../emotional-records/components/EmotionForm.tsx   |   76 +-
 .../screens/EmotionalRecordPage.tsx                |   10 +-
 .../patient/goals/screens/PatientGoalsPage.tsx     |  138 +--
 .../features/patient/home/screens/PatientHome.tsx  |   40 +-
 .../relationships/screens/Relationships.tsx        |   12 +-
 .../patient/session-notes/components/Item.tsx      |   24 +-
 .../patient/session-notes/screens/SessionItems.tsx |   54 +-
 .../patient/tools/screens/PatientTools.tsx         |  136 +--
 .../patient/tools/screens/ToolSessionView.tsx      |   68 +-
 .../components/PatientProfessionalIdentity.tsx     |   26 +-
 .../components/ProfessionalSpacePublic.tsx         |   44 +-
 .../professional-space/model/professional-space.ts |    5 +-
 .../screens/ProfessionalSpaceSettings.tsx          |   86 +-
 .../analytics/screens/PatientAnalytics.tsx         |  126 +--
 .../dashboard/screens/ProfessionalDashboard.tsx    |  104 +-
 .../components/ProfessionalGoalsDashboard.tsx      |    2 +-
 .../professional-goals-dashboard.module.css        |  137 ---
 .../invitations/screens/Invitations.tsx            |   66 +-
 .../professional/patients/components/Patients.tsx  |   22 +-
 .../patients/screens/PatientDetail.tsx             |  146 +--
 .../patients/screens/ProfessionalPatientsPage.tsx  |   74 +-
 .../professional/subscription/screens/Billing.tsx  |   60 +-
 .../tools/components/PatientToolChooser.tsx        |   34 +-
 .../tools/components/ToolAssignmentForm.tsx        |   14 +-
 .../professional/tools/screens/Library.tsx         |   54 +-
 .../tools/screens/ProfessionalPatientTools.tsx     |   84 +-
 .../therapeutic-tools/components/ArtifactsList.tsx |   28 +-
 .../therapeutic-tools/components/FieldEditor.tsx   |   22 +-
 .../components/ToolComponents.tsx                  |   28 +-
 apps/web/src/shared/accessibility/SkipLink.tsx     |    4 +-
 apps/web/src/shared/feedback/Resource.tsx          |    8 +-
 apps/web/src/shared/hooks/useConfirmDialog.tsx     |   56 +-
 apps/web/src/shared/hooks/useInputDialog.tsx       |   54 +-
 apps/web/src/shared/ui/Card.tsx                    |    4 +-
 apps/web/src/shared/ui/Empty.tsx                   |   10 +-
 apps/web/src/shared/ui/ErrorState.tsx              |    8 +-
 apps/web/src/shared/ui/Header.tsx                  |   10 +-
 apps/web/src/shared/ui/Loading.tsx                 |   31 +-
 apps/web/src/shared/ui/Message.tsx                 |    4 +-
 apps/web/src/shared/ui/Pager.tsx                   |    4 +-
 apps/web/src/styles/00-foundations.css             |  145 +--
 apps/web/src/styles/01-layout.css                  |  252 +----
 apps/web/src/styles/02-professional-dashboard.css  |  191 ----
 apps/web/src/styles/03-patient-foundations.css     |  152 +--
 apps/web/src/styles/04-account-billing.css         |  183 ----
 apps/web/src/styles/05-layout-responsive.css       |  291 -----
 apps/web/src/styles/06-professional-space.css      |  772 +------------
 apps/web/src/styles/07-admin.css                   |  432 +-------
 apps/web/src/styles/08-auth.css                    |  113 --
 apps/web/src/styles/09-feedback-library.css        |  401 +------
 apps/web/src/styles/10-account-settings.css        |  309 +-----
 apps/web/src/styles/11-patient-flows.css           | 1144 +-------------------
 apps/web/src/styles/12-professional-patients.css   |  435 +-------
 apps/web/src/styles/13-patient-history-tools.css   |  697 +-----------
 apps/web/src/styles/14-auth-invitations.css        |  349 ------
 apps/web/src/styles/15-shared-states.css           |  271 +----
 .../web/src/styles/16-accessibility-responsive.css |  174 +--
 .../src/styles/17-analytics-activity-preview.css   |  194 +---
 .../src/styles/18-patient-professional-brand.css   |  281 +----
 apps/web/src/styles/19-patient-home-featured.css   |  543 ----------
 apps/web/src/styles/20-patient-reports.css         |  117 +-
 .../src/styles/21-professional-patient-profile.css |  288 +----
 .../styles/22-professional-records-timeline.css    |  477 --------
 apps/web/src/styles/23-library-objectives.css      |   27 -
 .../web/src/styles/23-professional-invitations.css |  113 --
 .../src/styles/23-professional-space-refresh.css   |  237 ----
 .../styles/24-professional-patient-activities.css  |  364 -------
 .../styles/24-professional-space-no-preview.css    |   56 -
 .../src/styles/25-auth-general-login-refresh.css   |  278 -----
 apps/web/src/styles/25-patient-tool-chooser.css    |   29 -
 apps/web/src/styles/26-auth-password-flows.css     |   51 -
 .../src/styles/27-auth-registration-refresh.css    |  133 ---
 .../web/src/styles/28-patient-history-redesign.css |  246 -----
 apps/web/src/styles/28-patient-tools-tabs.css      | 1092 -------------------
 apps/web/src/styles/29-care-goal-editor.css        |  168 ---
 apps/web/src/styles/30-care-goals-refinement.css   |  229 ----
 apps/web/src/styles/31-care-goal-checkin.css       |   17 -
 .../src/styles/32-care-goals-quiet-clinical.css    |  116 --
 apps/web/src/styles/33-care-goals-system.css       |  474 --------
 .../web/src/styles/34-patient-goals-navigation.css |   17 -
 .../web/src/styles/35-patient-goals-experience.css |  214 +---
 apps/web/src/styles/36-emotion-explanation.css     |  102 --
 apps/web/src/styles/tokens.generated.css           |   37 +
 .../browser/patient-professional-sidebar.spec.ts   |    3 +-
 apps/web/test/browser/screens.spec.ts              |   43 +-
 apps/web/test/unit/curved-sidebar.test.ts          |    2 +-
 apps/web/test/unit/design-tokens-css.test.ts       |    8 +-
 apps/web/test/unit/emotion-face.test.ts            |    6 +-
 apps/web/test/unit/feature-boundaries.test.ts      |   44 +-
 apps/web/test/unit/goal-visuals.test.ts            |    2 +-
 apps/web/test/unit/theme-aware-buttons.test.ts     |   30 +-
 packages/design-tokens/src/index.ts                |    2 +
 pnpm-lock.yaml                                     |   15 +
 tools/architecture/ADMIN-ARCHITECTURE.md           |    5 +-
 tools/architecture/ARCHITECTURE.md                 |    8 +-
 tools/architecture/ASSET-GOVERNANCE.md             |   29 +
 tools/architecture/DECISIONS.md                    |   12 +-
 tools/architecture/DESIGN-SYSTEM.md                |    6 +-
 tools/architecture/MIGRATION-PLAN.md               |    8 +
 tools/architecture/MOBILE-ARCHITECTURE.md          |    3 +
 tools/architecture/README.md                       |    3 +
 tools/architecture/RISK-REGISTER.md                |   13 +
 tools/architecture/SHARED-RESOURCES.md             |    4 +
 tools/architecture/WEB-ARCHITECTURE.md             |  113 +-
 155 files changed, 2308 insertions(+), 14468 deletions(-)
```

Saída de git status --short:

```text
 M apps/web/AGENTS.md
 M apps/web/package.json
 M apps/web/scripts/tokens-css.ts
 M apps/web/src/app/_components/Shell.module.css
 M apps/web/src/app/_components/Shell.tsx
 M apps/web/src/app/_components/Workspace.tsx
 M apps/web/src/app/globals.css
 D apps/web/src/components/care-goal-editor.tsx
 D apps/web/src/components/common.tsx
 D apps/web/src/components/emotion-explanation.tsx
 D apps/web/src/components/emotion-face.tsx
 D apps/web/src/components/emotion-glyph.tsx
 D apps/web/src/components/goal-daily-checkin.module.css
 D apps/web/src/components/goal-daily-checkin.tsx
 D apps/web/src/components/goal-evolution.module.css
 D apps/web/src/components/goal-evolution.tsx
 D apps/web/src/components/library.tsx
 D apps/web/src/components/patient.tsx
 D apps/web/src/components/professional-goals-dashboard.module.css
 D apps/web/src/components/professional-goals-dashboard.tsx
 D apps/web/src/components/professional-space.tsx
 D apps/web/src/components/professional.tsx
 D apps/web/src/components/tools.tsx
 D apps/web/src/components/ui/button.tsx
 M apps/web/src/features/account/screens/Account.tsx
 M apps/web/src/features/admin/components/AdminActionMenu.tsx
 M apps/web/src/features/admin/components/AdminCell.tsx
 M apps/web/src/features/admin/components/AdminPage.tsx
 M apps/web/src/features/admin/dashboard/screens/AdminHome.tsx
 M apps/web/src/features/admin/feedback/components/RevealFeedbackDialog.tsx
 M apps/web/src/features/admin/feedback/screens/AdminFeedback.tsx
 M apps/web/src/features/admin/financial/screens/Finance.tsx
 M apps/web/src/features/admin/invitations/components/BetaInvitationForm.tsx
 M apps/web/src/features/admin/operations/screens/Operations.tsx
 M apps/web/src/features/auth/screens/Auth.tsx
 M apps/web/src/features/auth/screens/LinkAction.tsx
 M apps/web/src/features/auth/screens/PasswordResetScreen.tsx
 M apps/web/src/features/emotions/components/ContextCategories.tsx
 M apps/web/src/features/emotions/components/EmotionExplanation.tsx
 M apps/web/src/features/emotions/components/EmotionFace.tsx
 M apps/web/src/features/feedback/components/ProductFeedback.tsx
 M apps/web/src/features/goals/components/CareGoalEditor.tsx
 M apps/web/src/features/goals/components/GoalDailyCheckin.tsx
 M apps/web/src/features/goals/components/GoalEvolution.tsx
 D apps/web/src/features/goals/components/goal-daily-checkin.module.css
 D apps/web/src/features/goals/components/goal-evolution.module.css
 M apps/web/src/features/goals/screens/CareGoals.tsx
 M apps/web/src/features/invitations/screens/Invitation.tsx
 M apps/web/src/features/patient/emotional-history/components/RecordEditForm.tsx
 M apps/web/src/features/patient/emotional-history/components/Records.tsx
 M apps/web/src/features/patient/emotional-history/screens/History.tsx
 M apps/web/src/features/patient/emotional-records/components/EmotionForm.tsx
 M apps/web/src/features/patient/emotional-records/screens/EmotionalRecordPage.tsx
 M apps/web/src/features/patient/goals/screens/PatientGoalsPage.tsx
 M apps/web/src/features/patient/home/screens/PatientHome.tsx
 M apps/web/src/features/patient/relationships/screens/Relationships.tsx
 M apps/web/src/features/patient/session-notes/components/Item.tsx
 M apps/web/src/features/patient/session-notes/screens/SessionItems.tsx
 M apps/web/src/features/patient/tools/screens/PatientTools.tsx
 M apps/web/src/features/patient/tools/screens/ToolSessionView.tsx
 M apps/web/src/features/professional-space/components/PatientProfessionalIdentity.tsx
 M apps/web/src/features/professional-space/components/ProfessionalSpacePublic.tsx
 M apps/web/src/features/professional-space/model/professional-space.ts
 M apps/web/src/features/professional-space/screens/ProfessionalSpaceSettings.tsx
 M apps/web/src/features/professional/analytics/screens/PatientAnalytics.tsx
 M apps/web/src/features/professional/dashboard/screens/ProfessionalDashboard.tsx
 M apps/web/src/features/professional/goals/components/ProfessionalGoalsDashboard.tsx
 D apps/web/src/features/professional/goals/components/professional-goals-dashboard.module.css
 M apps/web/src/features/professional/invitations/screens/Invitations.tsx
 M apps/web/src/features/professional/patients/components/Patients.tsx
 M apps/web/src/features/professional/patients/screens/PatientDetail.tsx
 M apps/web/src/features/professional/patients/screens/ProfessionalPatientsPage.tsx
 M apps/web/src/features/professional/subscription/screens/Billing.tsx
 M apps/web/src/features/professional/tools/components/PatientToolChooser.tsx
 M apps/web/src/features/professional/tools/components/ToolAssignmentForm.tsx
 M apps/web/src/features/professional/tools/screens/Library.tsx
 M apps/web/src/features/professional/tools/screens/ProfessionalPatientTools.tsx
 M apps/web/src/features/therapeutic-tools/components/ArtifactsList.tsx
 M apps/web/src/features/therapeutic-tools/components/FieldEditor.tsx
 M apps/web/src/features/therapeutic-tools/components/ToolComponents.tsx
 M apps/web/src/shared/accessibility/SkipLink.tsx
 M apps/web/src/shared/feedback/Resource.tsx
 M apps/web/src/shared/hooks/useConfirmDialog.tsx
 M apps/web/src/shared/hooks/useInputDialog.tsx
 M apps/web/src/shared/ui/Card.tsx
 M apps/web/src/shared/ui/Empty.tsx
 M apps/web/src/shared/ui/ErrorState.tsx
 M apps/web/src/shared/ui/Header.tsx
 M apps/web/src/shared/ui/Loading.tsx
 M apps/web/src/shared/ui/Message.tsx
 M apps/web/src/shared/ui/Pager.tsx
 M apps/web/src/styles/00-foundations.css
 M apps/web/src/styles/01-layout.css
 M apps/web/src/styles/02-professional-dashboard.css
 M apps/web/src/styles/03-patient-foundations.css
 M apps/web/src/styles/04-account-billing.css
 M apps/web/src/styles/05-layout-responsive.css
 M apps/web/src/styles/06-professional-space.css
 M apps/web/src/styles/07-admin.css
 D apps/web/src/styles/08-auth.css
 M apps/web/src/styles/09-feedback-library.css
 M apps/web/src/styles/10-account-settings.css
 M apps/web/src/styles/11-patient-flows.css
 M apps/web/src/styles/12-professional-patients.css
 M apps/web/src/styles/13-patient-history-tools.css
 M apps/web/src/styles/14-auth-invitations.css
 M apps/web/src/styles/15-shared-states.css
 M apps/web/src/styles/16-accessibility-responsive.css
 M apps/web/src/styles/17-analytics-activity-preview.css
 M apps/web/src/styles/18-patient-professional-brand.css
 M apps/web/src/styles/19-patient-home-featured.css
 M apps/web/src/styles/20-patient-reports.css
 M apps/web/src/styles/21-professional-patient-profile.css
 D apps/web/src/styles/22-professional-records-timeline.css
 D apps/web/src/styles/23-library-objectives.css
 D apps/web/src/styles/23-professional-invitations.css
 D apps/web/src/styles/23-professional-space-refresh.css
 D apps/web/src/styles/24-professional-patient-activities.css
 D apps/web/src/styles/24-professional-space-no-preview.css
 D apps/web/src/styles/25-auth-general-login-refresh.css
 D apps/web/src/styles/25-patient-tool-chooser.css
 D apps/web/src/styles/26-auth-password-flows.css
 D apps/web/src/styles/27-auth-registration-refresh.css
 D apps/web/src/styles/28-patient-history-redesign.css
 D apps/web/src/styles/28-patient-tools-tabs.css
 D apps/web/src/styles/29-care-goal-editor.css
 D apps/web/src/styles/30-care-goals-refinement.css
 D apps/web/src/styles/31-care-goal-checkin.css
 D apps/web/src/styles/32-care-goals-quiet-clinical.css
 D apps/web/src/styles/33-care-goals-system.css
 D apps/web/src/styles/34-patient-goals-navigation.css
 M apps/web/src/styles/35-patient-goals-experience.css
 D apps/web/src/styles/36-emotion-explanation.css
 M apps/web/src/styles/tokens.generated.css
 M apps/web/test/browser/patient-professional-sidebar.spec.ts
 M apps/web/test/browser/screens.spec.ts
 M apps/web/test/unit/curved-sidebar.test.ts
 M apps/web/test/unit/design-tokens-css.test.ts
 M apps/web/test/unit/emotion-face.test.ts
 M apps/web/test/unit/feature-boundaries.test.ts
 M apps/web/test/unit/goal-visuals.test.ts
 M apps/web/test/unit/theme-aware-buttons.test.ts
 M packages/design-tokens/src/index.ts
 M pnpm-lock.yaml
 M tools/architecture/ADMIN-ARCHITECTURE.md
 M tools/architecture/ARCHITECTURE.md
 M tools/architecture/ASSET-GOVERNANCE.md
 M tools/architecture/DECISIONS.md
 M tools/architecture/DESIGN-SYSTEM.md
 M tools/architecture/MIGRATION-PLAN.md
 M tools/architecture/MOBILE-ARCHITECTURE.md
 M tools/architecture/README.md
 M tools/architecture/RISK-REGISTER.md
 M tools/architecture/SHARED-RESOURCES.md
 M tools/architecture/WEB-ARCHITECTURE.md
?? apps/web/src/app/_components/Shell.appearance.module.css
?? apps/web/src/app/_components/WorkspaceRoutes.tsx
?? apps/web/src/app/_components/workspace-navigation.ts
?? apps/web/src/features/account/hooks/
?? apps/web/src/features/account/screens/Account.module.css
?? apps/web/src/features/admin/components/AdminActionMenu.module.css
?? apps/web/src/features/admin/components/AdminCell.module.css
?? apps/web/src/features/admin/components/AdminPage.module.css
?? apps/web/src/features/admin/dashboard/screens/AdminHome.module.css
?? apps/web/src/features/admin/feedback/components/RevealFeedbackDialog.module.css
?? apps/web/src/features/admin/feedback/screens/AdminFeedback.module.css
?? apps/web/src/features/admin/financial/screens/Finance.module.css
?? apps/web/src/features/admin/invitations/components/BetaInvitationForm.module.css
?? apps/web/src/features/admin/model/navigation.ts
?? apps/web/src/features/admin/operations/screens/Operations.module.css
?? apps/web/src/features/auth/hooks/
?? apps/web/src/features/auth/screens/Auth.module.css
?? apps/web/src/features/auth/screens/LinkAction.module.css
?? apps/web/src/features/auth/screens/PasswordResetScreen.module.css
?? apps/web/src/features/emotions/components/ContextCategories.module.css
?? apps/web/src/features/emotions/components/EmotionExplanation.module.css
?? apps/web/src/features/emotions/components/EmotionFace.module.css
?? apps/web/src/features/feedback/components/ProductFeedback.module.css
?? apps/web/src/features/goals/components/CareGoalEditor.module.css
?? apps/web/src/features/goals/components/GoalDailyCheckin.module.css
?? apps/web/src/features/goals/components/GoalEvolution.module.css
?? apps/web/src/features/goals/screens/CareGoals.module.css
?? apps/web/src/features/invitations/screens/Invitation.module.css
?? apps/web/src/features/patient/emotional-history/components/RecordEditForm.module.css
?? apps/web/src/features/patient/emotional-history/components/Records.module.css
?? apps/web/src/features/patient/emotional-history/screens/History.module.css
?? apps/web/src/features/patient/emotional-records/components/EmotionForm.module.css
?? apps/web/src/features/patient/emotional-records/screens/EmotionalRecordPage.module.css
?? apps/web/src/features/patient/goals/screens/PatientGoalsPage.module.css
?? apps/web/src/features/patient/home/screens/PatientHome.module.css
?? apps/web/src/features/patient/relationships/screens/Relationships.module.css
?? apps/web/src/features/patient/session-notes/components/Item.module.css
?? apps/web/src/features/patient/session-notes/screens/SessionItems.module.css
?? apps/web/src/features/patient/session-notes/screens/SessionNotesPage.tsx
?? apps/web/src/features/patient/tools/screens/PatientTools.module.css
?? apps/web/src/features/patient/tools/screens/ToolSessionView.module.css
?? apps/web/src/features/professional-space/components/PatientProfessionalIdentity.module.css
?? apps/web/src/features/professional-space/components/ProfessionalSpacePublic.module.css
?? apps/web/src/features/professional-space/screens/ProfessionalSpaceSettings.module.css
?? apps/web/src/features/professional/analytics/screens/PatientAnalytics.module.css
?? apps/web/src/features/professional/dashboard/screens/ProfessionalDashboard.module.css
?? apps/web/src/features/professional/goals/components/ProfessionalGoalsDashboard.module.css
?? apps/web/src/features/professional/invitations/screens/Invitations.module.css
?? apps/web/src/features/professional/patients/components/Patients.module.css
?? apps/web/src/features/professional/patients/screens/PatientDetail.module.css
?? apps/web/src/features/professional/patients/screens/ProfessionalPatientsPage.module.css
?? apps/web/src/features/professional/subscription/screens/Billing.module.css
?? apps/web/src/features/professional/tools/components/PatientToolChooser.module.css
?? apps/web/src/features/professional/tools/components/ToolAssignmentForm.module.css
?? apps/web/src/features/professional/tools/screens/Library.module.css
?? apps/web/src/features/professional/tools/screens/ProfessionalPatientTools.module.css
?? apps/web/src/features/therapeutic-tools/components/ArtifactsList.module.css
?? apps/web/src/features/therapeutic-tools/components/FieldEditor.module.css
?? apps/web/src/features/therapeutic-tools/components/ToolComponents.module.css
?? apps/web/src/shared/accessibility/SkipLink.module.css
?? apps/web/src/shared/feedback/Resource.module.css
?? apps/web/src/shared/hooks/useAppearance.ts
?? apps/web/src/shared/hooks/useConfirmDialog.module.css
?? apps/web/src/shared/hooks/useNavigationDrawer.ts
?? apps/web/src/shared/layout/AppTopbar/
?? apps/web/src/shared/layout/EntryLayout/
?? apps/web/src/shared/layout/WorkspaceFrame/
?? apps/web/src/shared/lib/css-modules.ts
?? apps/web/src/shared/ui/AppearanceToggle/
?? apps/web/src/shared/ui/Card.module.css
?? apps/web/src/shared/ui/Dialog/
?? apps/web/src/shared/ui/Empty.module.css
?? apps/web/src/shared/ui/ErrorState.module.css
?? apps/web/src/shared/ui/Header.module.css
?? apps/web/src/shared/ui/Loading.module.css
?? apps/web/src/shared/ui/Message.module.css
?? apps/web/src/shared/ui/Pager.module.css
?? apps/web/src/shared/ui/SidebarNavItem/
?? apps/web/test/browser/appearance.spec.ts
?? apps/web/test/browser/fixtures/
?? apps/web/test/unit/appearance-theme.test.ts
?? apps/web/test/unit/css-modules.test.ts
?? apps/web/test/unit/style-compilation.test.ts
?? apps/web/test/unit/workspace-navigation.test.ts
?? assets/manifest.json
?? assets/therapeutic-tools/
?? packages/design-tokens/src/adaptive-accent.ts
?? packages/design-tokens/src/appearance.ts
?? packages/design-tokens/test/adaptive-accent.test.ts
?? packages/design-tokens/test/appearance.test.ts
?? tools/architecture/GLOBAL-STYLE-EXCEPTIONS.md
?? tools/architecture/IMPLEMENTATION-STATUS.md
?? tools/architecture/WEB-TREE.md
?? tools/architecture/global-style-exceptions.json
?? tools/architecture/removed-web-adapters.json
?? tools/architecture/removed-web-styles.json
?? tools/architecture/web-style-migration.json
?? tools/assets/manifest.mjs
?? tools/assets/manifest.test.mjs
?? tools/assets/sync-assets.mjs
```

## Correções finais da homologação arquitetural — 14/11/2026

Escopo incremental: somente os dois achados da revisão; demais mudanças da modernização e do usuário preservadas. Nenhum commit, merge, push, migration, Docker, PostgreSQL ou API real.

### P2 — Contraste destrutivo

Corrigido: danger continua sendo texto de alerta; dangerFill e onDanger são o par próprio da ação. O CSS gerado deixa de usar o rosa de texto como fundo destrutivo, e Button consome o foreground semântico. A aparência clara conserva seus valores. Não foram alterados payloads, consentimentos, lógica de desativação ou identidade profissional.

Arquivos: packages/design-tokens/src/appearance.ts; packages/design-tokens/test/appearance.test.ts; apps/web/src/styles/00-foundations.css; apps/web/src/styles/tokens.generated.css; apps/web/src/shared/ui/Button/Button.tsx; apps/web/test/browser/appearance.spec.ts.

### P2 — Aliases de assets

Corrigido: resolver rejeita symlinks/junctions nos arquivos e pais, inclusive internos ou pendentes; preflight rejeita hardlinks, inclusive para arquivos não declarados fora do manifesto, e compara identidades físicas com BigInt dev/ino. A validação de todas as entradas ocorre antes de escrever os derivados. Fontes e URLs reais não mudaram; --write foi exercitado exclusivamente em fixtures temporárias sintéticas.

Arquivos: tools/assets/manifest.mjs e tools/assets/manifest.test.mjs. Governança, Design System e contagens das exceções globais foram atualizados. A política de aliases agora é explícita; caminhos diretos dos consumidores existentes continuam válidos.

### Validação desta correção

- Regressões reproduzidas antes da correção: bridge destrutivo, symlink interno em check/write e hardlinks, incluindo alvo não listado. Depois da correção, todos os cenários passaram.
- Web: typecheck e ESLint com zero warnings passaram; 92 testes direcionados em cinco arquivos passaram. A suíte completa de 261 testes acima é o checkpoint anterior e não foi repetida sem necessidade.
- Tokens: suíte completa com 68 testes em seis arquivos e typecheck do pacote passaram.
- Assets: 11 testes passaram, incluindo rejeição antes de escritas pendentes; 45 fontes e 27 derivados reais passaram em --check somente leitura. Testes de junction/hardlink executados fora do sandbox apenas por exigência do ambiente, sem arquivos reais.
- Build Next/Webpack passou com valores dotenv desativados, sem credenciais herdadas e HTTP/fetch de saída bloqueados.
- Navegador: 22 testes direcionados de aparência e segurança de conta passaram. Contraste renderizado de pelo menos 4,5:1 em normal/hover, claro/escuro, para ambos os perfis, sem enviar ações a API real. A suíte anterior de 190 casos não foi repetida integralmente nesta correção.
- Typecheck Mobile passou; código Mobile e adaptador nativo não foram alterados.
- git diff --check passou; AGENTS.md, lockfile e modelo profissional preservam os hashes da base estável do usuário.

Os dois achados P2 estão corrigidos e disponíveis para nova revisão. Homologação visual humana, integração em infraestrutura dedicada e autorização de commit/integração permanecem passos distintos. Os snapshots Git anteriores nesta página são históricos e incluem a modernização prévia; não representam somente este patch.



## Integracao da Onda 4 - 14/11/2026

- Recuperacao de contas encerradas integrada ao fluxo Web.
- Mobile encaminha a recuperacao para a pagina HTTPS.
- Gestao administrativa de concessoes e limites integrada.
- Permissao PLAN_GRANTS preservada.
- Primitivas, CSS Modules e fronteiras arquiteturais preservados.
- Persistencia da aparencia e foco dos dialogos validados.
- Extracao do Admin e modernizacao Mobile permanecem etapas futuras.

Detalhes e evidencias atualizadas em [STABILIZATION.md](STABILIZATION.md).
