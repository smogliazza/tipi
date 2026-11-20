# Práctica, ejercicios y evaluación

> Estado: **implementado en la Fase 5** en `backend/src/modules/practice` (sesiones, armado, respuestas) y `reviews` (planificador, pendientes, progreso), con contenido generado por `services/language-ai` (Fase 4). Diferencias con el diseño original, al final del documento.

## Ciclo de vida del contenido de práctica

```mermaid
flowchart TD
    A["Usuario guarda una palabra"] --> B["NestJS crea vocabulary_item + review_state"]
    B --> C{"¿Servicio lingüístico<br/>disponible?"}
    C -- sí --> D["En segundo plano, dentro del mismo proceso:<br/>pedir escenarios y ejercicios"]
    D --> E["Validar con JSON Schema<br/>y reglas de negocio"]
    E -- válido --> F[("Guardar scenarios + exercises<br/>origin = provider o demo")]
    E -- inválido --> G["Registrar en provider_usage_logs<br/>y no guardar"]
    C -- no --> H["Nada: se resolverá al armar la sesión"]
    G --> H
```

- La generación posterior al guardado **no bloquea** la respuesta al usuario. No hay cola: es una promesa en el mismo proceso, con su propio timeout y manejo de errores. Si el proceso se reinicia en el medio, no se pierde nada importante: se vuelve a intentar al armar la siguiente sesión.
- Meta por palabra: al menos **2 ejercicios activos** de tipos distintos.
- Los ejercicios se **reutilizan** entre sesiones (`times_served`); no se llama a la IA cada vez.

## Armar una sesión (`POST /api/v1/practice-sessions`)

1. Si hay una sesión `in_progress`, se marca `abandoned` (lo respondido se conserva).
2. `N = user_preferences.session_size` (10 por defecto; 3–20). El cliente puede pedir menos, nunca más.
3. Seleccionar palabras:
   - **Vencidas**: `review_states` no suspendidas con `next_review_at <= now()`, ordenadas por `next_review_at ASC`, hasta `N`.
   - Si hay menos de 5 vencidas y el cliente pidió `includeExtra = true`, completar hasta 5 con las **próximas a vencer** como práctica extra (`affects_schedule = false`).
   - Si no hay ninguna, responder `200` con `{ session: null, reason: "nothing_due" }` y el momento de la próxima revisión.
4. Para cada palabra, elegir un ejercicio:
   - Tipo según escalón: escalones 0–1 → reconocimiento (`multiple_choice`, `meaning_in_context`); escalón ≥ 2 → recuperación activa (`cloze`), con reconocimiento como alternativa.
   - Entre los activos (`retired_at IS NULL`) del tipo preferido, el de menor `times_served`; evitar repetir el mismo ejercicio del último intento.
   - Si no hay ejercicio adecuado: pedir al servicio lingüístico **en un solo lote** los ejercicios faltantes (timeout total 8 s). Si falla o vence el tiempo, usar **ejercicios de respaldo** ([ADR-0009](../architecture/decisions/ADR-0009-modo-demo-y-respaldo.md)).
5. Para cada `cloze`, fijar la **pista** del ítem (`hint_kind`, PRD-03), ver abajo.
6. Insertar `practice_sessions` + `practice_session_items` en una transacción; incrementar `times_served`.
7. Responder la sesión con los enunciados (`prompt`), **sin** soluciones.

## Pista de los huecos: traducción → definición (PRD-03)

La pista de un `cloze` se vuelve más exigente a medida que la palabra avanza:

| Situación | Pista |
|-----------|-------|
| Primer `cloze` de la palabra | La traducción (`meaning`) |
| Ya acertó un `cloze` que contó para el calendario | La **definición** en el idioma que se aprende (`vocabulary_items.definition`) |
| Después de ese acierto hubo una respuesta incorrecta que contó para el calendario (de cualquier tipo) | Otra vez la traducción, hasta acertar un `cloze` |
| La palabra no tiene definición | Siempre la traducción |

