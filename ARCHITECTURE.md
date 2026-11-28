# ARCHITECTURE.md — Arquitetura técnica do Acolira

**Atualização:** 05/11/2026
**Fontes:** snapshot `arq.zip`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.gitignore` e resultados locais da Etapa 00 relatados no PowerShell.
**Status:** organização Feature-First da Web aplicada em 05/11/2026. Implementações em `features/` e `shared/`; composição de rotas em `app/_components/`; caminhos antigos mantidos como exports de compatibilidade. Mobile e API não foram refatorados nesta fase.
**Regra de interpretação:** `EXISTENTE` corresponde à evidência do snapshot/relatórios; `PROPOSTO` corresponde à organização futura. Nem todo arquivo apresentado como exemplo já existe.
**Escopo:** código-fonte. Segredos, backups, `dist/`, `.next/`, arquivos de build e ambientes locais não pertencem à árvore de arquitetura.


## 0. Arquitetura atual, contexto e decisões registradas

### 0.1 Componentes existentes (antes da migração)

```text
acolira-v0.28/
├── apps/
│   ├── api/
│   │   ├── src/{app.ts,server.ts,config/,security/,infrastructure/,modules/,shared/}
│   │   ├── migrations/                    # versões SQL existentes, não alterar
│   │   ├── catalog/                       # catálogos versionados de emoções/ferramentas
│   │   ├── openapi/                       # contrato HTTP
│   │   └── test/{unit/,integration/,fixtures/}
│   ├── web/
│   │   ├── src/app/[[...screen]]/page.tsx # roteamento Web existente
│   │   ├── src/app/api/                  # gateway e sessão
│   │   ├── src/components/               # componentes atuais, inclusive arquivos grandes
│   │   ├── src/components/ui/button.tsx  # componente base existente
│   │   ├── src/lib/                      # API, motor de ferramentas, utilitários
│   │   ├── src/styles/                   # CSS atual, ordem de importação relevante
│   │   └── test/{unit/,browser/}
│   └── mobile/
│       ├── app/{(auth)/,(patient)/,(psychologist)/} # Expo Router
│       └── src/{components/,lib/,providers/,theme/}
├── packages/
│   ├── contracts/src/tools.ts           # pacote existente
│   ├── design-tokens/package.json       # reservado no snapshot
│   ├── config/package.json              # reservado no snapshot
│   └── emotion-faces/faces.json         # manifesto existente
├── infra/
├── tools/
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

A árvore acima apresenta as áreas principais e não é um manifesto exaustivo dos arquivos. O projeto já possui API modular e componentes reutilizáveis iniciais; a mudança pretendida concentra-se na organização das interfaces e no compartilhamento de regras puras **após comprovação de equivalência**.

### 0.2 Stack detectada no lockfile enviado

| Camada | Base identificada | Diretriz |
|---|---|---|
| API | Fastify 5, TypeScript, Zod 4, `pg`, Drizzle ORM | Preservar segurança/contratos |
| Web | Next.js 16, React 19, Tailwind CSS 4, Radix Slot, CVA | Preservar roteamento e tema existente |
| Mobile | Expo 57, React Native 0.86, Expo Router | Preservar deep links e arquivos de plataforma |
| Workspace | pnpm 10 no ambiente local; `apps/*` e `packages/*` no workspace | Não reconstruir a configuração |
| Banco | PostgreSQL, migrations e RLS existentes | Não migrar nem flexibilizar regras nesta fase |

As versões específicas devem ser lidas dos `package.json` e do lockfile local no momento de implementação; não atualizar dependências como efeito colateral da reorganização.

### 0.3 Baseline registrado — 05/11/2026

- Branch relatada pelo PowerShell: `refactor/acolira-architecture`.
- Node local: `v24.21.0`; pnpm: `10.34.5`.
- Relatório executado localmente: `.acolira-backups/architecture-baseline/20261105-030018/baseline-local.json`.
- `PASS`: typecheck de API/Web/Mobile, testes unitários da API e Web, testes de push Mobile, contratos Mobile e validador do renderizador de ferramentas (**8/8 verificações**).
- Antes dessa execução, dois testes Web do codificador WAV estavam desatualizados em relação à saída PCM16 mono a 16 kHz; o baseline posterior foi informado como `PASS`.
- Havia alterações Git preexistentes (`M` e `??`) antes da refatoração. O usuário confirmou backup; arquivos não rastreados também precisam continuar preservados durante os próximos commits.
- A referência visual comparativa e testes de integração/E2E **não foram demonstrados como concluídos** no baseline informado. Não se deve alegar homologação integral de produção.

### 0.4 Objetivos e não objetivos

**Objetivos:** clareza das responsabilidades, componentes testáveis, menor duplicação, imports previsíveis, manutenção simplificada, isolamento de estilos, acessibilidade e capacidade de evoluir Web/Mobile independentemente.

