# Migraciones

> Estado: implementado y verificado en la Fase 1 con Prisma 7.10 ([ADR-0011](../architecture/decisions/ADR-0011-versiones-iniciales.md)).

## Principios

- **Prisma Migrate** es el único sistema de migraciones. Solo el backend las crea y aplica.
- Cada migración es una carpeta en `backend/prisma/migrations/AAAAMMDDHHMMSS_nombre/` con un `migration.sql` versionado en git. **Nunca** se edita una migración que ya se aplicó en un entorno compartido (staging o producción); se crea otra.
- El mismo PR que cambia `schema.prisma` incluye la migración, los tests afectados y la actualización de `docs/database/`.
- En producción **no** se aplican migraciones automáticamente al arrancar el contenedor. Se aplican con un paso explícito del despliegue (`prisma migrate deploy`), después de un backup.

## Prisma 7: lo que cambia respecto de versiones anteriores

- La conexión se configura en `backend/prisma.config.ts` (`datasource.url`), no en `schema.prisma`. Ese archivo también carga el `.env` de la raíz del monorepo, porque la CLI de Prisma 7 ya no lo lee sola. Las variables ya definidas en el entorno (Docker Compose, CI) tienen prioridad.
- El cliente se genera como código TypeScript en `backend/src/generated/prisma/` (generador `prisma-client`, no versionado) y se conecta con el *driver adapter* `@prisma/adapter-pg`.
- `prisma migrate reset` **ya no ejecuta el seeder**: `make db-reset` lo ejecuta aparte.
- Cuando lo ejecuta un agente de IA, `prisma migrate reset` se niega a correr sin el consentimiento explícito de la persona usuaria (ver [troubleshooting](../development/troubleshooting.md#prisma-migrate-reset-se-niega-a-correr-cuando-lo-ejecuta-un-agente-de-ia)).
- `prisma migrate dev` crea una base temporal (*shadow database*) para comparar: el usuario de PostgreSQL necesita permiso `CREATEDB` en desarrollo (el usuario del contenedor lo tiene).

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

`make db-reset` (script `backend/scripts/db-reset.ts`) pide confirmación (salvo `YES=1` / `--yes`), se niega a ejecutarse si `NODE_ENV=production` o si `DATABASE_URL` no apunta a `localhost`, `127.0.0.1`, `::1` o `postgres` (servicio de Docker), y después de `prisma migrate reset --force` ejecuta `prisma db seed`. Con `DOCKER=1`, cualquier objetivo `make db-*` corre dentro del contenedor `backend`.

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
5. Un test de integración (`test/db/constraints.e2e-spec.ts`) verifica que cada restricción manual existe y rechaza datos inválidos. Así no se pierden si alguien regenera migraciones. Si agregás o quitás un `CHECK`, actualizá la lista `DOCUMENTED_CHECKS` del test y la tabla de [indexes-and-constraints.md](indexes-and-constraints.md): el test exige que coincidan exactamente.

Verificado en la Fase 1: después de aplicar la migración inicial, `prisma migrate dev --create-only` genera una migración **vacía**; es decir, Prisma no intenta borrar los índices parciales ni las restricciones `CHECK` escritas a mano.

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

`20261015202956_init` crea las 15 tablas, los 15 enums, claves, índices y, al final del archivo, las restricciones manuales listadas en [indexes-and-constraints.md](indexes-and-constraints.md) (34 `CHECK`, 1 índice único parcial y 3 índices parciales), cada una con un comentario que apunta a su fila. Criterio de aceptación: `make db-reset` funciona dos veces seguidas desde una base vacía y `make test` (integración de base) pasa. Resultados en el [informe de la Fase 1](../development/phase-reports.md).

## Migraciones posteriores

| Migración | Fase | Qué hace |
|-----------|------|----------|
| `20261020002014_exercise_reports` | 6 | Enum `exercise_report_reason`, tabla `exercise_reports` (FKs en cascada, única por persona y ejercicio, dos índices) y el `CHECK exercise_reports_comment_not_blank` escrito a mano. Aditiva: no toca datos existentes. Verificado que después `prisma migrate dev --create-only` no genera diferencias. |
| `20261120143417_pista_definicion` | PRD-03 | Enum `hint_kind`; columnas `vocabulary_items.definition` y `definition_requested_at` (nulas), `practice_session_items.hint_kind` (nula) y `review_attempts.hint_revealed` (`false` por defecto). Aditiva: no toca datos existentes. |
| `20261020010323_push_subscriptions` | 7 | Columna `user_preferences.last_reminder_on` (`date`, nula), tabla `push_subscriptions` (única por `endpoint`, índice por usuario, cascada) y los `CHECK` `push_subscriptions_endpoint_https` y `push_subscriptions_failure_count`. Aditiva. |
