#!/usr/bin/env bash
# Backup de PostgreSQL en producción (docs/operations/backup-restore.md).
#
#   scripts/backup.sh                  # usa compose.prod.yaml y .env.prod
#   ENV_FILE=.env.otro scripts/backup.sh
#
# Formato custom de pg_dump (comprimido, restaurable con pg_restore). Borra los backups
# locales más viejos que BACKUP_RETENTION_DAYS. Copiarlos fuera del servidor es parte del
# procedimiento (ver el documento): un backup en el mismo disco no protege de perderlo.
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE_FILE=${COMPOSE_FILE:-compose.prod.yaml}
ENV_FILE=${ENV_FILE:-.env.prod}
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE" >&2; exit 1; }
. scripts/lib/env.sh
POSTGRES_USER=$(env_value "$ENV_FILE" POSTGRES_USER)
POSTGRES_DB=$(env_value "$ENV_FILE" POSTGRES_DB)
BACKUP_DIR=$(env_value "$ENV_FILE" BACKUP_DIR)
BACKUP_RETENTION_DAYS=$(env_value "$ENV_FILE" BACKUP_RETENTION_DAYS)

BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION=${BACKUP_RETENTION_DAYS:-14}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
TARGET="$BACKUP_DIR/tipi-$STAMP.dump"

mkdir -p "$BACKUP_DIR"
trap 'rm -f "$TARGET.partial"' EXIT
chmod 700 "$BACKUP_DIR"
umask 077
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T postgres \
  pg_dump --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --format custom --no-owner --compress 6 \
  > "$TARGET.partial"
mv "$TARGET.partial" "$TARGET"

# Comprobación mínima: pg_restore puede leer el índice del archivo.
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T postgres pg_restore --list < "$TARGET" > /dev/null

find "$BACKUP_DIR" -name 'tipi-*.dump' -type f -mtime "+$RETENTION" -print -delete
echo "Backup listo: $TARGET ($(du -h "$TARGET" | cut -f1))"