**Fora do escopo desta refatoração:** redesign, mudanças de experiência ou precificação, alteração de modelo de dados, criação de novas autorizações, modificação da política de notas, migrations, atualização ampla de dependências, substituição de frameworks ou reescrita dos motores de áudio/ferramentas.

## 1. Princípios

- **Feature-First nas interfaces:** módulos por domínio funcional; `shared/ui` somente para primitivas sem dados clínicos.
- **API modular:** manter nomes de módulos e contratos existentes; `route → service → repository → PostgreSQL`, com segurança e RLS mantidas.
- **Compartilhamento seletivo:** extrair tipos, lógica pura e tokens; não compartilhar componentes DOM com React Native.
- **Rotas estáveis:** manter a rota coringa do Next.js (`app/[[...screen]]/page.tsx`) e as rotas do Expo Router até uma migração específica de navegação aprovada.
- **CSS incremental:** preservar `globals.css` e a ordem dos imports existentes durante a transição; migrar telas para CSS Modules somente com comparação visual e de acessibilidade.
- **Segurança por padrão:** profissional acessa somente pacientes e informações autorizados; itens da próxima sessão são compartilhados com a psicóloga vinculada, respeitando consentimento e autorização; administração sem acesso desnecessário ao conteúdo clínico.
- **Mudança controlada:** nenhum endpoint, DTO, validação, regra de negócio, política RLS, migração SQL, plano ou direito de acesso deve mudar nesta refatoração.

## 2. Monorepo — visão global

```text
acolira/
├── apps/
│   ├── api/                          # Backend, domínio, persistência e segurança
│   ├── web/                          # Next.js (paciente, psicóloga, administrador)
│   └── mobile/                       # React Native + Expo (paciente e psicóloga)
├── packages/
│   ├── contracts/                    # Já existe: contratos compartilháveis
│   ├── domain/                       # Novo: funções puras realmente reutilizadas
│   ├── design-tokens/                # Já existe: package ainda reservado no ZIP
│   ├── emotion-faces/               # Já existe: manifesto faces.json
│   └── config/                      # Já existe: package reservado; ativar sob demanda
├── infra/                           # SQL e infra existentes
├── tools/                           # Scripts operacionais existentes
├── ARCHITECTURE.md                  # Documento versionado na raiz
├── docs/
│   ├── architecture/                # Opcional: decisões (ADRs) após revisão de .gitignore
│   └── ...                          # Atualmente docs/ é ignorado pelo Git
├── package.json                     # Raiz: verificar arquivos reais no projeto local
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── tsconfig.base.json               # Somente se houver benefício real em centralizar
```

## 3. Web — `apps/web/`

**Importante:** manter `src/app/[[...screen]]/page.tsx`, as rotas `src/app/api/...` e o `Workspace` compatíveis. A estrutura abaixo é a organização interna do frontend, não uma reescrita automática das URLs.

