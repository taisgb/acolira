# Acolira — backend e interface web

Monólito modular com backend até a Fase 24, interface web em `apps/web` e aplicativo mobile em evolução em `apps/mobile`, com áreas de paciente e psicóloga. As interfaces consomem a API real; os dados sintéticos existem apenas nos testes. Consulte [escopo, execução e limites da interface web](docs/web.md).

Esta entrega ainda requer homologação de infraestrutura e provedores antes do uso com dados reais. Consulte também o [runbook de staging/homologação do Beta](docs/staging-homologation.md).

## Stack oficial

- pnpm workspaces, Node.js 24 LTS, TypeScript strict, Fastify 5.
- PostgreSQL 17, Drizzle ORM com `pg`, migrations SQL versionadas.
- Zod, OpenAPI gerado por Swagger, Pino com redaction, Vitest e `fastify.inject()`.
- Somente versões estáveis; dependências diretas fixadas e `pnpm-lock.yaml` versionado.

```text
apps/api/
  src/config/
  src/infrastructure/database/
  src/security/
  src/shared/
  migrations/
  scripts/
  test/unit/
  test/integration/
  openapi/
packages/contracts/
packages/config/
packages/design-tokens/
infra/bootstrap.sql
```

Os pacotes compartilhados estão reservados, sem abstrações artificiais. Módulos de domínio incluem vínculos, convites, consentimentos, registros emocionais e itens de sessão.

## Executar localmente

1. Instale Node.js 24 LTS e pnpm na versão de `packageManager`.
2. Execute `pnpm install --frozen-lockfile`.
3. Copie `.env.example` para `.env` e defina senhas locais próprias. O exemplo não contém credenciais utilizáveis.
4. Inicie `docker compose up -d postgres mailpit`, ou use um PostgreSQL 17 dedicado.
5. Conecte com `psql` como administrador **ao banco acolira** e execute `\i infra/bootstrap.sql` uma única vez. Crie bancos separados por ambiente. Não reutilize o bootstrap sobre um banco existente de outro projeto.
6. No `psql`, use `\password acolira_migrator` e `\password acolira_app`; coloque as URLs correspondentes em `.env`. Senhas em URLs devem usar percent-encoding. A API nunca usa a credencial administrativa ou de migration.
7. Gere uma chave JWT exclusiva por ambiente com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` e preencha `JWT_SECRET_BASE64` em `.env`. Nunca versionar ou compartilhar a saída.
8. Configure uma chave de criptografia independente em `LOCAL_CRYPTO_KEYS_JSON`, conforme [guia do domínio](docs/care.md). Mailpit recebe os e-mails locais em 1025; interface em `http://localhost:8025`.
9. Execute `pnpm db:migrate`, `pnpm db:seed` e `pnpm dev`.

Endpoints operacionais públicos:

| Endpoint | Função |
| --- | --- |
| `GET /api/v1/health/live` | Processo respondendo |
| `GET /api/v1/health/ready` | Conexão disponível; falhas retornam 503 sem detalhes |

Qualquer nova rota é privada por padrão. Cadastro, login e refresh são exceções públicas explícitas com rate limits. JWTs são verificados por assinatura, algoritmo, tipo, issuer, audience e prazo; a sessão e o status/role da conta são conferidos no PostgreSQL a cada requisição protegida. **Nenhum header de identidade enviado pelo cliente é aceito**.

Veja [Identity](docs/identity.md) e [Domínio, consentimentos e criptografia](docs/care.md) para os fluxos e limites.

`pnpm openapi` gera `apps/api/openapi/openapi.json`, compatível com Swagger UI e ferramentas REST. O documento é exportado offline; não há console público de API em produção.

Para executar o build: `pnpm build`, injete variáveis por seu gerenciador de processos/secrets e execute `pnpm --filter @acolira/api start`.

## Banco e RLS

`acolira_migrator` cria objetos; `acolira_app` é `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`, sem associação ao migrator. O startup recusa credenciais elevadas. Não conceda papéis adicionais à conta da aplicação.

A migration inicial cria o schema `app` e funções de leitura de identidade. O runner mantém `migrations.applied`, verifica SHA-256, ordenação e presença dos arquivos e serializa execuções com advisory lock dentro de transação. Rollback local remove apenas a última migration; staging/produção exigem migration corretiva revisada. Não há `schema push`.

`withIdentity` usa `set_config(..., true)`, equivalente transacional e parametrizado a `SET LOCAL`. A identidade deve vir exclusivamente da autenticação do servidor. Tanto commit quanto rollback removem o contexto. Consultas de domínio usam o client da transação, com SQL parametrizado ou `transactionOrm(client)`; nunca um ORM global ligado ao pool. RLS protege erros de autorização de consultas, mas não é proteção suficiente contra execução arbitrária de SQL com a conta da API.

