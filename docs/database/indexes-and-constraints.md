# Índices y restricciones

> Estado: implementado en la Fase 1 (migración `20261015202956_init`). `test/db/constraints.e2e-spec.ts` verifica contra PostgreSQL real que existen **exactamente** las restricciones `CHECK` de esta página, que cada una rechaza datos inválidos, el predicado de cada índice parcial y las claves foráneas compuestas.
> Columna **Dónde se declara**: `Prisma` = se expresa en `schema.prisma`; `SQL` = Prisma no lo soporta y se agrega a mano en el SQL de la migración (ver [migrations.md](migrations.md#restricciones-que-se-escriben-a-mano)).

## Claves primarias

Todas las tablas usan `id uuid` (UUIDv7 generado por la aplicación) salvo:

| Tabla | PK | Motivo |
|-------|----|--------|
| `languages` | `code` | Clave natural estable y legible. |
| `user_preferences` | `user_id` | Relación 1:1 con `users`. |
| `review_states` | `vocabulary_item_id` | Relación 1:1 con `vocabulary_items`. |

## Claves foráneas

| Tabla.columna | Referencia | Al borrar | Motivo |
|---------------|-----------|-----------|--------|
| `oauth_accounts.user_id` | `users.id` | CASCADE | Dato personal. |
| `auth_sessions.user_id` | `users.id` | CASCADE | Dato personal. |
| `user_preferences.user_id` | `users.id` | CASCADE | 1:1. |
| `user_preferences.native_language_code` | `languages.code` | RESTRICT | Un idioma en uso no se borra; se deshabilita. |
| `user_preferences.learning_language_code` | `languages.code` | RESTRICT | Ídem. |
| `translation_cache.source_language_code` | `languages.code` | RESTRICT | Ídem. |
| `translation_cache.target_language_code` | `languages.code` | RESTRICT | Ídem. |
| `translation_cache.examples_language_code` | `languages.code` | RESTRICT | Ídem. |
| `vocabulary_items.user_id` | `users.id` | CASCADE | Dato personal. |
| `vocabulary_items.learning_language_code` | `languages.code` | RESTRICT | Ídem idiomas. |
| `vocabulary_items.native_language_code` | `languages.code` | RESTRICT | Ídem idiomas. |
| `vocabulary_examples.vocabulary_item_id` | `vocabulary_items.id` | CASCADE | Sin palabra no tiene sentido. |
| `scenarios.vocabulary_item_id` | `vocabulary_items.id` | CASCADE | Ídem. |
| `exercises.vocabulary_item_id` | `vocabulary_items.id` | CASCADE | Ídem. |
| `exercises.scenario_id` | `scenarios.id` | SET NULL | El ejercicio sigue siendo válido sin el escenario. |
| `exercise_reports.user_id` | `users.id` | CASCADE | Dato personal (Fase 6). |
| `exercise_reports.exercise_id` | `exercises.id` | CASCADE | Sin ejercicio el reporte no tiene sentido. |
| `review_states.(vocabulary_item_id, user_id)` | `vocabulary_items.(id, user_id)` | CASCADE | **Compuesta**, ver abajo. |
| `review_states.user_id` | `users.id` | CASCADE | Redundante con la compuesta, explícita para claridad. |
| `practice_sessions.user_id` | `users.id` | CASCADE | Dato personal. |
| `practice_session_items.session_id` | `practice_sessions.id` | CASCADE | Parte de la sesión. |
| `practice_session_items.vocabulary_item_id` | `vocabulary_items.id` | CASCADE | Si se borra la palabra, se quita de la sesión. |
| `practice_session_items.exercise_id` | `exercises.id` | CASCADE | Los ejercicios solo se borran junto con su palabra. |
| `review_attempts.(vocabulary_item_id, user_id)` | `vocabulary_items.(id, user_id)` | CASCADE | **Compuesta**. |
| `review_attempts.user_id` | `users.id` | CASCADE | Dato personal. |
| `review_attempts.session_item_id` | `practice_session_items.id` | SET NULL | El historial de la palabra se conserva aunque se purgue la sesión. |
| `review_attempts.exercise_id` | `exercises.id` | SET NULL | Ídem. |
| `provider_usage_logs.user_id` | `users.id` | SET NULL | Conservar métricas agregadas sin dato personal. |
| `push_subscriptions.user_id` | `users.id` | CASCADE | Dato personal (Fase 7). |

### Claves foráneas compuestas

`vocabulary_items` declara una restricción única adicional `UNIQUE (id, user_id)` (redundante para la unicidad, necesaria como destino de FK). `review_states` y `review_attempts` referencian `(vocabulary_item_id, user_id)`. Efecto: **la base rechaza** cualquier estado de repaso o intento cuyo `user_id` no sea el dueño de la palabra, aunque el código tenga un error. Es una segunda línea de defensa del aislamiento por usuario (requisito P0-15). Prisma lo soporta con `@@unique([id, userId])` y `@relation(fields: [vocabularyItemId, userId], references: [id, userId])`.

## Restricciones únicas

| Nombre | Tabla | Columnas | Motivo | Dónde se declara |
|--------|-------|----------|--------|------------------|
| `users_email_key` | `users` | `email` | Un email, una cuenta. `NULL` permitido (demo) y no colisiona. | Prisma |
| `oauth_accounts_provider_account_key` | `oauth_accounts` | `provider, provider_account_id` | Una identidad externa pertenece a un solo usuario. | Prisma |
| `oauth_accounts_user_provider_key` | `oauth_accounts` | `user_id, provider` | Una cuenta de cada proveedor por usuario. | Prisma |
| `auth_sessions_token_hash_key` | `auth_sessions` | `token_hash` | Búsqueda de sesión por token. | Prisma |
| `translation_cache_lookup_key` | `translation_cache` | `source_language_code, target_language_code, examples_language_code, query_normalized, provider, schema_version` | Una entrada por consulta idéntica; *upsert* concurrente seguro. | Prisma |
| `vocabulary_items_user_term_key` | `vocabulary_items` | `user_id, learning_language_code, native_language_code, term_normalized` | No duplicar palabras. | Prisma |
| `vocabulary_items_id_user_key` | `vocabulary_items` | `id, user_id` | Destino de las FKs compuestas. | Prisma |
| `vocabulary_examples_item_position_key` | `vocabulary_examples` | `vocabulary_item_id, position` | Orden estable. | Prisma |
| `practice_session_items_session_position_key` | `practice_session_items` | `session_id, position` | Orden estable. | Prisma |
| `practice_session_items_session_item_key` | `practice_session_items` | `session_id, vocabulary_item_id` | Una palabra una vez por sesión. | Prisma |
| `review_attempts_session_item_key` | `review_attempts` | `session_item_id` | Un intento por ítem de sesión (los `NULL` no colisionan). | Prisma |
| `review_attempts_idempotency_key` | `review_attempts` | `user_id, idempotency_key` | Reintentos sin duplicados. | Prisma |
| `push_subscriptions_endpoint_key` | `push_subscriptions` | `endpoint` | Un navegador, una suscripción (alta o actualización por `endpoint`; Fase 7). | Prisma |
| `exercise_reports_user_exercise_key` | `exercise_reports` | `user_id, exercise_id` | Un reporte por persona y ejercicio; repetir devuelve el original (Fase 6). | Prisma |
| `review_states_item_user_key` | `review_states` | `vocabulary_item_id, user_id` | Redundante con la PK; Prisma la exige para declarar la relación 1:1 con FK compuesta. | Prisma |
| `practice_sessions_one_in_progress` | `practice_sessions` | `user_id` **WHERE** `status = 'in_progress'` | Una sola sesión en curso por usuario. | **SQL** (índice único parcial) |

## Restricciones `CHECK`

Todas se escriben en **SQL** dentro de la migración, porque Prisma no las declara.

"No en blanco" se expresa como `col ~ '[^[:space:]]'` (al menos un carácter que no sea espacio en blanco). En el diseño de la Fase 0 figuraba `length(trim(col)) > 0`, pero `trim()` de PostgreSQL solo quita espacios: el test de restricciones mostró que aceptaba un significado formado solo por una tabulación. Se corrigió antes de aplicar la migración en cualquier entorno compartido.

| Nombre | Tabla | Expresión | Motivo |
|--------|-------|-----------|--------|
| `languages_code_format` | `languages` | `code ~ '^[a-z]{2,3}(-[A-Z]{2})?$'` | Códigos coherentes. |
| `users_email_required` | `users` | `is_demo OR email IS NOT NULL` | Las cuentas reales tienen email. |
| `users_demo_expiry` | `users` | `is_demo = (demo_expires_at IS NOT NULL)` | Solo las demo vencen, y todas vencen. |
| `users_display_name_not_blank` | `users` | `display_name ~ '[^[:space:]]'` | — |
| `auth_sessions_expiry_order` | `auth_sessions` | `expires_at > created_at` | — |
| `user_preferences_distinct_languages` | `user_preferences` | `native_language_code <> learning_language_code` | No se aprende el propio idioma. |
| `user_preferences_session_size` | `user_preferences` | `session_size BETWEEN 3 AND 20` | Sesiones breves. |
| `user_preferences_quiet_hours_pair` | `user_preferences` | `(quiet_hours_start IS NULL) = (quiet_hours_end IS NULL)` | Horario silencioso completo o ninguno. |
| `translation_cache_distinct_languages` | `translation_cache` | `source_language_code <> target_language_code` | — |
| `translation_cache_hit_count` | `translation_cache` | `hit_count >= 0` | — |
| `translation_cache_examples_language` | `translation_cache` | `examples_language_code IN (source_language_code, target_language_code)` | Los ejemplos están en uno de los dos idiomas de la consulta. |
| `vocabulary_items_distinct_languages` | `vocabulary_items` | `learning_language_code <> native_language_code` | — |
| `vocabulary_items_term_not_blank` | `vocabulary_items` | `term ~ '[^[:space:]]'` | — |
| `vocabulary_items_meaning_not_blank` | `vocabulary_items` | `meaning ~ '[^[:space:]]'` | — |
| `vocabulary_items_senses_array` | `vocabulary_items` | `jsonb_typeof(senses) = 'array'` | Forma mínima; el detalle lo valida la app. |
| `vocabulary_items_notes_length` | `vocabulary_items` | `notes IS NULL OR char_length(notes) <= 1000` | — |
| `vocabulary_items_origin` | `vocabulary_items` | `origin IN ('provider','demo','manual')` | `fallback` no aplica al vocabulario. |
| `vocabulary_examples_sentence_not_blank` | `vocabulary_examples` | `sentence ~ '[^[:space:]]'` | Estaba en el diccionario de datos pero faltaba en esta tabla (corregido en la Fase 1). |
| `vocabulary_examples_position` | `vocabulary_examples` | `position BETWEEN 0 AND 9` | Máximo 10 ejemplos. |
| `vocabulary_examples_origin` | `vocabulary_examples` | `origin IN ('provider','demo','manual')` | — |
| `scenarios_origin` | `scenarios` | `origin IN ('provider','demo')` | — |
| `exercises_explanation_not_blank` | `exercises` | `explanation ~ '[^[:space:]]'` | Ídem: estaba en el diccionario de datos pero faltaba acá. |
| `exercises_difficulty` | `exercises` | `difficulty IS NULL OR difficulty BETWEEN 1 AND 5` | — |
| `exercises_origin` | `exercises` | `origin IN ('provider','demo','fallback')` | — |
| `exercises_times_served` | `exercises` | `times_served >= 0` | — |
| `review_states_step` | `review_states` | `step BETWEEN 0 AND 19` | Escalera de hasta 20 escalones. |
| `review_states_counters` | `review_states` | `review_count >= 0 AND correct_count BETWEEN 0 AND review_count AND lapse_count >= 0` | Contadores coherentes. |
| `practice_sessions_counts` | `practice_sessions` | `planned_count BETWEEN 1 AND 20 AND answered_count BETWEEN 0 AND planned_count AND correct_count BETWEEN 0 AND answered_count` | El resumen nunca supera lo planificado. |
| `practice_sessions_completion` | `practice_sessions` | `(status = 'in_progress') = (completed_at IS NULL)` | — |
| `practice_session_items_position` | `practice_session_items` | `position BETWEEN 0 AND 19` | — |
| `review_attempts_grade_consistency` | `review_attempts` | `is_correct OR grade = 'again'` | Una respuesta incorrecta siempre es `again`. |
| `review_attempts_schedule_effect` | `review_attempts` | `affects_schedule = (step_after IS NOT NULL) AND affects_schedule = (next_review_at_after IS NOT NULL)` | El efecto está completo o no existe. |
| `review_attempts_response_ms` | `review_attempts` | `response_ms IS NULL OR response_ms BETWEEN 0 AND 3600000` | Valores plausibles. |
| `provider_usage_logs_non_negative` | `provider_usage_logs` | `latency_ms >= 0 AND (input_tokens IS NULL OR input_tokens >= 0) AND (output_tokens IS NULL OR output_tokens >= 0) AND (estimated_cost_usd IS NULL OR estimated_cost_usd >= 0) AND attempts BETWEEN 1 AND 5` | — |
| `exercise_reports_comment_not_blank` | `exercise_reports` | `comment IS NULL OR comment ~ '[^[:space:]]'` | El comentario es opcional, pero no puede ser solo espacios (Fase 6). |
| `push_subscriptions_endpoint_https` | `push_subscriptions` | `endpoint ~ '^https://'` | Segunda barrera: la API además exige un host de push conocido (Fase 7). |
| `push_subscriptions_failure_count` | `push_subscriptions` | `failure_count >= 0` | Fase 7. |

## Índices (además de PK y únicas)

| Nombre | Tabla | Columnas | Tipo | Consulta que acelera | Dónde se declara |
|--------|-------|----------|------|----------------------|------------------|
| `review_states_due_idx` | `review_states` | `(user_id, next_review_at)` **WHERE** `is_suspended = false` | B-tree parcial | `GET /reviews/due` y armado de sesiones: pendientes ordenados por atraso. La consulta más frecuente del producto. | **SQL** |
| `review_states_user_status_idx` | `review_states` | `(user_id, status)` | B-tree | Conteo por estado en el panel de progreso y filtros de biblioteca. | Prisma |
| `vocabulary_items_user_created_idx` | `vocabulary_items` | `(user_id, created_at DESC)` | B-tree | Biblioteca ordenada por más recientes (paginación). | Prisma |
| `vocabulary_items_user_pair_idx` | `vocabulary_items` | `(user_id, learning_language_code, native_language_code)` | B-tree | Filtro por par de idiomas; distractores para ejercicios de respaldo. | Prisma |
| `scenarios_item_idx` | `scenarios` | `(vocabulary_item_id)` | B-tree | Reutilizar escenarios de una palabra. | Prisma |
| `exercises_item_active_idx` | `exercises` | `(vocabulary_item_id, times_served)` **WHERE** `retired_at IS NULL` | B-tree parcial | Elegir el ejercicio activo menos usado de una palabra. | **SQL** |
| `exercise_reports_exercise_idx` | `exercise_reports` | `(exercise_id)` | B-tree | Reportes de un ejercicio (revisión de contenido). | Prisma |
| `exercise_reports_created_idx` | `exercise_reports` | `(created_at)` | B-tree | Cola de revisión por fecha. | Prisma |
| `push_subscriptions_user_idx` | `push_subscriptions` | `(user_id)` | B-tree | Suscripciones de una persona (envío, borrado al salir). | Prisma |
| `practice_sessions_user_started_idx` | `practice_sessions` | `(user_id, started_at DESC)` | B-tree | Historial de sesiones. | Prisma |
| `practice_session_items_item_idx` | `practice_session_items` | `(vocabulary_item_id)` | B-tree | Cascada al borrar una palabra (PostgreSQL no indexa FKs automáticamente). | Prisma |
| `practice_session_items_exercise_idx` | `practice_session_items` | `(exercise_id)` | B-tree | Cascada al borrar ejercicios. | Prisma |
| `review_attempts_item_answered_idx` | `review_attempts` | `(vocabulary_item_id, answered_at DESC)` | B-tree | Historial en el detalle de una palabra. | Prisma |
| `review_attempts_user_answered_idx` | `review_attempts` | `(user_id, answered_at)` | B-tree | Días activos y racha. | Prisma |
| `review_attempts_exercise_idx` | `review_attempts` | `(exercise_id)` | B-tree | `SET NULL` al borrar ejercicios; calidad por ejercicio. | Prisma |
| `vocabulary_examples_item_idx` | — | cubierto por la única `(vocabulary_item_id, position)` | — | — | — |
| `oauth_accounts_user_idx` | — | cubierto por la única `(user_id, provider)` | — | — | — |
| `auth_sessions_user_idx` | `auth_sessions` | `(user_id)` | B-tree | Listar dispositivos; `logout-all`; cascada. | Prisma |
| `auth_sessions_expires_idx` | `auth_sessions` | `(expires_at)` | B-tree | Purga de sesiones vencidas. | Prisma |
| `translation_cache_expires_idx` | `translation_cache` | `(expires_at)` | B-tree | Purga de caché vencida. | Prisma |
| `users_demo_expires_idx` | `users` | `(demo_expires_at)` **WHERE** `is_demo` | B-tree parcial | Purga de cuentas demo vencidas. | **SQL** |
| `provider_usage_logs_created_idx` | `provider_usage_logs` | `(created_at)` | B-tree | Retención (purga a 90 días) y métricas por período. | Prisma |
| `provider_usage_logs_user_created_idx` | `provider_usage_logs` | `(user_id, created_at)` | B-tree | Coste por usuario; rate limiting por coste en el futuro. | Prisma |

### Búsqueda de texto en la biblioteca

La búsqueda usa `ILIKE` sobre `term_normalized` y `meaning` **dentro del usuario** (filtrado primero por `user_id`). Con el volumen esperado del MVP (hasta unas miles de palabras por persona), el índice por usuario reduce el conjunto lo suficiente. Si las mediciones muestran lentitud, se agregará la extensión `pg_trgm` con índices GIN sobre esas columnas, en una migración propia.

## Concurrencia e idempotencia

- **Registrar un intento** se hace en una transacción que bloquea la fila de `review_states` (`SELECT … FOR UPDATE`). Dos respuestas simultáneas a la misma palabra se serializan; la segunda ve el estado actualizado.
- **Reintentos**: si llega un intento con una `idempotency_key` ya usada por ese usuario, se devuelve el resultado guardado sin recalcular (la restricción única es la garantía final si dos reintentos compiten).
- **Iniciar sesión de práctica**: la transacción marca como `abandoned` la sesión en curso anterior antes de insertar la nueva; el índice único parcial impide dos en curso.
- **Caché de traducción**: `INSERT … ON CONFLICT (clave) DO UPDATE` para que dos usuarios que buscan lo mismo a la vez no fallen.
