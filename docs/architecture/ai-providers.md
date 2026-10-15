# Proveedores de traducción e IA

> Estado: **preliminar (Fase 0)**. Define la arquitectura de adaptadores y los criterios de evaluación. La comparación con datos actualizados (precios, calidad medida, latencia, licencias) y la elección del proveedor inicial se hacen en la **Fase 4**, con fuentes citadas y casos de evaluación reproducibles. Hasta entonces el proveedor por defecto es `demo`.

## Qué no vamos a hacer

- No construir ni entrenar un modelo propio.
- No clonar una plataforma de generación completa.
- No asumir que un modelo de pesos abiertos es gratuito para cualquier uso: cada licencia se revisa (uso comercial, umbrales de usuarios, restricciones de uso aceptable) y el hardware tiene coste.
- No elegir por popularidad.

## Arquitectura de adaptadores

```mermaid
classDiagram
    class TranslationProvider {
        <<interface>>
        +translate(req) TranslationResult
        +name: str
    }
    class LanguageContentProvider {
        <<interface>>
        +generate_scenarios(req) ScenarioBatch
        +generate_exercises(req) ExerciseBatch
        +evaluate_response(req) EvaluationProposal
        +name: str
    }
    class LLMClient {
        <<interface>>
        +complete_structured(messages, json_schema, timeout) RawCompletion
    }
    class OpenAICompatibleClient
    class DemoTranslationProvider
    class DemoContentProvider
    class LLMTranslationProvider
    class LLMContentProvider
    class DedicatedTranslationProvider

    TranslationProvider <|.. DemoTranslationProvider
    TranslationProvider <|.. LLMTranslationProvider
    TranslationProvider <|.. DedicatedTranslationProvider
    LanguageContentProvider <|.. DemoContentProvider
    LanguageContentProvider <|.. LLMContentProvider
    LLMTranslationProvider --> LLMClient
    LLMContentProvider --> LLMClient
    LLMClient <|.. OpenAICompatibleClient
```

- **Dos capacidades separadas** (`TranslationProvider` y `LanguageContentProvider`), configurables por separado: se puede traducir con un servicio dedicado y generar ejercicios con un LLM, o usar el mismo LLM para ambas.
- **Un cliente `OpenAICompatibleClient`** cubre varias opciones con la misma integración, cambiando solo `LLM_BASE_URL`, `LLM_API_KEY` y `LLM_MODEL`: la API de OpenAI, proveedores con API compatible (por ejemplo DeepSeek), **Ollama** en local y **vLLM** como servidor propio. Esto reduce el coste de cambiar de proveedor a configuración.
- `DedicatedTranslationProvider` (por ejemplo, DeepL o Google Cloud Translation) se implementa solo si la evaluación muestra que mejora la calidad o el coste de la traducción principal.
- Los proveedores `demo` usan el diccionario demo versionado ([ADR-0009](decisions/ADR-0009-modo-demo-y-respaldo.md)).

## Configuración prevista

| Variable | Ejemplo | Descripción |
|----------|---------|-------------|
| `TRANSLATION_PROVIDER` | `demo` \| `llm` \| `deepl` | Adaptador de traducción. |
| `CONTENT_PROVIDER` | `demo` \| `llm` | Adaptador de contenido. |
| `LLM_BASE_URL` | `https://api.openai.com/v1` · `http://ollama:11434/v1` | Endpoint compatible con OpenAI. |
| `LLM_API_KEY` | (secreto) | Clave del proveedor. Vacía para Ollama local. |
| `LLM_MODEL` | `nombre-del-modelo` | Modelo. |
| `LLM_TIMEOUT_S` | `12` | Timeout por llamada. |
| `LLM_PRICE_INPUT_PER_MTOK` / `LLM_PRICE_OUTPUT_PER_MTOK` | `0` | Precios configurados para estimar coste (USD por millón de tokens). Sin configurar → coste `null`. |
| `DEEPL_API_KEY` | (secreto) | Solo si `TRANSLATION_PROVIDER=deepl`. |

## Candidatos a evaluar en la Fase 4

| Opción | Tipo | Puntos a verificar |
|--------|------|--------------------|
| OpenAI (modelos pequeños/medianos actuales) | API de LLM | Calidad en es/en/pt/fr/it/de, soporte de salida estructurada, precio por token, latencia, política de datos (retención/entrenamiento). |
| DeepSeek | API de LLM compatible con OpenAI | Ídem; además, ubicación del procesamiento de datos y condiciones de uso. |
| DeepL | Traducción dedicada | Calidad de la traducción principal y sentidos; no genera ejercicios; plan gratuito con límites y condiciones. |
| Google Cloud Translation | Traducción dedicada | Ídem. |
| Ollama + modelo de pesos abiertos (familias Qwen, Llama, Gemma, Mistral u otras vigentes) | LLM local | Calidad real en los pares de idiomas, requisitos de RAM/GPU, **licencia exacta de cada versión**, latencia en CPU. Ideal para desarrollo sin coste por token. |
| vLLM | Servidor de inferencia propio | Solo si hay escala que justifique GPU propia; coste de infraestructura frente a API. |

## Criterios de comparación

1. **Calidad lingüística** medida con los casos de evaluación versionados: traducción correcta, sentidos relevantes, ejemplos naturales, ejercicios no ambiguos, idioma correcto en cada campo.
2. **Validez estructural**: porcentaje de respuestas que pasan Pydantic al primer intento.
3. **Coste** estimado por usuario activo y mes (traducciones + generación), con precios de las fuentes oficiales y fecha de consulta.
4. **Latencia** p50/p95 de traducción y de un lote de ejercicios.
5. **Licencia y condiciones**: uso comercial, retención de datos, uso para entrenamiento, restricciones.
6. **Requisitos de hardware** (opciones locales).
7. **Facilidad de integración y operación**.

El resultado se registra en un ADR (`ADR-00NN-proveedor-inicial`) con la tabla comparativa y las fuentes. Recomendación esperable (a confirmar con datos): API externa para el lanzamiento por calidad y simplicidad, y Ollama para desarrollo local; vLLM solo como alternativa futura.
