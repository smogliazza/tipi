# Cómo contribuir

## Flujo de trabajo

1. Crear una rama desde `main`: `tipo/descripcion-corta` (por ejemplo, `feat/vocabulary-filters`, `fix/oauth-state`, `docs/database-indexes`). Para el trabajo por fases: `fase-N-tema`.
2. Hacer cambios pequeños y coherentes. Una funcionalidad o capa por PR cuando sea posible.
3. Antes de abrir el PR, ejecutar localmente: `make lint typecheck test` (a partir de la Fase 1).
4. Abrir un PR con: qué cambia, por qué, cómo se probó (comandos y resultados reales), qué documentación se actualizó y qué queda pendiente.
5. Al menos una revisión antes de fusionar a `main`. `main` siempre debe poder levantarse siguiendo el README.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):

```
<tipo>(<ámbito>): <descripción en imperativo>

feat(backend): add idempotent review attempts
fix(frontend): keep focus on answer input after feedback
docs(database): document review_states partial index
```

Tipos: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `build`, `ci`, `perf`.
Ámbitos: `frontend`, `backend`, `language-ai`, `db`, `docker`, `docs`, `repo`.

## Checklist del PR

- [ ] Tests nuevos o actualizados para el comportamiento cambiado.
- [ ] `make lint typecheck test` ejecutado; resultados en la descripción.
- [ ] Si cambia `schema.prisma` o migraciones: `docs/database/` actualizada.
- [ ] Si cambia la API pública: `make contracts` ejecutado y `docs/architecture/api-contracts.md` revisado.
- [ ] Si cambia el contrato interno: JSON Schema, fixtures y `language-service-contract.md` actualizados.
- [ ] Si hay una decisión técnica relevante: ADR nuevo.
- [ ] Sin secretos, sin textos de usuario en logs, sin botones falsos.

## Estilo

- **TypeScript:** `strict`, ESLint + Prettier. Lógica de negocio en *services*; controladores finos. Sin `any` salvo justificado con comentario.
- **Python:** Ruff (lint + formato), mypy estricto en `app/`, tipado completo, modelos Pydantic para toda entrada/salida.
- **Nombres:** inglés en código y base de datos; español en documentación, mensajes de interfaz y mensajes de error al usuario.
- **Formato general:** `.editorconfig` (UTF-8, LF, 2 espacios; 4 en Python).

## Documentación

- La documentación vive en `docs/` y se actualiza en el mismo PR que el código.
- Diagramas en Mermaid dentro del Markdown (se ven en GitHub).
- Decisiones relevantes como ADR numerados ([plantilla](docs/architecture/decisions/README.md#plantilla)).
