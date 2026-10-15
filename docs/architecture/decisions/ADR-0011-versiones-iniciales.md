# ADR-0011 — Versiones iniciales de frameworks y herramientas

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

Al crear los esqueletos de la Fase 1 (2026-10-15) había, para varias piezas del stack, una versión mayor nueva publicada hace poco o todavía en *release candidate*. [ADR-0010](ADR-0010-herramientas-y-gestores.md) fija las herramientas, pero no sus versiones. Hace falta elegirlas con criterio y dejar escrito cuándo revisarlas.

## Opciones consideradas

| Pieza | Última publicada | Alternativa | Observación |
|-------|------------------|-------------|-------------|
| NestJS | 12.1 (`latest`) | 11.2 (`legacy`) | Nest 12 se publica **solo como ESM** (`"type": "module"`). Jest, que fija ADR-0010, sigue con soporte ESM experimental, y Prisma genera su cliente en CommonJS para Nest. |
| TypeScript | 7.0 (reescritura nativa) | 5.9 | `typescript-eslint` 8.71 admite `<6.1` y `ts-jest` 29 admite `<7`: con TS 7 no hay lint ni tests. |
| Prisma | 8.0.0-rc (`latest` apunta a una RC) | 7.10 (estable) | No se adopta una RC como base. |
| pnpm | 12.11 (Corepack por defecto) | 10.34 | Corepack no logró instalar pnpm 12 en el entorno del agente (falta `bin/pnpm.cjs` en el paquete descargado); pnpm 10 funciona. |
| ESLint | 10.12 | 9.39 (en mantenimiento) | `typescript-eslint` ya admite ESLint 10. |

## Decisión

| Componente | Versión |
|------------|---------|
| Node.js | 22 LTS (`.nvmrc`, `engines`) |
| pnpm | 10.34.7, fijado con `packageManager` en cada `package.json` |
| NestJS | 11.2 (CommonJS) |
| Prisma | 7.10, generador `prisma-client` (cliente TypeScript en `src/generated/prisma`, `moduleFormat = "cjs"`) con *driver adapter* `@prisma/adapter-pg` |
| TypeScript | 5.9 (backend y frontend) |
| Jest / ts-jest | 30 / 29 |
| ESLint / typescript-eslint | 10 / 8.71 (config plana) |
| React / Vite / Vitest | 19.3 / 8.3 / 5.0 |
| TanStack Query | 5 |
| Python | ≥ 3.12 (verificado con 3.13) |
| FastAPI / Pydantic / pydantic-settings | 0.143 / 2.14 / 2.16 |
| Ruff / mypy / pytest | 0.17 / 2.4 / 9.1 |
| PostgreSQL | 16 (`postgres:16-alpine`) |

Los lockfiles (`pnpm-lock.yaml`, `uv.lock`) fijan las versiones exactas.

## Consecuencias

- Prisma 7 trae cambios que hay que conocer (documentados en [migrations.md](../../database/migrations.md)): la URL de la base se configura en `backend/prisma.config.ts` y no en `schema.prisma`; la CLI no lee `.env` por sí sola (lo carga `prisma.config.ts`); el cliente necesita el *driver adapter*; `prisma migrate reset` ya no ejecuta el seeder.
- **Revisar** esta decisión al empezar la Fase 6, o antes si una dependencia deja de recibir parches de seguridad: migrar a NestJS 12 (ESM) cuando Jest tenga soporte ESM estable o si se adopta otro runner de tests mediante un ADR; pasar a TypeScript 7 cuando `typescript-eslint` y `ts-jest` lo admitan; evaluar Prisma 8 cuando salga estable.