```text
apps/web/
├── src/
│   ├── app/
│   │   ├── [[...screen]]/page.tsx          # Mantida a entrada atual
│   │   ├── api/
│   │   │   ├── backend/[...path]/route.ts    # Gateway existente
│   │   │   └── session/route.ts             # Sessão existente
│   │   ├── .well-known/                    # App links existentes
│   │   ├── layout.tsx
│   │   └── globals.css                     # Preservar cascata durante migração
│   │
│   ├── features/
│   │   ├── auth/
│   │   │   ├── components/                  # Login, cadastro, recuperação
│   │   │   ├── screens/
│   │   │   ├── hooks/
│   │   │   └── model/
│   │   ├── onboarding/
│   │   │   ├── components/
│   │   │   └── model/
│   │   ├── invitations/
│   │   │   ├── components/
│   │   │   └── services/
│   │   ├── patient/
│   │   │   ├── home/
│   │   │   │   ├── components/              # Header, espaço da profissional, resumo
│   │   │   │   └── screens/
│   │   │   ├── emotional-records/
│   │   │   │   ├── components/              # EmotionSelector, IntensityField, ContextField
│   │   │   │   ├── hooks/
│   │   │   │   ├── model/
│   │   │   │   └── screens/                 # Novo registro, edição
│   │   │   ├── history/
│   │   │   │   ├── components/              # EmotionHistoryItem, filtros, timeline
│   │   │   │   └── model/
│   │   │   ├── session-notes/
│   │   │   │   ├── components/              # Itens compartilhados sob autorização e composer
│   │   │   │   ├── hooks/
│   │   │   │   └── screens/
│   │   │   ├── goals/
│   │   │   │   ├── components/              # GoalCard, GoalCheckin, GoalEvolution
│   │   │   │   ├── hooks/
│   │   │   │   └── screens/
│   │   │   ├── tools/
│   │   │   │   ├── components/
│   │   │   │   │   ├── ToolCard.tsx
│   │   │   │   │   ├── ToolList.tsx
│   │   │   │   │   ├── ToolHistory.tsx
│   │   │   │   │   ├── ToolSession.tsx
│   │   │   │   │   ├── ToolStep.tsx
│   │   │   │   │   ├── ToolFeedback.tsx
│   │   │   │   │   ├── ToolTimer.tsx
│   │   │   │   │   └── ToolPreview.tsx
│   │   │   │   ├── hooks/                   # Carregamento, sessão e estado
│   │   │   │   ├── model/                   # Formatação e estado derivado
│   │   │   │   ├── services/                # Chamadas à API existentes, sem autorização local
│   │   │   │   └── screens/
│   │   │   ├── relationships/
│   │   │   └── profile/
│   │   ├── professional/
│   │   │   ├── dashboard/                   # Indicadores, atividades recentes
│   │   │   ├── patients/                    # Lista e detalhe dos pacientes
│   │   │   ├── emotional-records/           # Timeline profissional
│   │   │   ├── analytics/                   # Gráficos e indicadores
│   │   │   ├── goals/                       # Acompanhamento de metas
│   │   │   ├── tools/                       # Indicações e acompanhamento
│   │   │   ├── invitations/                 # Convites
│   │   │   ├── reports/                     # Exportações e relatórios
│   │   │   ├── professional-space/          # Marca, cores, slug e conteúdo público
│   │   │   ├── account/                     # Perfil e configuração
│   │   │   └── subscription/                # Planos e assinatura
│   │   ├── admin/
│   │   │   ├── dashboard/
│   │   │   ├── professionals/
│   │   │   ├── patients/
│   │   │   ├── relationships/
│   │   │   ├── invitations/
│   │   │   ├── plans/
│   │   │   ├── subscriptions/
│   │   │   ├── financial/
│   │   │   ├── feedback/
│   │   │   ├── audit/
│   │   │   └── settings/
│   │   ├── public-space/                    # Exibição pública do espaço profissional
│   │   └── feedback/                        # Feedback do produto
│   │
│   ├── shared/
│   │   ├── ui/
│   │   │   ├── Button/                       # Reutilizar button.tsx existente
│   │   │   ├── Card/
│   │   │   ├── TextField/
│   │   │   ├── TextArea/
│   │   │   ├── Chip/
│   │   │   ├── Badge/
│   │   │   ├── Dialog/
│   │   │   ├── Skeleton/
│   │   │   ├── EmptyState/
│   │   │   ├── ErrorState/
│   │   │   └── VisuallyHidden/
│   │   ├── layout/                         # Shell, Sidebar, Navbar, PageHeader
│   │   ├── hooks/                          # useResource extraído sem mudar semântica
│   │   ├── accessibility/                  # SkipLink, utilidades de foco
│   │   ├── feedback/                       # Feedback genérico, sem dados clínicos
│   │   ├── media/                          # AudioRecorder e controles comuns
│   │   ├── lib/                            # Datas, formatações, erros genéricos
│   │   └── styles/
│   │       ├── tokens.css                  # Aliases sobre tokens já existentes
│   │       ├── typography.css
│   │       ├── accessibility.css
│   │       └── legacy/                     # CSS atual, apenas na transição
│   │
│   ├── providers/                          # Contextos estritamente necessários
│   ├── lib/
│   │   ├── api.ts                          # Cliente atual (manter contrato)
│   │   ├── gateway.ts                      # Gateway atual
│   │   └── ...                             # Wrappers/reexports até migrar
│   └── components/                        # Wrappers de compatibilidade temporários
│
├── test/
│   ├── unit/                              # Mantidos; adicionar testes junto a features
│   ├── browser/                           # Playwright atual
│   └── ...
└── public/                                # Assets existentes
```

### Padrão interno de uma feature Web

```text
features/patient/tools/
├── components/
│   ├── ToolCard.tsx
│   ├── ToolCard.module.css
│   └── ...
├── hooks/
│   ├── useToolCatalog.ts
│   └── useToolSession.ts
├── model/
│   ├── toolPresentation.ts
│   └── toolFilters.ts
├── services/
│   └── toolRequests.ts
├── screens/
│   ├── PatientToolsScreen.tsx
│   └── ToolSessionScreen.tsx
└── __tests__/
```

Não criar todos os arquivos vazios. Extrair primeiro uma responsabilidade real e só então criar o destino.

## 4. Mobile — `apps/mobile/`

**Importante:** manter exatamente as rotas existentes no diretório `app/` do Expo Router, inclusive segmentos `(patient)`, `(psychologist)` e `[id]`. As telas passam a delegar a interface a `src/features`.

