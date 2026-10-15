# ADR-0001 — Monorepo con componentes independientes

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

TIPI tiene frontend, backend, un servicio lingüístico y documentación. El equipo es pequeño y gran parte del desarrollo será asistido por agentes de IA, que necesitan encontrar contexto sin releer todo el proyecto. El fundador quiere un único repositorio por ahora, con la posibilidad de separarlo más adelante.

## Opciones consideradas

1. **Un repositorio por componente** — límites duros, pero cambios coordinados (por ejemplo, un contrato nuevo) requieren varios PRs y la documentación se dispersa.
2. **Monorepo con workspace compartido** (pnpm workspaces / Nx / Turborepo) — un único lockfile y caché de tareas, pero acopla las herramientas de los componentes y complica separarlos después. Añade una herramienta más que aprender.
3. **Monorepo con componentes independientes** — cada componente tiene su propio gestor, lockfile, Dockerfile y comandos; la raíz solo orquesta (Makefile, `compose.yaml`) y documenta.

## Decisión

Opción 3. Estructura:

```
tipi/
├── AGENTS.md · README.md · CONTRIBUTING.md · Makefile · compose.yaml · .env.example
├── frontend/              React + TS (pnpm, lockfile propio)
├── backend/               NestJS + Prisma (pnpm, lockfile propio)
├── services/language-ai/  Python + FastAPI (uv, lockfile propio)
├── docker/                Dockerfiles por componente
└── docs/                  Documentación (producto, arquitectura, base de datos, dominio…)
```

`serverless/` no se crea hasta que exista una necesidad real (se registrará en un ADR).

## Consecuencias

- Separar un componente en su propio repositorio más adelante es mover una carpeta: no hay dependencias de workspace que desenredar.
- Cambios de contrato se hacen en un solo PR que toca productor, consumidor, tests y documentación.
- No hay código TypeScript compartido entre frontend y backend; los tipos del frontend se **generan** desde OpenAPI (ver ADR-0004), lo que evita una librería compartida.
- Cada componente debe tener su `AGENTS.md` y `README.md` con sus comandos propios.
