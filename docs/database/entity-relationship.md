# Diagrama entidad-relación

> Estado: diseño aprobado (Fase 0). Se actualiza en el mismo PR que cambie `schema.prisma`.

## Diagrama completo

Notación: `||--o{` = uno a muchos; `||--o|` = uno a cero-o-uno; `||--||` = uno a uno. `PK` clave primaria, `FK` clave foránea, `UK` clave única. Se muestran las columnas principales; la lista completa está en el [diccionario de datos](data-dictionary.md).

```mermaid
erDiagram
    languages {
        varchar code PK
        varchar name_es
        varchar native_name
        boolean is_enabled
        smallint sort_order
    }

    users {
        uuid id PK
        varchar email UK "null solo en demo"
        varchar display_name
        varchar timezone
        boolean is_demo
        timestamptz demo_expires_at
        timestamptz disabled_at
    }

    oauth_accounts {
        uuid id PK
        uuid user_id FK
        oauth_provider provider
        varchar provider_account_id "sub de Google"
    }

    auth_sessions {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        auth_client_type client_type
        timestamptz expires_at
        timestamptz revoked_at
    }

    user_preferences {
        uuid user_id PK, FK
        varchar native_language_code FK
        varchar learning_language_code FK
        cefr_level proficiency_level
        smallint session_size
        boolean streaks_enabled
    }

    translation_cache {
        uuid id PK
        varchar source_language_code FK
        varchar target_language_code FK
        varchar examples_language_code FK
        varchar query_normalized
        varchar provider
        jsonb result
        timestamptz expires_at
    }

    vocabulary_items {
        uuid id PK
        uuid user_id FK
        varchar learning_language_code FK
        varchar native_language_code FK
        varchar term
        varchar term_normalized
        varchar meaning
        jsonb senses
        content_origin origin
        timestamptz archived_at
    }

    vocabulary_examples {
        uuid id PK
        uuid vocabulary_item_id FK
        varchar sentence
        varchar translation
        smallint position
    }

    scenarios {
        uuid id PK
        uuid vocabulary_item_id FK
        situation_type situation_type
        cefr_level level
        jsonb content
    }

    exercises {
        uuid id PK
        uuid vocabulary_item_id FK
        uuid scenario_id FK "nullable"
        exercise_type type
        jsonb prompt
        jsonb solution
        content_origin origin
        timestamptz retired_at
    }

    exercise_reports {
        uuid id PK
        uuid user_id FK
        uuid exercise_id FK
        exercise_report_reason reason
        varchar comment "nullable"
        timestamptz created_at
    }

    review_states {
        uuid vocabulary_item_id PK, FK
        uuid user_id FK
        review_status status
        smallint step
        timestamptz next_review_at
        boolean is_suspended
    }

    practice_sessions {
        uuid id PK
        uuid user_id FK
        practice_session_status status
        smallint planned_count
        smallint correct_count
    }

    practice_session_items {
        uuid id PK
        uuid session_id FK
        uuid vocabulary_item_id FK
        uuid exercise_id FK
        smallint position
        boolean affects_schedule
    }

    review_attempts {
        uuid id PK
        uuid user_id FK
        uuid vocabulary_item_id FK
        uuid session_item_id FK "nullable, UK"
        uuid exercise_id FK "nullable"
        boolean is_correct
        review_grade grade
        smallint step_before
        smallint step_after
        uuid idempotency_key
    }

    push_subscriptions {
        uuid id PK
        uuid user_id FK
        varchar endpoint UK
        varchar keys_encrypted
        smallint failure_count
        timestamptz disabled_at
    }

    provider_usage_logs {
        uuid id PK
        uuid user_id FK "nullable"
        provider_operation operation
        provider_call_status status
        integer latency_ms
        numeric estimated_cost_usd
    }

    users ||--o{ oauth_accounts : "se identifica con"
    users ||--o{ auth_sessions : "tiene"
    users ||--|| user_preferences : "configura"
    users ||--o{ vocabulary_items : "guarda"
    users ||--o{ practice_sessions : "practica en"
    users ||--o{ review_attempts : "responde"
    users ||--o{ exercise_reports : "reporta"
    users |o--o{ provider_usage_logs : "origina (opcional)"
    users ||--o{ push_subscriptions : "recibe avisos en"

    languages ||--o{ user_preferences : "nativo / aprende"
    languages ||--o{ vocabulary_items : "par de idiomas"
    languages ||--o{ translation_cache : "origen / destino / ejemplos"

    vocabulary_items ||--o{ vocabulary_examples : "ilustra"
    vocabulary_items ||--o{ scenarios : "se practica en"
    vocabulary_items ||--o{ exercises : "se evalúa con"
    vocabulary_items ||--|| review_states : "se programa con"
    vocabulary_items ||--o{ review_attempts : "registra"
    vocabulary_items ||--o{ practice_session_items : "aparece en"

    scenarios |o--o{ exercises : "contextualiza"
    practice_sessions ||--o{ practice_session_items : "contiene"
    exercises ||--o{ practice_session_items : "se muestra en"
    exercises ||--o{ exercise_reports : "recibe"
    practice_session_items |o--o| review_attempts : "se responde con"
    exercises |o--o{ review_attempts : "origina"
```