```text
apps/mobile/
├── app/                                      # Rotas Expo Router (inalteradas)
│   ├── _layout.tsx
│   ├── index.tsx
│   ├── (auth)/                              # login, recover, register
│   ├── (patient)/
│   │   ├── (tabs)/                          # home, history, tools, session, profile
│   │   ├── record/new.tsx
│   │   ├── record/[id]/edit.tsx
│   │   ├── relationships.tsx
│   │   └── tools/session/[id].tsx
│   ├── (psychologist)/
│   │   ├── (tabs)/                          # home, patients, invitations, tools etc.
│   │   ├── patients/[id]/                   # detalhe, history, analytics, tools etc.
│   │   └── account/                         # billing, professional-address
│   ├── invite.tsx
│   └── accept-invitation.tsx
│
├── src/
│   ├── features/
│   │   ├── auth/                            # Login, registro, recuperação
│   │   ├── onboarding/
│   │   ├── invitations/
│   │   ├── patient/
│   │   │   ├── home/
│   │   │   │   ├── screens/
│   │   │   │   └── components/              # Identidade e apresentação profissional
│   │   │   ├── emotional-records/
│   │   │   │   ├── screens/
│   │   │   │   ├── components/              # EmotionPicker, IntensitySelector
│   │   │   │   └── hooks/
│   │   │   ├── history/
│   │   │   ├── session-notes/
│   │   │   │   ├── screens/
│   │   │   │   ├── components/              # SessionComposer, lista, áudio
│   │   │   │   └── hooks/
│   │   │   ├── goals/
│   │   │   ├── tools/
│   │   │   │   ├── screens/
│   │   │   │   ├── components/              # ToolCard, ToolStep, ToolField,
│   │   │   │   │                            # ToolPreview, ToolTimer, ToolFeedback
│   │   │   │   ├── hooks/
│   │   │   │   └── model/
│   │   │   ├── relationships/
│   │   │   └── profile/
│   │   ├── professional/
│   │   │   ├── dashboard/
│   │   │   ├── patients/
│   │   │   ├── emotional-records/
│   │   │   ├── analytics/
│   │   │   ├── goals/
│   │   │   ├── tools/
│   │   │   ├── invitations/
│   │   │   ├── professional-space/
│   │   │   ├── notifications/
│   │   │   └── account/
│   │   └── feedback/
│   │
│   ├── shared/
│   │   ├── ui/
│   │   │   ├── Button.tsx
│   │   │   ├── TextButton.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Field.tsx
│   │   │   ├── Screen.tsx
│   │   │   ├── Loading.tsx
│   │   │   ├── Skeleton.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   ├── ErrorState.tsx
│   │   │   └── Dialog.tsx
│   │   ├── media/
│   │   │   ├── RemoteAudio.tsx              # Preservar resolução .native/.web
│   │   │   └── VoiceNoteRecorder.tsx       # Preservar resolução .native/.web
│   │   ├── hooks/
│   │   ├── navigation/
│   │   ├── accessibility/
│   │   └── feedback/
│   │
│   ├── providers/                           # Auth, Onboarding, ProfessionalSpace
│   ├── theme/
│   │   ├── tokens.ts                       # Existing; migrar via aliases gradualmente
│   │   └── professionalTheme.ts            # Derivação segura da paleta profissional
│   ├── lib/
│   │   ├── api.ts
│   │   ├── environment.ts
│   │   ├── token-store.ts
│   │   ├── device-storage.native.ts
│   │   ├── device-storage.web.ts
│   │   ├── biometric-gate.native.ts
│   │   ├── biometric-gate.web.ts
│   │   ├── notifications.native.ts
│   │   ├── notifications.web.ts
│   │   └── ...                             # Infra e compatibilidade existentes
│   └── components/                         # Reexports legados temporários
│
└── test/                                    # Criar quando o runner Mobile for definido
```

## 5. API — `apps/api/`

A API já está mais bem estruturada. Manter os módulos e refatorar internamente apenas quando houver evidência de complexidade, duplicação ou gargalo. Não é necessário criar camadas abstratas vazias.

```text
apps/api/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/
│   │   └── env.ts
│   ├── infrastructure/
│   │   ├── database/                       # Pool, transações, migração, segurança
│   │   ├── crypto/                         # Criptografia e envelopes
│   │   ├── email/                          # Serviço e templates
│   │   ├── jobs/                           # Worker, heartbeat
│   │   ├── payments/                       # Provider + Mercado Pago
│   │   ├── storage/                        # Arquivos, R2, áudio criptografado
│   │   └── logger.ts
│   ├── security/
│   │   ├── authentication.ts
│   │   ├── policies.ts
│   │   └── rate-limit.ts
│   ├── shared/
│   │   ├── errors.ts
│   │   ├── sync.ts
│   │   └── ...                              # Somente helpers transversais de fato
│   └── modules/
│       ├── account/
│       ├── admin/
│       ├── analytics/
│       ├── auth/
│       ├── billing/
│       ├── care/
│       ├── emotional-records/
│       ├── emotions/
│       ├── entitlements/
│       ├── feedback/
│       ├── goals/
│       ├── invitations/
│       ├── notifications/
│       ├── password-recovery/
│       ├── push-devices/
│       ├── relationships/
│       ├── reports/
│       ├── session-items/
│       ├── tools/
│       └── users/
├── catalog/                                 # Versões de catálogos existentes
├── migrations/                              # SQL imutável já aplicado
├── openapi/                                 # Contratos HTTP publicados
├── scripts/                                 # Release, migração e operações
└── test/
    ├── unit/
    ├── integration/
    └── fixtures/
```

