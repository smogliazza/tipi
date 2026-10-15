# Informes de fase

Cada fase cierra con un informe: qué se hizo, comandos ejecutados con resultados reales, limitaciones y próximos pasos.

---

## Fase 0 — Inspección y planificación (2026-10-15)

### Inspección inicial

- Repositorio `smogliazza/tipi`: solo `LICENSE` (MIT) y un `README.md` de una línea. Sin código previo.
- Entorno de trabajo del agente: Node.js 22.22, pnpm, Python 3.13, `uv`, binarios de PostgreSQL 16. Docker CLI instalado pero **sin daemon disponible**; en la Fase 1 la base se verificará con PostgreSQL local y `compose.yaml` quedará documentado para ejecutarse en una máquina con Docker.
- Especificaciones de referencia: *TIPI — Especificación técnica v2* (arquitectura NestJS + Python + PostgreSQL) y el plan incremental por fases del fundador. La v2 reemplaza a la v1 (Laravel) donde difieren.

### Entregables

- Producto: visión, requisitos con identificadores, flujos A–G, glosario.
- Arquitectura: visión general con diagramas, límites entre componentes, contrato de la API pública, contrato interno con el servicio lingüístico, arquitectura de proveedores (preliminar).
- **Base de datos completa**: 15 tablas, enums, formatos JSONB, diagrama ER, diccionario de datos, índices y restricciones con justificación, procedimiento de migraciones y seeders.
- Dominio: estrategia de repetición espaciada `ladder-v1` con ejemplos verificados a mano; práctica, ejercicios, evaluación y respaldo sin IA.
- Seguridad y privacidad: inventario de datos, terceros, menores, modelo de amenazas.
- Operación: variables de entorno.
- ADRs 0001–0010.
- `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.editorconfig`, `.gitignore` de raíz; `README.md` y `AGENTS.md` de `frontend/`, `backend/` y `services/language-ai/`.

### Comprobaciones ejecutadas

| Comprobación | Resultado |
|--------------|-----------|
| Script de verificación de enlaces internos y anclas en todos los `.md` | 0 problemas (tras corregir 3 anclas y 1 enlace a un documento de la Fase 7) |
| Validación automática de Mermaid con `mermaid` + `jsdom` | **No ejecutada**: el registro de npm no es accesible desde el entorno del agente (ver limitaciones). Se hizo revisión manual: etiquetas con caracteres especiales entre comillas y sin `;` en mensajes de diagramas de secuencia. Conviene confirmar que se ven bien en GitHub. |
| Ejemplos numéricos del planificador (`spaced-repetition.md`) | Verificados a mano paso por paso |
| Índice de destino del término en el ejemplo de `scenarios.content` (`targetSpan` 32–36) | Verificado a mano |

### Decisiones confirmadas por el fundador (2026-10-15)

Las seis decisiones siguientes quedaron confirmadas; los ADR correspondientes se mantienen en estado *Aceptado*.

1. **Término + significado** en lugar de "texto original + traducción" ([ADR-0008](../architecture/decisions/ADR-0008-modelo-termino-significado.md)).
2. **Escalera de intervalos** con `again → −2`, `hard → =`, `good → +1`, `easy → +2` ([ADR-0006](../architecture/decisions/ADR-0006-repeticion-espaciada.md)).
3. **Toda llamada a proveedores (incluida la traducción) en Python** ([ADR-0003](../architecture/decisions/ADR-0003-servicio-linguistico-python.md)).
4. **Sesiones opacas en la base** en lugar de JWT ([ADR-0005](../architecture/decisions/ADR-0005-autenticacion-y-sesiones.md)).
5. **Cuentas demo efímeras por visitante** en lugar de una cuenta demo compartida ([ADR-0009](../architecture/decisions/ADR-0009-modo-demo-y-respaldo.md)).
6. ~~Idiomas iniciales: es, en, pt, fr, it, de~~ → **Confirmado por el fundador (2026-10-15): es, en, pt, fr, it.** El alemán queda fuera de la primera etapa para acotar la complejidad (además del inglés, todos los idiomas iniciales son romances); se puede agregar después con una entrada en el seeder y una evaluación de calidad propia.

### Limitaciones

- Sin código ejecutable: es lo esperado en esta fase.
- Docker no disponible en el entorno del agente (ver arriba).
- **Los registros de paquetes no son accesibles desde el entorno del agente**: `registry.npmjs.org` responde 403 por política del proxy de salida y no hay resolución DNS directa (lo mismo para `pypi.org`). Esto **bloquea la Fase 1** en este entorno (no se pueden instalar NestJS, Prisma, React ni FastAPI). Opciones: habilitar el acceso a npm y PyPI para la sesión, o ejecutar la Fase 1 en un entorno con acceso a esos registros.
- La elección de proveedor de IA queda para la Fase 4, con investigación y fuentes.

### Próximo paso

Fase 1 — infraestructura y base de datos: `compose.yaml`, esqueletos con health checks, `schema.prisma` a partir de `docs/database/`, migración inicial con restricciones manuales, seeders idempotentes, `.env.example` y `Makefile`.
