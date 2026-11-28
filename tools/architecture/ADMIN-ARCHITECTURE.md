# Arquitetura-alvo Admin independente

Atualização de 14/11/2026: a implementação Web está em [WEB-ARCHITECTURE.md](WEB-ARCHITECTURE.md) e [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md). Esta aplicação continua em sua fase posterior; nenhum código foi extraído/reorganizado aqui. Adotar os mesmos limites de features/screens/shared, com renderizadores e estilos próprios.


APROVADO sobre `ddd3bc3`, em `feat/web-modernization`: `apps/admin` será o frontend administrativo independente. Terá autenticação administrativa, navegação, layout e publicação próprios, preferencialmente em `admin.acolira.com.br`. A API e o PostgreSQL continuam compartilhados. Este documento planeja a extração; não cria a aplicação nem altera segurança ou rotas.

## Estado atual e responsabilidades futuras

FATO: [features/admin](../../apps/web/src/features/admin/screens/Admin.tsx) pertence à Web; o [WorkspaceRoutes](../../apps/web/src/app/_components/WorkspaceRoutes.tsx), composto pelo Workspace, seleciona telas administrativas. [Auth](../../apps/web/src/features/auth/screens/Auth.tsx), [PasswordResetScreen](../../apps/web/src/features/auth/screens/PasswordResetScreen.tsx), [BFF de sessão](../../apps/web/src/app/api/session/route.ts) e [gateway](../../apps/web/src/lib/gateway.ts) também atendem esses fluxos. Extrair apenas a pasta admin não produz uma aplicação independente.

FATO: o BFF atual aceita `admin-login`, login comum e refresh no mesmo handler e usa os mesmos nomes de cookies. O gateway reconhece `ADMIN_WEB_ORIGIN` e exclui o hostname administrativo da aceitação por wildcard profissional; isso não comprova publicação ou isolamento de uma aplicação Admin. DNS, ingress e cookies efetivamente servidos não foram verificados nesta etapa.

| Aplicação | Responsabilidade final |
|---|---|
| Web | Psicólogas e pacientes; manter Admin legado durante a compatibilidade |
| Admin | Gestão operacional: visão geral, pessoas, assinaturas, planos, vínculos, convites/Beta, auditoria, operação, financeiro e feedback |
| Mobile | Psicólogas e pacientes; nenhuma experiência administrativa nova |
| API | Autenticar e autorizar; validar MFA, sessão, políticas e dados; manter persistência compartilhada |

Admin não recebe credenciais de banco, bypass de RLS ou acesso clínico adicional. Preservar a revelação excepcional e auditada de feedback prevista na API, sem ampliar seu alcance. Autenticação própria significa fluxo e sessão da aplicação próprios, consumindo os serviços administrativos existentes; não requer duplicar usuários, provedor de identidade ou banco.

## Organização proposta

PROPOSTA técnica: Next.js App Router e CSS Modules colocados, alinhados à fundação Web. Confirmar versões e configuração na etapa de criação; não copiar cegamente manifestos ou o dispatcher Web.

```text
apps/admin/                         # Futuro; nenhum destes arquivos foi criado
├── package.json                    # Nome proposto: @acolira/admin
├── next.config.ts
├── tsconfig.json
├── eslint.config.mjs
├── components.json                 # Aliases locais para shared/ui, hooks e lib
├── src/
│   ├── app/                        # Integração Next; sem autoridade de domínio
│   │   ├── (auth)/                 # Entradas de login e recuperação
│   │   ├── (protected)/            # Layout e composição autenticada
│   │   └── api/                    # BFF Admin, executado no servidor
│   ├── features/
│   │   ├── auth/{screens,components,hooks,model}/
│   │   ├── dashboard/
│   │   │   ├── screens/            # AdminHome.tsx + AdminHome.module.css
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   └── model/
│   │   └── users/, subscriptions/, plans/, relationships/, invitations/,
│   │       audit/, operations/, financial/, feedback/, account/
│   ├── shared/{ui,layout,hooks,lib}/
│   ├── lib/                        # Transporte e adaptadores somente desta app
│   └── styles/                     # Tokens, fontes, reset e fundamentos
├── public/                         # Recursos com URL pública; nenhum dado privado
└── test/{unit,e2e}/
```

APROVADO: Feature-Based + Screens; telas/componentes de domínio nas features; `shared` não depende de features ou `app`. O layout de integração compõe sessão e navegação com UI local. `model` contém estados/tipos/transformações; `lib` por feature somente quando necessário. Não criar diretórios vazios para uniformidade.

