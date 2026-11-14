# Arquitetura geral do monorepo

Status: APROVADO como direção arquitetural em 13/11/2026. Base factual: auditorias anteriores sobre `feat/web-modernization`, commit `edb2336`. Esta documentação não executa nem substitui uma nova auditoria. Consulte o [índice](README.md) e as [decisões](DECISIONS.md).

Atualização aprovada sobre `ddd3bc3`: quatro aplicações na arquitetura-alvo. A estrutura real abaixo permanece uma referência do estado anterior à extração; administração ainda está em `apps/web/src/features/admin`, não em uma aplicação já criada.

## Estrutura real de referência

Atualização implementada de 14/11/2026: Web sem a raiz de adaptadores components; composição e estilos colocados descritos em [WEB-ARCHITECTURE.md](WEB-ARCHITECTURE.md). O Mobile abaixo continua na estrutura anterior, sem refatoração nesta fase.

```text
acolira/
├── apps/
│   ├── api/       src/{modules,infrastructure,security,config,shared}
│   │             migrations/, catalog/, openapi/, email-assets/, scripts/, test/
│   ├── web/       src/{app,features,shared,lib,styles}, public/, test/
│   └── mobile/    app/, src/{features,shared,providers,lib,components,theme}
│                 assets/, android/, plugins/, scripts/
├── packages/     design-tokens/, contracts/, config/, emotion-faces/
├── assets/       brand/, therapeutic-tools/, manifest.json
├── infra/
├── previews/
├── tools/        architecture/, assets/
└── package.json, pnpm-workspace.yaml, pnpm-lock.yaml, Dockerfile.*, compose*.yaml
```

FATO: `packages/config` está reservado; `emotion-faces` contém dados JSON sem manifesto npm. Não tratá-los como bibliotecas completas. `docs/` não integra a documentação versionada atual.

## Responsabilidades e arquitetura-alvo

| Área | Responsabilidade | Limite |
|---|---|---|
| API | Validação, autenticação, autorização, domínio, persistência e integrações | Continua sendo a autoridade de segurança |
| Web | Experiências profissional e paciente; administração somente durante a transição | DOM, Next.js e BFF próprios |
| Admin | Painel operacional independente, autenticação administrativa, navegação, layout e publicação próprios | Consome API compartilhada; não concede acesso clínico adicional |
| Mobile | Experiências profissional e paciente | React Native, Expo e recursos nativos próprios |
| Pacotes | Tokens, dados e regras puras comprovadamente reutilizáveis | Não importar aplicações ou frameworks de UI |
| Assets | Fontes institucionais e derivados identificados | Não misturar mídia privada com assets de produto |
| Infra/tools | Provisionamento, geração e operação | Efeitos devem ser explícitos e controlados |

APROVADO: Web, Admin e Mobile usam `features/*/{screens,components,hooks,model,lib}` conforme necessário, e `shared/{ui,layout,hooks,lib}`. `app/` permanece como integração com o roteador. Recursos exclusivos não exigem pastas equivalentes vazias nas outras aplicações.

```text
apps/                       # Arquitetura-alvo; não representa extração realizada
├── web/                    # Psicólogas e pacientes
├── admin/                  # Administração independente; criação futura
├── mobile/                 # Psicólogas e pacientes
└── api/                    # Backend compartilhado e única entrada de persistência
```

```mermaid
flowchart LR
    Web[Web / Next] --> BFF[BFF Web]
    BFF --> API[API / Fastify]
    Admin[Admin independente] --> AdminBFF[BFF Admin próprio]
    AdminBFF --> API
    Mobile[Mobile / Expo] --> API
    API --> DB[PostgreSQL / RLS]
    API --> External[Storage / SMTP / pagamentos / push]
    Web --> Pure[Pacotes e dados compartilhados]
    Mobile --> Pure
    Admin --> Pure
```

Nenhuma aplicação importa implementações de outra. Web/Admin não acessam PostgreSQL diretamente, inclusive por seus BFFs. API e PostgreSQL continuam compartilhados, preservando autenticação, autorização, políticas RLS e isolamento de dados. Domínio separado não torna o cliente autoridade de autorização.

## Fronteiras das interfaces

- `app`: entradas, layouts e composição dos providers; não acumular regras de domínio.
- `screens`: compor a tela completa e coordenar recursos da feature.
- `components`: apresentação e interação do domínio; não importar entradas de rota.
- `hooks`: comportamento React e integração do domínio.
- `model`: estados, tipos e transformações; não depender de páginas ou DOM.
- `shared`: componentes e utilitários genéricos; não depender de features ou da composição de `app`.
- Adaptadores antigos: somente compatibilidade; não receber novas regras ou estado.

Imports entre features exigem dependência de domínio explícita. Se várias features precisam de um contrato puro, avaliar a camada existente adequada; não mover automaticamente tudo para `shared`.

## API preservada

FATO: [server.ts](../../apps/api/src/server.ts) compõe serviços e readiness; [app.ts](../../apps/api/src/app.ts) registra HTTP; [transaction.ts](../../apps/api/src/infrastructure/database/transaction.ts) estabelece identidade transacional. Preservar contratos, RLS, consentimentos, vínculos, criptografia e regras clínicas. Não reconstruir API ou Mobile para modernizar a apresentação Web.

As regras específicas estão em [Web](WEB-ARCHITECTURE.md), [Admin](ADMIN-ARCHITECTURE.md), [Mobile](MOBILE-ARCHITECTURE.md), [recursos compartilhados](SHARED-RESOURCES.md) e [plano de migração](MIGRATION-PLAN.md). A extração Admin tem etapa e autorização próprias; não antecipa a sidebar nem a modernização visual.
