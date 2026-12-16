#!/usr/bin/env bash
# Copia de seguridad diaria de PostgreSQL (programar con cron). Conserva 14 días.
set -euo pipefail
DIR=${BACKUP_DIR:-./backups}
mkdir -p "$DIR"
FILE="$DIR/waa-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --clean --if-exists' | gzip > "$FILE"
find "$DIR" -name 'waa-*.sql.gz' -mtime +14 -delete
echo "Backup creado: $FILE"
