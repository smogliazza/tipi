# Proveedores de traducción e IA

> Estado: **evaluación documental de la Fase 4** (consulta de fuentes: 2026-10-16). Decisión registrada en [ADR-0014](decisions/ADR-0014-proveedor-inicial.md). La **calidad medida** de cada candidato queda pendiente de ejecutar `make eval-language` con credenciales reales (ver [Evaluación reproducible](#evaluación-reproducible)): en el entorno de la Fase 4 no había claves de ningún proveedor y no se inventaron resultados.

## Qué no vamos a hacer

- No construir ni entrenar un modelo propio.
- No clonar una plataforma de generación completa.
- No asumir que un modelo de pesos abiertos es gratuito para cualquier uso: cada licencia se revisa (uso comercial, umbrales de usuarios, restricciones de uso aceptable) y el hardware tiene coste.
- No elegir por popularidad.

## Arquitectura de adaptadores (implementada)

```mermaid
classDiagram
    class TranslationProvider {
        <<protocol>>
        +translate(req) ProviderOutput~TranslationData~
        +name: str
    }
    class ContentProvider {
        <<protocol>>
        +generate_scenarios(req) ProviderOutput~ScenarioData~
        +generate_exercises(req) ProviderOutput~ExerciseBatchData~
        +name: str
    }
    class LLMClient {
        <<protocol>>
        +complete_structured(messages, json_schema, timeout_s) RawCompletion
    }
    class OpenAICompatibleClient
    class DemoTranslationProvider
    class DemoContentProvider
    class LLMTranslationProvider
    class LLMContentProvider

    TranslationProvider <|.. DemoTranslationProvider
    TranslationProvider <|.. LLMTranslationProvider
    ContentProvider <|.. DemoContentProvider
    ContentProvider <|.. LLMContentProvider
    LLMTranslationProvider --> LLMClient
    LLMContentProvider --> LLMClient
    LLMClient <|.. OpenAICompatibleClient
```

Código: `services/language-ai/app/providers/` (adaptadores), `app/llm/` (cliente HTTP), `app/pipelines/` (validación de calidad y regeneración acotada).

- **Dos capacidades separadas** (`TRANSLATION_PROVIDER` y `CONTENT_PROVIDER`), configurables por separado.
- **Un cliente `OpenAICompatibleClient`** (`POST {LLM_BASE_URL}/chat/completions` con `response_format: {type: "json_schema", strict: true}`) cubre la API de OpenAI, proveedores con API compatible (DeepSeek), **Ollama** local (≥ 0.5) y **vLLM**, cambiando solo `LLM_BASE_URL`, `LLM_API_KEY` y `LLM_MODEL`. La salida **siempre** se valida con Pydantic y con las reglas de calidad del servicio, aunque el proveedor prometa respetar el esquema.
- **Traducción dedicada (DeepL / Google Cloud Translation): descartada por ahora** (ver la evaluación). `TRANSLATION_PROVIDER` solo admite `demo` o `llm`; el valor `deepl` y la variable `DEEPL_API_KEY` previstos en la Fase 0 se eliminaron para no ofrecer una opción que no existe.
- Los proveedores `demo` usan el diccionario demo versionado ([ADR-0009](decisions/ADR-0009-modo-demo-y-respaldo.md)) y responden `mode: "demo"`; nunca simulan una llamada real.

## Independencia del proveedor ([ADR-0015](decisions/ADR-0015-portabilidad-proveedor.md))

La frontera con cualquier IA es **una sola**: el protocolo `POST /chat/completions` al estilo OpenAI, que hablan OpenAI, DeepSeek y todos los servidores para correr modelos propios (Ollama, vLLM, llama.cpp `llama-server`, SGLang). Detrás de esa frontera:

- **El backend y el frontend no saben qué IA se usa.** Solo hablan con el contrato interno del servicio lingüístico; el proveedor aparece únicamente como una etiqueta (`usage.provider`) en métricas, caché y procedencia del vocabulario.
- **Los prompts, las reglas de calidad y la validación son nuestros** y no dependen del proveedor: si un modelo responde mal, se rechaza y se regenera igual con cualquiera.
- **Cambiar de proveedor es configuración**, sin tocar código:

| Destino | `LLM_BASE_URL` | `LLM_MODEL` | `LLM_STRUCTURED_OUTPUT` | `LLM_PROVIDER_LABEL` | Notas |
|---------|----------------|-------------|-------------------------|----------------------|-------|
| OpenAI | `https://api.openai.com/v1` | `gpt-5.4-nano` | `json_schema` | `openai` | `LLM_REASONING_EFFORT=minimal` baja la latencia (verificar valores admitidos por el modelo) |
| DeepSeek | `https://api.deepseek.com` | `deepseek-flash` | `json_object` | `deepseek` | Chat Completions solo admite `json_object`: el esquema va en el mensaje de sistema |
| IA propia con Ollama | `http://<host>:11434/v1` | `qwen3:8b` | `json_schema` | `self_hosted` | `LLM_REASONING_EFFORT=none` para Qwen3 (si no, "piensa" varios segundos antes de responder) |
| IA propia con vLLM (GPU) | `http://<host>:8000/v1` | el modelo servido | `json_schema` | `self_hosted` | Para producción con GPU; mismo protocolo |
| Otro servidor compatible | su URL `/v1` | — | `prompt` si no soporta `response_format` | a elección | La validación propia sigue aplicando |

`LLM_PROVIDER_LABEL` separa la caché por proveedor: al cambiarlo, las traducciones cacheadas del proveedor anterior dejan de servirse (y vencen solas a los 30 días). No puede valer `demo`.

## Configuración

| Variable | Ejemplo | Descripción |
|----------|---------|-------------|
| `TRANSLATION_PROVIDER` | `demo` \| `llm` | Adaptador de traducción. |
| `CONTENT_PROVIDER` | `demo` \| `llm` | Adaptador de escenarios y ejercicios. |
| `LLM_BASE_URL` | `https://api.openai.com/v1` · `http://host.docker.internal:11434/v1` | Endpoint compatible con OpenAI. |
| `LLM_API_KEY` | (secreto) | Clave del proveedor. Vacía para Ollama local. |
| `LLM_MODEL` | `gpt-5.4-nano` · `qwen3:8b` | Modelo. |
| `LLM_TIMEOUT_S` | `12` | Timeout por llamada. |
| `LLM_STRUCTURED_OUTPUT` | `json_schema` | Cómo se pide JSON: `json_schema` (estricto), `json_object` (DeepSeek) o `prompt` (sin `response_format`). |
| `LLM_PROVIDER_LABEL` | `openai`, `deepseek`, `self_hosted` | Nombre del proveedor en métricas, caché y procedencia. |
| `LLM_REASONING_EFFORT` | `none` | Opcional. Se envía como `reasoning_effort`; sin definir, no se envía. |
| `LLM_PRICE_INPUT_PER_MTOK` / `LLM_PRICE_OUTPUT_PER_MTOK` | `0.20` / `1.25` | Precios **configurados** (USD por millón de tokens) para estimar el coste. Sin configurar → `estimated_cost_usd: null`. Para Ollama local, `0` es una decisión explícita de quien configura. |

Ejemplos completos en [environment-variables.md](../operations/environment-variables.md#servicio-lingüístico).

## Evaluación (2026-10-16)

### Necesidades de TIPI

Tres tareas, todas con salida estructurada y cortas: traducción de una palabra o expresión con sentidos y 2–3 ejemplos (≈ 600 tokens de entrada / 350 de salida), escenarios breves y lotes de hasta 10 ejercicios (≈ 2 000 / 3 000). Pares de idiomas: es, en, pt, fr, it. Lo crítico es **la corrección lingüística y la ausencia de ambigüedad** (una sola respuesta correcta), más que el razonamiento largo.

### Comparación

Precios por millón de tokens (USD), según las páginas oficiales consultadas el 2026-10-16. "Coste/usuario" es una **estimación de orden de magnitud** con un supuesto explícito: 100 traducciones sin caché + 20 lotes de ejercicios por usuario activo y mes ≈ 100 k tokens de entrada y 95 k de salida. No es una medición.

| Opción | Tipo | Entrada / salida | Coste/usuario/mes (supuesto) | Salida estructurada | Datos | Integración |
|--------|------|------------------|------------------------------|---------------------|-------|-------------|
| OpenAI GPT-5.4 nano | API LLM | 0,20 / 1,25 (caché 0,02) | ≈ 0,14 | `json_schema` estricto | No se usa para entrenar por defecto; retención de hasta 30 días para abuso; ZDR con aprobación | Directa con `openai_compatible` |
| OpenAI GPT-5.4 mini | API LLM | 0,75 / 4,50 (caché 0,075) | ≈ 0,50 | `json_schema` estricto | Ídem | Directa |
| DeepSeek `deepseek-flash` (V4.1-Flash) | API LLM compatible | valle: 0,15 / 0,60 · pico: el doble | ≈ 0,07–0,14 | Modo JSON (validación propia obligatoria) | Datos procesados y almacenados en la RPC; términos bajo ley de la RPC | Directa (misma API) |
| Anthropic Claude Haiku 5.5 | API LLM | 0,10 / 0,50 (prompts ≤ 100 k) | ≈ 0,06 | Salidas estructuradas propias (`output_config.format`) | Ver política de Anthropic | Requiere adaptador dedicado (API Messages); no se implementó en esta fase |
| Google Cloud Translation (NMT) | Traducción dedicada | 20 USD / millón de caracteres (primeros 500 k/mes sin coste) | bajo | No aplica | Ver términos de Google Cloud | Solo traduce: sin sentidos, registro ni ejemplos; igual haría falta un LLM |
| DeepL API | Traducción dedicada | Planes en cambio en 2026 (no verificado en fuente oficial) | — | No aplica | — | Ídem; no genera ejercicios |
| Ollama + Qwen3 8B (Q4_K_M) | LLM local | sin coste por token; hardware propio | 0 por token | `response_format` JSON Schema (Ollama ≥ 0.5) | Local | Directa (`/v1`) |
| Ollama + Gemma 4 (E4B / 12B) | LLM local | ídem | 0 por token | ídem | Local | Directa |
| vLLM + modelo abierto | Servidor propio con GPU | coste de GPU | depende de la escala | `json_schema` (guided decoding) | Propia | Directa (`/v1`) |

Licencias de los modelos abiertos (según las fuentes citadas): Qwen3 se publicó bajo **Apache 2.0** (todas las variantes); Gemma 4 se publicó bajo **Apache 2.0** (anuncio de Google del 2026-04-02 y fichas de Hugging Face), a diferencia de Gemma 3, que usaba los *Gemma Terms of Use*. Antes de usar una versión concreta en producción hay que revisar la ficha de **esa** versión.

Hardware local (biblioteca de Ollama): `qwen3:4b` ≈ 2,5 GB y `qwen3:8b` ≈ 5,2 GB en cuantización de 4 bits; en la práctica, 8 GB y 16 GB de RAM respectivamente para funcionar con holgura en CPU (estimación propia, no medida). La latencia en CPU es claramente mayor que la de una API: sirve para desarrollar, no para producción.

### Latencia

Por API no se midió: no había credenciales. Con una IA propia en **CPU** (Qwen3 8B en Ollama, 4 núcleos, sin GPU) sí se midió: p50 de 102 s y p95 de 231 s por caso, y solo 6 de 14 casos pasaron las comprobaciones automáticas ([informe](ai-evaluations/2026-10-17-qwen3-8b.md), [ADR-0015](decisions/ADR-0015-portabilidad-proveedor.md)). Una IA propia en producción necesita GPU. El campo `usage.latency_ms` de cada respuesta y `provider_usage_logs.latency_ms` permiten medir p50/p95 reales en cuanto se configure un proveedor; `make eval-language` informa la latencia por caso.

### Conclusiones

1. **La traducción dedicada no aporta lo que TIPI necesita.** DeepL y Google traducen bien frases, pero no devuelven sentidos, registro ni ejemplos, y no generan ejercicios: igualmente haría falta un LLM. Sumar un segundo proveedor duplica integración, credenciales y modos de fallo. Se descarta hasta que una evaluación muestre que la traducción principal del LLM es peor.
2. **Una sola integración `openai_compatible` cubre casi todas las opciones** (OpenAI, DeepSeek, Ollama, vLLM). Cambiar de proveedor es cambiar tres variables.
3. **Para el lanzamiento**, el candidato inicial es **OpenAI GPT-5.4 nano** (con GPT-5.4 mini como escalón de calidad): salida estructurada estricta, política de datos documentada sin uso para entrenamiento y coste estimado bajo. **DeepSeek** es más barato pero procesa los datos en la RPC; aunque el contrato no envía datos personales, el texto que busca la persona usuaria sí viaja, así que no es la opción por defecto. **Claude Haiku 5.5** es el más barato por precio de lista y queda como candidato a evaluar, pero requiere un adaptador propio. La elección final se confirma con `make eval-language` antes del despliegue (Fase 7).
4. **Para desarrollo local** sin coste por token: **Ollama con Qwen3 8B** (o 4B en equipos con poca RAM), licencia Apache 2.0.
5. **vLLM** solo si la escala justifica GPU propia.

## Evaluación reproducible

- Casos versionados: `services/language-ai/tests/eval_cases/*.json` (palabras polisémicas, expresiones, falsos amigos, registro, los cinco idiomas).
- Sin tokens: `uv run pytest tests/eval` corre los casos contra el proveedor `demo` y comprueba que las reglas de calidad aceptan las salidas buenas y rechazan las malas.
- Con proveedor real (a mano, **cuesta tokens**): `make eval-language` con `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` y precios configurados. Imprime, por caso, si la salida validó al primer intento, intentos, latencia y coste estimado, y guarda un informe en `docs/architecture/ai-evaluations/<fecha>-<modelo>.md`. La revisión lingüística de las salidas la hace una persona: el script no puntúa la "naturalidad".

## Fuentes (consultadas el 2026-10-16)

- OpenAI — [GPT-5.4 mini y nano](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/), [modelos y precios](https://developers.openai.com/api/docs/models), [uso de datos de la API](https://developers.openai.com/api/docs/guides/your-data), [privacidad empresarial](https://openai.com/enterprise-privacy/).
- DeepSeek — [precios](https://api-docs.deepseek.com/quick_start/pricing), [política de privacidad](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html).
- Anthropic — tabla de modelos y precios de la documentación de la API de Claude (Claude Haiku 5.5: 0,10 / 0,50 USD por millón de tokens para prompts de hasta 100 k).
- Google — [precios de Cloud Translation](https://cloud.google.com/products/translate/pricing), [anuncio de Gemma 4](https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/), [ficha de Gemma 4 E4B](https://huggingface.co/google/gemma-4-E4B-it).
- Qwen — [Qwen (licencia de Qwen3)](https://en.wikipedia.org/wiki/Qwen), [biblioteca `qwen3` en Ollama](https://ollama.com/library/qwen3/tags).
- Ollama — [salidas estructuradas](https://docs.ollama.com/capabilities/structured-outputs).
- DeepL — no se pudo consultar la página oficial de precios desde el entorno; las fuentes secundarias indican cambios de planes en 2026. Por eso no figura un precio.