```mermaid
flowchart LR
    Browser[Navegador Admin] --> Admin[Admin / Next e BFF próprios]
    Admin --> API[API compartilhada / autenticação e autorização]
    API --> DB[PostgreSQL / políticas RLS existentes]
    Admin --> Packages[Tokens e contratos puros existentes]
```

`app` compõe screens; screens usam components/hooks/model e shared; shared não importa features; pacotes não importam aplicações. Nenhum import direto de `apps/web/src`, `apps/mobile` ou implementações internas da API. Tokens, contratos puros e fontes de assets seguem [SHARED-RESOURCES.md](SHARED-RESOURCES.md). UI DOM comum pode justificar extração futura, mas não existe aprovação automática para novo pacote.

## Sessão, MFA e fronteiras de segurança

As políticas detalhadas abaixo são PROPOSTAS e gates de validação para a extração, não afirmações de controles já implementados no novo Admin.

| Área | Preservação e validação necessárias |
|---|---|
| Login/MFA | Consumir `/api/v1/admin/auth/login`; preservar senha + TOTP, limites, bloqueios e erros. A [API Admin](../../apps/api/src/modules/admin/routes.ts) e seu [service](../../apps/api/src/modules/admin/service.ts) continuam verificando identidade e sessão. Nenhum fallback para login comum se MFA falhar. |
| Sessão | Refresh, expiração, revogação e logout devem preservar a sessão ADMIN validada pelo servidor. Um cookie presente, role enviada pelo navegador ou guard React não comprovam autorização. Testar conta bloqueada, sessão revogada e MFA inválido/ausente. |
| Cookies | Manter HttpOnly, Secure em produção, SameSite=Strict, Path=/ e ausência de Domain, como os cookies Web atuais. Propor nomes próprios `__Host-acolira-admin-access` e `__Host-acolira-admin-refresh` em produção, distintos em desenvolvimento. Não ampliar escopo para `.acolira.com.br` nem transportar cookies/tokens Web para o Admin. |
| Domínio/CSRF | Subdomínios podem ser same-site sem serem same-origin. SameSite não substitui validação de Origin e proteção CSRF. Propor BFF Admin restrito à origem exata da própria aplicação; rejeitar origem Web, subdomínios profissionais e origens ausentes/hostis nas operações protegidas por essa política. Não copiar a allowlist Web inteira. |
| BFF | Servir chamadas do navegador na própria origem; tokens ficam no servidor, fora de localStorage/URLs. Allowlist explícita de operações administrativas e dependências necessárias de sessão (`/me`, refresh/logout e recuperação), sem proxy arbitrário ou acesso direto ao banco. Tratar Authorization, IP/headers confiáveis, limites de corpo e erros sem expor segredos. |
| API/CORS | A API atual registra CORS com origens explícitas e `credentials: false` em [app.ts](../../apps/api/src/app.ts). BFF para API é tráfego servidor-servidor; não requer liberar cookies cross-origin. Acesso direto de navegador é alternativa pendente e exige revisão própria, sem wildcard ou expansão automática de CORS. |
| Autorização/RLS | Testar API diretamente com usuário comum, sessão ADMIN inválida/expirada e acesso indevido. O domínio Admin e a restrição de navegação não substituem políticas existentes. Nenhuma nova audiência JWT ou novo privilégio é presumido; mudanças de contrato exigem etapa própria. |
| Recuperação/redirects | Preservar recuperação administrativa sem dispensar MFA no login subsequente. Verificar origem dos links gerados pela API e emails antigos. Destinos de retorno devem ser internos ou explicitamente permitidos; não usar redirects genéricos para transferir tokens, cookies ou links secretos entre origens. |
| Cache/observabilidade | Respostas autenticadas e conteúdo revelado não entram em cache público/CDN ou geração estática. Preservar no-store, auditoria de ações e sanitização de logs/telemetria; não registrar senhas, códigos TOTP, tokens ou texto de feedback revelado. |

Não prometer SSO entre as aplicações. Sessões de navegador separadas podem coexistir com revogação global por conta na API. A abrangência de logout global deve manter o contrato existente e ser explicitada para o usuário; independência de publicação não elimina esse acoplamento.

## Rotas e compatibilidade

