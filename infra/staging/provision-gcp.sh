#!/usr/bin/env bash
# Provisiona o projeto GCP de STAGING do Acolira (Cloud Run + Jobs + Scheduler).
# Executar pela responsável, autenticada no gcloud, num projeto dedicado só ao staging.
# Não cria segredos com valor: os valores entram depois por stdin (ver README.md).
# Não contrata planos. O orçamento só gera alertas, e max-instances só limita a escala:
# nenhum dos dois é teto de cobrança.
set -euo pipefail
: "${PROJECT_ID:?defina PROJECT_ID}" "${BILLING_ACCOUNT:?defina BILLING_ACCOUNT}" "${GITHUB_REPO:=taisgb/acolira}"
REGION="${REGION:-us-east5}"           # Columbus (Ohio), mesma área do Neon aws-us-east-2 (acolira-staging)
REPO=acolira
BUDGET_AMOUNT="${BUDGET_AMOUNT:-100}"   # na moeda da conta de faturamento
gc() { gcloud --project "$PROJECT_ID" --quiet "$@"; }

gc services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  cloudscheduler.googleapis.com iamcredentials.googleapis.com sts.googleapis.com billingbudgets.googleapis.com

gc artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 ||
  gc artifacts repositories create "$REPO" --location "$REGION" --repository-format docker
# Guarda só as 5 imagens mais recentes de cada nome (franquia de 0,5 GB do Artifact Registry).
cat > /tmp/acolira-ar-policy.json <<'JSON'
[{"name":"keep-recent","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":5}},
 {"name":"delete-old","action":{"type":"Delete"},"condition":{"tagState":"ANY","olderThan":"0s"}}]
JSON
gc artifacts repositories set-cleanup-policies "$REPO" --location "$REGION" --policy /tmp/acolira-ar-policy.json --no-dry-run

# Uma identidade por função; nenhuma tem papel de projeto amplo.
for sa in api web migrate backup scheduler deployer; do
  gc iam service-accounts describe "acolira-$sa@$PROJECT_ID.iam.gserviceaccount.com" >/dev/null 2>&1 ||
    gc iam service-accounts create "acolira-$sa" --display-name "Acolira staging $sa"
done
SA() { echo "acolira-$1@$PROJECT_ID.iam.gserviceaccount.com"; }

# Segredos (vazios) e quem pode lê-los.
declare -A SECRETS=(
  [database-url]=api [jwt-secret-base64]=api [smtp-password]=api
  [r2-access-key-id]=api [r2-secret-access-key]=api
  [aws-access-key-id]=api [aws-secret-access-key]=api
  [bff-origin-secret]="api web migrate"
  [migration-database-url]=migrate
  [backup-source-url]=backup [backup-r2-access-key-id]=backup [backup-r2-secret-access-key]=backup
)
for name in "${!SECRETS[@]}"; do
  gc secrets describe "$name" >/dev/null 2>&1 || gc secrets create "$name" --replication-policy automatic
  for who in ${SECRETS[$name]}; do
    gc secrets add-iam-policy-binding "$name" --member "serviceAccount:$(SA "$who")" --role roles/secretmanager.secretAccessor >/dev/null
  done
done

# Deploy pelo GitHub Actions via Workload Identity Federation (sem chave JSON). O repositório
# é privado e não usa revisora obrigatória do GitHub Environment; a federação só aceita o
# workflow deploy-staging.yml de main, disparado manualmente (workflow_dispatch).
PN=$(gcloud projects describe "$PROJECT_ID" --format 'value(projectNumber)')
WIF_MAPPING='google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.workflow_ref=assertion.workflow_ref,attribute.event_name=assertion.event_name'
WIF_CONDITION="assertion.repository=='$GITHUB_REPO' && assertion.ref=='refs/heads/main' && assertion.event_name=='workflow_dispatch' && assertion.workflow_ref=='$GITHUB_REPO/.github/workflows/deploy-staging.yml@refs/heads/main'"
gc iam workload-identity-pools describe github --location global >/dev/null 2>&1 ||
  gc iam workload-identity-pools create github --location global
if gc iam workload-identity-pools providers describe github --location global --workload-identity-pool github >/dev/null 2>&1; then
  gc iam workload-identity-pools providers update-oidc github --location global --workload-identity-pool github \
    --attribute-mapping "$WIF_MAPPING" --attribute-condition "$WIF_CONDITION"
else
  gc iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "$WIF_MAPPING" --attribute-condition "$WIF_CONDITION"
fi
gc iam service-accounts add-iam-policy-binding "$(SA deployer)" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO" >/dev/null
# Menor privilégio do deployer: criar revisões de serviços e jobs (run.developer, sem alterar
# IAM), enviar imagens só a este repositório e agir somente como as quatro contas de runtime.
# O deploy não usa --allow-unauthenticated; o acesso público é concedido uma vez pela responsável.
gc projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$(SA deployer)" --role roles/run.developer >/dev/null
gc artifacts repositories add-iam-policy-binding "$REPO" --location "$REGION" --member "serviceAccount:$(SA deployer)" --role roles/artifactregistry.writer >/dev/null
for who in api web migrate backup; do
  gc iam service-accounts add-iam-policy-binding "$(SA "$who")" --member "serviceAccount:$(SA deployer)" --role roles/iam.serviceAccountUser >/dev/null
done
# O agendador recebe run.invoker somente no job acolira-backup, depois do primeiro deploy (README, passo 6).

# Alertas de orçamento (50/90/100%). Alerta não bloqueia gasto, e max-instances não garante valor máximo.
gcloud billing budgets list --billing-account "$BILLING_ACCOUNT" --format 'value(displayName)' | grep -qx acolira-staging ||
  gcloud billing budgets create --billing-account "$BILLING_ACCOUNT" --display-name acolira-staging \
    --filter-projects "projects/$PROJECT_ID" --budget-amount "$BUDGET_AMOUNT" \
    --threshold-rule percent=0.5 --threshold-rule percent=0.9 --threshold-rule percent=1.0

echo "Provisionado. Workload provider: projects/$PN/locations/global/workloadIdentityPools/github/providers/github"
echo "Deployer: $(SA deployer)"
