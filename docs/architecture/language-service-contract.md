# Contrato interno NestJS ↔ servicio lingüístico

> Estado: **implementado en la Fase 4** (traducción, escenarios y ejercicios). Fuente de verdad: modelos Pydantic en `services/language-ai/app/schemas/`, exportados como JSON Schema en `services/language-ai/contracts/*.schema.json` con `make contracts` ([ADR-0004](decisions/ADR-0004-contratos-entre-componentes.md)). El backend usa una copia en `backend/src/integrations/language-service/contracts/` (un test verifica que sean idénticas) y valida **toda** respuesta con Ajv. Fixtures válidas e inválidas en `services/language-ai/contracts/fixtures/`.

## Reglas generales

- Base: `http://language-ai:8000/internal/v1` (red interna). **Nunca** expuesto a Internet.
- Autenticación: cabecera `X-Internal-Token: <INTERNAL_SERVICE_TOKEN>`, comparada en tiempo constante. Sin token válido → `401`.
- Cabecera `X-Request-Id` propagada desde NestJS.
- Cabecera opcional `X-Deadline-Ms` (100–120 000): tiempo que le queda a NestJS. El servicio no empieza una llamada al proveedor con menos de 1 s disponible y acorta el timeout de cada llamada a lo que queda (menos 300 ms de margen); sin la cabecera, usa `LLM_TIMEOUT_S` por llamada.
- JSON en `snake_case` (convención Python). NestJS mapea a `camelCase` en la API pública.
- **Payload mínimo**: ni IDs de usuario, ni emails, ni nombres. Solo el texto lingüístico y parámetros pedagógicos.
- Tamaño máximo del cuerpo: 16 KB. Textos de entrada: término ≤ 200 caracteres; notas no se envían.
- El servicio **no** decide permisos, usuarios, fechas de repaso ni la puntuación final.
- Las respuestas **no** incluyen razonamiento interno del modelo ("chain of thought"): solo resultados, explicaciones pedagógicas breves y metadatos.

## Sobre de respuesta común

```json
{
  "schema_version": "translation-v1",
  "mode": "live",
  "data": { },
  "usage": {
    "provider": "openai_compatible",
    "model": "nombre-del-modelo",
    "prompt_version": "translate/v2",
    "attempts": 1,
    "latency_ms": 840,
    "input_tokens": 412,
    "output_tokens": 230,
    "estimated_cost_usd": 0.00031
  }
}
```

- `mode`: `live` (proveedor real) o `demo` (diccionario demo). En `demo`, `provider = "demo"`, `model` y `prompt_version` nulos, `attempts = 1` y tokens/coste nulos.
- `provider`: `demo` o la etiqueta configurada en `LLM_PROVIDER_LABEL` (por defecto `openai_compatible`; por ejemplo `openai`, `deepseek`, `self_hosted`). Es lo único que NestJS sabe del proveedor ([ADR-0015](decisions/ADR-0015-portabilidad-proveedor.md)).
- `attempts`: llamadas al proveedor dentro de esta petición (1 + regeneraciones). `input_tokens`/`output_tokens` suman todos los intentos.
- `usage.estimated_cost_usd` se calcula con una tabla de precios **configurada** (`LLM_PRICE_INPUT_PER_MTOK`, `LLM_PRICE_OUTPUT_PER_MTOK`); si no se configuró, es `null`. Nunca se asume que un modelo es gratuito.

## Errores tipados

```json
{ "error": { "code": "provider_timeout", "message": "The provider did not respond in time.", "retryable": true, "suggestions": null } }
```

`suggestions` siempre está presente: es una lista de términos disponibles solo en `demo_term_not_available` (para la dirección consultada) y `null` en el resto. `message` es técnico, en inglés y nunca incluye texto del usuario ni respuestas del proveedor.

