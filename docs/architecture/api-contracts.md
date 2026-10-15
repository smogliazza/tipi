# Contrato de la API pública `/api/v1`

> Estado: diseño aprobado (Fase 0). A partir de la Fase 2, la fuente de verdad es el OpenAPI generado por NestJS (`docs/architecture/openapi.json`, servido en `/api/docs` fuera de producción). Este documento explica convenciones y decisiones; si difiere del OpenAPI, manda el OpenAPI y este documento se corrige.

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
| 400 | `validation_failed` | DTO inválido. |
| 401 | `unauthenticated` | Sin sesión o sesión vencida/revocada. |
| 403 | `csrf_token_invalid` | Falta o no coincide el token CSRF. |
| 403 | `account_disabled` | Cuenta deshabilitada. |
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

Por usuario (o por IP si no hay sesión). Configurables por variables de entorno.

| Grupo | Endpoints | Límite por defecto |
|-------|-----------|--------------------|
| Login | `/auth/google/start`, `/auth/google/callback`, `/auth/mobile/google`, `/auth/demo` | 10 / minuto por IP |
| Traducción | `POST /translations` | 30 / minuto y 500 / día por usuario |
| Generación | creación de sesiones que requieran generar contenido | 20 / hora por usuario |
| Evaluación | `POST /reviews/attempts` | 120 / minuto por usuario |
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
| GET | `/auth/providers` | Qué métodos de login están configurados: `{ "google": true, "demo": false }`. El frontend lo usa para no mostrar botones que no funcionan. |
| GET | `/auth/google/start?returnTo=/app` | Redirige a Google. `returnTo` solo admite rutas relativas del frontend. |
| GET | `/auth/google/callback` | Lo llama Google. Redirige al frontend (`/app` o `/?authError=<code>`). Códigos: `cancelled`, `state_mismatch`, `email_not_verified`, `account_disabled`, `provider_error`. |
| POST | `/auth/demo` | Crea cuenta demo efímera y su sesión (si `DEMO_MODE=true`). |
| POST | `/auth/logout` | Revoca la sesión actual. `204`. |
| POST | `/auth/logout-all` | Revoca todas las sesiones del usuario. `204`. |
| GET | `/auth/sessions` | Sesiones activas (dispositivo, creación, último uso, `current`). |
| DELETE | `/auth/sessions/{id}` | Revoca una sesión propia. |
| POST | `/auth/mobile/google` | `{ idToken }` → `{ accessToken, expiresAt, user }`. Preparado para apps móviles. |
| POST | `/auth/token/rotate` | Solo Bearer: emite token nuevo y revoca el actual. |

### Usuario y preferencias

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/me` | Usuario, preferencias y banderas (`isDemo`, `onboardingCompleted`). |
| PATCH | `/me` | `displayName`, `timezone`, `onboardingCompleted: true`. |
| DELETE | `/me` | Elimina la cuenta y todos sus datos. Requiere `{ "confirmation": "ELIMINAR" }`. `204`. |
| GET | `/preferences` | Preferencias. |
| PUT | `/preferences` | Reemplaza preferencias (validación: idiomas habilitados y distintos, `sessionSize` 3–20…). |
| GET | `/languages` | Idiomas habilitados (público, cacheable). |

Ejemplo `GET /me`:

```json
{
  "id": "0192f0c1-7a3e-7b1c-9f00-3d2a1b4c5e6f",
  "displayName": "Ana",
  "email": "ana@example.com",
  "avatarUrl": null,
  "timezone": "America/Montevideo",
  "isDemo": false,
  "onboardingCompleted": true,
  "preferences": {
    "nativeLanguage": "es",
    "learningLanguage": "en",
    "proficiencyLevel": "B1",
    "sessionSize": 10,
    "streaksEnabled": true,
    "notificationsEnabled": false
  }
}
```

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
    "alreadySavedId": null
  }
}
```

