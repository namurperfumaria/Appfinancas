#!/usr/bin/env bash
# Aplica supabase/schema.sql + seed.sql num Postgres local temporário e roda os testes de RLS
# (supabase/tests/rls.sql). Requer Postgres 15+ (initdb/pg_ctl/psql). Uso: npm run test:rls
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/initdb" ] || { echo "Postgres não encontrado (defina PGBIN)."; exit 1; }
TMP="$(mktemp -d)"
PORT="${PGPORT_TESTE:-54329}"
RUNAS=()
if [ "$(id -u)" = "0" ]; then
  id postgres >/dev/null 2>&1 || { echo "Rodando como root: é preciso o usuário 'postgres'."; exit 1; }
  chown postgres "$TMP"
  RUNAS=(runuser -u postgres --)
fi
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
PSQL=("${RUNAS[@]}" "$PGBIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$TMP" -p "$PORT" -U postgres)
"${PSQL[@]}" -c "create database teste" >/dev/null
run() { PGOPTIONS="-c client_min_messages=warning" "${PSQL[@]}" -d teste -f "$1"; }
cp -r "$ROOT/supabase" "$TMP/sql" && chmod -R a+r "$TMP/sql"
run "$TMP/sql/tests/auth-stub.sql"
run "$TMP/sql/schema.sql"
run "$TMP/sql/schema.sql"   # idempotência: aplicar de novo não pode falhar
run "$TMP/sql/seed.sql"
run "$TMP/sql/tests/pgcrypto-stub.sql"
run "$TMP/sql/whatsapp.sql"
run "$TMP/sql/whatsapp.sql"   # idempotência
run "$TMP/sql/atalho.sql"
run "$TMP/sql/atalho.sql"   # idempotência
run "$TMP/sql/tests/grants.sql"
"${PSQL[@]}" -d teste -c "select count(*) as categorias from public.categoria" -t | xargs echo "Categorias no seed:"
"${PSQL[@]}" -d teste -o /dev/null -f "$TMP/sql/tests/rls.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /"
"${PSQL[@]}" -d teste -o /dev/null -f "$TMP/sql/tests/whatsapp.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /"
"${PSQL[@]}" -d teste -o /dev/null -f "$TMP/sql/tests/atalho.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /"
