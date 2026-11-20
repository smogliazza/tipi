# Contrato de la API pública `/api/v1`

> Estado: **implementado** completo: salud, autenticación, usuario, preferencias e idiomas (Fases 1–2), vocabulario (Fase 3), traducciones (Fase 4), repasos, práctica y progreso (Fase 5), reporte de ejercicios y exportación (Fase 6), notificaciones (Fase 7). La fuente de verdad es el OpenAPI generado por NestJS: [`openapi.json`](openapi.json) (regenerado con `make contracts`; un test falla si queda desactualizado) y `/api/docs` cuando `OPENAPI_ENABLED`. Este documento explica convenciones y decisiones; si difiere del OpenAPI, manda el OpenAPI y este documento se corrige.

## Convenciones

- Base: `/api/v1`. Cambios incompatibles → `/api/v2` conviviendo durante una transición.
- JSON en `camelCase`. Fechas en ISO 8601 UTC (`2026-10-15T19:30:00.000Z`). Identificadores UUID en texto.
- Respuestas de un recurso: el objeto directamente. Listas: `{ "data": [...], "meta": { "page", "pageSize", "total" } }`.
- Paginación por página: `?page=1&pageSize=20` (`pageSize` máximo 100).
- Cada respuesta incluye la cabecera `X-Request-Id`.
- Todos los recursos privados se filtran por el usuario autenticado. Pedir un recurso de otro usuario responde **404** (no 403), para no revelar que existe.

## Autenticación

| Cliente | Mecanismo | Escrituras |
|---------|-----------|------------|
| Web | Cookie `tipi_session` (`httpOnly`, `SameSite=Lax`) | Requieren cabecera `X-CSRF-Token` igual a la cookie `tipi_csrf`. |
| Móvil (futuro) | `Authorization: Bearer <token>` | Sin CSRF. |

Detalle en [ADR-0005](decisions/ADR-0005-autenticacion-y-sesiones.md).

## Formato de errores

