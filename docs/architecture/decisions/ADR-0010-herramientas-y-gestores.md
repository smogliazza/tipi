# ADR-0010 — Gestores de paquetes, versiones y convenciones de herramientas

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

Hace falta fijar herramientas para que cualquier persona o agente pueda instalar, probar y levantar el proyecto con los mismos comandos.

## Decisión

| Ámbito | Herramienta / versión |
|--------|----------------------|
| Node.js | 22 LTS (archivo `.nvmrc` en `frontend/` y `backend/`) |
| Gestor Node | pnpm (vía Corepack), un lockfile por componente |
| Python | 3.12+ (el servicio declara `requires-python = ">=3.12"`) |
| Gestor Python | `uv` (instalación, entorno virtual, lockfile `uv.lock`) |
| Lint/formato Python | Ruff (lint + formato); tipado con mypy en modo estricto para `app/` |
| Tests Python | pytest + httpx (cliente de FastAPI) |
| Lint/formato TS | ESLint + Prettier |
| Tests backend | Jest (convención de NestJS) + Supertest; tests de integración contra una base PostgreSQL real de test |
| Tests frontend | Vitest + Testing Library; Playwright (E2E, Fase 6) |
| Base de datos | PostgreSQL 16 |
| Contenedores | Docker Compose v2 (`compose.yaml`) |
| Orquestación de comandos | `Makefile` en la raíz con objetivos `install`, `dev`, `test`, `lint`, `typecheck`, `db-migrate`, `db-seed`, `db-reset`, `contracts`. Cada objetivo llama a los comandos nativos del componente, que también se documentan para quien no use `make` (por ejemplo, en Windows sin WSL). |
| Convención de commits | Conventional Commits en español o inglés (`feat(backend): …`). Ver [CONTRIBUTING.md](../../../CONTRIBUTING.md). |

## Consecuencias

- No hay un único `package.json` en la raíz; cada componente es autónomo.
- Los Dockerfiles viven en `docker/<componente>/Dockerfile` y usan el contexto de la carpeta del componente.
