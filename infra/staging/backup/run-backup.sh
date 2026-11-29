#!/bin/sh
# Backup verificado: dump do staging com identidade dedicada, restauração num
# PostgreSQL 17 efêmero dentro do próprio job, comparação de todas as tabelas
# (contagem + SHA-256) e upload do dump cifrado com age para o bucket de backups.
# Nada é escrito fora do diretório temporário; o servidor efêmero é encerrado no fim.
# BACKUP_LOCAL_DIR (somente ensaios): grava o resultado cifrado nesse diretório em vez de enviar ao R2.
set -eu
umask 077
: "${BACKUP_SOURCE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}"
if [ -z "${BACKUP_LOCAL_DIR:-}" ]; then
  : "${BACKUP_BUCKET:?}" "${BACKUP_R2_ACCOUNT_ID:?}" "${BACKUP_R2_ACCESS_KEY_ID:?}" "${BACKUP_R2_SECRET_ACCESS_KEY:?}"
fi
work=$(mktemp -d)
port=55433
cleanup() {
  "$PG_BIN/pg_ctl" -D "$work/pg" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT INT TERM
"$PG_BIN/initdb" -D "$work/pg" -U restore_admin --auth=trust --no-instructions >/dev/null
"$PG_BIN/pg_ctl" -D "$work/pg" -w -o "-c listen_addresses=127.0.0.1 -p $port -k $work -c fsync=off" start >/dev/null
mkdir -m 700 "$work/out"
RESTORE_URL="postgresql://restore_admin@127.0.0.1:$port/acolira_restore_job" \
  node ./backup-job/verify.mjs "$work/out"
age -r "$BACKUP_AGE_RECIPIENT" -o "$work/out/database.dump.age" "$work/out/database.dump"
rm -f "$work/out/database.dump"
if [ -n "${BACKUP_LOCAL_DIR:-}" ]; then
  cp "$work/out/database.dump.age" "$work/out/verification.json" "$work/out/roles.json" "$BACKUP_LOCAL_DIR/"
else
  node ./backup-job/upload.mjs "$work/out"
fi
echo '{"code":"VERIFIED_BACKUP_OK"}'