Todas las respuestas de error:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Revisá los datos enviados.",
    "details": [ { "field": "text", "issue": "max_length", "limit": 200 } ],
    "requestId": "req_01J9Z…"
  }
}
```

- `code`: estable, en `snake_case`, pensado para que el cliente decida qué hacer.
- `message`: texto en español apto para mostrar.
- `details`: opcional; nunca incluye trazas, SQL ni mensajes internos.

| HTTP | `code` | Cuándo |
|------|--------|--------|
| 400 | `validation_failed` | DTO inválido o JSON mal formado. `details` lista `{ field, issue }` (`issue` en snake_case: `max_length`, `unknown_field`, `language_not_available`…) y nunca repite los valores enviados. Los campos desconocidos se rechazan. |
| 401 | `unauthenticated` | Sin sesión o sesión vencida/revocada. |
| 403 | `csrf_token_invalid` | Falta o no coincide el token CSRF. |
| 403 | `account_disabled` | Cuenta deshabilitada. |
| 403 | `email_not_verified` | Login móvil con un email de Google no verificado. |
| 400 | `bearer_token_required` | `POST /auth/token/rotate` llamado con cookie en vez de Bearer. |
| 413 | `payload_too_large` | Cuerpo de más de 64 KB. |
| 415 | `unsupported_media_type` | `POST /auth/demo` sin `Content-Type: application/json`. |
| 404 | `not_found` | No existe **o no es tuyo**. |
| 409 | `vocabulary_already_exists` | Palabra duplicada (incluye `details.existingId`). |
| 409 | `session_item_already_answered` | Ítem ya respondido con otra clave de idempotencia. |
| 409 | `grade_adjustment_not_allowed` | Ajuste de calificación fuera de las reglas. |
| 409 | `session_not_in_progress` | Sesión terminada. |
| 422 | `demo_term_not_available` | Modo demo y el término no está en el diccionario demo (incluye sugerencias). |
| 429 | `rate_limited` | Límite alcanzado (cabecera `Retry-After`). |
| 502 | `language_service_invalid_output` | La salida del servicio lingüístico no pasó la validación. |
| 503 | `language_service_unavailable` | Servicio lingüístico o proveedor caído. |
| 504 | `language_service_timeout` | Venció el tiempo de espera. |
| 500 | `internal_error` | Error inesperado (registrado con `requestId`). |

## Límites de uso (rate limiting)

Por usuario (o por IP si no hay sesión). Configurables por variables de entorno. **Implementado en la Fase 2** para los grupos *Login* (`RATE_LIMIT_LOGIN_PER_MINUTE`) y *Resto* (`RATE_LIMIT_DEFAULT_PER_MINUTE`); los demás grupos llegan con sus endpoints. Al superar el límite: `429 rate_limited` con `Retry-After` en segundos. Los contadores viven en memoria del proceso (una sola instancia en el MVP); con varias instancias habrá que moverlos a un almacenamiento compartido. Los healthchecks no se limitan.

| Grupo | Endpoints | Límite por defecto |
|-------|-----------|--------------------|
| Login | `/auth/google/start`, `/auth/google/callback`, `/auth/mobile/google`, `/auth/demo` | 10 / minuto por IP |
| Traducción | `POST /translations` | 30 / minuto y 500 / día por usuario |
| Generación | creación de sesiones que requieran generar contenido | 20 / hora por usuario |
| Evaluación | `POST /reviews/attempts` | 120 / minuto por usuario |
| Exportación | `GET /me/export` | 10 / hora por usuario (fijo; Fase 6) |
| Prueba de notificaciones | `POST /push-subscriptions/test` | 10 / hora por usuario (fijo; Fase 7) |
| Resto | todo lo demás | 300 / minuto por usuario |

## Endpoints

### Salud

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| GET | `/health` | no | Proceso vivo; no consulta dependencias. `200 { "status": "ok" }` |
| GET | `/health/ready` | no | Base y servicio lingüístico. Ver abajo. |

**Implementado en la Fase 1.** `GET /health/ready` responde:

```json
{ "status": "ok", "checks": { "database": "ok", "languageService": "ok", "languageProviderMode": "demo" } }
```

| Campo | Valores | Significado |
|-------|---------|-------------|
| `status` | `ok` · `degraded` · `error` | `ok`: todo responde. `degraded`: la base responde pero el servicio lingüístico no (la app puede seguir con ejercicios de respaldo). `error`: la base no responde. |
| `checks.database` | `ok` · `error` | `SELECT 1` con Prisma. |
| `checks.languageService` | `ok` · `unreachable` · `unauthorized` | `GET /health` del servicio y `GET /internal/v1/ping` con `X-Internal-Token` (timeout de 2 s cada una). `unauthorized` indica que los `INTERNAL_SERVICE_TOKEN` no coinciden. |
| `checks.languageProviderMode` | `demo` · `live` · `unknown` | Modo que informa el servicio lingüístico; `unknown` si no responde. |

HTTP `503` solo cuando `status = "error"`; en los demás casos, `200`. Los endpoints de salud no usan el formato de error común (no son errores) y, como toda respuesta, incluyen `X-Request-Id` (se propaga el del cliente si es válido: `[A-Za-z0-9_-]{1,64}`).

### Autenticación

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/auth/providers` | Qué métodos de login están configurados: `{ "google": true, "demo": false, "mobileGoogle": false }`. El frontend lo usa para no mostrar botones que no funcionan. |
| GET | `/auth/google/start?returnTo=/app` | Redirige a Google. `returnTo` solo admite rutas relativas del frontend (cualquier otra cosa → `/app`). `404` si Google no está configurado. |
| GET | `/auth/google/callback` | Lo llama Google. Redirige al frontend (`/app` o `/?authError=<code>`). Códigos: `cancelled`, `state_mismatch`, `email_not_verified`, `account_disabled`, `provider_error`. |
| POST | `/auth/demo` | Crea cuenta demo efímera y su sesión (si `DEMO_MODE=true`; si no, `404`). `201` con el mismo cuerpo que `GET /me`. Exige `Content-Type: application/json` (cuerpo `{}`): un formulario de otro sitio no puede enviarlo, lo que evita el *login CSRF*. |
| POST | `/auth/logout` | Revoca la sesión actual. `204`. |
| POST | `/auth/logout-all` | Revoca todas las sesiones del usuario y borra sus suscripciones Web Push (Fase 7). `204`. |
| GET | `/auth/sessions` | `{ data: [{ id, clientType, userAgent, createdAt, lastUsedAt, expiresAt, current }] }`, solo sesiones activas. |
| DELETE | `/auth/sessions/{id}` | Revoca una sesión propia. `204`; sesión ajena, inexistente o id inválido → `404`. |
| POST | `/auth/mobile/google` | `{ idToken }` → `201 { accessToken, expiresAt, user }`. Preparado para apps móviles. `404` si `GOOGLE_MOBILE_CLIENT_IDS` está vacío; `401` si el token no verifica. |
| POST | `/auth/token/rotate` | Solo Bearer: `201 { accessToken, expiresAt }` y revoca el token actual. |

