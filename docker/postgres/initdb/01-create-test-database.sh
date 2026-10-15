#!/bin/sh
# Crea la base de tests de integración (DATABASE_URL_TEST) junto a la de desarrollo.
# Solo se ejecuta la primera vez que se inicializa el volumen de datos.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE DATABASE ${POSTGRES_DB}_test OWNER "$POSTGRES_USER";
SQL