A migration `0002_identity` adiciona `app.users`, `app.sessions`, `app.audit_logs`, `auth_private.credentials` e `auth_private.refresh_tokens`. Todas possuem RLS habilitado e forçado. O runtime só lê perfis/sessões próprios e só atualiza o nome do próprio perfil; operações de credenciais usam funções específicas com `SECURITY DEFINER`, search_path fixo, grants explícitos e validação interna. A migration `0003_care` acrescenta perfis, vínculos, convites, consentimentos, catálogo, registros e itens de sessão com ENABLE/FORCE RLS e grants mínimos. Tokens de verificação ficam em `auth_private`. A migration 0010 substitui os modelos anteriores por session_items, com leitura profissional derivada de vínculo e histórico autorizado.

## Entrega atual e próximas fases

- **Fase 11:** [relatórios descritivos PDF](docs/reports.md), com PDF_REPORTS, seções avançadas condicionadas a ADVANCED_ANALYTICS, vínculo, consentimento e RLS. Download privado sem persistência; migration 0012 para auditoria.

- **Fase 10:** analytics avançados por variação e valência, com denominadores explícitos, dados insuficientes e isolamento por vínculo/consentimento. [Fórmulas e contrato](docs/analytics-taxonomy.md). Nenhuma migration nova.

- **Fase 9:** primeira versão do catálogo emocional estruturado, posteriormente substituída pela taxonomia canônica da Fase 23. Migration incremental 0011.

- **Fase 8:** [itens de sessão unificados](docs/session-items.md), sem compartilhamento opcional, e [recuperação de senha](docs/password-recovery.md). Aplicar migrations 0009 e 0010. A consolidação exige tabelas legadas vazias e falha sem apagar dados se houver conteúdo a converter.

- **Fase 2:** identidade, JWT curto, refresh rotativo, sessões, revogação e proteção contra abuso. ADMIN utiliza login separado com MFA obrigatório na Fase 6. Recuperação de senha por e-mail foi acrescentada na Fase 8.
- **Fase 3:** verificação de e-mail, convites, vínculos, consentimento histórico revogável, diário emocional e itens de sessão, com envelope AES-256-GCM e adapter AWS KMS. [Guia completo](docs/care.md).
- **Fase 4 entregue:** verificação de RLS, policies e privilégios no startup/readiness, proteção de sessões por status/papel atual e testes ampliados multiusuário/IDOR. [Guia de segurança de banco](docs/database-security.md).
- **Fase 5 entregue:** catálogo comercial ativo, entitlements, trial automático, GUEST operacional, billing desacoplado/Mercado Pago, texto/áudio com storage privado (modelo unificado atualizado na Fase 8) e cadastro de subdomínio. [Guia SaaS e limites de homologação](docs/saas.md).
- **Fase 6 entregue:** administração operacional com TOTP obrigatório, provisionamento restrito, sessões limitadas, visão operacional, status de contas, vínculos, convites, Convidado, trial e auditoria. [Guia administrativo](docs/admin.md).
- **Fase 7 entregue:** analytics básicos/avançados por paciente, calculados sob RLS, vínculo e consentimento, sem cache ou inferência clínica. [Fórmulas, datas e limites](docs/analytics.md).

Storage privado compatível com S3 está implementado; o formato inicial de áudio é WAV PCM16, até 60 segundos. Billing e storage ficam desabilitados até configuração explícita. Mercado Pago, S3, SMTP/KMS reais, IAM, backup e retenção exigem provisionamento e homologação.

Validação inclui PostgreSQL 17 real isolado e os relatórios de cada entrega: API por fastify.inject(), testes negativos de RLS, vínculo, histórico/consentimento, ADMIN, áudio e recuperação de senha. Na Fase 11, migrations 0001–0011 preservadas. Nenhuma conta administrativa real é criada automaticamente.

- **Fase 12:** [biblioteca terapêutica e práticas autoguiadas](docs/library.md): 20 ferramentas/168 etapas da beta v0.3, atribuições, versões, respostas criptografadas, cartões, feedback e telemetria sanitizada. Migrations incrementais 0013–0015; [checkpoints](docs/library-checkpoints.md). Backend somente.

- **Fase 13:** [hardening do motor terapêutico](docs/hardening-library.md): correção de respostas obrigatórias com propriedades herdadas, ordem uniforme de locks e preservação de execuções v1 após publicação de v2. Migration incremental 0016; catálogo clínico preservado.

- **Fase 14 / v0.14.0:** [sincronização de dados criados offline](docs/offline-sync.md), IDs UUID v7 do cliente, recibos criptografados, deduplicação transacional, versão obrigatória em PATCH/DELETE e áudio binário idempotente. Migrations incrementais 0017–0018. Convidado alinhado aos entitlements do Avançado. O armazenamento offline e a fila pertencem ao mobile.