Iniciar sesión (Google o demo) desde un navegador que ya tenía una sesión revoca la anterior. Un token web no sirve como Bearer ni uno móvil como cookie. Si falta la cookie `tipi_csrf` en una petición autenticada por cookie, el backend la vuelve a emitir.

**Vinculación de cuentas:** una identidad de Google nueva cuyo email verificado ya pertenece a una cuenta **sin** Google vinculado se vincula a esa cuenta; si la cuenta ya tiene otra identidad de Google, el login falla con `provider_error` (no se mezclan identidades).

### Usuario y preferencias

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/me` | Usuario, preferencias y banderas (`isDemo`, `onboardingCompleted`). |
| PATCH | `/me` | `displayName` (1–120, se normalizan espacios), `timezone` (zona IANA), `onboardingCompleted: true` (no se puede desmarcar). Campos desconocidos → `400`. |
| GET | `/me/export?format=json\|csv` | Descarga tus datos (Fase 6). `Content-Disposition: attachment; filename="tipi-export-AAAA-MM-DD.json"` (o `.csv`), `Cache-Control: no-store`. Formato abajo. Formato inválido → `400`. 10 por hora. |
| DELETE | `/me` | Elimina la cuenta y todos sus datos (cascada en la base; las métricas de proveedores quedan sin `user_id`). Requiere `{ "confirmation": "ELIMINAR" }`. `204` y borra las cookies. |
| GET | `/preferences` | Preferencias. |
| PUT | `/preferences` | Reemplaza preferencias: `nativeLanguage`, `learningLanguage` (habilitados y distintos), `proficiencyLevel` (`A1`…`C2` o `null`), `sessionSize` (3–20), `streaksEnabled`, `notificationsEnabled`, `reminderLocalTime`, `quietHoursStart`, `quietHoursEnd` (`HH:MM` o `null`; el horario silencioso completo o vacío). |
| GET | `/languages` | `{ data: [{ code, name, nativeName }] }`, solo habilitados y en orden. Público, `Cache-Control: public, max-age=3600`. |

Ejemplo `GET /me`:

```json
{
  "id": "0192f0c1-7a3e-7b1c-9f00-3d2a1b4c5e6f",
  "displayName": "Ana",
  "email": "ana@example.com",
  "avatarUrl": null,
  "timezone": "America/Montevideo",
  "isDemo": false,
  "demoExpiresAt": null,
  "onboardingCompleted": true,
  "preferences": {
    "nativeLanguage": "es",
    "learningLanguage": "en",
    "proficiencyLevel": "B1",
    "sessionSize": 10,
    "streaksEnabled": true,
    "notificationsEnabled": false,
    "reminderLocalTime": null,
    "quietHoursStart": null,
    "quietHoursEnd": null
  }
}
```

Exportación JSON (`schemaVersion: "tipi-export-v1"`, portabilidad P1-04/P1-07). Incluye lo que la persona aportó o generó; **no** incluye hashes de sesión, claves de idempotencia, metadatos de proveedores, la caché de traducciones ni identificadores de otras tablas. Los `id` del vocabulario sirven solo para relacionar palabras con respuestas y reportes dentro del archivo.

```json
{
  "schemaVersion": "tipi-export-v1",
  "exportedAt": "2026-10-20T12:00:00.000Z",
  "account": { "email": "ana@example.com", "displayName": "Ana", "avatarUrl": null, "timezone": "America/Montevideo", "uiLocale": "es", "isDemo": false, "createdAt": "…", "lastLoginAt": "…", "linkedAccounts": [ { "provider": "google", "email": "ana@example.com", "linkedAt": "…" } ] },
  "preferences": { "nativeLanguage": "es", "learningLanguage": "en", "proficiencyLevel": "B1", "sessionSize": 10, "streaksEnabled": true, "notificationsEnabled": false, "reminderLocalTime": null, "quietHoursStart": null, "quietHoursEnd": null },
  "vocabulary": [ { "id": "…", "term": "bark", "meaning": "ladrar", "learningLanguage": "en", "nativeLanguage": "es", "partOfSpeech": "verb", "register": null, "senses": [], "notes": null, "origin": "provider", "examples": [ { "sentence": "…", "translation": "…" } ], "createdAt": "…", "updatedAt": "…", "archivedAt": null, "review": { "status": "learning", "step": 1, "nextReviewAt": "…", "lastReviewedAt": "…", "reviewCount": 1, "correctCount": 1, "lapseCount": 0, "isSuspended": false } } ],
  "reviewAttempts": [ { "vocabularyId": "…", "exerciseType": "multiple_choice", "answer": "a", "isCorrect": true, "evaluationMethod": "option_match", "grade": "good", "responseMs": 1200, "affectedSchedule": true, "nextReviewAtAfter": "…", "answeredAt": "…", "gradeAdjustedAt": null } ],
  "practiceSessions": [ { "status": "completed", "plannedCount": 4, "answeredCount": 4, "correctCount": 3, "startedAt": "…", "completedAt": "…" } ],
  "exerciseReports": [ { "vocabularyId": "…", "exerciseType": "cloze", "reason": "unclear", "comment": "…", "createdAt": "…" } ],
  "devices": [ { "clientType": "web", "userAgent": "…", "createdAt": "…", "lastUsedAt": "…", "revokedAt": null } ]
}
```

Exportación CSV: solo el vocabulario (también el archivado), una fila por palabra, UTF-8 con BOM y fin de línea CRLF. Columnas: `term, meaning, learning_language, native_language, part_of_speech, notes, examples` (frases unidas con ` | `), `status, next_review_at, review_count, correct_count, created_at, archived_at`. Las celdas que empiezan con `=`, `+`, `-`, `@`, tabulación o retorno de carro llevan `'` adelante, para que una planilla no las ejecute como fórmula.

