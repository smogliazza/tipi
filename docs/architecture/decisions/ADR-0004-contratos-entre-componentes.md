# ADR-0004 — Contratos: OpenAPI público y JSON Schema interno

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

Hay dos fronteras: frontend ↔ NestJS (pública) y NestJS ↔ Python (interna). Definir tipos a mano en cada lado produce divergencias silenciosas, sobre todo con agentes de IA que editan un lado sin ver el otro.

## Opciones consideradas

1. Tipos escritos a mano en cada componente — simple al principio, diverge con el tiempo.
2. Paquete TypeScript compartido — no sirve para Python y acopla frontend y backend.
3. **Generar desde una fuente de verdad por frontera** — OpenAPI para la pública; JSON Schema generado desde Pydantic para la interna.

## Decisión

Opción 3.

**API pública**
- NestJS declara DTOs con `class-validator` + `@nestjs/swagger`. `ValidationPipe` global con `whitelist` y `forbidNonWhitelisted`.
- Un script (`pnpm openapi:export`) escribe `docs/architecture/openapi.json`. El frontend genera sus tipos con `openapi-typescript` (`pnpm api:types`).
- Un test de CI verifica que `openapi.json` está actualizado.

**Contrato interno**
- Los modelos Pydantic de `services/language-ai/app/schemas` son la fuente de verdad.
- Un script (`uv run python -m app.contracts.export`) escribe JSON Schema en `services/language-ai/contracts/*.schema.json`, versionados en git.
- NestJS valida **cada respuesta** de Python con Ajv usando esos JSON Schema antes de guardarla o devolverla. También valida la versión (`schema_version`).
- Fixtures JSON en `services/language-ai/contracts/fixtures/` se usan en tests de ambos lados, sin consumir tokens.

**Formato de errores común** en la API pública: `{ "error": { "code", "message", "details?", "requestId" } }` (ver [api-contracts.md](../api-contracts.md#formato-de-errores)).

## Consecuencias

- Cambiar un contrato obliga a regenerar artefactos; los tests de "artefacto actualizado" lo detectan si alguien lo olvida.
- La doble validación (Pydantic en Python + Ajv en NestJS) es intencional: NestJS no confía en la salida de un servicio que habla con un LLM.
