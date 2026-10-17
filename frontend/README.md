# TIPI — frontend

Aplicación web en **React + TypeScript + Vite**, responsive y accesible, que consume la API pública `/api/v1`.

> Estado: **Fase 5**. Landing con ingreso (Google o demo, según `/auth/providers`), onboarding, panel con pendientes y alta manual de palabras, biblioteca con filtros, detalle (editar, archivar, eliminar) y configuración (idiomas, perfil, sesiones, eliminar cuenta). Desde la Fase 4, el panel tiene el **traductor** (con etiqueta "Modo demo" cuando corresponde y guardado con un toque). Desde la Fase 5: **práctica** (`/app/practica`) con opción múltiple, huecos y recuerdo, resumen de sesión y **progreso** (`/app/progreso`). Decisiones en [ADR-0013](../docs/architecture/decisions/ADR-0013-frontend-fase-3.md).

```bash
pnpm install
pnpm dev                # http://localhost:5173 (proxy de /api → VITE_DEV_API_PROXY_TARGET)
pnpm lint && pnpm typecheck
pnpm test
pnpm build
```

- Flujos de usuario: [docs/product/user-flows.md](../docs/product/user-flows.md)
- Decisiones de stack: [ADR-0007](../docs/architecture/decisions/ADR-0007-stack-frontend.md)
- API que consume: [docs/architecture/api-contracts.md](../docs/architecture/api-contracts.md)
- Instrucciones para agentes: [AGENTS.md](AGENTS.md)
