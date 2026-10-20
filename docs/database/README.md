# Base de datos — índice y guía de lectura

> **Estado:** implementado en la Fase 1 (2026-10-15): [`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma) y la migración inicial `backend/prisma/migrations/20261015202956_init/`. La Fase 6 agregó `exercise_reports` (`20261020002014_exercise_reports`) y la Fase 7, `push_subscriptions` y `user_preferences.last_reminder_on` (`20261020010323_push_subscriptions`).
> `schema.prisma` es la **fuente de verdad** del modelo y esta carpeta explica sus decisiones. Todo PR que modifique `schema.prisma` o una migración debe actualizar estos documentos en el mismo cambio ([ADR-0002](../architecture/decisions/ADR-0002-nestjs-prisma-dueno-del-esquema.md)).

- Motor: **PostgreSQL 16**.
- Dueño único del esquema: **backend NestJS con Prisma**. El servicio lingüístico Python no tiene acceso a la base.
- Fechas: siempre `timestamptz`, guardadas en UTC. La zona del usuario se aplica al mostrar.
- Identificadores: UUIDv7 generados por la aplicación (ordenables por tiempo), salvo `languages.code`.
- Nombres: tablas en `snake_case` plural; columnas en `snake_case`. En Prisma, modelos `PascalCase` y campos `camelCase` con `@@map`/`@map`.

## Cómo leer esta carpeta

| Documento | Para qué sirve | Lectura sugerida |
|-----------|----------------|------------------|
| [schema.md](schema.md) | Qué entidades hay, por qué existen, cómo se relacionan, quién es dueño de cada dato, reglas de borrado y formato de los campos JSONB. | Empezar acá. |
| [entity-relationship.md](entity-relationship.md) | Diagrama entidad-relación (Mermaid) y cardinalidades explicadas. | Para tener el mapa completo de un vistazo. |
| [data-dictionary.md](data-dictionary.md) | Cada tabla y columna: tipo, nulabilidad, valor por defecto, restricciones, significado y ejemplo. | Consulta puntual al programar. |
| [indexes-and-constraints.md](indexes-and-constraints.md) | Claves primarias y foráneas, únicas, `CHECK`, índices y su justificación (qué consulta acelera cada uno). | Al escribir consultas o migraciones. |
| [migrations.md](migrations.md) | Cómo crear, aplicar y revertir migraciones; reglas para cambios seguros. | Antes de tocar el esquema. |
| [seed-data.md](seed-data.md) | Datos de referencia y demo, idempotencia, cómo reiniciar el entorno local. | Al preparar el entorno o tests. |

## Mapa rápido de tablas

| Grupo | Tabla | Una línea |
|-------|-------|-----------|
| Referencia | `languages` | Idiomas disponibles en la aplicación. |
| Identidad | `users` | Personas usuarias (reales o demo efímeras). |
| Identidad | `oauth_accounts` | Vínculo de un usuario con su cuenta de Google (u otro proveedor futuro). |
| Identidad | `auth_sessions` | Sesiones web y tokens móviles revocables (solo el hash del token). |
| Identidad | `user_preferences` | Idiomas, nivel, tamaño de sesión, rachas y notificaciones (1:1 con usuario). |
| Traducción | `translation_cache` | Resultados de traducción reutilizables, sin vínculo con usuarios. |
| Vocabulario | `vocabulary_items` | Palabras guardadas por cada usuario (término + significado + sentidos). |
| Vocabulario | `vocabulary_examples` | Frases de ejemplo de cada palabra. |
| Contenido | `scenarios` | Situaciones comunicativas generadas para practicar una palabra. |
| Contenido | `exercises` | Ejercicios estructurados con su solución y explicación. |
| Contenido | `exercise_reports` | "Este ejercicio está mal": reportes de personas usuarias (Fase 6). |
| Repaso | `review_states` | Estado del planificador para cada palabra (1:1 con vocabulario). |
| Repaso | `review_attempts` | Historial de respuestas y su efecto en la programación. |
| Práctica | `practice_sessions` | Una sesión de práctica y su resumen. |
| Práctica | `practice_session_items` | Los ejercicios de una sesión, en orden. |
| Operación | `provider_usage_logs` | Metadatos de cada llamada a proveedores de IA/traducción (sin contenido). |
| Notificaciones | `push_subscriptions` | Suscripciones Web Push por navegador, con claves cifradas (Fase 7). |

15 tablas en la migración inicial; 16 desde la Fase 6; 17 desde la Fase 7.
