# Repetición espaciada — estrategia `ladder-v1`

> Estado: **implementado en la Fase 5**. Decisión en [ADR-0006](../architecture/decisions/ADR-0006-repeticion-espaciada.md). Función pura en `backend/src/modules/reviews/scheduler/ladder.ts`, con tests de tabla en `ladder.spec.ts` (cada calificación en cada escalón, topes, lapsos, escaleras distintas y la tabla de ejemplos de abajo).
> **Toda esta lógica vive en NestJS.** Ni el frontend ni el servicio lingüístico calculan fechas de repaso.

## Idea en una frase

Cada palabra sube un escalón cuando la recordás y baja dos cuando la olvidás; cada escalón tiene un intervalo de espera más largo que el anterior.

> Los intervalos son una **hipótesis inicial** del fundador, configurable y a evaluar con datos reales. No se presentan como científicamente óptimos.

## La escalera

| Escalón | Espera hasta la próxima revisión | Estado mostrado |
|---------|----------------------------------|-----------------|
| 0 | 5 minutos | Aprendiendo |
| 1 | 8 horas | Aprendiendo |
| 2 | 24 horas | Aprendiendo |
| 3 | 3 días | Repasando |
| 4 | 7 días | Repasando |
| 5 | 30 días ("1 mes") | Repasando |
| 6 | 180 días ("6 meses") | Dominada |

Configuración: `SRS_LADDER=5m,8h,24h,3d,7d,30d,180d` (unidades `m`, `h`, `d`). El backend valida al arrancar que haya entre 2 y 20 escalones estrictamente crecientes; si no, no arranca y explica por qué.

Estado según escalón (con la escalera por defecto): `learning` para 0–2, `reviewing` para 3–5, `mastered` para el último. Con una escalera configurada distinta: el último escalón es `mastered`, los primeros `⌈n/3⌉` son `learning`, el resto `reviewing`. `new` se usa solo mientras la palabra nunca fue repasada.

## Al guardar una palabra

```
step = 0
status = new
next_review_at = saved_at + ladder[0]     # 5 minutos
```

## Calificaciones

| Calificación | Cuándo | Nuevo escalón |
|--------------|--------|---------------|
| `again` | Respuesta incorrecta (automático) | `max(0, step − 2)` |
| `hard` | Correcta, pero la persona marcó "Me costó" | `step` (se repite el mismo intervalo) |
| `good` | Correcta (predeterminado) | `min(último, step + 1)` |
| `easy` | Correcta y la persona marcó "Fácil" | `min(último, step + 2)` |

```
new_step       = regla(grade, step)
next_review_at = answered_at + ladder[new_step]
status         = status_de(new_step)
review_count  += 1
correct_count += 1 si grade != again
lapse_count   += 1 si grade == again y el estado previo era reviewing o mastered
```

Se usa `answered_at` (el momento real de la respuesta), **no** la fecha en que vencía. Así:

- **Atrasos sin castigo:** si una palabra vencía hace 10 días y la recordás, sube un escalón igual que si llegaras a tiempo. No se borra ni se penaliza nada por atraso.
- **Sin bonificación por atraso** en `ladder-v1` (más simple de explicar). Se podrá evaluar en una versión futura.

## Ejemplos

Palabra guardada el lunes a las 10:00 (UTC, para simplificar).

| Momento | Respuesta | Escalón antes → después | Próxima revisión |
|---------|-----------|-------------------------|------------------|
| Lun 10:07 | correcta (`good`) | 0 → 1 | Lun 18:07 (+8 h) |
| Lun 21:30 | correcta, "Fácil" (`easy`) | 1 → 3 | Jue 21:30 (+3 d) |
| Dom 09:00 (atrasada) | incorrecta (`again`) | 3 → 1 | Dom 17:00 (+8 h) — lapso +1 |
| Dom 18:00 | correcta, "Me costó" (`hard`) | 1 → 1 | Lun 02:00 (+8 h) |
| Lun 08:00 | correcta (`good`) | 1 → 2 | Mar 08:00 (+24 h) |

## Práctica extra

Si la persona practica palabras que **no** estaban vencidas (relleno de una sesión corta), el intento se guarda con `affects_schedule = false`: cuenta para estadísticas e historial, pero `step` y `next_review_at` no cambian. Evita que repasar antes de tiempo "adelante" artificialmente la palabra.

## Ajustar la calificación después

Después de una respuesta correcta, la persona puede tocar "Me costó" o "Fácil" (por defecto quedó `good`). El cliente envía `PATCH /api/v1/reviews/attempts/{id}` con la nueva calificación. El backend:

1. Verifica que el intento es del usuario, fue correcto, afecta la programación, tiene menos de 10 minutos y es **el último** intento con efecto para esa palabra.
2. Recalcula con la función pura desde `step_before` y `answered_at` guardados (determinista).
3. Actualiza el intento (`grade`, `step_after`, `next_review_at_after`, `grade_adjusted_at`) y el estado de repaso en la misma transacción.

Si alguna condición no se cumple, responde `409 grade_adjustment_not_allowed` y no cambia nada.

## Archivar y reactivar

- Archivar una palabra pone `review_states.is_suspended = true`: desaparece de pendientes, conserva su escalón.
- Reactivarla pone `is_suspended = false` y, si `next_review_at` ya pasó, queda pendiente de inmediato (sin castigo).

## Cambiar la escalera en un entorno con datos

- Si la nueva escalera tiene menos escalones, los estados con `step` mayor al último se tratan como el último al calcular (no se reescriben en masa).
- `next_review_at` ya calculadas no se modifican; la nueva escalera aplica desde la próxima respuesta.
- `scheduler_version` registra qué estrategia calculó cada estado e intento, para analizar después.

## Implementación (contrato de la función pura)

```ts
type Grade = 'again' | 'hard' | 'good' | 'easy';

interface ScheduleInput {
  step: number;               // escalón actual
  status: ReviewStatus;       // estado actual (para contar lapsos)
  grade: Grade;
  answeredAt: Date;           // UTC
  ladder: readonly number[];  // intervalos en milisegundos
}

interface ScheduleOutput {
  step: number;
  status: ReviewStatus;
  nextReviewAt: Date;
  isLapse: boolean;
}

function schedule(input: ScheduleInput): ScheduleOutput;
```

Sin acceso a base de datos, reloj ni configuración global: todo entra por parámetros. Tests de tabla cubren cada calificación en cada escalón, los topes (0 y último), los lapsos y escaleras configuradas distintas.

## Pendientes ("due")

Una palabra está pendiente si `is_suspended = false` y `next_review_at <= now()`. El orden para armar sesiones es `next_review_at ASC` (las más atrasadas primero). Las fechas se devuelven en UTC (ISO 8601) y el frontend las muestra en la zona horaria del usuario.

## Qué se va a medir para revisar la estrategia

- Tasa de acierto por escalón (si en un escalón se falla mucho, el intervalo anterior es demasiado largo).
- Porcentaje de repasos vencidos que se completan dentro de las 24 h.
- Palabras correctas en el primer repaso tras 7 y 30 días.

Con datos suficientes, se evaluará FSRS u otro algoritmo adaptativo en un ADR nuevo.
