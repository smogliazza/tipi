# ADR-0014 — Proveedor lingüístico inicial y adaptadores

- Estado: Aceptado (complementado por [ADR-0015](ADR-0015-portabilidad-proveedor.md))
- Fecha: 2026-10-16

## Contexto

La Fase 4 conecta la traducción y la generación de contenido con proveedores reales. AGENTS.md prohíbe entrenar modelos y exige reutilizar proveedores vía adaptadores, con modo demo identificado cuando falta una credencial. La evaluación completa (precios, datos, licencias, hardware, fuentes) está en [ai-providers.md](../ai-providers.md). En el entorno de la Fase 4 no había credenciales de ningún proveedor, así que la calidad lingüística **no se midió**.

## Opciones consideradas

1. **API de LLM vía protocolo compatible con OpenAI** (OpenAI, DeepSeek, Ollama, vLLM con el mismo cliente) — una integración, salida estructurada, cambio de proveedor por configuración. Coste por token y dependencia de un tercero.
2. **Traducción dedicada (DeepL / Google Cloud Translation) + LLM para ejercicios** — buena traducción de frases, pero no devuelve sentidos, registro ni ejemplos; obliga a mantener dos proveedores y dos modos de fallo.
3. **Modelo abierto autoalojado (vLLM con GPU)** — sin coste por token ni datos a terceros; coste fijo de GPU y operación que no se justifica con la escala inicial.
4. **Adaptador propio para la API de Anthropic (Claude Haiku 5.5)** — el precio de lista más bajo de los evaluados; requiere un cliente distinto.

## Decisión

- Se implementa **un solo cliente `openai_compatible`** (`chat/completions` con `response_format` `json_schema` estricto) y dos adaptadores sobre él: `LLMTranslationProvider` y `LLMContentProvider`. Toda salida se valida con Pydantic **y** con las reglas de calidad del servicio; si no valida, se regenera hasta `GENERATION_MAX_RETRIES` veces y luego se responde `422 generation_failed_validation`.
- **Valor por defecto: `demo`** en ambos proveedores. Sin credenciales, el sistema funciona con el diccionario demo y lo informa (`mode: "demo"`).
- **Candidato de lanzamiento: OpenAI GPT-5.4 nano** (GPT-5.4 mini si la evaluación muestra calidad insuficiente), por salida estructurada estricta, política de datos documentada (sin uso para entrenamiento por defecto) y coste estimado bajo. Se confirma con `make eval-language` antes del despliegue (Fase 7); si otro candidato gana, se cambia por configuración y se registra en un ADR nuevo.
- **Desarrollo local: Ollama + Qwen3 8B** (Apache 2.0), mismo cliente.
- **DeepSeek** queda como alternativa de coste, no por defecto: procesa los datos en la RPC.
- **Traducción dedicada: descartada** por ahora. Se elimina `TRANSLATION_PROVIDER=deepl` y `DEEPL_API_KEY` (previstos en la Fase 0) para no ofrecer una opción sin implementar.
- **Claude Haiku 5.5**: candidato a evaluar en una fase posterior con un adaptador propio; no se implementa ahora para no sumar una segunda integración sin datos de calidad.
- Los precios para estimar coste se **configuran** (`LLM_PRICE_*_PER_MTOK`); el código no trae una tabla de precios que envejezca.

## Consecuencias

- Cambiar de proveedor compatible es cambiar `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` y los precios.
- Un proveedor que ignore `response_format` (Ollama < 0.5, modelos sin soporte) no rompe el sistema: la validación lo detecta y se regenera o se informa el error.
- La elección final del modelo de producción depende de una evaluación con tokens reales que todavía no se ejecutó. Revisar este ADR cuando exista el primer informe en `docs/architecture/ai-evaluations/`.
