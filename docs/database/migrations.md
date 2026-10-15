# Migraciones

> Estado: procedimiento aprobado (Fase 0). Los comandos se vuelven ejecutables en la Fase 1, cuando exista `backend/prisma/`.

## Principios

- **Prisma Migrate** es el único sistema de migraciones. Solo el backend las crea y aplica.
- Cada migración es una carpeta en `backend/prisma/migrations/AAAAMMDDHHMMSS_nombre/` con un `migration.sql` versionado en git. **Nunca** se edita una migración que ya se aplicó en un entorno compartido (staging o producción); se crea otra.
- El mismo PR que cambia `schema.prisma` incluye la migración, los tests afectados y la actualización de `docs/database/`.
- En producción **no** se aplican migraciones automáticamente al arrancar el contenedor. Se aplican con un paso explícito del despliegue (`prisma migrate deploy`), después de un backup.

## Comandos

Desde `backend/` (o con `make` desde la raíz):

| Objetivo | Comando del componente | `make` |
|----------|------------------------|--------|
| Crear una migración nueva a partir de cambios en `schema.prisma` (desarrollo) | `pnpm prisma migrate dev --name <nombre>` | `make db-migrate-new name=<nombre>` |
| Crear la migración **sin aplicarla**, para editar el SQL (restricciones a mano) | `pnpm prisma migrate dev --create-only --name <nombre>` | — |
| Aplicar migraciones pendientes (desarrollo) | `pnpm prisma migrate dev` | `make db-migrate` |
| Aplicar migraciones pendientes (CI, staging, producción) | `pnpm prisma migrate deploy` | `make db-migrate-deploy` |
| Ver el estado | `pnpm prisma migrate status` | `make db-status` |
| Reiniciar la base local (borra todo, aplica todo, corre seeders) | `pnpm prisma migrate reset` | `make db-reset` |
| Regenerar el cliente tipado | `pnpm prisma generate` | (incluido en `install`) |

`make db-reset` pide confirmación y se niega a ejecutarse si `NODE_ENV=production` o si `DATABASE_URL` no apunta a `localhost`/`postgres` (servicio de Docker).

## Restricciones que se escriben a mano

Prisma no declara `CHECK`, índices parciales ni índices únicos parciales. Procedimiento:

1. Cambiar `schema.prisma`.
2. `pnpm prisma migrate dev --create-only --name <nombre>`.
3. Agregar al final de `migration.sql` las sentencias necesarias, con un comentario que apunte a la fila correspondiente de [indexes-and-constraints.md](indexes-and-constraints.md). Ejemplo:

   ```sql
   -- docs/database/indexes-and-constraints.md → review_states_due_idx
   CREATE INDEX "review_states_due_idx"
     ON "review_states" ("user_id", "next_review_at")
     WHERE "is_suspended" = false;
   ```

4. `pnpm prisma migrate dev` para aplicarla.
5. Un test de integración (`test/db/constraints.e2e-spec.ts`) verifica que cada restricción manual existe y rechaza datos inválidos. Así no se pierden si alguien regenera migraciones.

## Revertir

Prisma Migrate no genera migraciones de reversión automáticas. La política es:

- **Desarrollo:** `make db-reset` o borrar la migración no compartida y volver a crearla.
- **Entornos compartidos:** *roll forward*. Se crea una migración nueva que deshace el cambio. Si el cambio fue destructivo, la recuperación es desde backup (procedimiento en `docs/operations/backup-restore.md`, Fase 7).
- Para cambios riesgosos, el PR incluye en su descripción el SQL de reversión manual probado localmente.
- Si una migración falló a mitad en producción: `prisma migrate resolve --rolled-back <migración>` después de corregir manualmente el estado, documentando el incidente.

## Cambios seguros y peligrosos

| Cambio | Riesgo | Cómo hacerlo |
|--------|--------|--------------|
| Agregar tabla | Seguro | Directo. |
| Agregar columna nullable o con `DEFAULT` constante | Seguro | Directo (PostgreSQL 11+ no reescribe la tabla). |
| Agregar columna `NOT NULL` sin default | Peligroso | En tres pasos: agregar nullable → rellenar datos → poner `NOT NULL`. |
| Agregar valor a un `enum` | Seguro | `ALTER TYPE … ADD VALUE` (Prisma lo genera). No se puede usar el valor nuevo en la misma transacción. |
| Quitar o renombrar valor de `enum` | Peligroso | Crear enum nuevo, migrar datos, cambiar la columna, borrar el viejo. |
| Renombrar columna o tabla | Peligroso | Prisma lo interpreta como borrar + crear. Editar el SQL para usar `RENAME`, o hacerlo en dos despliegues (nueva columna + doble escritura + borrar vieja). |
| Borrar columna o tabla | Peligroso | Primero dejar de usarla en el código (un despliegue), luego borrarla (otro). Backup antes. |
| Crear índice en tabla grande | Bloquea escrituras | `CREATE INDEX CONCURRENTLY` en una migración propia (requiere quitar la transacción: migración con una sola sentencia). |
| Cambiar el formato de un JSONB | Peligroso para lectores | Subir `schema_version`, hacer que el código lea ambas versiones, migrar datos en un script, retirar la versión vieja. |

## Convenciones de nombres

- Migraciones: `snake_case` descriptivo en inglés (`add_review_attempts`, `vocabulary_items_add_archived_at`).
- Índices: `<tabla>_<columnas>_idx`; únicas: `<tabla>_<propósito>_key`; checks: `<tabla>_<regla>`.

## Primera migración (Fase 1)

`<timestamp>_init` crea las 15 tablas, todos los enums, claves, índices y las restricciones manuales listadas en [indexes-and-constraints.md](indexes-and-constraints.md). Criterio de aceptación: `make db-reset` funciona dos veces seguidas desde una base vacía y `make test` (integración de base) pasa.
