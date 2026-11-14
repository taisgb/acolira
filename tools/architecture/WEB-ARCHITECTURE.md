# Arquitetura Web implementada

Estado de 14/11/2026, worktree `feat/web-modernization`, base `0760185` mais alterações estáveis do usuário autorizadas para evolução. A [árvore real](WEB-TREE.md) e o [registro de implementação](IMPLEMENTATION-STATUS.md) distinguem resultado, exceções e validação. Não foi criada aplicação Admin nem modernizado o Mobile.

## Entradas e composição

Next.js mantém `app/(workspace)/layout.tsx`, a página catch-all, BFFs e `.well-known`. URLs, cookies, sessão, upstream e autorização não mudaram.

- `app/_components/Workspace.tsx`: integra identidade, providers e estados de entrada. Sessão está em `features/auth/hooks/useWorkspaceSession.ts`; sincronização de fuso em `features/account/hooks/useAccountTimeZone.ts`.
- `WorkspaceRoutes.tsx`: seleciona as screens existentes por pathname e perfil, preservando aliases, deep links e fallback de acesso. Não é uma segunda árvore de screens.
- `Shell.tsx`: integra identidade profissional, aparência, navegação e logout. Compõe `shared/layout/WorkspaceFrame` e `AppTopbar`, sem duplicar a sidebar curva.
- `workspace-navigation.ts`: destinos e estado ativo da navegação clínica. As seções administrativas vivem em `features/admin/model/navigation.ts`, sem dependência clínica.
- `shared/hooks/useNavigationDrawer.ts`: foco, Escape, Tab, fechamento por rota/resize e restauração do scroll. Preferência de recolhimento continua em `useSidebarCollapsed`.

## Organização real

`features/professional/{dashboard,patients,emotional-records,analytics,tools,goals,invitations,subscription}` e `features/patient/{home,emotional-records,emotional-history,session-notes,relationships,tools,goals}` contêm suas telas e componentes. Auth, account, invitations, emotions, goals, professional-space, therapeutic-tools e feedback mantêm domínios próprios. Não criar subdivisões vazias.

`features/admin` permanece compatível até sua extração autorizada. Screens administrativas e navegação têm proprietário identificável; sessão/MFA/BFF continuam os atuais. A remoção de fachadas em `src/components` não remove funcionalidades: seus consumidores de teste foram migrados e produção já usava os módulos canônicos.

`shared/ui` contém primitivas; `shared/layout` contém estrutura e cabeçalhos genéricos. `shared/{hooks,lib,accessibility,feedback,media}` mantém capacidades independentes de domínio. `lib` continua transporte e adaptadores da aplicação. Não há `src/screens`, `src/ui` ou segundo Shell canônico.

## Dependências

~~~mermaid
flowchart TD
  Next[app / Next e BFF] --> Workspace[Workspace / composição]
  Workspace --> Session[auth e account / hooks]
  Workspace --> Routes[WorkspaceRoutes]
  Routes --> Screens[features / screens]
  Workspace --> Shell[Shell / integração]
  Shell --> Identity[professional-space / identidade]
  Shell --> Layout[shared/layout e hooks]
  Screens --> Domain[components / hooks / model]
  Domain --> Shared[shared/ui e lib]
  Layout --> Shared
  Shared --> Tokens[design-tokens]
~~~

`app` pode compor features; features podem consumir shared e `lib`; shared não importa features ou app. Features não importam composição de rotas. Não importar implementações de API/Mobile/Admin na Web. Pacotes permanecem independentes de aplicações em produção. ESLint e testes AST verificam imports, reexports, import types, require e imports lazy literais. O grafo a partir das entradas client também bloqueia alcance de BFFs, gateway, módulos Node e server-only.

Dependências entre features existentes são explícitas e preservadas: account compõe relações/feedback/fuso; professional-space fornece identidade às experiências; goals é consumida em paciente, perfil e relatórios; emotions/therapeutic-tools fornecem representações de domínio. Não promover esses componentes a shared apenas para esconder o domínio.