- **Fase 15 / v0.15.0:** [conta e privacidade](docs/account-privacy.md): alteração de e-mail com reautenticação/confirmação e avisos por outbox, exportação própria do paciente sob RLS e desativação com preservação dos dados. Migration incremental 0019. Política de exclusão física permanece em aberto.

- **Fase 16 / v0.16.0:** [recuperação de checkout](docs/checkout-recovery.md): consulta por ID/chave e reconciliação autenticada de criação incerta, sem repetir cobrança. Migration incremental 0020.

- **Fase 17 / v0.17.0:** [billing em segundo plano](docs/background-billing.md): fila PostgreSQL, leases, retry limitado, revisão operacional e consulta própria do estado. Migration incremental 0021.

- **Fase 18 / v0.18.0:** [e-mails em segundo plano](docs/background-mail.md): verificação e convites com outbox criptografada, persistência atômica e retentativas. Migration incremental 0022.

- **Fase 19 / v0.19.0:** [limpeza de arquivos órfãos](docs/storage-cleanup.md): varredura de áudios com carência de 24 horas, preservação de referências retidas, proteção transacional de uploads e exclusões com retry. Migration incremental 0023; ativação explícita após homologação do bucket.


- **Fase 20 / v0.20.0:** [visibilidade operacional das filas](docs/queue-overview.md): contagens e datas das cinco filas em endpoint administrativo com MFA, auditoria e sem conteúdo sensível. Migration incremental 0024.

- **Fase 21 / v0.21.0:** [heartbeat persistente dos workers](docs/worker-heartbeat.md): observação por instância, datas de execução, resultado e estados de atraso, com consulta ADMIN/MFA. Migration incremental 0025.

- **Fase 22 / v0.22.0:** [Plano BETA e alinhamento do Trial](docs/beta-plan.md): BETA interno com 4 pacientes e entitlements do Avançado, encerramento individual/em massa para Trial de 30 dias, Trial sem áudio/analytics avançados/PDF/Biblioteca Terapêutica. Migration incremental 0026.

- **Fase 23 / v0.23.0:** [catálogo emocional canônico](docs/emotion-catalog.md): 12 emoções principais e 72 variações, preservação histórica sem reclassificação, Vergonha/Solidão reativadas como principais, Alívio promovido a principal, Gratidão/Afeto/Orgulho aposentados como principais. Migration incremental 0027.

## Mobile — v0.26

O aplicativo mobile está em `apps/mobile`, usando Expo SDK 57 + React Native 0.86.3 + Expo Router. A fundação v0.24 implementou autenticação segura, navegação por papel e os fluxos básicos de paciente/psicóloga. A v0.25 acrescentou o Activity Engine do paciente. A v0.26 fecha os principais fluxos restantes do paciente: gravação/reprodução de áudio em Próxima sessão, edição/exclusão de registros e itens, vínculos/consentimento histórico, aceite de convite/deep link e a fundação de notificações com allowlist e sem conteúdo clínico. O envio push remoto continua desativado até existir registro seguro de dispositivos no backend.

O refresh token é armazenado no SecureStore (Keychain/Keystore) e o access token permanece somente em memória. Conteúdo clínico não é persistido em AsyncStorage. Consulte `ROUND-4-MOBILE-FOUNDATION.md` e `ROUND-5-MOBILE-ACTIVITY-ENGINE.md` antes de integrar o pacote ao lockfile principal.


## Mobile — v0.27

A v0.27 completa o núcleo mobile da psicóloga: dashboard rápido, pacientes, histórico emocional, itens compartilhados para próxima sessão, analytics descritivos, acompanhamento de ferramentas terapêuticas, feedback profissional e convites. A gestão aprofundada de biblioteca, relatórios e assinatura permanece no web.

- **Fase 24 / API v0.24.0:** [registro seguro de dispositivos push](docs/push-devices.md): token Expo criptografado, hash para unicidade, vínculo obrigatório a uma sessão autenticada ativa e revogação automática quando a sessão é encerrada. Migration incremental 0028. O envio remoto ainda não é ativado nesta fase.

## Mobile — v0.28

A v0.28 prepara o aplicativo para homologação real: registro seguro do dispositivo para push após consentimento explícito, revogação automática ligada à sessão, Universal/App Links com arquivos de associação servidos pelo web, perfis EAS de staging/produção, validação de ambiente HTTPS e UUIDv7/idempotência nos writes clínicos suportados pelo backend. A estratégia offline da beta permanece deliberadamente online-first para não persistir conteúdo clínico em filas locais sem criptografia específica. Consulte `ROUND-8-MOBILE-HARDENING.md`, [registro push](docs/push-devices.md) e [política offline](docs/mobile-offline-policy.md).
