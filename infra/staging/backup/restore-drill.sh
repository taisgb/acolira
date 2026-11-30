#!/bin/sh
# Ensaio de restauração de um backup cifrado: decifra com a identidade age (chave privada),
# confere o SHA-256 do dump com verification.json, restaura num PostgreSQL 17 efêmero e
# compara contagem + SHA-256 de todas as tabelas com o manifesto gravado no backup.
# Uso: restore-drill.sh <dir com database.dump.age, verification.json, roles.json> <arquivo de identidade age>
set -eu
umask 077
dir=$1 identity=$2
work=$(mktemp -d)
port=55434
cleanup() {
  "$PG_BIN/pg_ctl" -D "$work/pg" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT INT TERM
age -d -i "$identity" -o "$work/database.dump" "$dir/database.dump.age"
"$PG_BIN/initdb" -D "$work/pg" -U restore_admin --auth=trust --no-instructions >/dev/null
"$PG_BIN/pg_ctl" -D "$work/pg" -w -o "-c listen_addresses=127.0.0.1 -p $port -k $work -c fsync=off" start >/dev/null
DRILL_URL="postgresql://restore_admin@127.0.0.1:$port" \
  node "$(dirname "$0")/restore-drill.mjs" "$work/database.dump" "$dir"
