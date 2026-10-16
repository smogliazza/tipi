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

## Comandos

```bash
pnpm install && pnpm db:generate
pnpm start:dev            # desarrollo
pnpm lint && pnpm typecheck
pnpm test                 # unitarios
pnpm test:e2e             # integración (requiere DATABASE_URL_TEST)
pnpm db:migrate           # prisma migrate dev; ver docs/database/migrations.md
pnpm db:seed              # prisma db seed (idempotente)
pnpm db:reset             # solo base LOCAL; pide confirmación
pnpm openapi:export       # escribe docs/architecture/openapi.json (usa ts-node: tsx no emite metadatos de decoradores)
```

Prisma 7: la URL de la base está en `prisma.config.ts` (que carga el `.env` de la raíz), el cliente se importa desde `src/generated/prisma/client` y usa `@prisma/adapter-pg`. `prisma migrate reset` no corre el seeder. Si sos un agente, `prisma migrate reset` exige el consentimiento explícito de la persona usuaria: pedilo, no lo esquives.

## Reglas

- Cambios en `prisma/schema.prisma` o migraciones → actualizar `docs/database/` en el mismo cambio. Restricciones que Prisma no expresa van en el SQL de la migración y se testean en `test/db/constraints.e2e-spec.ts`.
- Toda consulta de un recurso privado filtra por el `userId` autenticado; recursos ajenos → `404`. Cada endpoint privado tiene test de acceso cruzado.
- Prohibido `$queryRawUnsafe`. Usar `Prisma.sql` si hace falta SQL.
- Errores con el formato común (`{ error: { code, message, details?, requestId } }`): lanzar `Errors.*` / `AppError` de `src/common/errors/`.
- Toda ruta es privada por defecto (`AuthGuard` global). Las públicas llevan `@Public()`; las de login, además `@LoginRoute()`. El usuario actual se obtiene con `@CurrentAuth()`. Las escrituras por cookie pasan por `CsrfGuard`.
- La hora actual se obtiene del servicio `Clock` (inyectable), nunca con `new Date()` en la lógica de dominio.
- DTOs con `class-validator` + `@nestjs/swagger`; después de cambiar un endpoint, `make contracts` (un test falla si `openapi.json` queda desactualizado).
- Google se usa a través del puerto `GoogleIdentityProvider`; los tests usan `test/support/fake-google.ts`. Ningún test llama a Google.
- No registrar textos del usuario, tokens ni claves en logs.

## No editar a mano

`src/generated/**`, migraciones ya aplicadas en entornos compartidos, `pnpm-lock.yaml`.
