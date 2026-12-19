#!/usr/bin/env bash
# Copia de seguridad diaria (programar con cron): base de datos + archivos entregables. Conserva 14 días.
set -euo pipefail
DIR=${BACKUP_DIR:-./backups}
mkdir -p "$DIR"
STAMP=$(date +%Y%m%d-%H%M%S)
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --clean --if-exists' | gzip > "$DIR/waa-$STAMP.sql.gz"
docker compose exec -T api tar czf - -C /app/storage . > "$DIR/waa-files-$STAMP.tar.gz"
find "$DIR" -name 'waa-*' -mtime +14 -delete
echo "Backup creado: $DIR/waa-$STAMP.sql.gz y $DIR/waa-files-$STAMP.tar.gz"
