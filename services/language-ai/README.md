# TIPI — servicio lingüístico (`language-ai`)

Servicio interno **Python + FastAPI + Pydantic** que traduce y genera ejemplos, escenarios y ejercicios para practicar vocabulario. No tiene base de datos ni usuarios: lo llama únicamente el backend NestJS por la red interna.

> Estado: **esqueleto de la Fase 1**. FastAPI con `GET /health`, autenticación por `X-Internal-Token` en `/internal/v1` (`GET /internal/v1/ping`), validación de variables de entorno al arrancar y el diccionario demo revisado a mano (`app/providers/demo_data/`). Las capacidades lingüísticas llegan en la Fase 4.

```bash
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run ruff check . && uv run ruff format --check .
uv run mypy app
uv run pytest
```

- Contrato interno: [docs/architecture/language-service-contract.md](../../docs/architecture/language-service-contract.md)
- Proveedores y evaluación: [docs/architecture/ai-providers.md](../../docs/architecture/ai-providers.md)
- Modo demo: [ADR-0009](../../docs/architecture/decisions/ADR-0009-modo-demo-y-respaldo.md)
- Instrucciones para agentes: [AGENTS.md](AGENTS.md)