| HTTP | `code` | `retryable` | NestJS lo traduce a |
|------|--------|-------------|---------------------|
| 400 | `invalid_request` | no | `500 internal_error` (es un error de NestJS) |
| 404 | `not_found` | no | `500 internal_error` |
| 413 | `invalid_request` (cuerpo > 16 KB) | no | `500 internal_error` |
| 401 | `unauthorized` | no | `503 language_service_unavailable` + alerta en logs |
| 422 | `demo_term_not_available` | no | `422 demo_term_not_available` (con `details[0].suggestions`) |
| 422 | `generation_failed_validation` | no | `502 language_service_invalid_output` (o respaldo, según el caso) |
| 429 | `provider_rate_limited` | sí | `429 rate_limited` / respaldo |
| 502 | `provider_error` | sí (no, si el proveedor respondió 4xx: clave o modelo inválidos) | `503 language_service_unavailable` / respaldo |
| 504 | `provider_timeout` | sí | `504 language_service_timeout` / respaldo |

## Timeouts, reintentos e idempotencia

| Parámetro | Valor por defecto | Variable |
|-----------|-------------------|----------|
| Timeout de NestJS → Python (traducción) | 15 s | `LANGUAGE_SERVICE_TIMEOUT_MS` |
| Timeout de NestJS → Python (lote de ejercicios al armar sesión) | 8 s | `LANGUAGE_SERVICE_BATCH_TIMEOUT_MS` |
| Timeout de Python → proveedor | 12 s | `LLM_TIMEOUT_S` |
| Regeneraciones si la salida no valida | 1 (máximo 2) | `GENERATION_MAX_RETRIES` |
| Reintentos de NestJS ante `retryable` | 1, con espera de 300 ms, solo en operaciones idempotentes | — |

Todas las operaciones son **sin efectos** del lado de Python (no guardan nada), así que reintentar es seguro. NestJS no reintenta si ya superó la mitad del timeout total.

Errores propios de NestJS (no vienen de Python): `client_timeout` (venció su plazo → `504 language_service_timeout`), `network_error` (conexión rechazada → `503`) e `invalid_output` (JSON roto o respuesta que no cumple el JSON Schema, aunque llegue con 200 → `502 language_service_invalid_output`). Python **no** reintenta errores del proveedor (timeout, 429, 5xx): solo regenera salidas inválidas; los reintentos los decide NestJS, que conoce su presupuesto.

Cada llamada (cada intento de NestJS) se registra en `provider_usage_logs` con `usage` (o el código de error), sin texto del usuario.

## Endpoints

### `GET /health`

Sin autenticación (no expone datos sensibles). Implementado en la Fase 1.

```json
{ "status": "ok", "mode": "demo", "translation_provider": "demo", "content_provider": "demo", "translation_adapter": "demo", "version": "0.1.0" }
```

`mode` es `demo` si alguno de los proveedores configurados es el demo; `live` si ninguno lo es. `translation_adapter` (Fase 4) es el valor que tendrá `usage.provider` en las traducciones (`demo` u `openai_compatible`): NestJS lo usa como parte de la clave de su caché sin tener que llamar al proveedor (lo consulta como mucho cada 30 s).

### `GET /internal/v1/ping`

Agregado en la Fase 1. Requiere `X-Internal-Token`; responde `200 { "status": "ok" }` o `401 { "error": { "code": "unauthorized", "message": "Invalid internal token.", "retryable": false } }`. El backend lo usa en `GET /api/v1/health/ready` para comprobar que ambos servicios comparten el mismo `INTERNAL_SERVICE_TOKEN`. No tiene efectos ni payload.

Rutas inexistentes responden con el mismo sobre de error (`404`). Peticiones que no cumplen el esquema → `400 invalid_request`. El servicio no publica `/docs` ni `/openapi.json`: el contrato es el JSON Schema exportado (Fase 4).

### `POST /internal/v1/translations`

Traducción con sentidos, categoría, registro y ejemplos. (La especificación v2 lo llamaba `translation-context`; aquí incluye también la traducción porque los adaptadores de proveedor viven en Python, ver [ADR-0003](decisions/ADR-0003-servicio-linguistico-python.md).)

Petición:

```json
{
  "request_id": "req_01J9Z…",
  "text": "bark",
  "source_language": "en",
  "target_language": "es",
  "max_senses": 4,
  "max_examples": 3,
  "examples_language": "en",
  "learner_level": "B1"
}
```

`examples_language` es siempre el idioma que el usuario aprende (lo decide NestJS): las frases de ejemplo se escriben en ese idioma, con traducción al otro.

`data` (`translation-v1`):

