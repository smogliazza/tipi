# ADR-0006 — Repetición espaciada con escalera de intervalos configurable

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

El fundador propone intervalos de 5 minutos, 8 horas, 24 horas, 3 días, 7 días, 1 mes y 6 meses como **hipótesis inicial**. La especificación pide una sola estrategia, simple, testeable y configurable, que considere respuestas incorrectas/difíciles, correctas con esfuerzo y fáciles, sin castigar repasos atrasados. La lógica vive en NestJS.

## Opciones consideradas

1. **Escalera de intervalos con ajuste por calificación** (tipo Leitner) — fácil de explicar al usuario y de testear; usa directamente los intervalos propuestos; no se adapta a cada persona.
2. **SM-2** — adaptativo por elemento (factor de facilidad), pero sus intervalos no se corresponden con la hipótesis del fundador y mezclarlos sería incoherente.
3. **FSRS** — algoritmo adaptativo moderno, con mejores predicciones de memoria, pero necesita datos de uso para ajustar parámetros y es más difícil de explicar. Candidato a evaluar cuando haya datos reales.

## Decisión

Opción 1: **escalera configurable** `ladder-v1`. Especificación completa y ejemplos en [spaced-repetition.md](../../domain/spaced-repetition.md). Resumen:

- Escalones `0..6` = `[5m, 8h, 24h, 3d, 7d, 30d, 180d]`, configurables con `SRS_LADDER`.
- Al guardar una palabra: escalón 0, próxima revisión en 5 minutos.
- Calificación → nuevo escalón: `again` → `max(0, step − 2)`; `hard` → `step`; `good` → `step + 1`; `easy` → `step + 2` (con tope en el último).
- Próxima revisión = momento de la respuesta + intervalo del nuevo escalón.
- Los atrasos no penalizan ni bonifican. La práctica extra no altera la programación.
- Función pura `schedule(state, grade, reviewedAt, ladder) → newState` con tests de tabla.

## Consecuencias

- Fácil de explicar en la interfaz ("la próxima vez en 3 días").
- Se guarda `scheduler_version` en cada estado e intento: si se migra a FSRS, se puede convivir y comparar.
- Las métricas de la [visión](../../product/vision.md#cómo-sabremos-si-funciona) permitirán evaluar si la escalera funciona antes de cambiarla.