- Se decide al **armar la sesión** (`practice_session_items.hint_kind`), no al mostrar, así no cambia si se recarga. El texto sale siempre de la palabra (significado y definición actuales), no del ejercicio guardado.
- Con definición, el enunciado trae también la traducción (`translationHint`) para el botón **«Ver en español»**. Si se usa (`hintRevealed: true` al responder) y la respuesta es correcta, la calificación es `hard` y no se puede ajustar después. Una incorrecta sigue siendo `again`.
- **De dónde sale la definición:** de la caché de traducciones al guardar (la del sentido elegido, nunca del cliente); si falta, se pide **una sola vez** al servicio lingüístico en el próximo lote de ejercicios (`want_definition`), con un `cloze` extra si la palabra ya tenía ejercicios, y se marca `definition_requested_at`. La persona la puede editar o borrar; si cambia el significado sin mandar una nueva, se borra y se vuelve a pedir.

## Ejercicios de respaldo (sin IA)

| Tipo | Cómo se construye | Requisito |
|------|-------------------|-----------|
| `multiple_choice` | Enunciado: "¿Qué significa «term»?" (con un ejemplo guardado como contexto si existe). Opciones: el `meaning` correcto + 3 `meaning` de otras palabras del mismo par del usuario, al azar con semilla fija por sesión. | ≥ 4 palabras en el par. |
| `cloze` | Toma un ejemplo guardado que contenga el término y lo reemplaza por `____`. Respuesta aceptada: el término. | Un ejemplo que contenga el término literal. |
| `recall` | "¿Te acordás qué significa «term»?" → muestra el significado → la persona elige "No me acordaba" (`again`) / "Me costó" / "Bien" / "Fácil". | Ninguno. |

Se identifican con `origin = 'fallback'` y la interfaz los presenta como "Ejercicio simple".

## Responder (`POST /api/v1/reviews/attempts`)

Cuerpo: `{ sessionItemId, answer, responseMs, idempotencyKey, hintRevealed? }` (`hintRevealed`, PRD-03: solo cuenta en un `cloze` con definición).

1. Si ya existe un intento del usuario con esa `idempotencyKey`, devolver ese resultado (sin efectos).
2. Verificar que el ítem pertenece a una sesión del usuario, está `in_progress` y no fue respondido.
3. Evaluar (ver abajo). Si es incorrecta → `grade = again`; si es correcta → `grade = good` (provisional).
4. Si `affects_schedule`: bloquear `review_states` (`FOR UPDATE`) y aplicar el [planificador](spaced-repetition.md).
5. Insertar `review_attempts`, marcar `answered_at` del ítem, actualizar contadores de la sesión; si era el último ítem, completar la sesión.
6. Responder: `{ attemptId, isCorrect, expected, explanation, feedback, grade, nextReviewAt, sessionProgress }`.

## Evaluación de respuestas

La decisión final **siempre** es de NestJS.