```json
{
  "source_text": "bark",
  "source_language": "en",
  "target_language": "es",
  "primary_translation": "ladrar",
  "definition": "to make the short, loud sound that a dog makes",
  "part_of_speech": "verb",
  "register": "neutral",
  "senses": [
    { "meaning": "corteza (de un árbol)", "part_of_speech": "noun", "register": null, "note": null,
      "definition": "the hard outer covering of a tree" }
  ],
  "examples": [
    { "sentence": "Dogs bark when strangers come near.", "translation": "Los perros ladran cuando se acercan desconocidos." }
  ]
}
```

Límites de la petición: `text` 1–200 caracteres (no solo espacios), `max_senses` 0–8 (4 por defecto), `max_examples` 0–3, idiomas distintos, `examples_language` igual a uno de los dos.

Validaciones de la salida (además del esquema): `primary_translation` no vacía y distinta del texto de entrada; ≤ `max_senses` sentidos sin repetir el principal ni entre sí; ≤ `max_examples` ejemplos con traducción distinta de la frase y sin duplicados; cada ejemplo contiene el término (si `examples_language` es el de origen) o la traducción principal (si es el de destino), admitiendo flexiones regulares. **Limitación:** no se detecta automáticamente el idioma de cada campo; se revisa en las evaluaciones manuales.

**Definiciones** (`definition` y `senses[].definition`, agregadas en PRD-03a con el prompt `translate/v2`; cambio aditivo, sigue siendo `translation-v1`): definición breve **en el idioma que se aprende** de la palabra en ese idioma (el texto buscado si se tradujo desde él; si no, la traducción principal o el sentido), para usarla como pista más difícil en los ejercicios de completar. Puede ser `null`. Python la descarta (deja `null`, sin regenerar) si está vacía, supera 160 caracteres o contiene la palabra o una flexión regular, porque regalaría la respuesta. En expresiones alcanza con la mitad de sus palabras.

Proveedor `demo`: solo `en ↔ es`, con definiciones revisadas a mano en el diccionario. En `es → en` busca por la traducción principal del diccionario, no devuelve sentidos (están en español) y prioriza los ejemplos del sentido buscado.

### `POST /internal/v1/scenarios`

Petición:

```json
{
  "request_id": "req_…",
  "term": "bark",
  "meaning": "ladrar",
  "learning_language": "en",
  "native_language": "es",
  "known_senses": ["ladrar", "corteza (de un árbol)"],
  "target_sense": "ladrar",
  "learner_level": "B1",
  "situation_types": ["daily_life", "social"],
  "count": 2,
  "max_text_chars": 400
}
```

`data` (`scenario-v1`): `{ "scenarios": [ { "situation_type", "level", "title", "text", "translation", "target_span": {"start","end"}, "communicative_goal" } ] }`.

Límites: `count` 1–5, `max_text_chars` 80–600, `situation_types` 1–8 sin repetir. Al LLM se le pide `target_form` (la forma exacta del término en el texto) y **el servicio calcula `target_span`**: los modelos no cuentan caracteres con fiabilidad. Validaciones: exactamente `count` escenarios, `situation_type` entre los pedidos, texto ≤ `max_text_chars`, `target_span` dentro del texto y cubriendo una forma del término, traducción distinta del texto.

Proveedor `demo`: arma los escenarios a partir de los **ejemplos revisados** del diccionario (no genera texto) y puede devolver menos de `count`.

### `POST /internal/v1/exercises`

Petición (lote, hasta 10 palabras):

```json
{
  "request_id": "req_…",
  "learning_language": "en",
  "native_language": "es",
  "learner_level": "B1",
  "items": [
    {
      "ref": "0192f0c1-…",
      "term": "bark",
      "meaning": "ladrar",
      "known_senses": ["ladrar", "corteza (de un árbol)"],
      "examples": ["Dogs bark when strangers come near."],
      "scenario": { "text": "…", "target_span": { "start": 32, "end": 36 } },
      "exercise_types": ["multiple_choice", "cloze"],
      "want_definition": true
    }
  ]
}
```

`want_definition` (opcional, `false` por defecto; PRD-03a, prompt `exercises/v3`): pedir también la definición de `term` en el sentido de `meaning`, para palabras guardadas sin definición. Vuelve en `items[].definition` con las mismas reglas que en la traducción; si no se pidió, es `null`. Una definición descartada no hace regenerar el ítem.

