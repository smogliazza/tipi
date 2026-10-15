# TIPI — frontend

Aplicación web en **React + TypeScript + Vite**, responsive y accesible, que consume la API pública `/api/v1`.

> Estado: **esqueleto de la Fase 1**. Una página "Estado del sistema" que consulta `/api/v1/health` y `/api/v1/health/ready` a través del proxy de Vite, con estados de carga, error y degradado, y la etiqueta "Modo demo". Las pantallas del producto llegan en la Fase 3.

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