**Padrão interno somente quando útil:**

```text
modules/emotional-records/
├── routes.ts        # Request, resposta HTTP e middleware
├── contracts.ts     # Schema/DTO, se necessário
├── service.ts       # Orquestração de negócio e autorização
├── repository.ts    # Query, transação, RLS
├── mapper.ts        # Separar apenas se houver transformação complexa
└── ...
```

`routes → service → repository` é uma direção conceitual. Segurança, autenticação, autorização e RLS são aplicadas onde já existem; extrair arquivos não pode eliminar salvaguardas.

## 6. Pacotes compartilhados — `packages/`

```text
packages/
├── contracts/                              # Existente; tools.ts já contém lógica relevante
│   ├── src/
│   │   ├── tools.ts                       # Manter API pública existente
│   │   ├── emotions.ts                    # Só quando contrato compartilhado for estável
│   │   ├── goals.ts
│   │   └── pagination.ts
│   └── package.json
├── domain/                                 # Novo, sem dependência de React ou DB
│   ├── src/
│   │   ├── goals/
│   │   │   └── weekly-trends.ts           # Candidato observado duplicado
│   │   ├── emotions/
│   │   │   └── psychoeducation.ts         # Candidato observado duplicado
│   │   └── index.ts
│   ├── test/
│   └── package.json
├── design-tokens/                          # Existente, reservado
│   ├── src/
│   │   ├── colors.ts
│   │   ├── spacing.ts
│   │   ├── radius.ts
│   │   └── index.ts
│   └── package.json
├── emotion-faces/                          # Existente
│   ├── faces.json
│   └── ...                                 # Adaptadores por plataforma fora do pacote
└── config/                                 # Existente, reservado
    └── package.json
```

**Não mover código só porque tem o mesmo nome.** Comparar implementações, imports, dependências de plataforma e comportamento. Não colocar JWT, acesso a bancos, chaves ou políticas RLS em `packages/domain`. Tokens não substituem validadores de contraste do tema profissional.

## 7. CSS e Design System

### Durante a transição

```text
apps/web/src/
├── app/globals.css               # Mantém os 42 arquivos CSS existentes e sua ordem
├── styles/                       # Mantidos até migrar os seletores
│   ├── 00-foundations.css
│   ├── 11-patient-flows.css
│   ├── 28-patient-tools-tabs.css
│   ├── 33-care-goals-system.css
│   └── ...
├── shared/styles/
│   ├── tokens.css                # Aliases para variáveis atuais, sem retematizar
│   ├── typography.css
│   └── accessibility.css
└── features/patient/tools/components/
    ├── ToolCard.tsx
    └── ToolCard.module.css        # Novos estilos pontuais
```

### Após migração validada

```text
apps/web/src/
├── app/globals.css               # Reset, fontes, tokens, regras globais essenciais
├── shared/
│   ├── ui/Button/Button.module.css
│   ├── ui/Card/Card.module.css
│   ├── ui/Dialog/Dialog.module.css
│   └── styles/
│       ├── tokens.css
│       ├── typography.css
│       └── accessibility.css
└── features/
    ├── patient/tools/components/ToolCard.module.css
    ├── patient/history/components/EmotionHistoryItem.module.css
    ├── patient/goals/components/GoalCard.module.css
    └── professional/dashboard/components/KpiCard.module.css
```

- Preservar `--primary` como contrato existente de tema até revisar todos os consumidores.
- Tema profissional: fundo, borda, foco, hover e texto contrastante devem continuar coerentes.
- Estado premium = distinção semântica/visual; não substituir por autorização no CSS.
- Preferir `:focus-visible`, `prefers-reduced-motion`, tamanhos de toque, layouts de 320px e zoom até 200%.
- No Mobile usar `StyleSheet` e arquivos `*.native.tsx`/`*.web.tsx` para diferenças de plataforma, não CSS Modules.

## 8. Matriz de migração dos principais arquivos reais