- `text`: 1–200 caracteres; los idiomas deben estar habilitados y uno de los dos debe ser el idioma nativo o el que aprende el usuario.
- `mode`: `live` o `demo`. El frontend muestra la etiqueta "Modo demo" cuando corresponde.
- `saveHint` precalcula cómo se guardaría (término/significado según [ADR-0008](decisions/ADR-0008-modelo-termino-significado.md)) y si ya está guardada.

### Vocabulario

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/vocabulary` | Guardar. Cuerpo: `term`, `meaning`, `learningLanguage`, `nativeLanguage`, `lookupDirection`, `partOfSpeech?`, `register?`, `senses?`, `examples?` (≤ 3), `notes?`, `origin` (`provider`/`demo`/`manual`). `201` con el elemento y su `review` (`nextReviewAt` = +5 min). `409 vocabulary_already_exists` si está duplicada. |
| GET | `/vocabulary` | Lista paginada. Filtros: `q`, `learningLanguage`, `nativeLanguage`, `status` (`new`/`learning`/`reviewing`/`mastered`/`archived`), `due` (`overdue`/`today`/`week`), `sort` (`recent`/`next_review`/`alphabetical`). |
| GET | `/vocabulary/{id}` | Detalle con ejemplos, estado de repaso y últimos 20 intentos. |
| PATCH | `/vocabulary/{id}` | Editar `meaning`, `notes`, `senses`, `examples`, `archived` (true/false). |
| DELETE | `/vocabulary/{id}` | Borrado definitivo. `204`. |

> Para los datos guardados con `origin = provider`, el backend **no confía** en el contenido enviado por el cliente para metadatos de proveedor: toma `provider` y `model` de la caché de traducción si existe; si no, los deja nulos. El cliente no puede marcar algo como generado por un proveedor que no lo generó.

### Repasos

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/reviews/due` | `{ "dueCount": 7, "nextDueAt": "…", "items": [ … hasta 50 ] }`. |
| GET | `/reviews/summary` | Conteos por estado, pendientes hoy, días activos y racha (calculados en la zona del usuario). |
| POST | `/reviews/attempts` | Registrar respuesta (ver [práctica](../domain/practice-and-exercises.md#responder-post-apiv1reviewsattempts)). Idempotente por `idempotencyKey`. |
| PATCH | `/reviews/attempts/{id}` | `{ "grade": "hard" | "good" | "easy" }`. Reglas en [spaced-repetition.md](../domain/spaced-repetition.md#ajustar-la-calificación-después). |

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
  "session": { "answered": 3, "planned": 10, "correct": 2, "completed": false }
}
```

### Sesiones de práctica

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/practice-sessions` | `{ "size"?: number, "includeExtra"?: boolean }`. Crea la sesión con sus ítems (enunciados sin soluciones). |
| GET | `/practice-sessions/current` | Sesión en curso, si existe (para retomar). |
| GET | `/practice-sessions/{id}` | Sesión con ítems; las soluciones solo aparecen en ítems ya respondidos. |
| POST | `/practice-sessions/{id}/finish` | Terminar antes. |
| GET | `/practice-sessions/{id}/summary` | Resumen final: totales y próxima revisión por palabra. |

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
  "answered": false
}
```

### Progreso

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/progress` | Palabras por estado, actividad de las últimas 8 semanas por día local, racha actual y máxima (si están activadas), hitos alcanzados. |

### Notificaciones (Fase 7)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/push/public-key` | Clave pública VAPID. |
| POST | `/push-subscriptions` | Registrar suscripción. |
| DELETE | `/push-subscriptions` | Eliminar suscripción (por `endpoint`). |

No existen hasta la Fase 7; el frontend no muestra controles de notificaciones mientras `/auth/providers` (o un endpoint de capacidades) no las informe disponibles.

## Reutilización desde apps móviles

- Mismos endpoints y formatos; autenticación por Bearer (sin cookies ni CSRF).
- Sin respuestas que dependan de HTML ni redirecciones, salvo el flujo OAuth web.
- Fechas siempre en UTC; el cliente formatea en la zona del usuario (que también está en `/me`).
