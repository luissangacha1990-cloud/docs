#!/usr/bin/env bash
# Restauración: detiene api/worker, restaura el volcado y vuelve a arrancar.
set -euo pipefail
FILE=${1:?uso: restore.sh backups/waa-AAAAMMDD-HHMMSS.sql.gz}
docker compose stop api worker
gunzip -c "$FILE" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
docker compose start api worker
echo "Restaurado desde $FILE"
