# Staging dedicado — Cloud Run + Neon + R2 + Resend + AWS KMS

Somente dados sintéticos. Cada serviço tem conta/projeto, credenciais e bucket próprios de staging; nada é compartilhado com produção ou com a homologação local. Nenhum plano pago é contratado por estes arquivos.

## Artefatos

| Arquivo | Função |
|---|---|
| `provision-gcp.sh` | APIs, Artifact Registry com limpeza, uma conta de serviço por função, segredos vazios com acesso individual, Workload Identity Federation para o GitHub, alertas de orçamento |
| `../../.github/workflows/deploy-staging.yml` | Deploy manual no ambiente `staging` do GitHub: imagens, migrations como Cloud Run Job, API, Web/BFF, job de backup, verificação externa |
| `env/*.yaml` | Configuração não secreta. `PREENCHER` faz a API recusar a inicialização |
| `../bootstrap.sql`, `neon-roles.sql`, `backup-grants.sql` | Papéis `acolira_migrator`, `acolira_app` e `acolira_backup` |
| `../../Dockerfile.backup`, `backup/` | Backup verificado: dump com papel dedicado, restauração num PostgreSQL 17 efêmero dentro do job, comparação de todas as tabelas, dump cifrado com `age` no R2 de backups |
| `../../tools/staging-check.mjs` | HTTPS, HSTS, CSP com nonce por requisição, no-store, readiness |

## Passos (responsável: titular das contas)

1. **Contas e chaves** (feitos por você; eu não crio contas nem manipulo credenciais):
   - projeto GCP só de staging, com faturamento;
   - projeto Neon (PostgreSQL 17, região `aws-us-east-1`, banco `acolira`);
   - dois buckets R2 privados (`…-staging-audio` e `…-staging-backups`), cada um com token restrito a ele, e regra de ciclo de vida de retenção no de backups;
   - domínio verificado no Resend;
   - chave AWS KMS simétrica de staging e um usuário IAM com somente `kms:Encrypt`, `kms:Decrypt` e `kms:GenerateDataKey` nessa chave;
   - par de chaves `age` (a privada fica fora da nuvem).
2. `PROJECT_ID=… BILLING_ACCOUNT=… bash infra/staging/provision-gcp.sh`.
3. Valores dos segredos, um por vez, pelo stdin (nunca na linha de comando): `gcloud secrets versions add <nome> --data-file=-`.
4. **Neon:** como proprietário, rodar `infra/bootstrap.sql` e depois `neon-roles.sql`, e definir as senhas com `\password`. As URLs usam o endpoint direto (sem `-pooler`) e `sslmode=verify-full`.
5. **GitHub:** criar o ambiente `staging` com revisora obrigatória e as variáveis `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOYER_SA`, `STAGING_WEB_URL`, `STAGING_API_URL` e `STAGING_SPACE_DOMAIN`. Preencher `env/*.yaml`.
6. Executar `deploy-staging` e, como migrator, rodar `backup-grants.sql`. Testar o backup com `gcloud run jobs execute acolira-backup --wait`. Depois agendá-lo diariamente com Cloud Scheduler (conta `acolira-scheduler`).
7. **Cloudflare:**
   - SSL/TLS em "Full (strict)";
   - HSTS progressivo (`max-age=300`, depois `86400`), sem preload;
   - Rocket Loader, Email Obfuscation e qualquer injeção de script desligados, porque quebram a CSP com nonce;
   - cache desligado para documentos e `/api`.

   Medir o IP de origem visto pela API antes de definir `TRUSTED_PROXY_CIDRS`.
8. Executar o roteiro de aceite de `tools/architecture/BETA-READINESS.md` com dados sintéticos.

## Decisões de compatibilidade

- **Workers dentro da API** (e-mails de verificação/recuperação/convite, cleanup): o Cloud Run com cobrança por requisição suspende a CPU entre requisições. A API sobe com `--no-cpu-throttling` (CPU sempre alocada enquanto a instância existe) e `min-instances 0`. Todo e-mail é enfileirado por uma requisição, que mantém a instância viva enquanto a fila é processada. O custo real precisa ser medido com os alertas de orçamento.
- **Backup:** `verified-backup.ts` restaura somente em `127.0.0.1/acolira_restore_*`. Por isso a restauração acontece num PostgreSQL efêmero dentro do próprio job, sem relaxar essa regra.
- **TLS do banco:** o Neon usa certificado de CA pública; `DATABASE_CA_FILE` aponta para o bundle do sistema da imagem.

## Bloqueios a confirmar nas contas reais (não contornar)

1. **BYPASSRLS no Neon Free:** o backup verificado exige papel dedicado com `rolbypassrls`. Se o proprietário do Neon não tiver esse atributo (primeira consulta de `neon-roles.sql`), o backup verificado fica bloqueado nesse plano.
2. **Domínio próprio sem load balancer pago:** o domain mapping do Cloud Run não aceita curingas. Os espaços profissionais usam subdomínios (`<slug>.<domínio>`, via `NEXT_PUBLIC_SPACE_DOMAIN`). Sem load balancer, o endereço `*.run.app` também continua acessível sem passar pelo WAF do Cloudflare.
3. **Readiness no Neon:** `assertDatabaseSecurity` confere ACLs, policies e papéis. Papéis internos do Neon precisam passar nessa checagem; só a execução real comprova.
4. **Residência de dados:** com Neon em `aws-us-east-1` e Cloud Run em `us-east4`, os dados ficam fora do Brasil. Mesmo com dados sintéticos no staging, a escolha vale para o Beta real e é uma decisão de LGPD.
