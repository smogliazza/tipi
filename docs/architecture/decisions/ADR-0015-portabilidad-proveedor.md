# ADR-0015 — Independencia del proveedor de IA y evaluación de DeepSeek

- Estado: Aceptado
- Fecha: 2026-10-17

## Contexto

El fundador pidió confirmar, antes de la Fase 5, que TIPI pueda dejar OpenAI y pasar a otro servicio, idealmente una IA propia, sin rehacer el sistema si el producto escala. También pidió evaluar DeepSeek. [ADR-0014](ADR-0014-proveedor-inicial.md) ya había elegido un único cliente compatible con OpenAI. Hacía falta comprobar que alcanza en la práctica.

Revisión del código al 2026-10-17:

- **El backend y el frontend no dependen del proveedor.** Solo hablan con el contrato interno del servicio lingüístico. El proveedor aparece como una etiqueta en `usage.provider`, que se guarda en métricas, caché y procedencia. No hay ninguna referencia a OpenAI fuera de `services/language-ai`.
- **Prompts, reglas de calidad, validación y regeneración son propios** y se aplican igual con cualquier modelo.
- Había **tres huecos**:
  1. **DeepSeek no funcionaba.** Su API Chat Completions solo admite `response_format: {"type": "json_object"}`, no `json_schema` ([guía JSON Output](https://api-docs.deepseek.com/guides/json_mode/)). El cliente enviaba siempre `json_schema`.
  2. **Todos los proveedores se llamaban `openai_compatible`.** La caché no distinguía una traducción de OpenAI de una de DeepSeek o de un modelo propio, y la procedencia guardada tampoco.
  3. **Los modelos que "razonan" antes de responder** (Qwen3, GPT-5) agregan mucha latencia. No había forma de bajarla por configuración.

## Opciones consideradas

1. **Mantener la frontera en el protocolo `chat/completions` al estilo OpenAI y cubrir las diferencias con configuración.** Lo hablan OpenAI, DeepSeek y los servidores para modelos propios (Ollama, vLLM, llama.cpp, SGLang), así que una IA propia es otro valor de `LLM_BASE_URL`.
2. **Adoptar una librería multi-proveedor (por ejemplo LiteLLM).** Suma una dependencia grande para resolver tres diferencias puntuales.
3. **Un adaptador por proveedor.** Más código y más pruebas; solo se justifica para APIs que no hablan el protocolo (Anthropic, ADR-0014).

## Decisión

Opción 1. Se agregaron tres variables al servicio lingüístico, sin cambios en el backend ni en el frontend:

| Variable | Valores | Para qué |
|----------|---------|----------|
| `LLM_STRUCTURED_OUTPUT` | `json_schema` (por defecto), `json_object`, `prompt` | Cómo pedir JSON. Con `json_object` y `prompt`, el esquema va dentro del mismo mensaje de sistema (algunas plantillas de modelos abiertos no admiten dos mensajes de sistema). La salida se valida igual en los tres casos. |
| `LLM_PROVIDER_LABEL` | `[a-z0-9_]{1,40}`, no `demo` | Identifica al proveedor en `usage.provider`, en `/health` (`translation_adapter`) y por lo tanto en la clave de la caché, las métricas y la procedencia. |
| `LLM_REASONING_EFFORT` | `none` … `high`, opcional | Se envía como `reasoning_effort` solo si se define. |

**DeepSeek** queda como opción soportada por configuración (`json_object`, etiqueta `deepseek`):

- **Precio:** el más bajo de los evaluados por API (`deepseek-flash`: 0,15 / 0,60 USD por millón de tokens en tarifa valle y el doble en horario pico).
- **Datos:** procesa y almacena en la RPC, bajo ley de la RPC. Por eso no es la opción por defecto. Usarlo es una decisión de negocio sobre privacidad (el texto que busca la persona usuaria viaja al proveedor; el contrato no envía identificadores).
- **Pesos abiertos:** DeepSeek publica sus modelos V4 con licencia MIT ([ficha de DeepSeek-V4-Pro](https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro)). Pero son modelos muy grandes (V4 Flash: 284 mil millones de parámetros) que requieren varias GPU. Para una IA propia, conviene un modelo chico o mediano (familia Qwen3 o Gemma 4).

**IA propia:** la recomendación es vLLM con GPU para producción y Ollama para desarrollo, con `json_schema`, la etiqueta `self_hosted` y `LLM_REASONING_EFFORT=none` en Qwen3. Para servir un modelo propio, vLLM documenta `response_format` con `json_schema` en su servidor compatible ([Structured Outputs](https://docs.vllm.ai/en/latest/features/structured_outputs/)).

## Verificación real (2026-10-17)

Sin claves de ningún proveedor, se verificó con una **IA propia** corriendo en el mismo entorno: Ollama 0.40.6 en Docker, en CPU (4 núcleos, sin GPU), con pesos de Qwen3 descargados de Docker Hub (`ai/qwen3`, GGUF Q4_K_M, digest verificado).

- **Qwen3 1.7B, por los tres modos (`json_schema`, `json_object`, `prompt`):**
  - El circuito completo funcionó: petición, salida estructurada, validación y regeneración. En un modo, las reglas rechazaron la salida y el servicio respondió `422 generation_failed_validation`, como corresponde.
  - La calidad es inaceptable: tradujo «bark» como «barro» y devolvió sentidos en inglés.
- **Qwen3 8B (`json_schema`, `reasoning_effort: none`):**
  - Traducción correcta («ladrido»), con sentidos en español y ejemplos que contienen la palabra.
  - Tardó **109 s** por traducción en esta CPU.
- **Modo de pensamiento de Qwen3:** con una consulta mínima, 25 s con pensamiento activo frente a 1 s con `none`.

- **Evaluación completa con Qwen3 8B en CPU** (`make eval-language`, [informe](../ai-evaluations/2026-10-17-qwen3-8b.md)):
  - 6 de 14 casos pasan las comprobaciones automáticas.
  - Latencia p50 de 102 s y p95 de 231 s.
  - 4 fallos son timeouts.
  - Errores de calidad en palabras comunes («bark» → «ronquido») y en modismos.

**Conclusión:** la independencia del proveedor está comprobada de punta a punta con un modelo propio. Un modelo de 8B traduce con calidad razonable, pero en CPU es inviable para uso interactivo: **una IA propia en producción necesita GPU**, con los costos estimados en [ai-providers.md](../ai-providers.md).

## Consecuencias

- Pasar de OpenAI a DeepSeek o a una IA propia es cambiar variables de entorno y reiniciar `language-ai`. Antes de cambiar en producción se corre `make eval-language` con el nuevo proveedor.
- Cambiar `LLM_PROVIDER_LABEL` invalida la caché del proveedor anterior (por diseño: un resultado no se atribuye a otro proveedor).
- Las palabras ya guardadas conservan el proveedor y el modelo que las generaron.
- Si en el futuro se necesita una API que no hable este protocolo (por ejemplo Anthropic), se agrega un cliente que implemente la interfaz `LLMClient`. El resto del sistema no cambia.
