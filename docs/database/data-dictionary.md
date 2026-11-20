# Diccionario de datos

> Estado: implementado en la Fase 1; `exercise_reports` se agregó en la Fase 6; `push_subscriptions` y `user_preferences.last_reminder_on`, en la Fase 7. Columnas en el orden en que se definen en `schema.prisma`.
> Abreviaturas: **N** = admite `NULL`; **Def.** = valor por defecto; **PK/FK/UK** = clave primaria/foránea/única. Todos los `timestamptz` se guardan en UTC.
> `created_at` y `updated_at` se comportan igual en todas las tablas que los tienen: `created_at` con `DEFAULT now()` (en el SQL, `CURRENT_TIMESTAMP`); `updated_at` lo mantiene Prisma (`@updatedAt`) en cada escritura, por eso no tiene `DEFAULT` en la base.
> Todos los `timestamptz` son `timestamptz(3)` (precisión de milisegundos, la misma que `Date` en JavaScript). Los UUIDv7 los genera Prisma Client (`@default(uuid(7))`), no la base: un `INSERT` en SQL directo debe indicar el `id`.
> "No en blanco" significa al menos un carácter que no sea espacio en blanco: `CHECK (col ~ '[^[:space:]]')`. Se descartó `length(trim(col)) > 0` porque `trim()` de PostgreSQL solo quita espacios y aceptaba textos formados solo por tabulaciones o saltos de línea.

---

## `languages`

Idiomas ofrecidos por la aplicación. Datos de referencia cargados por seeder.

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `code` | `varchar(8)` | no | — | PK; `CHECK (code ~ '^[a-z]{2,3}(-[A-Z]{2})?$')` | Código de idioma BCP 47 simplificado. | `en` |
| `name_es` | `varchar(60)` | no | — | — | Nombre del idioma en español (interfaz). | `inglés` |
| `native_name` | `varchar(60)` | no | — | — | Nombre en el propio idioma. | `English` |
| `is_enabled` | `boolean` | no | `true` | — | Si se ofrece para nuevas búsquedas y preferencias. | `true` |
| `sort_order` | `smallint` | no | `0` | — | Orden en los selectores. | `10` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | `2026-10-15T19:00:00Z` |
| `updated_at` | `timestamptz` | no | — | — | Última modificación. | — |

---

## `users`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 (app) | PK | Identificador. | `0192f0c1-…` |
| `email` | `varchar(320)` | sí | — | UK; guardado en minúsculas; `NULL` solo si `is_demo` (ver `CHECK users_email_required`) | Email verificado por Google. | `ana@example.com` |
| `display_name` | `varchar(120)` | no | — | `CHECK users_display_name_not_blank` | Nombre para mostrar. | `Ana` |
| `avatar_url` | `varchar(2048)` | sí | — | Solo `https://` (validado en app) | Foto de perfil de Google. | `https://lh3.googleusercontent.com/…` |
| `timezone` | `varchar(64)` | no | `'UTC'` | Zona IANA válida (validado en app) | Zona horaria para mostrar fechas y agrupar días activos. | `America/Montevideo` |
| `ui_locale` | `varchar(8)` | no | `'es'` | — | Idioma de la interfaz (hoy solo `es`). | `es` |
| `is_demo` | `boolean` | no | `false` | — | Cuenta demo efímera. | `false` |
| `demo_expires_at` | `timestamptz` | sí | — | `CHECK users_demo_expiry`: no nulo si y solo si `is_demo` | Vencimiento de la cuenta demo. | `2026-10-16T19:00:00Z` |
| `onboarding_completed_at` | `timestamptz` | sí | — | — | Cuándo completó el onboarding; `NULL` = mostrarlo. | — |
| `last_login_at` | `timestamptz` | sí | — | — | Último inicio de sesión. | — |
| `disabled_at` | `timestamptz` | sí | — | — | Cuenta bloqueada; sus sesiones se rechazan. | `NULL` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | no | — | — | Última modificación. | — |

