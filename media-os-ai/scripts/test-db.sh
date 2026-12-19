#!/usr/bin/env bash
# Ejecuta las pruebas de base de datos contra PostgreSQL real.
#  - Si TEST_DATABASE_URL está definida, se usa ese servidor (debe ser desechable).
#  - Si no, se crea un clúster temporal de PostgreSQL (requiere initdb/pg_ctl >= 15).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  exec pnpm --dir "$ROOT/tests" test:db
fi

PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
if [[ -z "$PG_BIN" || ! -x "$PG_BIN/initdb" ]]; then
  PG_BIN="$(dirname "$(command -v initdb || true)")"
fi
[[ -x "$PG_BIN/initdb" ]] || { echo "No se encontró initdb. Instala PostgreSQL o define TEST_DATABASE_URL."; exit 1; }

TMP="$(mktemp -d)"
PORT="${TEST_PG_PORT:-54329}"
RUN=()
if [[ "$(id -u)" == "0" ]]; then
  chown postgres "$TMP"
  RUN=(runuser -u postgres --)
fi

cleanup() {
  "${RUN[@]}" "$PG_BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

"${RUN[@]}" "$PG_BIN/initdb" -D "$TMP/data" -U postgres --auth=trust -E UTF8 >/dev/null
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null

export PGHOST="$TMP" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
pnpm --dir "$ROOT/tests" test:db