> Mermaid no dibuja claves foráneas compuestas. `review_states (vocabulary_item_id, user_id)` referencia `vocabulary_items (id, user_id)` como una sola clave; lo mismo `review_attempts (vocabulary_item_id, user_id)`. Ver [indexes-and-constraints.md](indexes-and-constraints.md#claves-foráneas-compuestas).

## Cardinalidades explicadas

| Relación | Cardinalidad | Explicación |
|----------|--------------|-------------|
| `users` → `oauth_accounts` | 1 : 0..N | Un usuario real tiene al menos una (Google); uno demo, ninguna. Como máximo una por proveedor. |
| `users` → `auth_sessions` | 1 : 0..N | Una por navegador o dispositivo donde inició sesión. |
| `users` → `user_preferences` | 1 : 1 | Se crean juntas en la misma transacción. |
| `users` → `vocabulary_items` | 1 : 0..N | Todo el vocabulario es privado de su dueño. |
| `languages` → `vocabulary_items` | 1 : 0..N (dos veces) | Cada palabra referencia su idioma que se aprende y su idioma nativo; deben ser distintos. |
| `vocabulary_items` → `vocabulary_examples` | 1 : 0..10 | Ordenados por `position`. |
| `vocabulary_items` → `scenarios` | 1 : 0..N | Se generan bajo demanda y se reutilizan. |
| `vocabulary_items` → `exercises` | 1 : 0..N | Pool de ejercicios por palabra; los retirados se conservan. |
| `scenarios` → `exercises` | 0..1 : 0..N | Un ejercicio puede basarse en un escenario o en un ejemplo suelto. |
| `exercises` → `exercise_reports` | 1 : 0..N | Como máximo uno por persona (en la práctica, solo la dueña de la palabra). Al primero, el ejercicio se retira. |
| `vocabulary_items` → `review_states` | 1 : 1 | Se crea al guardar la palabra. |
| `vocabulary_items` → `review_attempts` | 1 : 0..N | Historial completo de la palabra. |
| `practice_sessions` → `practice_session_items` | 1 : 1..20 | Una fila por ejercicio planificado; posición única. Una palabra aparece como máximo una vez por sesión. |
| `practice_session_items` → `review_attempts` | 1 : 0..1 | Cada ítem de sesión se responde una sola vez (único en `session_item_id`). |
| `users` → `provider_usage_logs` | 0..1 : 0..N | Opcional; se anula al borrar la cuenta. |
| `users` → `push_subscriptions` | 1 : 0..N | Una por navegador donde se activaron las notificaciones. |

## Vista por consulta frecuente

| Pregunta del producto | Tablas involucradas |
|-----------------------|---------------------|
| "¿Qué tengo para repasar?" | `review_states` (índice parcial `user_id, next_review_at`) → `vocabulary_items` |
| "Armá mi sesión" | `review_states` → `exercises` (no retirados) → inserta `practice_sessions` + `practice_session_items` |
| "Respondí esta pregunta" | `practice_session_items` → `exercises.solution` → inserta `review_attempts`, actualiza `review_states` y `practice_sessions` |
| "Mostrame mi biblioteca" | `vocabulary_items` + `review_states` (estado y próxima revisión) |
| "Detalle de una palabra" | `vocabulary_items` + `vocabulary_examples` + `review_states` + últimos `review_attempts` |
| "Este ejercicio está mal" | `practice_session_items` (de una sesión propia) → inserta `exercise_reports`, actualiza `exercises.retired_at` |
| "Descargar mis datos" | `users`, `user_preferences`, `oauth_accounts`, `vocabulary_items` + `vocabulary_examples` + `review_states`, `review_attempts`, `practice_sessions`, `exercise_reports`, `auth_sessions` (sin `token_hash`) |
| "Mi progreso" | `review_states` (conteo por estado) + `review_attempts` (días activos por fecha local) |