FATO: os caminhos abaixo são selecionados pela Web atual. PROPOSTA: inicialmente manter o prefixo `/admin` na nova origem para reduzir mudanças, em vez de renomear rotas durante a extração. Domínio definitivo, raiz da nova aplicação e período de compatibilidade permanecem pendentes.

| Entrada atual na Web | Responsável futuro | Caminho proposto na origem Admin |
|---|---|---|
| `/admin/entrar`, `/admin/recuperar`, `/admin/reset-password` | auth | Mesmos caminhos; validar links antigos separadamente |
| `/admin` | dashboard | `/admin` |
| `/admin/users`, `/admin/subscriptions`, `/admin/plans` | users, subscriptions, plans | Mesmos caminhos |
| `/admin/relationships`, `/admin/invitations`, `/admin/audit` | relationships, invitations, audit | Mesmos caminhos |
| `/admin/operacao`, `/admin/financeiro`, `/admin/feedback` | operations, financial, feedback | Mesmos caminhos; preservar filtros/paginação não sensíveis |
| `/app/conta` quando usada por ADMIN | account | Proposta `/admin/conta`; mapear sessão/segurança antes de migrar |

A seleção atual também permite chegar à Home ADMIN por entradas compartilhadas como `/app`; mapear esses aliases antes do corte. Endpoints `/api/v1/admin/*` são rotas da API e não mudam junto com os caminhos do frontend.

Preservar a implementação antiga até validar login, MFA, recuperação, leitura e escrita na nova aplicação. Redirecionar uma rota não migra a sessão: propor novo login administrativo, sem repassar credenciais. Para links de recuperação antigos, manter o fluxo original até expiração/compatibilidade ou definir mecanismo específico revisado; não encaminhar tokens automaticamente. Corte por rota/coorte depende de configuração reversível, sem duplicar submissões. Detalhes e ordem: [MIGRATION-PLAN.md](MIGRATION-PLAN.md).

## Workspace, Next.js, CI e publicação

| Área | Estado atual / impacto futuro |
|---|---|
| pnpm | [pnpm-workspace.yaml](../../pnpm-workspace.yaml) já inclui `apps/*`; o futuro manifesto passará a ser descoberto. Definir nome, scripts, dependências explícitas e lockfile somente na etapa autorizada; não instalar agora. |
| Comandos agregados | [package.json](../../package.json) filtra API/Web em build/lint/test e outros pacotes em typecheck. A descoberta pelo workspace não inclui Admin automaticamente nesses comandos. Acrescentar filtros/gates específicos na criação. |
| Next.js | Configuração, alias, porta local e diretório de saída próprios; separar variáveis públicas de segredos de servidor. Revisar CSP, headers, imagens, hosts/proxy, cookies, redirects e transpilePackages conforme os pacotes realmente consumidos. Não acoplar build ao servidor Web em execução. |
| CI | [CI atual](../../.github/workflows/ci.yml) chama os comandos existentes. Planejar lint, typecheck, unitários/boundaries, build e E2E Admin explícitos; filtros por caminho devem incluir pacotes comuns. Manter gates Web/Mobile/API e exigir compatibilidade quando um pacote mudar. |
| Deploy | Artefato, serviço, variáveis, credenciais de operação, logs, health check e rollback próprios. Domínio preferencial exige validar DNS/TLS/ingress existente; publicar Admin não pode substituir o deployment Web nem expor upstream/secrets no bundle. Topologia e plataforma são pendentes. |
| API/infra comum | Validar configuração de links, origins e confiança de BFF separadamente. O banco e os contratos não mudam por causa da extração. Se houver necessidade de ajuste na API/infra, registrar dependência, aprovação e rollout compatível antes do corte. |

## Aceite e reversão

Exigir paridade funcional por rota, isolamento de cookies/fluxos, testes negativos de MFA e acesso, links de recuperação, logout/refresh, origem/CSRF, navegação direta, acessibilidade e ausência de dados privados em cache/logs. Validar que Web/paciente, Web/profissional e Mobile continuam funcionais. Testes integrados de dados só em infraestrutura dedicada e comprovada; nada disso foi executado nesta atualização documental.

Durante a coexistência, manter o artefato anterior e uma matriz de rotas com proprietário, estado de migração e destino de rollback. Reverter encaminhamento e release, sem migrations reversas, transporte de tokens ou desativação de MFA. Se necessário, solicitar novo login no fluxo antigo. Remoção de código Web administrativo e confiança de origem legada exige aceite específico após a janela de compatibilidade; não faz parte da modernização visual Web.
