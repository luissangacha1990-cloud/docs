#!/usr/bin/env bash
# Restauración: detiene el worker, restaura la base y (si se indica) los archivos, y vuelve a arrancar.
# Uso: deploy/restore.sh backups/waa-AAAAMMDD-HHMMSS.sql.gz [backups/waa-files-AAAAMMDD-HHMMSS.tar.gz]
set -euo pipefail
DB=${1:?uso: restore.sh backups/waa-FECHA.sql.gz [backups/waa-files-FECHA.tar.gz]}
FILES=${2:-}
docker compose stop worker
gunzip -c "$DB" | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
if [ -n "$FILES" ]; then
  docker compose exec -T api sh -c 'find /app/storage -mindepth 1 -delete && tar xzf - -C /app/storage' < "$FILES"
fi
docker compose restart api
docker compose start worker
echo "Restaurado desde $DB ${FILES:+y $FILES}"
