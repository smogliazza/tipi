# TIPI — servicio lingüístico (`language-ai`)

Servicio interno **Python + FastAPI + Pydantic** que traduce y genera ejemplos, escenarios y ejercicios para practicar vocabulario. No tiene base de datos ni usuarios: lo llama únicamente el backend NestJS por la red interna.

> Estado: **Fase 4**. `POST /internal/v1/translations`, `/scenarios` y `/exercises` con dos adaptadores: `demo` (diccionario revisado a mano, `app/providers/demo_data/`) y `llm` (cualquier API compatible con OpenAI: OpenAI, DeepSeek, Ollama, vLLM). Toda salida se valida con Pydantic y reglas de calidad, con regeneración acotada. Decisión de proveedor en [ADR-0014](../../docs/architecture/decisions/ADR-0014-proveedor-inicial.md); contrato en [language-service-contract.md](../../docs/architecture/language-service-contract.md).

| Carpeta | Qué hay |
|---------|---------|
| `app/schemas/` | Modelos del contrato (fuente de verdad) |
| `app/providers/` | Adaptadores `demo` y `llm`, y su construcción según la configuración |
| `app/llm/` | Cliente HTTP compatible con OpenAI (`json_schema` estricto) |
| `app/pipelines/` | Reglas de calidad y generación con regeneración acotada |
| `app/prompts/<tarea>/v<N>.md` | Prompts versionados |
| `app/contracts/export.py` | Exporta `contracts/*.schema.json` (`make contracts`) |
| `app/evaluation.py` | `make eval-language` (con proveedor real, cuesta tokens) |
| `contracts/fixtures/` | Ejemplos válidos e inválidos para los tests de contrato de ambos lados |
| `tests/eval_cases/` | Casos de evaluación versionados |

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
