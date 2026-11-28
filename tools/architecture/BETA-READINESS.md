# Gate operacional do Beta

Este é o roteiro versionado para homologação. Não autoriza dados reais, merge ou deploy. Gate de aceite: [#13](https://github.com/taisgb/acolira/issues/13). Backlog não impeditivo: [#14](https://github.com/taisgb/acolira/issues/14). Cobranças reais não são requisito do Beta gratuito: manter `BILLING_PROVIDER=disabled`.

## Configuração mínima e fontes canônicas

Não existe `.env.example` versionado nesta revisão; não copiar arquivos privados de outros ambientes. Prover segredos pelo gerenciador do ambiente, sem colocá-los em comandos, logs, imagens ou Git. Os validadores abaixo são a fonte dos nomes, formatos, defaults e requisitos completos.

| Área | Configuração e fonte |
|---|---|
| API/PostgreSQL | `NODE_ENV=production` com `APP_ENV=staging` (ou `production`; `NODE_ENV=staging` é recusado), `BFF_ORIGIN_SECRET` (≥ 32 caracteres, igual ao do web), `TRUSTED_PROXY_CIDRS` (IPs/CIDRs exatos do ingress; vazio = não confiar em `X-Forwarded-For`), `READINESS_CACHE_MS` (padrão 5000 em produção), `DATABASE_URL` da role `acolira_app`, `DATABASE_SSL=true`, CA confiável em `DATABASE_CA_FILE`, origens HTTPS exatas em `CORS_ORIGINS`, `PUBLIC_ROOT_DOMAIN`. [Validador](../../apps/api/src/config/env.ts). Migrator e administrador separados do runtime; não conceder superuser, BYPASSRLS ou membership administrativo ao runtime. |
| Sessões | `JWT_SECRET_BASE64`: segredo aleatório de 32 bytes, diferente das chaves clínicas. [Validador](../../apps/api/src/modules/auth/config.ts). Provisionar ADMIN por script existente com MFA, sem cadastro público administrativo. |
| Dados clínicos/e-mail | Staging exige `CRYPTO_PROVIDER=aws-kms`, `CRYPTO_KEY_ID`, `KMS_ALLOWED_KEY_IDS`, `AWS_REGION`, `PUBLIC_APP_ORIGIN` HTTPS e SMTP autenticado com TLS (`SMTP_SECURE=true`, host, porta, usuário, senha e remetente). [Validador](../../apps/api/src/modules/care/config.ts). Chaves locais apenas no desenvolvimento isolado. |
| Web/BFF | Configurar API upstream e segredo BFF igual ao da API; domínio profissional e origens explícitas. [Gateway](../../apps/web/src/lib/gateway.ts). Confirmar HTTPS, cookies HttpOnly/Secure/SameSite e ausência de cache de respostas autenticadas no ingress/CDN. Nunca usar variáveis `NEXT_PUBLIC_*` para segredos. |
| Áudio | [Configuração e armazenamento](../../apps/api/src/infrastructure/storage/service.ts). Auditar bucket privado, IAM mínimo, versionamento/cleanup e CORS no provedor. R2 exige confirmação explícita de privacidade; a flag não substitui evidência do console. Validar upload e reprodução autorizada com dados sintéticos. |
| Cobrança | `BILLING_PROVIDER=disabled` no Beta gratuito. [Validador](../../apps/api/src/modules/billing/config.ts). Não mudar catálogo, limites ou entitlements. |

## Verificações reproduzíveis

1. Node 24 e pnpm do `packageManager`; `pnpm install --frozen-lockfile`.
2. `node --test tools/disposable-postgres.test.mjs` valida recusas de infraestrutura inadequada sem conexão real.
3. `node tools/docker-context-canary.mjs` exporta uma imagem scratch feita exclusivamente de arquivos sintéticos com a política `.dockerignore` atual. Deve excluir todos os canários e manter migrations/arquivos necessários. Não envia o workspace real ao Docker. Não substitui o build das imagens de release nem a inspeção de camadas e configuração implantadas.
4. Com Docker Linux operacional, imagem `postgres:17` disponível e `pg_dump`/`pg_restore` 17 no PATH (ou `PG_BIN`), executar `node tools/test-isolated-postgres.mjs`. O processo cria e remove seu próprio cluster, usa porta aleatória no loopback e tmpfs; ignora URLs de banco herdadas. Em falha/interrupção tenta remover o container com os volumes. Se a remoção falhar, informa o ID exato. SIGKILL/falha da máquina não permite limpeza por código: remover apenas o ID registrado, nunca todos os containers/volumes. No CI o serviço pertence ao job e é removido pelo Actions.
5. `node tools/test-isolated-postgres.mjs --readiness` fornece o cluster descartável e executa `pnpm verify:beta:local` com os gates locais completos. Para usar um serviço CI já provisionado, integração exige `ACOLIRA_POSTGRES_CONTAINER` com ID completo do container dedicado verificado, `ACOLIRA_DISPOSABLE_POSTGRES=1` e URL correspondente. A flag sozinha não libera alterações de roles. Gitleaks roda no CI. Não executar contra cluster de staging/produção, mesmo com banco de nome `acolira_test`.
6. Confirmar CI integral no SHA candidato, incluindo testes negativos, integração, build API/Web, mobile, Playwright, OpenAPI sem diff, audit e Gitleaks. Migrations 0073–0075 têm regressões de rollback/reaplicação em `account-recovery`, `account-recovery-holds` e `admin-plan-grants`; `database` verifica histórico e checksums; `push-backup-restore` verifica restauração/tabelas/RLS. Não modificar migrations históricas ou rodar geradores na release.

## Aceite em staging dedicado, somente com dados sintéticos

Registrar SHA implantado, responsável, data e evidência de cada item, sem conteúdo clínico/tokens:

- HTTPS/certificado, headers, cookies, segregação de segredos, banco TLS e runtime sem privilégios elevados; confirmar billing desativado.
- Cadastro, verificação de e-mail real, recuperação, convite/aceite, registro/histórico, notas compartilhadas, metas/ferramentas, consentimentos e limites de plano, nos dispositivos previstos.
- Duas profissionais e dois pacientes sintéticos: negar IDOR e acesso cruzado; negar histórico anterior sem consentimento; revogar consentimento/vínculo e repetir chamadas diretas; ADMIN com MFA continua sem conteúdo clínico. Notas de próxima sessão permanecem compartilhadas com a profissional autorizada.
- Logout, expiração/revogação e troca de conta, com rascunho pendente e áudio atrasado: nenhuma resposta tardia ou estado de outra conta pode reaparecer. Testar navegação e troca de paciente. Correções em código não substituem essa evidência.
- Bucket privado e reprodução autenticada; confirmar que URLs assinadas já emitidas possuem validade residual de 60 segundos. Registrar esse risco no backlog; obtenção de novas URLs deve ser negada após revogação.
- E-mails/notificações e logs: usar marcador sintético e conferir ausência de texto clínico, respostas, nomes de áudio e tokens na telemetria. Logs de requisições da API usam campos permitidos, mas o provedor/ingress também deve ser inspecionado.
- Executar backup com identidade administrativa dedicada, armazenamento criptografado e retenção definida; restaurar em destino separado e vazio, verificar todas as tabelas e checksums com o script existente [verified-backup](../../apps/api/scripts/verified-backup.ts). Demonstrar recuperação com as chaves KMS necessárias. A aprovação do teste CI não comprova backup de staging.
- Monitorar disponibilidade, falhas de autenticação/MFA e filas; definir responsável e canal de incidente. Em suspeita de exposição: suspender ingresso e o acesso afetado, revogar sessões/credenciais conforme alcance, preservar auditoria sem copiar conteúdo clínico, conter a origem, recuperar em ambiente separado e documentar decisão de retomada pela responsável.

Nenhum item acima deve ser marcado aprovado apenas pela existência de flags, documentação ou mocks. Pendência de infraestrutura mantém o gate #13 aberto.

## Estabilização pré-Beta (27/11/2026) — configuração e operação

**Ambientes implantados**
- `NODE_ENV=production` em staging e produção; a identidade vem de `APP_ENV=staging|production` (obrigatória). `NODE_ENV=staging` é recusado pelo validador da API.
- `BFF_ORIGIN_SECRET` (≥ 32 caracteres, igual no web e na API) é obrigatório; o web (`upstream()`) também falha fechado quando `APP_ENV` é implantado e o segredo falta.
- `TRUSTED_PROXY_CIDRS`: lista de IPs/CIDRs exatos do ingress. Vazio = a API não confia em `X-Forwarded-For`. Nunca usar faixas abertas (`0.0.0.0/0`, `::/0`), o validador as recusa. Sem isso, atrás de um ingress, o tráfego anônimo direto (app mobile) compartilha o IP do proxy no rate limit.
- `BFF_TRUSTED_CLIENT_IP_HEADER` (web): só habilitar se o ingress SOBRESCREVE o cabeçalho e bloqueia acesso direto ao web.

**Readiness e liveness**
- `GET /api/v1/health/live`: sem dependências, usado pelo `HEALTHCHECK` da imagem e pelo monitor de disponibilidade.
- `GET /api/v1/health/ready`: uma checagem por vez, cache `READINESS_CACHE_MS` (5000 em produção), timeout de 3 s, 30 req/min, resposta `{status}` sem detalhe. Restrinja a rota no ingress ao monitor.

**HSTS e CSP (responsabilidade do ingress/aplicação)**
- HSTS: emitir no ingress, só em HTTPS, de forma progressiva: `max-age=300` → `86400` → `31536000; includeSubDomains` após validar todos os subdomínios. Não preload no Beta.
- CSP: permanece `Report-Only` (`apps/web/next.config.ts`). O Next.js emite scripts inline de hidratação; aplicar `script-src 'self'` sem nonce quebraria a interface. Para enforcement: nonce por requisição (proxy do Next), coleta de relatórios em staging e teste em navegador. Pendente de staging.

**Monitoramento mínimo do Beta (sem plataforma nova)**
- Uptime externo em `live` da API e na rota pública do web; alerta em falhas consecutivas de `ready`.
- Logs estruturados com `request_id` (já gerado por requisição e sanitizado; cobertura em `config-logger.test.ts`). Alertar em taxa de 5xx e em falha de worker de e-mail, push e áudio.
- Incidente: congelar convites, revogar sessões afetadas pelo painel administrativo, preservar logs e avisar a titular conforme a decisão jurídica (pendente).

**Imagem da API**: `Dockerfile.api` em três estágios; execução como `node`, `NODE_ENV=production` apenas no estágio final, sem compiladores, `HEALTHCHECK` em `live`. `tools/dockerfile-hardening.test.mjs` verifica isso sem Docker; os canários do contexto Docker continuam em `tools/docker-context-canary.mjs`.

**Android**: `android/` versionada ⇒ o EAS não sincroniza `app.config.ts` com o código nativo. O host dos App Links vem de `EXPO_PUBLIC_LINK_HOST` (placeholder no manifesto) e o release recusa assinatura de debug. `apps/mobile/scripts/test-native-android-config.mjs` impede a divergência.
