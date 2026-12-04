# Staging dedicado — Northflank + Neon + R2 + Resend + AWS KMS

## Hospedagem atual (04/12/2026)

API e Web/BFF do staging rodam no **Northflank (plano gratuito)**, escolhido por custo. O restante da stack não mudou: Neon (PostgreSQL 17), Cloudflare (DNS e R2), AWS KMS, Resend e GitHub.

| Serviço | Endereço |
|---|---|
| Web | `https://app.staging.acolira.com.br` |
| API | `https://api.staging.acolira.com.br` (readiness: `/api/v1/health/ready`) |
| Admin | `https://admin.staging.acolira.com.br` |

- O deploy no Northflank é feito pelo painel do Northflank, fora deste repositório. `deploy-staging.yml`, `provision-gcp.sh` e as instruções de Cloud Run abaixo documentam a **estratégia anterior** e não são o caminho atual de publicação.
- Antes de publicar uma revisão que traga migrations, aplicá-las com o papel `acolira_migrator` e conferir o readiness: a API recusa iniciar se o banco divergir do inventário de `assertDatabaseSecurity`.
- Limites do plano gratuito a homologar: pausa por ociosidade e CPU/memória reduzidas afetam o processamento de e-mails e filas após ociosidade e a duração do readiness (limite de 3 s).
- Pendente: registrar aqui como o deploy é feito no Northflank (serviços, origem da imagem, variáveis e segredos), sem incluir valores secretos.

## Estratégia anterior — Cloud Run

Somente dados sintéticos. Cada serviço tem conta/projeto, credenciais e bucket próprios de staging; nada é compartilhado com produção ou com a homologação local. Nenhum plano pago é contratado por estes arquivos.

## Artefatos

| Arquivo | Função |
|---|---|
| `provision-gcp.sh` | APIs, Artifact Registry com limpeza, uma conta de serviço por função, segredos vazios com acesso individual, Workload Identity Federation para o GitHub, alertas de orçamento |
| `../../.github/workflows/deploy-staging.yml` | Deploy manual (`workflow_dispatch` em `main`, com confirmação): imagens, migrations como Cloud Run Job, API, Web/BFF, job de backup, verificação externa |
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
4. **Neon:** como proprietário, rodar `infra/bootstrap.sql` e depois `neon-roles.sql`, e definir as senhas com `\password`. As URLs usam o endpoint direto (sem `-pooler`) e **nenhum parâmetro de conexão**: `postgresql://<papel>:<senha>@<endpoint>/acolira`. O validador da API (`apps/api/src/config/env.ts`) recusa URLs com query string (`?sslmode=…`, `?options=…`). O TLS com verificação de certificado e hostname vem de `DATABASE_SSL=true` + `DATABASE_CA_FILE` (`env/*.yaml`); o backup usa os mesmos dois valores para `PGSSLMODE=verify-full`.
5. **GitHub:** o repositório é privado, e o deploy não depende de revisora obrigatória do GitHub Environment. Criar como **variáveis do repositório** `GCP_PROJECT_ID`, `GCP_REGION` (`us-east5`), `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOYER_SA`, `STAGING_WEB_URL`, `STAGING_API_URL` e `STAGING_SPACE_DOMAIN`. Preencher `env/*.yaml`. O controle do deploy é:
   - disparo manual (`workflow_dispatch`) com a confirmação `staging` digitada;
   - o job só roda a partir de `main`;
   - a federação no GCP só troca o token se `repository`, `ref=refs/heads/main`, `event_name=workflow_dispatch` e `workflow_ref=…/deploy-staging.yml@refs/heads/main` baterem (`provision-gcp.sh`). Uma branch ou outro workflow não obtêm credencial.
6. Executar `deploy-staging` e, como migrator, rodar `backup-grants.sql`. O deployer não altera IAM; uma única vez, como responsável:
   - `gcloud run services add-iam-policy-binding acolira-api --region us-east5 --member allUsers --role roles/run.invoker` (o mesmo para `acolira-web`);
   - `gcloud run jobs add-iam-policy-binding acolira-backup --region us-east5 --member serviceAccount:acolira-scheduler@<projeto>.iam.gserviceaccount.com --role roles/run.invoker`.

   Testar o backup com `gcloud run jobs execute acolira-backup --wait`. Depois agendá-lo diariamente com Cloud Scheduler (conta `acolira-scheduler`).
7. **Cloudflare:**
   - SSL/TLS em "Full (strict)";
   - HSTS progressivo (`max-age=300`, depois `86400`), sem preload;
   - Rocket Loader, Email Obfuscation e qualquer injeção de script desligados, porque quebram a CSP com nonce;
   - cache desligado para documentos e `/api`.

   Medir o IP de origem visto pela API antes de definir `TRUSTED_PROXY_CIDRS`.
8. Executar o roteiro de aceite de `tools/architecture/BETA-READINESS.md` com dados sintéticos.

## Decisões de compatibilidade

- **Workers dentro da API** (e-mails de verificação/recuperação/convite, cleanup): o Cloud Run com cobrança por requisição suspende a CPU entre requisições. A API sobe com `--no-cpu-throttling` (CPU sempre alocada enquanto a instância existe) e `min-instances 0`. Isso **não garante** que a fila seja processada: com `min-instances 0` a instância pode ser encerrada logo depois da requisição que enfileirou o e-mail, e itens pendentes só voltam a andar quando outra requisição acordar a API. Ver pendência obrigatória 4.
- **Custo:** `max-instances 2` limita a escala, **não a cobrança**. Não é teto financeiro: CPU sempre alocada, requisições, saída de rede, Artifact Registry, Secret Manager e jobs são cobrados à parte, e os alertas de orçamento só avisam. O custo real precisa ser medido.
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
2. **Domínio próprio:** `us-east5` **não suporta domain mapping nativo do Cloud Run**. Load balancer não será contratado. Portanto, nesta configuração, API e Web só ficam acessíveis pelos endereços `*.run.app`, sem domínio próprio e sem passar pelo WAF do Cloudflare. Os espaços profissionais usam subdomínios (`<slug>.<domínio>`, via `NEXT_PUBLIC_SPACE_DOMAIN`), que também dependem de domínio próprio. Bloqueio em aberto; nenhuma substituição adotada.
3. **Residência de dados:** com Neon em `aws-us-east-2` e Cloud Run em `us-east5`, os dados ficam fora do Brasil. Mesmo com dados sintéticos no staging, a escolha vale para o Beta real e é uma decisão de LGPD.
4. **Workers após scale-to-zero (homologação obrigatória):** comprovar no Cloud Run que e-mails de verificação, recuperação e convite e o processamento das filas são concluídos quando a instância escala para zero logo depois da requisição. Cenários mínimos: enfileirar e não fazer mais requisições; enfileirar com falha temporária do SMTP; reinício da instância durante o envio. Sem esse aceite, o staging não está homologado.
