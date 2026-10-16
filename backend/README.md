# TIPI — backend

Backend de producto en **NestJS + TypeScript + Prisma** sobre PostgreSQL 16. Expone la API pública `/api/v1` y es el único componente que escribe en la base de datos.

> Estado: **Fase 2**. Salud, autenticación (Google OAuth con PKCE, sesiones opacas con cookie + CSRF, Bearer móvil, cuentas demo efímeras), `/me`, `/preferences` y `/languages`; formato común de errores, validación, `helmet`, rate limiting, logs estructurados y OpenAPI en `/api/docs`. Vocabulario, traducción y práctica llegan en las Fases 3–5.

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
pnpm openapi:export     # docs/architecture/openapi.json
```

Guía completa: [docs/development/local-setup.md](../docs/development/local-setup.md).

- Arquitectura y límites: [docs/architecture/overview.md](../docs/architecture/overview.md)
- API pública: [docs/architecture/api-contracts.md](../docs/architecture/api-contracts.md)
- Base de datos: [docs/database/](../docs/database/README.md)
- Repetición espaciada: [docs/domain/spaced-repetition.md](../docs/domain/spaced-repetition.md)
- Instrucciones para agentes: [AGENTS.md](AGENTS.md)
