# ADR-0003 — Servicio lingüístico Python sin estado

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

La especificación v2 aprueba un servicio Python/FastAPI especializado en generación y evaluación lingüística. Hay que decidir qué capacidades viven ahí, cómo se protege y dónde viven las claves de los proveedores.

## Opciones consideradas

1. **Traducción en NestJS, generación en Python** — dos lugares con adaptadores de proveedores y claves.
2. **Todo lo que habla con proveedores de IA o traducción en Python** — un solo lugar para adaptadores, prompts, validación de salida y claves; NestJS tiene un único cliente interno.
3. **Python con acceso a la base para cachear** — descartado por ADR-0002.

## Decisión

Opción 2.

- `services/language-ai` expone endpoints internos bajo `/internal/v1` (contrato en [language-service-contract.md](../language-service-contract.md)).
- Contiene dos capacidades **separadas por interfaz**, aunque un mismo proveedor pueda implementar ambas:
  - `TranslationProvider`: equivalencias, sentidos, categoría gramatical, registro.
  - `LanguageContentProvider`: ejemplos, escenarios, ejercicios y evaluación de respuestas abiertas.
- Es **sin estado**: no guarda nada entre peticiones. La caché de traducciones y el registro de uso los persiste NestJS con los metadatos que Python devuelve.
- Seguridad: no se publica a Internet (solo red interna de Docker / privada) **y** exige un token de servicio (`X-Internal-Token`) comparado en tiempo constante. Ambas cosas, no una sola.
- No se entrena ni se construye ningún modelo propio. Se reutilizan proveedores y motores existentes vía adaptadores (ver [ai-providers.md](../ai-providers.md)).

## Consecuencias

- Cambiar de proveedor o modelo es configuración (`TRANSLATION_PROVIDER`, `CONTENT_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`…), no código de dominio.
- NestJS debe tolerar que el servicio esté caído: errores tipados, timeouts y ejercicios de respaldo (ADR-0009).
- Si la generación se vuelve lenta y necesita procesamiento asíncrono, se documentará una propuesta de cola en un ADR nuevo; no se introduce en el MVP.
