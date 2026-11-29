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
   - projeto Neon `acolira-staging` (PostgreSQL 17, região `aws-us-east-2`, banco `acolira`): **criado e provisionado em 29/11/2026**;
   - dois buckets R2 privados (`…-staging-audio` e `…-staging-backups`), cada um com token restrito a ele, e regra de ciclo de vida de retenção no de backups;
   - domínio verificado no Resend;
   - chave AWS KMS simétrica de staging e um usuário IAM com somente `kms:Encrypt`, `kms:Decrypt` e `kms:GenerateDataKey` nessa chave;
   - par de chaves `age` (a privada fica fora da nuvem).
2. `PROJECT_ID=… BILLING_ACCOUNT=… bash infra/staging/provision-gcp.sh`.
3. Valores dos segredos, um por vez, pelo stdin (nunca na linha de comando): `gcloud secrets versions add <nome> --data-file=-`.
4. **Neon:** como proprietário, rodar `infra/bootstrap.sql` e depois `neon-roles.sql`, e definir as senhas com `\password`. As URLs usam o endpoint direto (sem `-pooler`) e `sslmode=verify-full`.
5. **GitHub:** criar o ambiente `staging` com revisora obrigatória e as variáveis `GCP_PROJECT_ID`, `GCP_REGION` (`us-east5`), `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOYER_SA`, `STAGING_WEB_URL`, `STAGING_API_URL` e `STAGING_SPACE_DOMAIN`. Preencher `env/*.yaml`.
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

## Validado no Neon `acolira-staging` (PostgreSQL 17.12, aws-us-east-2), 29/11/2026

| Item | Resultado |
|---|---|
| Papéis | `acolira_app` e `acolira_migrator` sem superuser/BYPASSRLS/CREATEROLE/CREATEDB; `acolira_backup` só com BYPASSRLS (o proprietário Neon tem BYPASSRLS) |
| Migrations e seed | Todas as migrations da branch + seed do catálogo, como `acolira_migrator` |
| RLS, permissões, isolamento | `assertDatabaseSecurity` aprovado; fluxo real pela API 17/17 (cadastro, e-mail pelo worker, convite, item compartilhado com a psicóloga vinculada, negação 404/403 para psicóloga não vinculada) |
| TLS | TLS 1.3, certificado Let's Encrypt validado (`rejectUnauthorized`); hostname divergente recusado; conexão sem TLS recusada pelo Neon |
| Backup | Dump com `acolira_backup`, restauração efêmera e manifesto (74 tabelas) aprovados; arquivo `age` ilegível sem a chave; chave errada recusada; `restore-drill.sh` decifrou, conferiu o SHA-256 e restaurou em banco separado (74 tabelas, 988 linhas idênticas) |
| Readiness | 503 a partir do Brasil: a checagem de segurança leva ~5,1 s (round trip ~118 ms) e o limite é 3 s. **Não alterar o limite antes de medir no Cloud Run `us-east5`.** |

Ensaio periódico: baixar `database.dump.age`, `verification.json` e `roles.json` do bucket de backups e executar `backup-job/restore-drill.sh <dir> <identidade age>` na imagem de backup.

## Bloqueios a confirmar nas contas reais (não contornar)

1. **Readiness na infraestrutura externa:** medir a latência e a duração do `/health/ready` a partir do Cloud Run em `us-east5`. A proximidade regional pode resolver, mas ainda não foi comprovada.
2. **Domínio próprio sem load balancer pago:** confirmar se o domain mapping do Cloud Run está disponível em `us-east5`. o domain mapping do Cloud Run não aceita curingas. Os espaços profissionais usam subdomínios (`<slug>.<domínio>`, via `NEXT_PUBLIC_SPACE_DOMAIN`). Sem load balancer, o endereço `*.run.app` também continua acessível sem passar pelo WAF do Cloudflare.
3. **Residência de dados:** com Neon em `aws-us-east-2` e Cloud Run em `us-east5`, os dados ficam fora do Brasil. Mesmo com dados sintéticos no staging, a escolha vale para o Beta real e é uma decisão de LGPD.