| Atual | Destino recomendado | Observação |
|---|---|---|
| `web/src/components/common.tsx` | `web/src/shared/ui/`, `shared/hooks/`, `shared/feedback/` | Separar `useResource` de UI; manter reexport no caminho antigo |
| `web/src/components/ui/button.tsx` | `web/src/shared/ui/Button/` | Reutilizar a implementação Radix/CVA existente |
| `web/src/components/tools.tsx` | `web/src/features/patient/tools/` | Extrair orquestração, cards, execução, histórico |
| `web/src/components/tool-components.tsx` | `web/src/features/patient/tools/components/` | Classificar o que é comum versus específico |
| `web/src/components/patient.tsx` | `web/src/features/patient/` | Separar home, registros, histórico e sessão |
| `web/src/components/professional-dashboard.tsx` | `web/src/features/professional/dashboard/` | Manter contrato com API |
| `web/src/components/professional-patients-page.tsx` | `web/src/features/professional/patients/` | Lista e filtros |
| `web/src/components/professional-patient-detail.tsx` | `web/src/features/professional/patients/` | Detalhe com autorização existente |
| `web/src/components/admin.tsx` | `web/src/features/admin/` | Dividir por áreas administrativas |
| `web/src/components/shell.tsx` | `web/src/shared/layout/` | Navegação e layout |
| `web/src/lib/tool-runtime.ts` | `web/src/features/patient/tools/model/` ou `packages/domain/` | Só compartilhar após provar equivalência |
| `web/src/lib/patient-tool-history.ts` | `web/src/features/patient/tools/model/` | Função pura, teste mantido |
| `web/src/lib/api.ts` | Manter `web/src/lib/api.ts` inicialmente | Não alterar comportamento de rede |
| `mobile/src/components/ui.tsx` | `mobile/src/shared/ui/` | Quebrar o arquivo em exports compatíveis |
| `mobile/src/components/session.tsx` | `mobile/src/features/patient/session-notes/` | Preservar compartilhamento autorizado e áudio |
| `mobile/src/components/tool-field.tsx` | `mobile/src/features/patient/tools/components/` | Renderização dos campos |
| `mobile/src/lib/tool-engine.ts` | `mobile/src/features/patient/tools/model/` ou `packages/domain/` | Sem alterar motor de execução |
| `mobile/src/components/remote-audio.native.tsx` | `mobile/src/shared/media/` | Preservar resolução de plataforma |
| `mobile/src/components/voice-note-recorder.native.tsx` | `mobile/src/shared/media/` | Preservar segurança de áudio |
| `mobile/src/theme/tokens.ts` | Manter; adaptador para `design-tokens` depois | Evitar alteração visual imediata |
| `web/src/styles/28-patient-tools-tabs.css` | Migração gradual para CSS Modules por componente | Ordem de importação deve ser preservada |
| `web/src/styles/11-patient-flows.css` | Dividir gradualmente entre `patient/*` | Comparação de telas obrigatória |

**Compatibilidade transitória:** por exemplo `components/common.tsx` passa a exportar os símbolos novos usando `export { ... } from '...'`; isso preserva imports existentes enquanto cada chamada é migrada.

## 9. Fluxo e dependências

```text
[Next.js Web]         [Expo Mobile]
      |                      |
      +-------- HTTP --------+
                |
      [API / rota autenticada]
                |
      [Validação e autorização]
                |
      [Serviço do módulo]
                |
      [Repositório autorizado]
                |
        [PostgreSQL + RLS]

packages/contracts/   → contratos e tipos compartilhados
packages/domain/      → algoritmos puros reutilizáveis
packages/design-tokens/ → valores comuns, adaptados por plataforma
```

**Direção dos imports:** `screens → components/hooks → model/services → client API`; `shared/ui` não importa `features`; `packages/domain` não importa `apps`. O backend é o único mediador de banco e storage de dados do sistema.

## 10. Estratégia de implantação

1. **Baseline:** `git status`, snapshot de dependências, rotas, contratos, CSS, testes e screenshots.
2. **Nova árvore:** adicionar diretórios sem deletar arquivos, sem alterar o projeto compilável.
3. **UI básica:** extrair `common.tsx` e `ui.tsx` com reexports de compatibilidade e testes.
4. **Feature piloto:** biblioteca terapêutica Web; alterar um componente por vez, comparar interações e estilo.
5. **Feature Mobile:** replicar a organização de fontes sem mexer nas rotas Expo.
6. **Demais features:** paciente, profissional e administração, em PRs independentes.
7. **Compartilhamento:** mover funções puras equivalentes e configurar workspace/package exports após revisão dos manifests reais.
8. **CSS:** migrar em etapas com screenshots, resolução, zoom, teclado e temas profissionais.
9. **Concluir:** remover wrappers legados apenas quando nenhum import depender deles; verificar build/testes e logs antes de merge.

### Gates mínimos por mudança