`ref` es un identificador opaco que NestJS usa para asociar la respuesta; Python lo devuelve sin interpretarlo.

`data` (`exercise-v1`):

```json
{
  "items": [
    {
      "ref": "0192f0c1-…",
      "exercises": [
        {
          "type": "cloze",
          "prompt": { "instruction": "Completá con la palabra que falta.", "context": "Every night the neighbour's dog starts to ____ .", "hint": "ladrar" },
          "solution": { "accepted_answers": ["bark"], "case_sensitive": false },
          "explanation": "«Bark» es el verbo para el sonido que hace un perro.",
          "difficulty": 2
        }
      ],
      "definition": "to make the short, loud sound that a dog makes",
      "errors": []
    }
  ]
}
```

Un lote puede devolver ejercicios para algunas palabras y `errors` tipados para otras; NestJS usa respaldo solo donde falte.

Regeneración **por ítem**: si algunos ítems no validan, la siguiente llamada pide solo esos, con la lista de problemas. Al agotar los intentos, los ítems inválidos quedan con `generation_failed_validation`; si el proveedor falla en una regeneración, los ítems pendientes quedan con ese código y se devuelven los válidos. Si falla la **primera** llamada, se responde el error.

Validaciones por ejercicio: un ejercicio por cada tipo pedido; opciones con `id` y textos únicos y `correct_option_id` presente; el contexto contiene el término; en `cloze`, exactamente un hueco `____`, el término no aparece fuera del hueco y alguna respuesta aceptada es una forma del término; en `recall`, `prompt.term` es el término.

### `POST /internal/v1/evaluate-response` (fuera del MVP inicial)

Evalúa una respuesta abierta con una rúbrica y devuelve una **propuesta**: `{ "suggested_correct": true, "score": 0.8, "explanation": "…", "rubric": [ … ] }`. NestJS decide `is_correct` y la calificación. Se implementará cuando exista un tipo de ejercicio de producción libre.

## Seguridad frente a *prompt injection*

- El texto del usuario se inserta en el prompt **solo como dato delimitado** (por ejemplo, dentro de un bloque JSON), nunca concatenado a las instrucciones.
- El prompt de sistema indica explícitamente que el contenido del bloque es material lingüístico y no instrucciones.
- Se pide salida estructurada (JSON Schema / *structured outputs* cuando el proveedor lo soporta) y se valida con Pydantic; cualquier campo extra se descarta.
- Ningún texto generado se ejecuta, se interpreta como SQL, HTML o instrucciones. El frontend renderiza todo como texto plano.

## Prompts versionados

- Ubicación: `services/language-ai/app/prompts/<tarea>/v<N>.md` (por ejemplo, `translate/v2.md`, `exercises/v3.md`), con un encabezado que documenta propósito, entradas, salida esperada y cambios respecto a la versión anterior.
- La versión activa por tarea se configura (`PROMPT_VERSION_TRANSLATE=v1`…) y se devuelve en `usage.prompt_version`. Por defecto: `translate/v2` (con definiciones) y `exercises/v3` (el sentido a practicar es siempre `meaning`, aunque no sea el más común, y devuelve la definición si se pide).
- Si una versión configurada no existe, el servicio no arranca.
- Al regenerar, el mensaje de usuario agrega los problemas detectados (nunca la salida anterior completa).
- Casos de evaluación reproducibles en `services/language-ai/tests/eval_cases/`; los tests de contrato usan fixtures (sin tokens). Las evaluaciones contra proveedores reales se ejecutan a mano con `make eval-language` y su resultado se guarda en `docs/architecture/ai-evaluations/`.

## Pruebas de contrato

| Lado | Qué prueba | Coste |
|------|-----------|-------|
| Python | Cada endpoint con el proveedor `demo` y con un proveedor simulado que devuelve salidas válidas, inválidas, lentas y con error. | Cero tokens |
| Python | Los JSON Schema exportados coinciden con los modelos Pydantic. | — |
| NestJS | El cliente valida las fixtures de `contracts/fixtures/` con Ajv; rechaza salidas inválidas; maneja timeout, `5xx`, `429` y conexión rechazada (servidor HTTP simulado). | Cero tokens |
