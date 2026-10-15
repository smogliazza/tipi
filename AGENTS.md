# Instrucciones para agentes de IA

Este archivo es breve a propósito. El contexto profundo está en [`docs/`](docs/README.md). No dependas de conversaciones previas: si algo no está documentado, preguntá o documentalo.

## Qué es este repositorio

Monorepo de TIPI (aprendizaje de vocabulario: traducir → guardar → practicar → recordar). Estado y fases: [docs/development/implementation-plan.md](docs/development/implementation-plan.md).

| Carpeta | Componente | Instrucciones propias |
|---------|-----------|-----------------------|
| `frontend/` | React + TS + Vite | [frontend/AGENTS.md](frontend/AGENTS.md) |
| `backend/` | NestJS + Prisma (API pública, dominio, **dueño de PostgreSQL**) | [backend/AGENTS.md](backend/AGENTS.md) |
| `services/language-ai/` | Python + FastAPI (generación lingüística, **sin base de datos**) | [services/language-ai/AGENTS.md](services/language-ai/AGENTS.md) |
| `docs/` | Documentación | — |

## Límites que no se cruzan

1. **Solo el backend escribe en PostgreSQL** y solo Prisma crea migraciones. El servicio Python no recibe `DATABASE_URL`.
2. **La repetición espaciada vive en NestJS.** Ni el frontend ni Python calculan fechas de repaso ni deciden la corrección final.
3. **El frontend solo habla con `/api/v1`.** Nunca con Python ni con proveedores externos. Nunca contiene secretos.
4. **Python solo habla con NestJS** (red interna + `X-Internal-Token`) y con proveedores externos.
5. **No agregar** microservicios, colas, Kubernetes ni serverless sin un ADR aprobado.
6. **No entrenar ni construir modelos de IA.** Reutilizar proveedores vía adaptadores.

## Ciclo de trabajo

1. Leé este archivo, el `AGENTS.md` del componente y los documentos de `docs/` relacionados con la tarea.
2. Proponé un plan pequeño con criterios de aceptación.
3. Cambiá una capa o funcionalidad coherente por vez. Sin refactors masivos no pedidos.
4. Ejecutá formato, lint, tipos y tests relevantes (`make lint typecheck test` o los del componente).
5. Actualizá documentación, contratos y tests **en el mismo cambio** cuando cambie el comportamiento:
   - `schema.prisma` o migraciones → `docs/database/` completa.
   - Endpoints públicos → OpenAPI exportado + `docs/architecture/api-contracts.md`.
   - Contrato interno → JSON Schema exportado + fixtures + `docs/architecture/language-service-contract.md`.
   - Decisión técnica relevante → nuevo ADR en `docs/architecture/decisions/`.
6. Informá qué archivos cambiaste, qué comandos ejecutaste y **sus resultados reales**. Nunca digas que un test pasó si no lo ejecutaste.

## Comandos

```bash
make install      # dependencias de los tres componentes
make up           # docker compose up -d --build
make dev          # modo desarrollo sin Docker
make test         # todas las suites
make lint         # lint de todo
make typecheck    # tipos de todo
make db-migrate   # migraciones (desarrollo)
make db-seed      # seeders idempotentes
make db-reset     # reinicia la base LOCAL (pide confirmación; YES=1 para omitirla)
make contracts    # regenera artefactos derivados (Fase 1: copia del diccionario demo)
```

Con `DOCKER=1`, los objetivos `make db-*` corren dentro del contenedor `backend`.

## Archivos que no se editan a mano

- `backend/prisma/migrations/**` ya aplicadas en entornos compartidos (crear una nueva).
- `docs/architecture/openapi.json`, `frontend/src/lib/api/schema.d.ts`, `services/language-ai/contracts/*.schema.json` (generados por `make contracts`).
- Lockfiles (`pnpm-lock.yaml`, `uv.lock`) salvo vía el gestor de paquetes.

## Convenciones

- Código, identificadores y nombres de base de datos en **inglés**; documentación e interfaz en **español rioplatense**.
- Commits: Conventional Commits (`feat(backend): …`). Ver [CONTRIBUTING.md](CONTRIBUTING.md).
- Fechas en UTC en la base y en la API; zona del usuario solo al mostrar.
- Nunca registrar en logs textos completos del usuario, tokens ni claves.
- Si falta una credencial externa: adaptador + modo demo **identificado**. Nunca simular una llamada real.
- No dejar botones o pantallas que aparenten funcionar sin hacerlo.