- Typecheck API, Web e Mobile usando versões de Node suportadas pelo repo.
- ESLint, testes unitários, integração, contrato Mobile e Playwright já existentes.
- Regressão das rotas de Next e Expo; logout, refresh, offline, retomada de sessão e deep links.
- Autorização de paciente/psicóloga, acesso cruzado proibido, vínculo e período de consentimento.
- Privacidade das notas do paciente; respostas clínicas não devem aparecer em logs.
- Histórico de emoções inativas, idempotência, sincronização, versões de ferramentas.
- Temas Neutral/Sage/Teal/Blue/Plum/Terracotta, estado premium, foco, contraste, fontes e 320–1440px.
- Nenhuma migration executada por engano; nenhuma mudança de comportamento apresentada como simples refatoração.

## 11. Limites da análise

A arquitetura-alvo foi desenhada a partir do ZIP; não representa alterações já realizadas no projeto local. O `pnpm-workspace.yaml`, `pnpm-lock.yaml` e `.gitignore` da raiz foram disponibilizados separadamente. O `package.json` raiz e o estado exato da árvore local devem ser inspecionados antes de editar scripts ou exports. Uma estrutura-alvo não equivale a código compilável até que os imports, `package.json`, Metro e Next.js estejam validados. Não foram executados build ou testes sobre a árvore reorganizada porque ela ainda é uma proposta de destino, não uma cópia modificada funcional do sistema.


## 12. Regras de documentação e decisões arquiteturais

1. **Fonte de verdade:** este `ARCHITECTURE.md` é a referência da arquitetura-alvo. O código em execução, os contratos OpenAPI, as migrations e as políticas RLS permanecem as referências do comportamento atual.
2. **Alterações de arquitetura:** registrar no mesmo PR o que mudou, componentes impactados, estratégia de compatibilidade, riscos e testes.
3. **Decisões relevantes:** documentar ADRs em `docs/architecture/` somente depois de ajustar o `.gitignore` para versionar o diretório desejado; alternativamente, manter decisões essenciais aqui.
4. **Regra para extração:** só criar abstrações reutilizáveis depois de identificar ao menos dois consumidores ou responsabilidade genérica estável. Não introduzir wrappers vazios.
5. **Componentes sem dados de domínio:** `shared/ui` recebe props de apresentação. `features` contém hooks/orquestrações e regras específicas de cada área. `packages/domain` contém somente funções puras e testes.
6. **Prevenção de dependências circulares:** `apps` podem depender de `packages`, nunca o inverso. `shared` não depende de `features`; features não se importam reciprocamente sem fronteira deliberada.
7. **Compatibilidade:** manter arquivos de entrada/exportação antigos enquanto consumidores estiverem migrando. Remover apenas com rastreamento de imports e suíte verde.
8. **Controle de CSS:** documentar o inventário da cascata atual; nenhuma mudança em `globals.css` ou CSS legado sem teste de carregamento e comparação visual.

## 13. Plano oficial de migração (Etapas 00–09)

| Etapa | Nome | Entrega observável | Condição de saída |
|---|---|---|---|
| 00 | Baseline | Inventário, testes, backup, referência visual | 8/8 checks automatizados já informados; preservar snapshots visuais e alterações locais |
| 01 | Fundação | `features/`, `shared/`, documentação, regras de imports | Nenhuma rota nem estilo alterado; typechecks e testes mantidos |
| 02 | UI Web | Separar `common.tsx`, hooks e componentes, aproveitar botão existente | Exports antigos compatíveis; testes de interação/a11y |
| 03 | UI Mobile | Separar `ui.tsx` em componentes nativos com compatibilidade | Android e variantes nativas/Web testados |
| 04 | Ferramentas | Dividir `tools.tsx`, fluxos e cartões; CSS legado preservado inicialmente | Catálogo, sessões, histórico, versões e assinaturas sem regressão |
| 05 | Paciente | Modularizar `patient.tsx`, Home, emoções, histórico, notas e metas | Acesso, dados, áudio e privacidade mantidos |
| 06 | Profissional/Admin | Modularizar dashboards, gestão e relatórios | Isolamento entre contas, permissões e relatórios intactos |
| 07 | CSS/temas | CSS Modules incrementais e tokens compartilháveis | Diferenças visuais apenas quando explicitamente aprovadas |
| 08 | Compartilhamento | Extrair funções puras duplicadas, revisar contratos e exports | Next/Metro compilam e fixtures de saída coincidem |
| 09 | Estabilização | Profiling, remoção de wrappers, documentação final | Builds, suíte automatizada, E2E, acessibilidade e revisão de segurança |

O objetivo é fazer PRs/commits pequenos e reversíveis. A ordem poderá ser refinada caso o inventário de dependências identifique pré-requisitos, mas nenhum item de segurança pode ser tratado como simples mudança visual.

## 14. Invariantes de segurança e produto