---

## `oauth_accounts`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE` | Dueño. | — |
| `provider` | `oauth_provider` | no | — | UK con `provider_account_id`; UK con `user_id` | Proveedor de identidad. | `google` |
| `provider_account_id` | `varchar(255)` | no | — | Ver arriba | Identificador estable en el proveedor (`sub` de Google). | `109876543210987654321` |
| `email` | `varchar(320)` | no | — | — | Email informado y verificado por el proveedor en el último login. | `ana@example.com` |
| `created_at` | `timestamptz` | no | `now()` | — | Vinculación. | — |
| `last_used_at` | `timestamptz` | no | `now()` | — | Último login con esta cuenta. | — |

---

## `auth_sessions`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador (se puede mostrar en "dispositivos activos"). | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE` | Dueño. | — |
| `token_hash` | `char(64)` | no | — | UK | SHA-256 en hexadecimal del token. El token en claro nunca se guarda. | `9f86d08…` |
| `client_type` | `auth_client_type` | no | — | — | Web (cookie) o móvil (Bearer). | `web` |
| `user_agent` | `varchar(255)` | sí | — | Truncado a 255 | Para que la persona reconozca el dispositivo. No se guarda IP. | `Mozilla/5.0 …` |
| `created_at` | `timestamptz` | no | `now()` | — | Inicio de sesión. | — |
| `last_used_at` | `timestamptz` | no | `now()` | — | Último uso (actualizado como máximo una vez por hora). | — |
| `expires_at` | `timestamptz` | no | — | `CHECK (expires_at > created_at)` | Vencimiento deslizante (30 días desde el último uso). | — |
| `absolute_expires_at` | `timestamptz` | no | — | `absolute_expires_at >= expires_at` al crear (validado en app, no es `CHECK`: la expiración deslizante se recalcula con cada uso) | Vencimiento absoluto (90 días desde el login). | — |
| `revoked_at` | `timestamptz` | sí | — | — | Revocación (logout). | — |

Una sesión es válida si `revoked_at IS NULL AND now() < expires_at AND now() < absolute_expires_at` y el usuario no está deshabilitado.

---

## `user_preferences`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `user_id` | `uuid` | no | — | PK; FK → `users.id` `ON DELETE CASCADE` | Dueño (1:1). | — |
| `native_language_code` | `varchar(8)` | no | `'es'` | FK → `languages.code` `ON DELETE RESTRICT` | Idioma nativo. | `es` |
| `learning_language_code` | `varchar(8)` | no | `'en'` | FK → `languages.code` `ON DELETE RESTRICT`; `CHECK` distinto del nativo | Idioma que aprende. | `en` |
| `proficiency_level` | `cefr_level` | sí | — | — | Nivel orientativo; ajusta la dificultad del contenido. `NULL` = sin indicar (se asume A2–B1). | `B1` |
| `session_size` | `smallint` | no | `10` | `CHECK (session_size BETWEEN 3 AND 20)` | Máximo de ejercicios por sesión. | `10` |
| `streaks_enabled` | `boolean` | no | `true` | — | Mostrar rachas. | `true` |
| `notifications_enabled` | `boolean` | no | `false` | — | Recordatorios activados (Fase 7). | `false` |
| `reminder_local_time` | `time` | sí | — | — | Hora local del resumen diario (Fase 7). | `19:30` |
| `quiet_hours_start` | `time` | sí | — | `CHECK` ambos nulos o ambos no nulos | Inicio del horario silencioso (Fase 7). | `22:00` |
| `quiet_hours_end` | `time` | sí | — | Ver arriba | Fin del horario silencioso (Fase 7). | `08:00` |
| `last_reminder_on` | `date` | sí | — | — | Fecha **local** del último resumen diario enviado; uno por día ([notifications.md](../domain/notifications.md)). Agregada en la Fase 7. | `2026-10-20` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | no | — | — | Última modificación. | — |

