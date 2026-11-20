# Modelo de datos

> Estado: implementado en la Fase 1 en [`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma) (fuente de verdad) y la migración `20261015202956_init`.
> Detalle columna por columna en [data-dictionary.md](data-dictionary.md); índices y restricciones en [indexes-and-constraints.md](indexes-and-constraints.md).

## Propósito

La base guarda tres cosas:

1. **Quién es cada persona y cómo entra**: usuarios, cuentas OAuth, sesiones y preferencias.
2. **Qué está aprendiendo**: vocabulario con sus sentidos y ejemplos, más el contenido de práctica generado (escenarios y ejercicios).
3. **Cómo le va**: estado del planificador por palabra, intentos, sesiones de práctica.

Además hay dos tablas operativas que no pertenecen a ningún usuario en particular: la caché de traducciones y el registro de uso de proveedores.

## Principios del modelo

- **Todo dato personal cuelga de `users`** y se borra en cascada al eliminar la cuenta. No hay borrado lógico de cuentas: eliminar es eliminar.
- **Columnas relacionales para relaciones y filtros habituales** (idiomas, estado, fechas, usuario). **JSONB solo para contenido variable** con esquema documentado y versionado (sentidos, cuerpo de escenarios, enunciado y solución de ejercicios, resultado de traducción en caché).
- **El aislamiento por usuario se refuerza en la base**, no solo en el código: las tablas de repaso referencian `(vocabulary_item_id, user_id)` con una clave foránea compuesta, de modo que es imposible asociar un estado de repaso a una palabra de otro usuario.
- **Contenido generado con trazabilidad**: cada fila generada guarda `origin` (proveedor, demo, respaldo, manual), `provider`, `model`, `schema_version` y `prompt_version` cuando corresponde. Nunca se guardan prompts completos ni claves.
- **Idempotencia en la base**: los intentos llevan `idempotency_key` única por usuario; una sesión de práctica solo puede tener un intento por ejercicio.

## Entidades por dominio

### Referencia

#### `languages`
Idiomas que la aplicación ofrece. Clave natural: el código (`es`, `en`, `pt`…). Se cargan por seeder y se pueden habilitar o deshabilitar sin migraciones. Un idioma deshabilitado no se ofrece para nuevas búsquedas, pero el vocabulario existente en ese idioma sigue funcionando.

### Autenticación

#### `users`
Una persona usuaria. Puede ser:
- **real**: tiene email verificado y al menos una fila en `oauth_accounts`;
- **demo efímera**: `is_demo = true`, sin email ni cuenta OAuth, con `demo_expires_at` (24 h). Una tarea programada borra las vencidas.

Una restricción `CHECK` garantiza que las cuentas reales tengan email y que solo las demo tengan vencimiento. `disabled_at` permite bloquear una cuenta sin borrarla (por ejemplo, ante abuso); las sesiones de una cuenta deshabilitada se rechazan.

#### `oauth_accounts`
Vínculo entre un usuario y su identidad en un proveedor externo. Para Google se guarda el `sub` (identificador estable de Google), **no** el email como identificador: los emails pueden cambiar. Diseñada para admitir otro proveedor (por ejemplo, Apple en las apps móviles) sin migrar usuarios.

#### `auth_sessions`
Sesiones web y tokens móviles. Solo se guarda `SHA-256` del token; el token en claro existe solo en la cookie o en el dispositivo. Revocar es poner `revoked_at`. Las sesiones vencidas o revocadas se purgan periódicamente. Ver [ADR-0005](../architecture/decisions/ADR-0005-autenticacion-y-sesiones.md).

#### `user_preferences`
Relación 1:1 con `users` (la clave primaria es `user_id`). Se crea junto con el usuario con valores por defecto. Contiene el par de idiomas predeterminado (nativo / que aprende), nivel orientativo, tamaño de sesión, rachas y la configuración de notificaciones que se usará en la Fase 7.

> Se eligió una sola tabla de preferencias en lugar de una tabla de pares de idiomas: cada palabra guarda su propio par, así que la preferencia solo define el **par predeterminado** del traductor. Si más adelante se necesitan varios pares activos con metas propias, se agrega una tabla `learning_pairs` sin tocar el vocabulario.

### Traducción

#### `translation_cache`
Resultados de traducción validados, reutilizables entre usuarios para consultas idénticas (`origen`, `destino`, idioma de los ejemplos, texto normalizado, proveedor, versión del esquema). **No tiene `user_id`**: no se puede saber quién buscó qué. Para minimizar datos personales:
- solo se cachean consultas de hasta 80 caracteres;
- las entradas vencen a los 30 días (`expires_at`) y una tarea las purga;
- el resultado se guarda tal como lo validó NestJS (`result` JSONB, ver [formato](#translation_cacheresult-versión-translation-v1)).

### Vocabulario

#### `vocabulary_items`
Una palabra o expresión guardada por un usuario. Modelo **término + significado** ([ADR-0008](../architecture/decisions/ADR-0008-modelo-termino-significado.md)):
- `term` en el idioma que se aprende, `meaning` (traducción principal) en el idioma nativo;
- `senses`: sentidos alternativos (JSONB);
- `part_of_speech` y `register` como columnas porque se usan para filtrar y para generar ejercicios;
- `notes`: contexto personal opcional ("lo vi en una serie");
- `archived_at`: pausa los repasos sin borrar (la palabra sigue en la biblioteca).

Unicidad: un usuario no puede tener dos veces el mismo `term_normalized` para el mismo par de idiomas.

#### `vocabulary_examples`
De 0 a 10 frases por palabra, ordenadas por `position`. Cada una tiene la frase en el idioma que se aprende y su traducción. Pueden venir del proveedor, del diccionario demo o escribirse a mano.

### Contenido de práctica

#### `scenarios`
Situaciones comunicativas breves (una compra, una entrevista, una charla informal…) generadas para practicar una palabra en contexto. Se generan bajo demanda y se **reutilizan**: no se llama a la IA en cada sesión. El cuerpo va en `content` (JSONB).

#### `exercises`
Ejercicios estructurados asociados a una palabra (y opcionalmente a un escenario). Separan:
- `prompt`: lo que se muestra (enunciado, frase con hueco, opciones);
- `solution`: la respuesta esperada y variantes aceptadas. **Nunca se envía al cliente antes de responder.**

Un ejercicio defectuoso se retira con `retired_at` en lugar de borrarse, para conservar el historial de intentos. `times_served` ayuda a rotar ejercicios y evitar repeticiones.

#### `exercise_reports` (Fase 6)
"Este ejercicio está mal": una fila por persona y ejercicio (`exercise_reports_user_exercise_key`), con el motivo (`exercise_report_reason`) y un comentario opcional de hasta 300 caracteres. Al crearse, NestJS retira el ejercicio (`exercises.retired_at`) en la misma transacción, así no se vuelve a servir. El intento ya registrado y la programación de la palabra no cambian. Sirve como cola de revisión de contenido generado (índice por `created_at`). Se borra con la cuenta o con la palabra (cascada desde `exercises`).

Tipos del MVP (`exercise_type`):

| Tipo | Qué pide | Evaluación |
|------|----------|-----------|
| `multiple_choice` | Elegir el significado correcto del término en una frase. | Comparación de opción. |
| `cloze` | Escribir el término que falta en una frase (recuperación activa). | Comparación normalizada con variantes aceptadas. |
| `meaning_in_context` | Elegir qué sentido tiene el término en un escenario. | Comparación de opción. |
| `recall` | Recordar el significado y autoevaluarse (respaldo sin IA). | Autoevaluación. |

### Repaso y práctica

#### `review_states`
Estado del planificador de cada palabra, 1:1 con `vocabulary_items` (la clave primaria es `vocabulary_item_id`). Incluye `user_id` desnormalizado para que la consulta "¿qué tengo pendiente?" use un solo índice `(user_id, next_review_at)`; la clave foránea compuesta garantiza que coincide con el dueño de la palabra. Prisma exige además una restricción única sobre los campos de la relación 1:1 (`review_states_item_user_key`), redundante con la clave primaria. `is_suspended` refleja si la palabra está archivada, para excluirla del índice parcial de pendientes. Lógica en [spaced-repetition.md](../domain/spaced-repetition.md).

#### `practice_sessions`
Una sesión de práctica. Guarda cuántos ejercicios se planificaron, cuántos se respondieron y cuántos fueron correctos, para mostrar el resumen sin recalcular. Un usuario solo puede tener **una sesión en curso** (índice único parcial); al iniciar otra, la anterior pasa a `abandoned`.

#### `practice_session_items`
Los ejercicios de una sesión, en orden. Fija qué palabra y qué ejercicio se muestra en cada posición, y si ese ítem **afecta la programación** (`affects_schedule = false` para práctica extra). Garantiza el límite de ejercicios y que no se puedan responder ejercicios ajenos a la sesión.

#### `review_attempts`
Cada respuesta: qué contestó, si fue correcta, con qué método se evaluó, la calificación (`again/hard/good/easy`), cuánto tardó y **el efecto en el planificador** (`step_before`, `step_after`, `next_review_at_after`). Guardar el antes y el después permite:
- reconstruir el historial de cada palabra;
- recalcular de forma determinista si la persona ajusta la calificación ("Fue fácil") poco después de responder;
- comparar estrategias de planificación en el futuro.

`idempotency_key` (única por usuario) evita duplicados ante reintentos de red.

### Operación

#### `provider_usage_logs`
Una fila por llamada a un proveedor de IA o traducción (la escribe NestJS con los metadatos que devuelve el servicio lingüístico). Sirve para medir coste, latencia y fallos. **No guarda texto del usuario, prompts ni claves.** `user_id` es opcional y pasa a `NULL` si se borra la cuenta, para no perder las métricas agregadas. Retención: 90 días.

#### `push_subscriptions` (Fase 7)
Una suscripción Web Push por navegador ([ADR-0017](../architecture/decisions/ADR-0017-pwa-y-web-push.md)). `endpoint` es único: si un navegador se suscribe con otra cuenta, la fila pasa a esa cuenta. Las claves del navegador (`p256dh`, `auth`) se guardan **cifradas** en un solo campo (`keys_encrypted`, AES-256-GCM con una clave de aplicación); el diseño previo las separaba, pero juntas es más simple e igual de seguro. Las suscripciones anuladas por el navegador se borran; tras 5 fallas seguidas se desactivan (`disabled_at`). La API solo acepta `endpoint` HTTPS hacia servicios de push conocidos (anti-SSRF). Se borran al cerrar sesión en todos los dispositivos y, por cascada, al eliminar la cuenta. La lógica del resumen diario está en [notifications.md](../domain/notifications.md); usa `user_preferences.last_reminder_on` (fecha local del último aviso) para mandar uno por día.

## Reglas de borrado

| Cuando se borra… | Efecto |
|------------------|--------|
| `users` | **Cascada** a `oauth_accounts`, `auth_sessions`, `user_preferences`, `vocabulary_items` (y todo lo que cuelga de ellas), `practice_sessions`, `review_attempts`, `exercise_reports`, `push_subscriptions`. `provider_usage_logs.user_id` → `NULL`. |
| `vocabulary_items` | **Cascada** a `vocabulary_examples`, `scenarios`, `exercises`, `review_states`, `review_attempts` de esa palabra y `practice_session_items` que la usen. Los contadores de las sesiones afectadas no se recalculan (son un resumen histórico). |
| `scenarios` | `exercises.scenario_id` → `NULL` (el ejercicio sigue siendo válido). |
| `exercises` | No se borran individualmente en el uso normal (se retiran). Si se borran por cascada desde la palabra, se van sus `practice_session_items` y `exercise_reports`; `review_attempts.exercise_id` → `NULL`. |
| `practice_sessions` | **Cascada** a `practice_session_items`; `review_attempts.session_item_id` → `NULL` (el intento y su efecto en el planificador se conservan). |
| `languages` | **Restringido**: no se puede borrar un idioma en uso. Se deshabilita con `is_enabled = false`. |

## Propiedad de los datos

| Dato | Dueño | Quién escribe |
|------|-------|---------------|
| Identidad, sesiones, preferencias | Usuario | NestJS (módulos `auth`, `users`, `preferences`) |
| Vocabulario, ejemplos | Usuario | NestJS (`vocabulary`) |
| Escenarios, ejercicios | Usuario (cuelgan de su vocabulario) | NestJS (`practice`) con contenido validado que genera `language-ai` |
| Estados de repaso, intentos, sesiones | Usuario | NestJS (`reviews`, `practice`) |
| Reportes de ejercicios | Usuario | NestJS (`practice`) |
| Suscripciones Web Push | Usuario | NestJS (`notifications`) |
| Caché de traducciones | Sistema (sin usuario) | NestJS (`translations`) |
| Registro de uso de proveedores | Sistema | NestJS (`integrations/language-service`) |
| Idiomas | Sistema | Seeder |

## Normalización de texto

`term_normalized` y `translation_cache.query_normalized` se calculan en NestJS con una única función (`normalizeTerm`):

1. Normalización Unicode NFC.
2. Recortar espacios y colapsar espacios internos a uno.
3. Pasar a minúsculas con las reglas del idioma (`toLocaleLowerCase(lang)`).
4. Quitar puntuación **solo** al principio y al final (`¿bark?` → `bark`).
5. **Conservar tildes y diacríticos**: `papa` y `papá` son palabras distintas.

La misma función se usa al evaluar respuestas de tipo `cloze`, con una tolerancia adicional documentada en [practice-and-exercises.md](../domain/practice-and-exercises.md).

## Enumeraciones (tipos `enum` de PostgreSQL)

| Enum | Valores | Uso |
|------|---------|-----|
| `oauth_provider` | `google` | `oauth_accounts.provider` |
| `auth_client_type` | `web`, `mobile` | `auth_sessions.client_type` |
| `cefr_level` | `A1`, `A2`, `B1`, `B2`, `C1`, `C2` | Nivel orientativo en preferencias y escenarios |
| `lookup_direction` | `to_native`, `to_learning` | Cómo buscó la persona la palabra |
| `content_origin` | `provider`, `demo`, `fallback`, `manual` | Procedencia de vocabulario, ejemplos, escenarios y ejercicios |
| `part_of_speech` | `noun`, `verb`, `adjective`, `adverb`, `pronoun`, `preposition`, `conjunction`, `interjection`, `determiner`, `phrase`, `idiom`, `other` | Categoría gramatical |
| `language_register` | `neutral`, `formal`, `informal`, `colloquial`, `slang`, `technical` | Registro |
| `situation_type` | `daily_life`, `work`, `study`, `travel`, `shopping`, `social`, `health`, `media` | Tipo de escenario |
| `exercise_type` | `multiple_choice`, `cloze`, `meaning_in_context`, `recall` | Tipo de ejercicio |
| `hint_kind` | `translation`, `definition` | Pista de un `cloze` en una sesión (PRD-03) |
| `evaluation_method` | `option_match`, `normalized_match`, `self_assessed`, `ai_rubric` | Cómo se evaluó una respuesta |
| `review_status` | `new`, `learning`, `reviewing`, `mastered` | Estado de una palabra en el planificador |
| `review_grade` | `again`, `hard`, `good`, `easy` | Calificación de un repaso |
| `practice_session_status` | `in_progress`, `completed`, `abandoned` | Estado de una sesión |
| `exercise_report_reason` | `wrong_answer`, `unclear`, `wrong_language`, `inappropriate`, `other` | Motivo de un reporte de ejercicio |
| `provider_operation` | `translate`, `generate_scenarios`, `generate_exercises`, `evaluate_response` | Operación registrada |
| `provider_call_status` | `success`, `demo`, `provider_error`, `timeout`, `invalid_output`, `rate_limited` | Resultado de una llamada |

Agregar un valor a un enum es una migración segura; quitarlo o renombrarlo no (ver [migrations.md](migrations.md#cambios-seguros-y-peligrosos)).

## Formato de los campos JSONB

Cada campo JSONB tiene un esquema que **NestJS valida antes de escribir** (Ajv con JSON Schema). Si el esquema cambia de forma incompatible, se sube su versión y se documenta aquí.

### `vocabulary_items.senses`

Lista de 0 a 8 sentidos alternativos (el principal está en `meaning`).

```json
[
  { "meaning": "corteza (de un árbol)", "partOfSpeech": "noun", "register": "neutral", "note": "Sustantivo, no confundir con el verbo." },
  { "meaning": "ladrido", "partOfSpeech": "noun" }
]
```

| Campo | Tipo | Requerido | Límite |
|-------|------|-----------|--------|
| `meaning` | string | sí | 1–120 caracteres |
| `partOfSpeech` | enum `part_of_speech` | no | — |
| `register` | enum `language_register` | no | — |
| `note` | string | no | ≤ 200 caracteres |

### `scenarios.content` (versión `scenario-v1`)

```json
{
  "text": "At the park, the dog started to bark at every cyclist.",
  "translation": "En el parque, el perro empezó a ladrar a cada ciclista.",
  "targetSpan": { "start": 32, "end": 36 },
  "communicativeGoal": "Describir el comportamiento de un animal"
}
```

| Campo | Tipo | Requerido | Límite |
|-------|------|-----------|--------|
| `text` | string (idioma que se aprende) | sí | 20–600 caracteres |
| `translation` | string (idioma nativo) | sí | 20–700 caracteres |
| `targetSpan` | `{start, end}` índices en `text` | sí | debe contener una forma del término |
| `communicativeGoal` | string | no | ≤ 160 caracteres |

### `exercises.prompt` y `exercises.solution` (versión `exercise-v1`)

`prompt` depende del tipo:

```jsonc
// multiple_choice y meaning_in_context
{
  "instruction": "¿Qué significa «bark» en esta frase?",
  "context": "The dog started to bark at the mailman.",
  "options": [
    { "id": "a", "text": "ladrar" },
    { "id": "b", "text": "corteza" },
    { "id": "c", "text": "morder" },
    { "id": "d", "text": "correr" }
  ]
}

// cloze
{
  "instruction": "Completá con la palabra que falta.",
  "context": "Every night the neighbour's dog starts to ____ .",
  "hint": "ladrar"
}

// recall
{
  "instruction": "¿Te acordás qué significa?",
  "term": "bark"
}
```

`solution`:

```jsonc
// multiple_choice y meaning_in_context
{ "correctOptionId": "a" }

// cloze
{ "acceptedAnswers": ["bark"], "caseSensitive": false }

// recall
{ "expectedMeaning": "ladrar" }
```

Reglas validadas: 3–4 opciones con `id` únicos y exactamente una correcta; el `context` contiene el término (o el hueco `____` en `cloze`); `acceptedAnswers` tiene 1–5 elementos.

### `translation_cache.result` (versión `translation-v1`)

```json
{
  "sourceText": "bark",
  "sourceLanguage": "en",
  "targetLanguage": "es",
  "primaryTranslation": "ladrar",
  "definition": "to make the short, loud sound that a dog makes",
  "partOfSpeech": "verb",
  "register": "neutral",
  "senses": [ { "meaning": "corteza (de un árbol)", "partOfSpeech": "noun", "definition": "the hard outer covering of a tree" } ],
  "examples": [
    { "sentence": "Dogs bark when strangers come near.", "translation": "Los perros ladran cuando se acercan desconocidos." }
  ]
}
```

`definition` y `senses[].definition` (PRD-03) faltan en las entradas guardadas antes de esa versión. Al guardar una palabra, su `definition` sale de acá (la del sentido elegido), nunca del cliente.

Es el mismo formato que devuelve `POST /internal/v1/translations` (sin los metadatos de uso), definido en el [contrato del servicio lingüístico](../architecture/language-service-contract.md).

## Decisiones del modelo

| Decisión | Alternativa descartada | Motivo |
|----------|------------------------|--------|
| UUIDv7 como clave | `serial` / UUIDv4 | No revela volumen de usuarios ni permite enumerar; v7 se ordena por tiempo y mejora la localidad de índices. |
| Término + significado | Texto original + traducción | Los ejercicios siempre practican el idioma correcto ([ADR-0008](../architecture/decisions/ADR-0008-modelo-termino-significado.md)). |
| `review_states` separado de `vocabulary_items` | Columnas de repaso dentro del vocabulario | Separa datos de contenido de datos del planificador; permite cambiar de algoritmo sin tocar el vocabulario. |
| `user_id` desnormalizado en `review_states` con FK compuesta | Join con `vocabulary_items` en cada consulta de pendientes | La consulta más frecuente usa un solo índice, y la FK compuesta impide inconsistencias. |
| Sesiones opacas en la base | JWT | Revocación inmediata ([ADR-0005](../architecture/decisions/ADR-0005-autenticacion-y-sesiones.md)). |
| Caché sin `user_id` | Caché por usuario | Minimiza datos personales y aumenta los aciertos de caché. |
| Racha y días activos calculados desde `review_attempts` | Tabla de actividad diaria | Menos estado que mantener; a la escala del MVP la consulta es barata con el índice `(user_id, answered_at)`. Se materializa si hace falta. |
| Sin borrado lógico de usuarios | `deleted_at` | Eliminar la cuenta debe eliminar los datos (privacidad). |