| Tipo | Método (`evaluation_method`) | Regla |
|------|------------------------------|-------|
| `multiple_choice`, `meaning_in_context` | `option_match` | `answer === solution.correctOptionId`. |
| `cloze` | `normalized_match` | Normalizar respuesta y variantes aceptadas con `normalizeTerm` ([schema.md](../database/schema.md#normalización-de-texto)). Coincidencia exacta → correcta. Si no, ver tolerancia. |
| `recall` | `self_assessed` | La calificación es la que elige la persona. |
| (futuro) producción breve | `ai_rubric` | `POST /internal/v1/evaluate-response` devuelve una propuesta con rúbrica; NestJS valida y decide. Fuera del MVP inicial. |

**Tolerancia en `cloze`:** si la respuesta tiene distancia de edición 1 (Damerau-Levenshtein) con alguna variante aceptada **y** la variante tiene 6 o más caracteres, se considera correcta con aviso ("¡Bien! Ojo con la ortografía: *overwhelmed*") y la calificación provisional pasa a `hard`. Las tildes **sí** cuentan como diferencia (no se ignoran), pero entran en la tolerancia de 1.

## Feedback

- Correcta: confirmación breve + explicación + ejemplo.
- Incorrecta: sin culpa ("Casi. Era *bark*.") + explicación + la respuesta esperada.
- Nunca se muestran puntajes comparativos con otras personas.
- Textos en español rioplatense natural, sin exagerar modismos.

## Fin de sesión y abandono

- La sesión se completa al responder su último ítem. Resumen: `planned_count`, `answered_count`, `correct_count` y, por palabra, la próxima revisión.
- `POST /api/v1/practice-sessions/{id}/finish` permite terminar antes: la sesión pasa a `abandoned` (nombre técnico; la interfaz dice "Terminaste antes") y conserva lo respondido.
- Una tarea programada marca `abandoned` las sesiones `in_progress` sin actividad por más de 2 horas.

## Calidad del contenido generado

Reglas que el servicio lingüístico valida **y** NestJS revalida antes de guardar:

- El término (o una forma flexionada declarada) aparece en el contexto; en `cloze`, el hueco reemplaza exactamente una aparición.
- Exactamente una opción correcta; distractores plausibles pero inequívocamente incorrectos en ese contexto.
- Idioma correcto en cada campo (frases en el idioma que se aprende; explicaciones en el nativo).
- Longitudes dentro de los límites del esquema.
- Sin contenido ofensivo ni datos personales inventados de personas reales.

Si un usuario reporta un ejercicio ("Este ejercicio está mal"), se retira (`retired_at`) y se registra para revisión en `exercise_reports`. **Implementado en la Fase 6:** el botón aparece debajo del resultado de cada ejercicio (también en los de respaldo y en práctica extra); pide un motivo (`wrong_answer`, `unclear`, `wrong_language`, `inappropriate`, `other`) y un detalle opcional de hasta 300 caracteres. El reporte **no** cambia la respuesta registrada ni la próxima revisión: si la respuesta "correcta" estaba mal y la persona quedó con `again`, el lapso se mantiene (ver limitaciones en el [informe de la Fase 6](../development/phase-reports.md)). La palabra sigue en práctica con otro ejercicio: uno guardado que no esté retirado, uno nuevo del lote o uno de respaldo.

## Implementación (Fase 5): decisiones y diferencias con el diseño

- **Sin generación en segundo plano al guardar.** Los ejercicios se piden al armar la sesión, en un solo lote por par de idiomas (de a 10 palabras, en paralelo, con el plazo de lote `LANGUAGE_SERVICE_BATCH_TIMEOUT_MS`), y se guardan para reutilizarse. Se volvió a evaluar en la Fase 6 y se mantiene así: generar al guardar exige una tarea suelta en el mismo proceso (sin cola, por AGENTS.md) que complica el cierre ordenado y los tests, y gastaría tokens en palabras que quizá nunca se practiquen. El costo es una espera de hasta `LANGUAGE_SERVICE_BATCH_TIMEOUT_MS` la primera vez que se practica una palabra; si se vence, sale el respaldo.
- **Qué se pide:** `multiple_choice` y `cloze` para cada palabra sin ejercicios generados de su tipo preferido. Antes de guardar, NestJS revalida las reglas de negocio (opciones únicas, una correcta, un solo hueco) y convierte el formato a camelCase (`exercises.prompt/solution`, [schema.md](../database/schema.md)).
- **Elección:** dentro de los tipos preferidos se prefieren los generados sobre los de respaldo, después el menos servido, y se evita el ejercicio del último intento de esa palabra si hay otro.
- **Respaldo:** escalón ≥ 2 → huecos (con un ejemplo guardado donde el término aparece una sola vez como palabra completa) → opción múltiple → recuerdo; escalones 0–1 → opción múltiple → recuerdo. Los ejercicios de respaldo también se guardan (`origin = fallback`) porque cada ítem de sesión apunta a un ejercicio.
- **Recuerdo:** como la evaluación la hace la persona, el ítem incluye el significado (`reveal`) para mostrarlo antes de autoevaluarse. Es la única excepción a "la solución no viaja antes de responder". La respuesta es la calificación (`again`, `hard`, `good`, `easy`) y no se ofrece ajustarla después.
- **Respuestas:** el estado de repaso se bloquea con `SELECT … FOR UPDATE` dentro de la transacción. Con la misma `idempotencyKey` se devuelve el resultado original (también ante envíos simultáneos). Con otra clave para un ítem ya respondido → `409 session_item_already_answered`; una clave reutilizada para otro ítem → `409 idempotency_key_reused`.
- **Práctica extra:** no toca `review_states` (ni contadores), solo queda el intento con `affects_schedule = false`.
- **Abandono:** una tarea cada 10 minutos marca `abandoned` las sesiones sin actividad por más de 2 horas.