---

## `translation_cache`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `source_language_code` | `varchar(8)` | no | — | FK → `languages.code` `RESTRICT` | Idioma de la consulta. | `en` |
| `target_language_code` | `varchar(8)` | no | — | FK → `languages.code` `RESTRICT`; `CHECK` distinto del origen | Idioma de destino. | `es` |
| `examples_language_code` | `varchar(8)` | no | — | FK → `languages.code` `RESTRICT`; `CHECK` igual al origen o al destino; UK compuesta | Idioma en el que están escritos los ejemplos (el que aprende quien consultó). Forma parte de la clave porque cambia el resultado. | `en` |
| `query_normalized` | `varchar(80)` | no | — | UK compuesta (ver índices) | Consulta normalizada. Solo se cachean consultas de ≤ 80 caracteres. | `bark` |
| `provider` | `varchar(40)` | no | — | UK compuesta | Proveedor que generó el resultado. | `openai_compatible` |
| `model` | `varchar(120)` | sí | — | — | Modelo usado, si aplica (valor de `LLM_MODEL`). | `nombre-del-modelo` |
| `schema_version` | `varchar(24)` | no | — | UK compuesta | Versión del formato de `result`. | `translation-v1` |
| `result` | `jsonb` | no | — | Validado contra `translation-v1` | Resultado completo (ver [formato](schema.md#translation_cacheresult-versión-translation-v1)). | — |
| `hit_count` | `integer` | no | `0` | `CHECK (hit_count >= 0)` | Veces que se reutilizó. | `12` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `last_hit_at` | `timestamptz` | sí | — | — | Último uso. | — |
| `expires_at` | `timestamptz` | no | — | — | Vencimiento (30 días desde el alta). | — |

---

## `vocabulary_items`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK; UK compuesta `(id, user_id)` para FKs compuestas | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE` | Dueño. | — |
| `learning_language_code` | `varchar(8)` | no | — | FK → `languages.code` `RESTRICT` | Idioma del término. | `en` |
| `native_language_code` | `varchar(8)` | no | — | FK → `languages.code` `RESTRICT`; `CHECK` distinto del anterior | Idioma del significado. | `es` |
| `term` | `varchar(200)` | no | — | `CHECK vocabulary_items_term_not_blank` | Término tal como se muestra. | `bark` |
| `term_normalized` | `varchar(200)` | no | — | UK `(user_id, learning_language_code, native_language_code, term_normalized)` | Término normalizado para unicidad y búsqueda. | `bark` |
| `meaning` | `varchar(300)` | no | — | `CHECK vocabulary_items_meaning_not_blank` | Traducción principal. Editable. | `ladrar` |
| `part_of_speech` | `part_of_speech` | sí | — | — | Categoría gramatical del sentido principal. | `verb` |
| `register` | `language_register` | sí | — | — | Registro del sentido principal. | `neutral` |
| `senses` | `jsonb` | no | `'[]'` | `CHECK (jsonb_typeof(senses) = 'array')`; esquema validado en app | Sentidos alternativos (ver [formato](schema.md#vocabulary_itemssenses)). | `[{"meaning":"corteza"}]` |
| `definition` | `varchar(300)` | sí | — | — | Definición breve en el idioma que se aprende, del sentido de `meaning` (PRD-03). Pista de los huecos avanzados. Viene de la caché de traducciones al guardar, del lote de ejercicios o de la persona. | `to make the short, loud sound that a dog makes` |
| `definition_requested_at` | `timestamptz` | sí | — | — | Cuándo se le pidió la definición al servicio lingüístico; se pide una sola vez por significado. | — |
| `notes` | `text` | sí | — | `CHECK (char_length(notes) <= 1000)` | Contexto o nota personal. | `Lo escuché en un podcast` |
| `lookup_direction` | `lookup_direction` | no | — | — | Dirección en la que se buscó. | `to_native` |
| `origin` | `content_origin` | no | — | `CHECK (origin IN ('provider','demo','manual'))` | Procedencia del significado. | `provider` |
| `provider` | `varchar(40)` | sí | — | — | Proveedor que tradujo (si `origin = 'provider'`). | `openai_compatible` |
| `model` | `varchar(120)` | sí | — | — | Modelo usado. | — |
| `archived_at` | `timestamptz` | sí | — | — | Archivada: no se programa para repaso. | `NULL` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | no | — | — | Última modificación. | — |

---

## `vocabulary_examples`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `vocabulary_item_id` | `uuid` | no | — | FK → `vocabulary_items.id` `ON DELETE CASCADE` | Palabra a la que pertenece. | — |
| `sentence` | `varchar(400)` | no | — | `CHECK vocabulary_examples_sentence_not_blank` | Frase en el idioma que se aprende. | `Dogs bark at night.` |
| `translation` | `varchar(400)` | sí | — | — | Traducción al idioma nativo. | `Los perros ladran de noche.` |
| `position` | `smallint` | no | — | UK `(vocabulary_item_id, position)`; `CHECK (position BETWEEN 0 AND 9)` | Orden de presentación (máximo 10 ejemplos). | `0` |
| `origin` | `content_origin` | no | — | `CHECK (origin IN ('provider','demo','manual'))` | Procedencia. | `provider` |
| `provider` | `varchar(40)` | sí | — | — | Proveedor. | — |
| `model` | `varchar(120)` | sí | — | — | Modelo. | — |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |

---

## `scenarios`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `vocabulary_item_id` | `uuid` | no | — | FK → `vocabulary_items.id` `ON DELETE CASCADE` | Palabra practicada. | — |
| `situation_type` | `situation_type` | no | — | — | Tipo de situación. | `daily_life` |
| `level` | `cefr_level` | sí | — | — | Nivel orientativo del texto. | `A2` |
| `title` | `varchar(120)` | no | — | — | Título breve para la interfaz. | `Un vecino ruidoso` |
| `content` | `jsonb` | no | — | Validado contra `scenario-v1` | Texto, traducción y ubicación del término (ver [formato](schema.md#scenarioscontent-versión-scenario-v1)). | — |
| `schema_version` | `varchar(24)` | no | — | — | Versión del formato de `content`. | `scenario-v1` |
| `prompt_version` | `varchar(40)` | sí | — | — | Prompt que lo generó. | `scenarios/v1` |
| `origin` | `content_origin` | no | — | `CHECK (origin IN ('provider','demo'))` | Procedencia. | `provider` |
| `provider` | `varchar(40)` | sí | — | — | Proveedor. | — |
| `model` | `varchar(120)` | sí | — | — | Modelo. | — |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |

---

## `exercises`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `vocabulary_item_id` | `uuid` | no | — | FK → `vocabulary_items.id` `ON DELETE CASCADE` | Palabra evaluada. | — |
| `scenario_id` | `uuid` | sí | — | FK → `scenarios.id` `ON DELETE SET NULL` | Escenario de contexto, si lo hay. | — |
| `type` | `exercise_type` | no | — | — | Tipo de ejercicio. | `cloze` |
| `prompt` | `jsonb` | no | — | Validado contra `exercise-v1` según `type` | Enunciado visible (ver [formato](schema.md#exercisesprompt-y-exercisessolution-versión-exercise-v1)). | — |
| `solution` | `jsonb` | no | — | Validado contra `exercise-v1` según `type` | Respuesta esperada. **No se envía al cliente antes de responder.** | `{"acceptedAnswers":["bark"]}` |
| `explanation` | `varchar(500)` | no | — | `CHECK exercises_explanation_not_blank` | Explicación pedagógica breve tras responder. | `En esta frase «bark» es el verbo ladrar.` |
| `difficulty` | `smallint` | sí | — | `CHECK (difficulty BETWEEN 1 AND 5)` | Dificultad estimada. | `2` |
| `schema_version` | `varchar(24)` | no | — | — | Versión del formato de `prompt`/`solution`. | `exercise-v1` |
| `prompt_version` | `varchar(40)` | sí | — | — | Prompt que lo generó (`NULL` en respaldo). | `exercises/v1` |
| `origin` | `content_origin` | no | — | `CHECK (origin IN ('provider','demo','fallback'))` | Procedencia. | `fallback` |
| `provider` | `varchar(40)` | sí | — | — | Proveedor. | — |
| `model` | `varchar(120)` | sí | — | — | Modelo. | — |
| `times_served` | `integer` | no | `0` | `CHECK (times_served >= 0)` | Veces mostrado en sesiones (para rotar). | `3` |
| `retired_at` | `timestamptz` | sí | — | — | Retirado (defectuoso o reemplazado); no se vuelve a servir. | `NULL` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |

---

## `exercise_reports`

Agregada en la Fase 6 (migración `20261020002014_exercise_reports`).

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE`; UK `(user_id, exercise_id)` | Quién reportó. | — |
| `exercise_id` | `uuid` | no | — | FK → `exercises.id` `ON DELETE CASCADE` | Ejercicio reportado (queda retirado). | — |
| `reason` | `exercise_report_reason` | no | — | — | Motivo. | `wrong_answer` |
| `comment` | `varchar(300)` | sí | — | `CHECK exercise_reports_comment_not_blank` | Detalle opcional escrito por la persona. No se registra en logs. | `Hay dos opciones correctas.` |
| `created_at` | `timestamptz` | no | `now()` | — | Cuándo se reportó. | — |

---

## `review_states`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `vocabulary_item_id` | `uuid` | no | — | PK; FK compuesta `(vocabulary_item_id, user_id)` → `vocabulary_items (id, user_id)` `ON DELETE CASCADE` | Palabra programada (1:1). | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE`; parte de la FK compuesta; UK `(vocabulary_item_id, user_id)` (la exige Prisma para la relación 1:1) | Dueño (desnormalizado para el índice de pendientes). | — |
| `status` | `review_status` | no | `'new'` | — | Estado derivado del escalón. | `learning` |
| `step` | `smallint` | no | `0` | `CHECK (step BETWEEN 0 AND 19)` | Escalón actual en la escalera de intervalos. | `2` |
| `next_review_at` | `timestamptz` | no | — | — | Próxima revisión programada. | `2026-10-16T22:00:00Z` |
| `last_reviewed_at` | `timestamptz` | sí | — | — | Último repaso que afectó la programación. | — |
| `review_count` | `integer` | no | `0` | `CHECK (review_count >= 0)` | Repasos que afectaron la programación. | `4` |
| `correct_count` | `integer` | no | `0` | `CHECK (correct_count BETWEEN 0 AND review_count)` | De ellos, correctos. | `3` |
| `lapse_count` | `integer` | no | `0` | `CHECK (lapse_count >= 0)` | Olvidos tras haber llegado a `reviewing`. | `1` |
| `last_grade` | `review_grade` | sí | — | — | Última calificación. | `good` |
| `scheduler_version` | `varchar(24)` | no | `'ladder-v1'` | — | Estrategia que calculó el estado. | `ladder-v1` |
| `is_suspended` | `boolean` | no | `false` | — | `true` si la palabra está archivada; la excluye de pendientes. | `false` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `updated_at` | `timestamptz` | no | — | — | Última modificación. | — |

---

## `practice_sessions`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE` | Dueño. | — |
| `status` | `practice_session_status` | no | `'in_progress'` | Única en curso por usuario (índice parcial) | Estado. | `completed` |
| `planned_count` | `smallint` | no | — | `CHECK (planned_count BETWEEN 1 AND 20)` | Ejercicios planificados. | `8` |
| `answered_count` | `smallint` | no | `0` | `CHECK (answered_count BETWEEN 0 AND planned_count)` | Respondidos. | `8` |
| `correct_count` | `smallint` | no | `0` | `CHECK (correct_count BETWEEN 0 AND answered_count)` | Correctos. | `6` |
| `started_at` | `timestamptz` | no | `now()` | — | Inicio. | — |
| `last_activity_at` | `timestamptz` | no | `now()` | — | Última respuesta (para marcar abandono por inactividad). | — |
| `completed_at` | `timestamptz` | sí | — | `CHECK` no nulo si y solo si `status <> 'in_progress'` | Fin (completada o abandonada). | — |

---

## `practice_session_items`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `session_id` | `uuid` | no | — | FK → `practice_sessions.id` `ON DELETE CASCADE` | Sesión. | — |
| `position` | `smallint` | no | — | UK `(session_id, position)`; `CHECK (position BETWEEN 0 AND 19)` | Orden en la sesión. | `0` |
| `vocabulary_item_id` | `uuid` | no | — | FK → `vocabulary_items.id` `ON DELETE CASCADE`; UK `(session_id, vocabulary_item_id)` | Palabra practicada. | — |
| `exercise_id` | `uuid` | no | — | FK → `exercises.id` `ON DELETE CASCADE` | Ejercicio mostrado. | — |
| `affects_schedule` | `boolean` | no | `true` | — | `false` en práctica extra. | `true` |
| `hint_kind` | `hint_kind` | sí | — | — | Pista elegida al armar la sesión para un `cloze` (PRD-03): `translation` o `definition`. `NULL` en otros tipos y en sesiones anteriores. | `definition` |
| `answered_at` | `timestamptz` | sí | — | — | Cuándo se respondió. | — |

---

## `review_attempts`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE`; FK compuesta con la palabra | Dueño. | — |
| `vocabulary_item_id` | `uuid` | no | — | FK compuesta `(vocabulary_item_id, user_id)` → `vocabulary_items (id, user_id)` `ON DELETE CASCADE` | Palabra. | — |
| `session_item_id` | `uuid` | sí | — | FK → `practice_session_items.id` `ON DELETE SET NULL`; UK | Ítem de sesión respondido. | — |
| `exercise_id` | `uuid` | sí | — | FK → `exercises.id` `ON DELETE SET NULL` | Ejercicio respondido. | — |
| `exercise_type` | `exercise_type` | no | — | — | Tipo (copiado, por si el ejercicio se borra). | `cloze` |
| `user_answer` | `varchar(500)` | sí | — | — | Respuesta dada (id de opción o texto). `NULL` en autoevaluación. | `bark` |
| `is_correct` | `boolean` | no | — | — | Resultado de la evaluación. | `true` |
| `evaluation_method` | `evaluation_method` | no | — | — | Cómo se evaluó. | `normalized_match` |
| `grade` | `review_grade` | no | — | `CHECK (is_correct OR grade = 'again')` | Calificación aplicada. | `good` |
| `response_ms` | `integer` | sí | — | `CHECK (response_ms BETWEEN 0 AND 3600000)` | Tiempo de respuesta informado por el cliente. | `5400` |
| `affects_schedule` | `boolean` | no | — | — | Si modificó la programación. | `true` |
| `scheduler_version` | `varchar(24)` | no | — | — | Estrategia aplicada. | `ladder-v1` |
| `step_before` | `smallint` | no | — | — | Escalón antes de responder. | `2` |
| `step_after` | `smallint` | sí | — | No nulo si y solo si `affects_schedule` | Escalón resultante. | `3` |
| `next_review_at_after` | `timestamptz` | sí | — | No nulo si y solo si `affects_schedule` | Próxima revisión resultante. | — |
| `idempotency_key` | `uuid` | no | — | UK `(user_id, idempotency_key)` | Clave enviada por el cliente para reintentos seguros. | — |
| `answered_at` | `timestamptz` | no | `now()` | — | Momento de la respuesta (base del cálculo). | — |
| `grade_adjusted_at` | `timestamptz` | sí | — | — | Si la persona cambió la calificación después ("Fue fácil"). | — |
| `hint_revealed` | `boolean` | no | `false` | — | Tocó «Ver en español» en un hueco con definición (PRD-03): una correcta queda `hard` y no se puede ajustar. | `false` |

---

## `push_subscriptions`

Agregada en la Fase 7 (migración `20261020010323_push_subscriptions`, [ADR-0017](../architecture/decisions/ADR-0017-pwa-y-web-push.md)).

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `user_id` | `uuid` | no | — | FK → `users.id` `ON DELETE CASCADE` | Dueña de la suscripción. | — |
| `endpoint` | `varchar(2048)` | no | — | UK; `CHECK push_subscriptions_endpoint_https`; la API solo acepta hosts de servicios de push | URL del servicio de push del navegador. Funciona como credencial: no se registra en logs ni se exporta completa. | `https://fcm.googleapis.com/fcm/send/…` |
| `keys_encrypted` | `varchar(512)` | no | — | — | `p256dh` y `auth` del navegador cifrados con AES-256-GCM (`v1.<iv>.<tag>.<datos>`, base64url) con `PUSH_SUBSCRIPTION_ENCRYPTION_KEY`. | — |
| `user_agent` | `varchar(255)` | sí | — | — | Navegador que se suscribió (para reconocerlo). | `Mozilla/5.0 …` |
| `created_at` | `timestamptz` | no | `now()` | — | Alta. | — |
| `last_success_at` | `timestamptz` | sí | — | — | Último envío aceptado por el servicio de push. | — |
| `failure_count` | `smallint` | no | `0` | `CHECK (failure_count >= 0)` | Fallas seguidas; un envío exitoso lo reinicia. | `0` |
| `disabled_at` | `timestamptz` | sí | — | — | Desactivada tras 5 fallas seguidas; no se vuelve a intentar. | `NULL` |

---

## `provider_usage_logs`

| Columna | Tipo | N | Def. | Restricciones | Significado | Ejemplo |
|---------|------|---|------|---------------|-------------|---------|
| `id` | `uuid` | no | UUIDv7 | PK | Identificador. | — |
| `request_id` | `varchar(64)` | no | — | — | Correlación con logs. | `req_01HF…` |
| `user_id` | `uuid` | sí | — | FK → `users.id` `ON DELETE SET NULL` | Usuario que originó la llamada (para coste por usuario). | — |
| `operation` | `provider_operation` | no | — | — | Operación. | `translate` |
| `provider` | `varchar(40)` | no | — | — | Proveedor. | `demo` |
| `model` | `varchar(120)` | sí | — | — | Modelo. | — |
| `prompt_version` | `varchar(40)` | sí | — | — | Versión del prompt. | `translate/v1` |
| `status` | `provider_call_status` | no | — | — | Resultado. | `success` |
| `attempts` | `smallint` | no | `1` | `CHECK (attempts BETWEEN 1 AND 5)` | Intentos incluyendo regeneraciones. | `1` |
| `latency_ms` | `integer` | no | — | `CHECK (latency_ms >= 0)` | Duración total. | `840` |
| `input_tokens` | `integer` | sí | — | `CHECK (input_tokens >= 0)` | Tokens de entrada, si el proveedor los informa. | `412` |
| `output_tokens` | `integer` | sí | — | `CHECK (output_tokens >= 0)` | Tokens de salida. | `230` |
| `estimated_cost_usd` | `numeric(12,6)` | sí | — | `CHECK (estimated_cost_usd >= 0)` | Coste estimado según la tabla de precios configurada. | `0.000310` |
| `error_code` | `varchar(60)` | sí | — | — | Código de error tipado, si falló. | `timeout` |
| `created_at` | `timestamptz` | no | `now()` | — | Momento de la llamada. | — |
