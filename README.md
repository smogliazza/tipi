# TIPI

**Traducí algo hoy. Practicalo para recordarlo.**

TIPI es una aplicación web de aprendizaje de vocabulario que conecta la traducción con la práctica: buscás una palabra, entendés sus sentidos con ejemplos naturales, la guardás y la practicás con ejercicios breves justo antes de olvidarla (repetición espaciada).

```
traducir → comprender → guardar → practicar → recordar
```

> **Estado actual: Fase 5 completa — práctica con repetición espaciada.** Traducí, guardá y practicá: sesiones con opción múltiple, huecos y recuerdo, calendario de repaso `ladder-v1`, resumen de cada sesión y progreso con días activos, racha opcional e hitos. Sin credenciales de IA funciona en **modo demo identificado** y con ejercicios simples de respaldo; con una API compatible con OpenAI o una IA propia, usa el proveedor configurado ([ADR-0014](docs/architecture/decisions/ADR-0014-proveedor-inicial.md), [ADR-0015](docs/architecture/decisions/ADR-0015-portabilidad-proveedor.md)). Ver el [plan de implementación](docs/development/implementation-plan.md).

## Arquitectura en 30 segundos

| Carpeta | Qué es | Tecnología |
|---------|--------|-----------|
| [`frontend/`](frontend/) | Interfaz web responsive | React + TypeScript + Vite |
| [`backend/`](backend/) | API pública `/api/v1`, dominio y **única dueña** de la base de datos | NestJS + TypeScript + Prisma |
| [`services/language-ai/`](services/language-ai/) | Servicio interno de traducción y generación lingüística (sin base de datos) | Python + FastAPI + Pydantic |
| [`docker/`](docker/) | Dockerfiles de desarrollo por componente | Docker Compose |
| [`docs/`](docs/) | Documentación técnica y funcional | Markdown + Mermaid |

Base de datos: PostgreSQL 16. Login: Google OAuth. Detalles en [docs/architecture/overview.md](docs/architecture/overview.md).

## Documentación

- [Índice de la documentación](docs/README.md)
- [Visión del producto](docs/product/vision.md) · [Requisitos](docs/product/requirements.md) · [Flujos](docs/product/user-flows.md)
- [Base de datos](docs/database/README.md)
- [API pública](docs/architecture/api-contracts.md) · [Contrato interno](docs/architecture/language-service-contract.md)
- [Decisiones de arquitectura (ADR)](docs/architecture/decisions/README.md)

## Inicio rápido

Procedimiento completo (con y sin Docker) en [docs/development/local-setup.md](docs/development/local-setup.md). Resumen con Docker:

```bash
cp .env.example .env
make up
make db-migrate DOCKER=1
make db-seed DOCKER=1
# http://localhost:5173 → landing ("Probar la demo" con DEMO_MODE=true)
```

Si algo falla: [docs/development/troubleshooting.md](docs/development/troubleshooting.md).

Sin credenciales de Google ni de un proveedor de IA, TIPI funciona en **modo demo**, siempre identificado como tal.

## Contribuir

Ver [CONTRIBUTING.md](CONTRIBUTING.md). Si sos un agente de IA, leé primero [AGENTS.md](AGENTS.md).

## Licencia

[MIT](LICENSE).