### Traducciones

`POST /translations`

```json
{ "text": "bark", "sourceLanguage": "en", "targetLanguage": "es" }
```

Respuesta `200`:

```json
{
  "sourceText": "bark",
  "sourceLanguage": "en",
  "targetLanguage": "es",
  "primaryTranslation": "ladrar",
  "partOfSpeech": "verb",
  "register": "neutral",
  "senses": [ { "meaning": "corteza (de un árbol)", "partOfSpeech": "noun" } ],
  "examples": [
    { "sentence": "Dogs bark when strangers come near.", "translation": "Los perros ladran cuando se acercan desconocidos." }
  ],
  "mode": "live",
  "cached": true,
  "saveHint": {
    "lookupDirection": "to_native",
    "term": "bark",
    "meaning": "ladrar",
    "learningLanguage": "en",
    "nativeLanguage": "es",
    "alreadySavedId": null
  }
}
```

**Implementado en la Fase 4.**

- `text`: 1–200 caracteres (no solo espacios ni solo puntuación); los idiomas deben ser distintos, estar habilitados y uno de los dos debe ser el idioma nativo o el que aprende el usuario → si no, `400 validation_failed`.
- Los ejemplos se piden siempre en el idioma que se aprende (lo decide el backend, no el cliente); el nivel del usuario (`proficiencyLevel`) se envía como `learner_level`.
- `mode`: `live` o `demo`. El frontend muestra la etiqueta "Modo demo" cuando corresponde. `cached: true` si salió de la caché.
- `definition` y `senses[].definition` (PRD-03, opcionales): definición breve en el idioma que se aprende. Al guardar no se mandan: el backend toma la del sentido elegido de la caché.
- `saveHint` precalcula cómo se guardaría (término/significado según [ADR-0008](decisions/ADR-0008-modelo-termino-significado.md)) y si ya está guardada. Es `null` cuando ninguno de los dos idiomas es el nativo (por ejemplo, en → fr con nativo es): no hay significado en el idioma nativo para guardar.
- **Caché** (`translation_cache`): clave origen + destino + idioma de los ejemplos + texto normalizado + adaptador del proveedor + versión del esquema; solo consultas de hasta 80 caracteres normalizados; 30 días (`TRANSLATION_CACHE_TTL_DAYS`); sin `user_id`. Un resultado del demo nunca se sirve como real (el adaptador forma parte de la clave).
- Errores propios: `422 demo_term_not_available` (`details[0].suggestions`: palabras disponibles), `429 rate_limited` (límite propio o del proveedor, con `Retry-After` cuando lo pone el backend), `502 language_service_invalid_output`, `503 language_service_unavailable`, `504 language_service_timeout`. Tabla completa en el [contrato interno](language-service-contract.md#errores-tipados).
- Límites por usuario: `RATE_LIMIT_TRANSLATIONS_PER_MINUTE` (30) y `RATE_LIMIT_TRANSLATIONS_PER_DAY` (500), además del general. Se cuentan en memoria del proceso (una instancia en el MVP; se reinician al reiniciar el backend).

### Vocabulario

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/vocabulary` | Guardar. Cuerpo: `term`, `meaning`, `learningLanguage`, `nativeLanguage`, `lookupDirection`, `partOfSpeech?`, `register?`, `senses?` (≤ 8), `examples?` (≤ 3), `notes?`, `origin`. `201` con el elemento y su `review` (`status: new`, `nextReviewAt` = +5 min con la escalera por defecto). `409 vocabulary_already_exists` si está duplicada (`details[0].existingId`). `origin`: `manual`, o `provider`/`demo` si viene de una traducción; en ese caso el backend lo **verifica** (ver la nota de abajo). |
| GET | `/vocabulary` | Lista paginada (`{ data, meta: { page, pageSize, total } }`, `pageSize` ≤ 100). Búsqueda `q` en término y significado (sin distinguir mayúsculas; `%` y `_` se buscan literalmente). Filtros: `q`, `learningLanguage`, `nativeLanguage`, `status` (`new`/`learning`/`reviewing`/`mastered`/`archived`), `due` (`overdue` = vencidas; `today` = hasta el fin del día en la zona del usuario; `week` = próximos 7 días; nunca incluye archivadas), `sort` (`recent`/`next_review`/`alphabetical`). |
| GET | `/vocabulary/{id}` | Detalle con ejemplos, estado de repaso y últimos 20 intentos. |
| PATCH | `/vocabulary/{id}` | Editar `meaning`, `definition` (≤ 300, `null` o vacía la borra; PRD-03), `notes`, `senses`, `examples` (reemplazan la lista; ≤ 10, quedan como `manual`), `archived` (true/false; archivar suspende los repasos). Si cambia `meaning`: se retiran sus ejercicios y, si no se manda `definition`, la anterior se borra y se vuelve a pedir. El término y los idiomas no se editan. |
| DELETE | `/vocabulary/{id}` | Borrado definitivo. `204`. |

> Para los datos guardados con `origin` `provider` o `demo`, el backend **no confía** en el cliente: busca en la caché de traducciones una entrada vigente con la misma dirección, el mismo texto consultado y la misma traducción principal. Si la encuentra, toma de ahí `origin` (`demo` si el adaptador fue el demo), `provider` y `model`, y solo los ejemplos que coinciden con los de esa traducción heredan ese origen. Si no la encuentra (consulta de más de 80 caracteres, entrada vencida o significado editado), guarda la palabra como `manual`. El cliente no puede marcar algo como generado por un proveedor que no lo generó.

### Repasos

**Implementado en la Fase 5.**

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/reviews/due` | `?learningLanguage=en` opcional (ADR-0020). `{ "dueCount": 7, "nextDueAt": "…", "items": [ … hasta 50 ] }`. Sin archivadas; las más atrasadas primero; `nextDueAt` es la próxima revisión **futura**. |
| GET | `/reviews/summary` | `?learningLanguage=en` opcional (ADR-0020). `{ byStatus: { new, learning, reviewing, mastered }, archived, totalWords, dueNow, dueToday, activeDaysLast7, streak: { current, longest } \| null, byLanguage: [{ learningLanguage, totalWords, dueNow }] }`. El filtro aplica a conteos y pendientes; `streak` y `byLanguage` son siempre de todos los idiomas (`byLanguage` solo lista idiomas con palabras, por código). `dueToday` llega hasta el fin del día en la zona del usuario; `streak` es `null` si desactivó las rachas. La racha actual cuenta hasta hoy, o hasta ayer si hoy todavía no practicó (no se "pierde" a la mañana). |
| POST | `/reviews/attempts` | `{ sessionItemId, answer, responseMs?, idempotencyKey, hintRevealed? }` → `200`. `hintRevealed` (PRD-03): se tocó «Ver en español» en un hueco con definición; una correcta queda `hard` y `canAdjustGrade: false` (ver [práctica](../domain/practice-and-exercises.md#responder-post-apiv1reviewsattempts)). `answer`: id de opción, texto del hueco o, en recuerdo, la calificación. Idempotente por `idempotencyKey`. Errores: `404` (ítem ajeno o inexistente), `409 session_item_already_answered`, `409 practice_session_not_active`, `409 idempotency_key_reused`, `400` (respuesta inválida para el tipo). |
| PATCH | `/reviews/attempts/{id}` | `{ "grade": "hard" \| "good" \| "easy" }` → el mismo cuerpo que `POST`. Reglas en [spaced-repetition.md](../domain/spaced-repetition.md#ajustar-la-calificación-después); si no se cumplen, `409 grade_adjustment_not_allowed`. |

Ejemplo `POST /reviews/attempts` → `200`:

```json
{
  "attemptId": "0192f0c2-…",
  "isCorrect": false,
  "expected": "bark",
  "explanation": "En esta frase el perro hace un sonido: «bark» es ladrar.",
  "feedback": "Casi. Era «bark».",
  "grade": "again",
  "nextReviewAt": "2026-10-15T19:35:00.000Z",
  "canAdjustGrade": false,
  "session": { "answered": 3, "planned": 10, "correct": 2, "completed": false }
}
```

`nextReviewAt` es `null` en práctica extra. `canAdjustGrade` es `true` si la respuesta fue correcta y cambia la programación.

### Sesiones de práctica

**Implementado en la Fase 5.**

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/practice-sessions` | `{ "size"?: 1–20, "includeExtra"?: boolean, "learningLanguage"?: "en" }` (sin idioma: todos; ADR-0020) → `200 { session }` o `200 { session: null, reason: "nothing_due", nextDueAt }`. Nunca más que `sessionSize`. Abandona la sesión en curso. Dos creaciones simultáneas → una recibe `409 practice_session_conflict`. |
| GET | `/practice-sessions/current` | `{ session }` en curso (`null` si no hay), para retomar. |
| GET | `/practice-sessions/{id}` | Sesión con ítems; las soluciones solo aparecen en ítems ya respondidos. En un `cloze`, `prompt.hint` es la traducción o la definición según `prompt.hintKind` (`translation` \| `definition`), con `prompt.hintLanguage` y, si es definición, `prompt.translationHint` para «Ver en español» ([regla](../domain/practice-and-exercises.md#pista-de-los-huecos-traducción--definición-prd-03)). |
| POST | `/practice-sessions/{id}/finish` | Terminar antes. |
| GET | `/practice-sessions/{id}/summary` | Resumen final: totales y próxima revisión por palabra. |
| POST | `/exercise-reports` | "Este ejercicio está mal" (Fase 6). `{ "sessionItemId", "reason": "wrong_answer" \| "unclear" \| "wrong_language" \| "inappropriate" \| "other", "comment"?: hasta 300 }` → `200 { id, reason, createdAt, alreadyReported }`. Retira el ejercicio (no se vuelve a servir); no cambia la respuesta registrada ni la próxima revisión. Una vez por ejercicio: repetir devuelve el original con `alreadyReported: true`. Ítem de una sesión ajena → `404`. Un comentario en blanco se trata como ausente. |

Ítem de sesión (antes de responder):

```json
{
  "id": "0192f0c3-…",
  "position": 0,
  "type": "multiple_choice",
  "origin": "provider",
  "isExtraPractice": false,
  "vocabulary": { "id": "…", "term": "bark", "learningLanguage": "en" },
  "prompt": {
    "instruction": "¿Qué significa «bark» en esta frase?",
    "context": "The dog started to bark at the mailman.",
    "options": [ { "id": "a", "text": "ladrar" }, { "id": "b", "text": "corteza" }, { "id": "c", "text": "morder" }, { "id": "d", "text": "correr" } ]
  },
  "reveal": null,
  "answered": false,
  "reported": false,
  "result": null
}
```

`origin`: `provider`, `demo` (la interfaz muestra "Modo demo") o `fallback` ("Ejercicio simple"). `reveal` solo tiene valor en `recall` (el significado, porque la persona se autoevalúa). `result` aparece en ítems respondidos: `{ attemptId, isCorrect, userAnswer, expected, explanation, grade, nextReviewAt }`. `reported` indica si ya reportaste ese ejercicio (Fase 6).

### Progreso

**Implementado en la Fase 5.**

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/progress` | `?learningLanguage=en` opcional: filtra palabras por estado y actividad; racha e hitos son siempre de todos (ADR-0020). `{ byStatus, archived, totalWords, activity: [{ date, attempts, correct }] (56 días locales, del más antiguo a hoy), activeDays, streak \| null, milestones: [{ key, title, achieved }] }`. Hitos: primera palabra, 10 y 50 guardadas, primera y 10 dominadas, 100 repasos y (con rachas) 7 días seguidos. Sin comparaciones con otras personas. |

### Notificaciones

**Implementado en la Fase 7** ([ADR-0017](decisions/ADR-0017-pwa-y-web-push.md), [notifications.md](../domain/notifications.md)). La hora, el horario silencioso y `notificationsEnabled` se guardan con `PUT /preferences`.

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/push/config` | `{ enabled, publicKey }`. Sin claves VAPID en el servidor: `{ enabled: false, publicKey: null }` y la interfaz no ofrece notificaciones. |
| POST | `/push-subscriptions` | `{ endpoint, keys: { p256dh, auth } }` (lo que da `PushSubscription.toJSON()`) → `200 { id, createdAt }`. Alta o actualización por `endpoint`; si el navegador estaba con otra cuenta, pasa a la actual. Solo `endpoint` HTTPS hacia FCM, Mozilla, Apple o Windows (si no, `400`). Sin claves VAPID → `503 push_not_configured`. |
| DELETE | `/push-subscriptions` | `{ endpoint }` → `204`. Solo borra suscripciones propias. |
| POST | `/push-subscriptions/test` | Notificación de prueba a tus navegadores activos → `{ sent }`. 10 por hora. |

Las suscripciones se borran también con `POST /auth/logout-all` y al eliminar la cuenta.

## Reutilización desde apps móviles

- Mismos endpoints y formatos; autenticación por Bearer (sin cookies ni CSRF).
- Sin respuestas que dependan de HTML ni redirecciones, salvo el flujo OAuth web.
- **Verificado en la Fase 7** (`backend/test/mobile/mobile-client.e2e-spec.ts`): el recorrido completo de una app (login con `/auth/mobile/google`, preferencias, traducir, guardar, practicar con respuestas idempotentes, reportar, progreso, notificaciones, exportar, rotar el token y salir) funciona solo con `Authorization: Bearer`, sin que ninguna respuesta ponga cookies ni redirija. Una app nativa no necesita CORS.
- Fechas siempre en UTC; el cliente formatea en la zona del usuario (que también está en `/me`).
