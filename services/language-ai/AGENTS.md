# services/language-ai/ — instrucciones para agentes

## Propósito

Servicio interno **Python + FastAPI** que traduce y genera contenido lingüístico (sentidos, ejemplos, escenarios, ejercicios) y devuelve datos estructurados validados con Pydantic. Decisión en [ADR-0003](../../docs/architecture/decisions/ADR-0003-servicio-linguistico-python.md); contrato en [language-service-contract.md](../../docs/architecture/language-service-contract.md).

## Límites

- **Sin base de datos** y sin `DATABASE_URL`. Sin estado entre peticiones.
- No gestiona usuarios ni permisos; no decide fechas de repaso ni la corrección final.
- Solo lo llama el backend NestJS, con `X-Internal-Token`. No se expone a Internet.
- No entrena ni construye modelos; usa proveedores mediante adaptadores (`providers/`).
- No devuelve razonamiento interno del modelo.

## Estructura prevista

```
app/
  main.py
  api/            routers /internal/v1 y /health
  schemas/        modelos Pydantic de entrada/salida (fuente de verdad del contrato)
  domain/         reglas lingüísticas puras (normalización, verificación de presencia del término…)
  pipelines/      traducción, escenarios, ejercicios: generar → validar → regenerar acotado
  providers/      TranslationProvider, LanguageContentProvider, OpenAICompatibleClient, demo (+ demo_data/)
  prompts/        prompts versionados: <tarea>/v<N>.md
  contracts/      export de JSON Schema
  observability/  logging estructurado, métricas de uso
contracts/        *.schema.json exportados y fixtures/ (generados, versionados)
tests/            unit/ · contract/ · eval_cases/
```

## Comandos (a partir de la Fase 1)

```bash
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run ruff check . && uv run ruff format --check .
uv run mypy app
uv run pytest                          # sin tokens: proveedores demo y simulados
uv run python -m app.contracts.export  # regenera contracts/*.schema.json
```

## Reglas

- El texto del usuario entra al prompt **solo como dato delimitado**. Nunca como instrucción.
- Toda salida del proveedor se valida con Pydantic; si falla, regenerar como máximo `GENERATION_MAX_RETRIES` veces y luego devolver un error tipado.
- Cambiar un modelo de `schemas/` → regenerar JSON Schema, actualizar fixtures y `language-service-contract.md`, y avisar al backend (su validación usa esos esquemas).
- Cambiar un prompt → nueva versión (`v2.md`), nunca editar una versión publicada; actualizar casos de evaluación.
- Ningún test automático consume tokens.
- No asumir que un modelo o API es gratuito; precios solo por configuración.

## No editar a mano

`contracts/*.schema.json` (generados), `uv.lock`.