- **Paciente:** não contrata plano; registros emocionais, intensidade, contexto e histórico seguem contratos atuais.
- **Psicóloga:** usa Web e Mobile; acessa apenas pacientes vinculados e dados autorizados pelo backend, respeitando consentimento e janelas temporais quando aplicáveis.
- **Administrador:** não recebe acesso clínico por efeito de reutilização de componentes, DTOs ou consultas.
- **Notas “Para falar na próxima sessão”:** textos e áudios compartilhados por padrão com a psicóloga de vínculo ativo, nos limites de autorização e histórico. Não são exclusivamente privados. O encerramento do vínculo revoga novas leituras da psicóloga, sem apagar os itens do paciente. A regra completa consta em [decisão de produto](docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md). A reorganização não altera endpoints, permissões ou RLS.
- **Áudio e anexos:** nenhuma URL pública, credencial em logs ou exposição de buffers sensíveis. Fluxos de storage e transcodificação existentes ficam intocados até análise específica.
- **Ferramentas e planos:** exibição premium é apresentação; a autorização real permanece no backend. Preservar indicações, versões históricas, salvamento, retomada e expiração.
- **Experiência:** Quiet Clinical; não usar “Dra.” para psicólogas; utilizar o tema escolhido pela profissional, com foco e hover contrastantes e adequados.
- **LGPD:** princípio de menor privilégio, retenção, logs sanitizados e segregação por vínculos não são negociáveis na refatoração.

## 15. Validação e reversão

### 15.1 Verificações a executar em cada mudança

```powershell
# Executar na raiz do monorepo, com as dependências já instaladas.
pnpm --filter @acolira/api typecheck
pnpm --filter @acolira/web typecheck
pnpm --filter @acolira/mobile typecheck
pnpm --filter @acolira/api test
pnpm --filter @acolira/web test
pnpm --filter @acolira/mobile contracts
pnpm --filter @acolira/mobile tools:validate
```

O nome exato de scripts de build, lint, push e E2E depende dos manifests locais; executar somente scripts existentes. Os testes de integração da API exigem ambiente isolado e não podem ser acionados indiscriminadamente contra o banco principal. Uma suíte verde não substitui revisão de autorização.

### 15.2 Comparação visual mínima

- **Web:** 320, 390, 768 e 1368 px, além de zoom e navegação por teclado.
- **Mobile:** Android real para interações/áudio e, quando disponível, iOS; escala tipográfica e leitores de tela.
- **Temas:** neutral, sage, teal, blue, plum e terracotta, conforme valores realmente suportados no produto.
- **Estados:** vazio, carregando, erro, expirado, desabilitado, offline, conteúdo longo e dados históricos inativos.
- **CSS:** conferir que `28-patient-tools-tabs.css` continua carregado durante a migração e que a ordem dos imports não alterou telas fora de escopo.

### 15.3 Rollback

Cada mudança estrutural deve ser reversível pelo commit/PR correspondente. Migrations não fazem parte deste plano. Evitar operações destrutivas (`git reset --hard`, limpeza de arquivos não rastreados, sobrescrita indiscriminada do CSS) em um repositório com alterações preexistentes. O backup confirmado da versão atual deve ser preservado fora do diretório de trabalho.

## 16. Próxima ação aprovada

A Etapa 01 começou apenas com a criação de diretórios e deste documento; **a reorganização de `common.tsx`, `ui.tsx` ou `tools.tsx` ainda não ocorreu**. Antes da primeira extração real: verificar diff do `ARCHITECTURE.md`, registrar dependências/imports de `common.tsx`, `apps/web/src/components/ui/button.tsx` e `apps/mobile/src/components/ui.tsx`, e criar testes que cubram exports antigos e novos. Documentar os arquivos efetivamente alterados ao final de cada etapa.

## Web — organização implementada em 05/11/2026

- Features dos perfis paciente, profissional e administração, além de autenticação, conta, convites e feedback. Administração separada em dashboard, listagens, financeiro, operações e componentes internos.
- Domínios usados por mais de um perfil ficam em `features/emotions`, `features/goals`, `features/therapeutic-tools` e `features/professional-space`; não são UI genérica.
- `shared/` contém UI, acessibilidade, feedback de carregamento, hooks e utilitários sem dependência das features. `Shell` e `Workspace` ficam em `app/_components`, pois compõem funcionalidades.
- Imports novos apontam para implementações canônicas. Exports antigos em `components/` e `lib/` preservam compatibilidade; lint e testes de fronteiras impedem reintroduzir dependência de componentes legados.
- CSS global, ordem de imports e conteúdo dos CSS Modules foram preservados. Conversão adicional de estilos e decomposição de componentes internos grandes são incrementais, não pré-requisitos para esta organização.
- Próximas fases: Mobile e API, somente após apresentação e aprovação desta entrega Web. As árvores e a matriz anteriores representam o plano de referência, não um inventário atualizado arquivo a arquivo.
