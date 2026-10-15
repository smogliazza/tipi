# TIPI — backend

Backend de producto en **NestJS + TypeScript + Prisma** sobre PostgreSQL 16. Expone la API pública `/api/v1` y es el único componente que escribe en la base de datos.

> Estado: **esqueleto de la Fase 1**. NestJS 11 con `GET /api/v1/health` y `GET /api/v1/health/ready`, validación de variables de entorno al arrancar, esquema Prisma completo (15 tablas), migración inicial con restricciones manuales y seeders idempotentes. Autenticación y dominio llegan en la Fase 2.

```bash
pnpm install && pnpm db:generate
pnpm start:dev          # http://localhost:3000/api/v1/health
pnpm lint && pnpm typecheck
pnpm test               # unitarios
pnpm test:e2e           # integración (DATABASE_URL_TEST)
pnpm db:migrate         # migraciones (desarrollo)
pnpm db:seed            # idiomas + validación de datos demo
pnpm seed --demo-user   # cuenta demo local
pnpm db:reset           # reinicia la base LOCAL
```

Guía completa: [docs/development/local-setup.md](../docs/development/local-setup.md).

- Arquitectura y límites: [docs/architecture/overview.md](../docs/architecture/overview.md)
- API pública: [docs/architecture/api-contracts.md](../docs/architecture/api-contracts.md)
- Base de datos: [docs/database/](../docs/database/README.md)
- Repetición espaciada: [docs/domain/spaced-repetition.md](../docs/domain/spaced-repetition.md)
- Instrucciones para agentes: [AGENTS.md](AGENTS.md)
