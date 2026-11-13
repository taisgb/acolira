# Arquitetura Web

APROVADO: Feature-Based + Screens, Next.js como integração e CSS Modules colocados. Primeira fase de implementação: `feat/web-modernization`. Definições gerais: [ARCHITECTURE.md](ARCHITECTURE.md).

## Estado real e contratos de navegação

FATO: o [layout de workspace](../../apps/web/src/app/(workspace)/layout.tsx) monta [Workspace](../../apps/web/src/app/_components/Workspace.tsx); a [página catch-all](../../apps/web/src/app/(workspace)/[[...screen]]/page.tsx) retorna `null`. O dispatcher cliente seleciona telas por pathname e perfil. [Shell](../../apps/web/src/app/_components/Shell.tsx) integra sidebar, drawer, foco, tema e logout.

Rotas a preservar: `/app`, `/app/conta`, `/app/pacientes`, `/app/pacientes/:id`, `/app/convites`, `/app/biblioteca`, `/app/espaco`, `/app/assinatura`, `/app/registro`, `/app/historico`, `/app/sessao`, `/app/vinculos`, `/app/metas`, `/app/ferramentas`, `/app/ferramentas/sessoes/:id`, as rotas administrativas, autenticação e ações por link existentes. `/app` é compartilhada por perfil. Abas do perfil não se tornam rotas por efeito desta reorganização.

## Estrutura-alvo

```text
apps/web/src/
├── app/                         # Entradas Next, layouts, BFF e .well-known
│   └── _components/             # Workspace/Shell como integração progressivamente menor
├── features/
│   ├── professional/dashboard/
│   │   ├── screens/
│   │   │   ├── ProfessionalDashboard.tsx
│   │   │   └── ProfessionalDashboard.module.css
│   │   ├── components/
│   │   │   ├── DashboardMetricCard.tsx
│   │   │   └── DashboardMetricCard.module.css
│   │   ├── hooks/
│   │   └── model/
│   ├── professional/{patients,emotional-records,analytics,tools,goals,invitations,subscription}/
│   ├── patient/{home,emotional-records,emotional-history,session-notes,relationships,tools,goals}/
│   └── auth/, account/, invitations/, emotions/, goals/, professional-space/,
│       therapeutic-tools/, feedback/, admin/
├── shared/{ui,layout,hooks,lib,accessibility,feedback,media}/
├── lib/                         # Transporte, BFF e adaptadores existentes
├── styles/                      # Tokens, fontes, reset e fundamentos ao final
└── components/                  # Compatibilidade temporária, não nova fonte canônica
```

PROPOSTA: nomes novos do exemplo não existem necessariamente. Não criar `src/screens` ou uma segunda árvore canônica de UI.

## CSS Modules

- Estilo próprio de `Component.tsx` fica em `Component.module.css`, na mesma pasta.
- Cada componente importa seu módulo. Classes locais não devem ser conhecidas pelo pai; expor variantes, slots ou `className` quando necessário.
- Usar variáveis semânticas do [Design System](DESIGN-SYSTEM.md); não copiar paletas para cada módulo.
- Global somente para tokens, fontes, reset, fundamentos e regras realmente transversais justificadas.
- Migrar por consumidor: extrair componente, mover seletores próprios, validar, remover a regra antiga. Não converter folhas globais inteiras mecanicamente.
- `:global` exige justificativa de integração; não deve reconstruir a cascata global dentro do módulo.

FATO: [globals.css](../../apps/web/src/app/globals.css) carrega camadas sucessivas. Os estilos `02-professional-dashboard.css` e `05-layout-responsive.css` compartilham seletores; `21-professional-patient-profile.css` usa classes da Home. Preservar consumidores antes de remover regras. Os módulos existentes de metas devem ser reutilizados, não duplicados.

## Composição e dependências

```mermaid
flowchart TD
    App[app / integração] --> Screen[features / screens]
    App --> Providers[Sessão e identidade]
    Screen --> Domain[components / hooks / model]
    Screen --> Shared[shared/ui e shared/layout]
    Domain --> Shared
    Domain --> Client[lib/api]
    Shared --> Tokens[design-tokens]
```

`shared/layout` recebe navegação, identidade visual e ações por props; não consulta pacientes, planos ou vínculos. O shell de integração pode compor hooks de features. Separar código servidor do bundle cliente; cookies e upstream permanecem no BFF.

## Sidebar e Home

APROVADO: integrar futuramente a sidebar curva preservando suas funcionalidades. Não foi integrada nesta documentação. Revisar o commit da branch e as alterações locais separadamente; preservar versões atualizadas das dependências. Validar compacto, drawer, foco, item ativo e temas antes de extrair o layout.

APROVADO: a Home profissional é a primeira implementação visual completa. Deve conter:

- Cabeçalho com saudação e plano ativo.
- Cards de pacientes ativos, registros emocionais, ferramentas indicadas ativas e convites pendentes.
- Card “Para acompanhar”, com até seis pacientes.
- Card “Últimos registros”, preservando o feed atual.
- Pills discretas, componentes reutilizáveis e apresentação Quiet Clinical.

FATO: a consulta atual retorna até cinco pacientes. Qualquer mudança de contrato depende de coordenação; não criar ordenação ou regra clínica implícita.

Não alterar contratos ou lógica do monitoramento. Dividir o bundle ou substituir o dispatcher exige medição e plano separado de rotas, sessão, deep links e testes. Grupos Next não podem definir duas páginas que resolvam o mesmo `/app`.

## Validação

Verificar deep links por perfil, ações por link, estados vazios/erro/restrição, acessibilidade, temas, mídia e ausência de overflow. Comparação visual deve incluir desktop, compacto e mobile. Testes que leem strings do CSS não substituem validação renderizada. Critérios e reversão: [MIGRATION-PLAN.md](MIGRATION-PLAN.md).