## CSS Modules e compatibilidade

Há um proprietário TSX para cada módulo colocado. Os três módulos legados de metas foram normalizados para PascalCase e imports relativos. Não há nova paleta por feature. Reset, variáveis semânticas, temas e fundamentos continuam globais.

[web-style-migration.json](web-style-migration.json) identifica origens e proprietários das regras migradas. `withStyles` vincula classes locais e preserva marcadores usados por integração/temas/testes. `:global` é permitido para esses slots documentados e contextos de perfil, sempre sob âncora local. Não importar módulos de outra feature para alcançar seus detalhes.

`EntryLayout` possui os slots compartilhados de login/recuperação. `Dialog` possui a apresentação/lifecycle comum dos diálogos de confirmação, entrada, feedback e revelação administrativa. Diálogo especializado de conclusão de ferramenta compõe apenas o backdrop compartilhado; seu fluxo de domínio permanece próprio. Animações das faces e keyframes foram colocados no módulo do renderizador, sem alterar geometria ou cores oficiais.

**Exceção temporária explícita:** folhas globais remanescentes conservam fundamentos e seletores transversais/legados cujo isolamento não está comprovado por um único consumidor. Não declarar CSS global zerado. A lista mensurada consta em [GLOBAL-STYLE-EXCEPTIONS.md](GLOBAL-STYLE-EXCEPTIONS.md). Novas regras específicas de páginas são proibidas nesses arquivos; cada retirada futura exige mapear consumidores reais e validar os fluxos afetados. Nenhuma folha inteira foi simplesmente renomeada para um módulo gigante.

## Aparência e personalização

`packages/design-tokens/src/appearance.ts` é a fonte neutra clara/escura. O gerador Web publica as variáveis no documento. `useAppearance` usa preferência local por conta e host, evita carregar estado de outra conta e funciona sem storage. Shell define identidade e foreground de ação legível; `--ds-brand` mantém o HEX escolhido e `--ds-on-brand` fornece texto contrastante. Valores de emoção permanecem independentes.

Aparência alcança telas, formulários, cards, estados e diálogos. Admin mantém o layout claro existente até sua fase própria. O acento de ação preserva as regras autorizadas de personalização; API continua validando a preferência e seus entitlements. Não usar cores de UI como classificação clínica.

## Sidebar, Home e contratos

A sidebar curva já veio integrada em `0760185`; foi preservada, não reintegrada de outra branch. Foram mantidos menus, compacto, armazenamento por conta, drawer, teclado, estados ativos, mobile e personalização. O crédito de tecnologia no topbar pertence à base estável do usuário.

As Homes existentes receberam colocação de estilos e semântica de aparência, sem redesign ou alteração de consultas/indicadores. A composição de notas da próxima sessão agora pertence à screen `SessionNotesPage`, mantendo o fluxo original.

A aprovação de produto para futura Home profissional permanece: saudação/plano, quatro indicadores, “Para acompanhar” até seis pacientes e feed de últimos registros. Esta migração não transforma o dashboard atual em implementação dessa nova composição: preserva contrato atual, janela de registros e ordem recebida. Ajustar cinco/seis pacientes, nomes ou priorização clínica depende das decisões registradas, sem inferências novas de monitoramento.

## Validação e reversão

Typecheck, lint, unitários/boundaries, compilação CSS e build local isolado são gates. E2E usa API simulada e contas sintéticas, em processo exclusivo de loopback. Conferir screenshots, nomes longos, estados, teclado, storage negado e claro/escuro. Build/servidor de validação não carregam valores dotenv nem credenciais e bloqueiam HTTP/fetch de saída.

Rollback é por patch de responsabilidade, restaurando juntos TSX/imports e seus módulos. Não restaurar o HEAD por cima da base estável do usuário; preservar o snapshot de proveniência. Não há rollback de banco nem mudança de contrato nesta migração. Extração Admin e modernização Mobile seguem etapas/branches próprias.
