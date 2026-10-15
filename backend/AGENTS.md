# backend/ — instrucciones para agentes

## Propósito

API pública `/api/v1` de TIPI, dominio del producto y **único dueño de PostgreSQL** (Prisma). Arquitectura: [docs/architecture/overview.md](../docs/architecture/overview.md).

## Límites

- Hace: OAuth y sesiones, autorización por usuario, vocabulario, repetición espaciada, práctica, progreso, caché de traducciones, registro de uso de proveedores, OpenAPI.
- No hace: llamar a proveedores de IA o traducción (eso es `services/language-ai`), renderizar UI.
- Toda llamada al servicio lingüístico pasa por `src/integrations/language-service/` y su respuesta se valida con los JSON Schema de `services/language-ai/contracts/` antes de usarla.
- El planificador (`src/modules/reviews/scheduler/`) es una función pura sin acceso a base, reloj ni configuración global.

## Estructura prevista

```
src/
  main.ts · app.module.ts
  common/        filtros de error, pipes, guards (sesión, CSRF), interceptores, normalizeTerm
  config/        carga y validación de variables de entorno
  modules/       auth · users · preferences · languages · translations · vocabulary · reviews · practice · progress · notifications (Fase 7)
  integrations/language-service/
  generated/     cliente Prisma generado (no editar)
prisma/
  schema.prisma · migrations/ · seed.ts · seed-data/
test/            integración (Supertest + PostgreSQL), factorías, contratos
```

## Comandos (a partir de la Fase 1)

```bash
pnpm install
pnpm start:dev            # desarrollo
pnpm lint && pnpm typecheck
pnpm test                 # unitarios
pnpm test:e2e             # integración (requiere DATABASE_URL_TEST)
pnpm prisma migrate dev   # ver docs/database/migrations.md
pnpm prisma db seed
pnpm openapi:export       # escribe docs/architecture/openapi.json
```

## Reglas

- Cambios en `prisma/schema.prisma` o migraciones → actualizar `docs/database/` en el mismo cambio. Restricciones que Prisma no expresa van en el SQL de la migración y se testean en `test/db/constraints.e2e-spec.ts`.
- Toda consulta de un recurso privado filtra por el `userId` autenticado; recursos ajenos → `404`. Cada endpoint privado tiene test de acceso cruzado.
- Prohibido `$queryRawUnsafe`. Usar `Prisma.sql` si hace falta SQL.
- Errores con el formato común (`{ error: { code, message, details?, requestId } }`).
- No registrar textos del usuario, tokens ni claves en logs.

## No editar a mano

`src/generated/**`, migraciones ya aplicadas en entornos compartidos, `pnpm-lock.yaml`.
