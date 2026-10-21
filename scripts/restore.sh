#!/usr/bin/env bash
# Restaura un backup de PostgreSQL (docs/operations/backup-restore.md).
#
#   scripts/restore.sh backups/tipi-20261020T030000Z.dump            # restaura en producción (pide confirmación)
#   scripts/restore.sh --check backups/tipi-20261020T030000Z.dump    # prueba: restaura en una base aparte y cuenta filas
#
# La restauración real detiene backend y web, reemplaza la base completa y los vuelve a levantar.
set -euo pipefail
cd "$(dirname "$0")/.."

CHECK=false
if [ "${1:-}" = "--check" ]; then CHECK=true; shift; fi
DUMP=${1:?Uso: scripts/restore.sh [--check] <archivo.dump>}
[ -f "$DUMP" ] || { echo "No existe $DUMP" >&2; exit 1; }

COMPOSE_FILE=${COMPOSE_FILE:-compose.prod.yaml}
ENV_FILE=${ENV_FILE:-.env.prod}
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE" >&2; exit 1; }
. scripts/lib/env.sh
POSTGRES_USER=$(env_value "$ENV_FILE" POSTGRES_USER)
POSTGRES_DB=$(env_value "$ENV_FILE" POSTGRES_DB)
SITE_ADDRESS=$(env_value "$ENV_FILE" SITE_ADDRESS)
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }
psql_admin() { compose exec -T postgres psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres "$@"; }

if $CHECK; then
  SCRATCH="${POSTGRES_DB}_restore_check"
  psql_admin -c "DROP DATABASE IF EXISTS \"$SCRATCH\"" -c "CREATE DATABASE \"$SCRATCH\""
  compose exec -T postgres pg_restore --username "$POSTGRES_USER" --dbname "$SCRATCH" --no-owner --exit-on-error < "$DUMP"
  compose exec -T postgres psql --username "$POSTGRES_USER" --dbname "$SCRATCH" -At -c "
    SELECT 'migraciones: ' || count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL
    UNION ALL SELECT 'usuarios: ' || count(*) FROM users
    UNION ALL SELECT 'palabras: ' || count(*) FROM vocabulary_items
    UNION ALL SELECT 'respuestas: ' || count(*) FROM review_attempts"
  psql_admin -c "DROP DATABASE \"$SCRATCH\""
  echo "Prueba de restauración correcta: $DUMP"
  exit 0
fi

echo "Vas a REEMPLAZAR la base \"$POSTGRES_DB\" con $DUMP. Se pierde todo lo escrito después del backup."
if [ "${YES:-}" != "1" ]; then
  read -r -p "Escribí RESTAURAR para continuar: " answer
  [ "$answer" = "RESTAURAR" ] || { echo "Cancelado."; exit 1; }
fi
compose stop web backend
psql_admin -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$POSTGRES_DB' AND pid <> pg_backend_pid()" \
  -c "DROP DATABASE \"$POSTGRES_DB\"" -c "CREATE DATABASE \"$POSTGRES_DB\""
compose exec -T postgres pg_restore --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --no-owner --exit-on-error < "$DUMP"
compose up -d backend web
echo "Restauración terminada. Revisá https://$SITE_ADDRESS/api/v1/health/ready"
