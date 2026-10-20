# Arquitectura general

> Estado: aprobado (Fase 0). Las decisiones que justifican este diseño están en [decisions/](decisions/).

## Resumen

TIPI es un **monorepo** con tres aplicaciones y una base de datos:

| Componente | Tecnología | Carpeta | Responsabilidad |
|------------|-----------|---------|-----------------|
| Frontend | React + TypeScript + Vite | `frontend/` | UI, navegación, formularios, accesibilidad, estado de interfaz. Consume solo la API pública. |
| Backend de producto | NestJS + TypeScript + Prisma | `backend/` | API pública `/api/v1`, OAuth, usuarios, permisos, vocabulario, repasos, sesiones, progreso, planificación y **toda la persistencia**. |
| Base de datos | PostgreSQL 16 | (gestionada desde `backend/prisma`) | Persistencia del producto. **Un único dueño del esquema: NestJS/Prisma.** |
| Servicio lingüístico | Python 3.12+ + FastAPI + Pydantic | `services/language-ai/` | Traducir, generar y revisar contenido lingüístico (sentidos, ejemplos, escenarios, ejercicios, evaluación de respuestas abiertas). **Sin estado, sin base de datos, sin usuarios.** |

No hay colas, microservicios adicionales, Kubernetes ni funciones serverless en el MVP.

## Diagrama de componentes

```mermaid
flowchart LR
    subgraph Cliente
        B[Navegador<br/>React SPA]
        M["App móvil futura<br/>Android, iOS"]
    end

    subgraph Servidor["Red privada del servidor"]
        P[Proxy inverso<br/>HTTPS]
        N[Backend NestJS<br/>/api/v1]
        DB[(PostgreSQL 16)]
        L[Servicio lingüístico<br/>FastAPI /internal/v1]
    end

    subgraph Externos["Proveedores externos"]
        G[Google OAuth]
        AI["Proveedor LLM<br/>API compatible con OpenAI (ADR-0014)"]
    end

    B -- "HTTPS, cookie de sesión" --> P
    M -.->|"HTTPS, Bearer token"| P
    P -- "/ (estáticos)" --> B
    P -- "/api/*" --> N
    N -- "Prisma" --> DB
    N -- "HTTP interno + token de servicio" --> L
    N -- "OAuth 2.0 / OIDC" --> G
    L -- "HTTPS + API key" --> AI
```

Reglas que el diagrama hace visibles:

- El navegador **solo** habla con el backend NestJS (y con Google durante el login).
- El servicio lingüístico **no se expone a Internet**: solo NestJS lo llama, por la red interna y con un token de servicio.
- Solo el servicio lingüístico tiene claves de proveedores de IA/traducción. NestJS tiene las credenciales de Google OAuth y de la base.
- Solo NestJS escribe en PostgreSQL.

## Límites entre componentes

### Frontend (`frontend/`)

- **Hace:** renderizar pantallas, validar formularios para dar feedback inmediato, mantener estado de interfaz, cachear respuestas con TanStack Query, mostrar fechas en la zona horaria del usuario.
- **No hace:** calcular fechas de repaso, decidir si una respuesta es correcta, guardar secretos, llamar al servicio lingüístico ni a proveedores externos.
- Los tipos de la API se **generan** desde el OpenAPI del backend (`openapi-typescript`), no se escriben a mano.

### Backend NestJS (`backend/`)

- **Hace:** autenticación y sesiones, autorización por usuario, validación de entradas (DTOs) y de salidas del servicio lingüístico (JSON Schema), reglas de negocio, planificador de repetición, evaluación final de respuestas, persistencia, caché de traducciones, registro de uso de proveedores, rate limiting, OpenAPI.
- **No hace:** generar texto con IA ni hablar directamente con proveedores de IA/traducción.
- Estructura por módulos de dominio (`auth`, `users`, `preferences`, `translations`, `vocabulary`, `reviews`, `practice`, `progress`, `notifications`) más `integrations/language-service` como único cliente HTTP hacia Python. La lógica vive en *services* de dominio; los controladores son finos.

### Servicio lingüístico (`services/language-ai/`)

- **Hace:** recibir peticiones internas con un payload mínimo, componer prompts versionados, llamar al proveedor configurado, validar la salida con Pydantic, regenerar un número acotado de veces si la validación falla, y devolver datos estructurados con metadatos de uso (proveedor, modelo, tokens, latencia).
- **No hace:** gestionar usuarios ni permisos, escribir en PostgreSQL, decidir fechas de repaso ni la puntuación final de negocio, devolver razonamiento interno del modelo.
- Es **sin estado**: se puede reiniciar o escalar sin perder nada.

### Base de datos

- Esquema declarado en `backend/prisma/schema.prisma` (fuente de verdad) y documentado en [docs/database](../database/README.md).
- Migraciones y seeders solo desde el backend.

## Flujos principales

### Traducir

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant F as Frontend
    participant N as NestJS
    participant DB as PostgreSQL
    participant L as language-ai
    participant P as Proveedor

    U->>F: Escribe "bark" (en → es)
    F->>N: POST /api/v1/translations
    N->>N: Autenticar, validar, rate limit
    N->>DB: Buscar en translation_cache
    alt Hay caché válida
        DB-->>N: Resultado guardado
    else Sin caché
        N->>L: POST /internal/v1/translations
        L->>P: Traducción + sentidos + ejemplos
        P-->>L: Respuesta del modelo
        L->>L: Validar con Pydantic (reintento acotado)
        L-->>N: TranslationResult + usage
        N->>N: Validar contra JSON Schema
        N->>DB: Guardar en caché + provider_usage_log
    end
    N-->>F: Traducción, sentidos, ejemplos, mode
    F-->>U: Muestra resultado y "Guardar para practicar"
```

### Responder un ejercicio

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant F as Frontend
    participant N as NestJS
    participant DB as PostgreSQL

    U->>F: Responde la pregunta 3/10
    F->>N: POST /api/v1/reviews/attempts (idempotencyKey)
    N->>DB: ¿Existe intento con esa clave? → devolverlo
    N->>DB: BEGIN y bloquear review_state (FOR UPDATE)
    N->>N: Evaluar respuesta (normalización + variantes aceptadas)
    N->>N: Planificador: step, next_review_at
    N->>DB: Insertar review_attempt, actualizar review_state y session_item, COMMIT
    N-->>F: isCorrect, expected, explanation, nextReviewAt
    F-->>U: Feedback amable + "Me costó / Bien / Fácil"
```

Las respuestas abiertas que no se pueden evaluar por comparación (por ejemplo, reformular una frase) usan `POST /internal/v1/evaluate-response` del servicio lingüístico; aun así, **la decisión final y la programación siguen en NestJS**.

## Topología de despliegue

- **Desarrollo:** Docker Compose con `postgres`, `backend`, `frontend` (Vite dev server con proxy de `/api` al backend) y `language-ai`. Ver [local-setup](../development/local-setup.md).
- **Producción (Fase 7, [ADR-0018](decisions/ADR-0018-despliegue-un-servidor.md)):** un servidor con `compose.prod.yaml`. Caddy sirve el frontend estático con HTTPS automático y cabeceras de seguridad, y enruta `/api` al backend. El servicio lingüístico no tiene puertos publicados y PostgreSQL vive en una red interna, con backups diarios fuera del servidor. Guía: [deployment.md](../operations/deployment.md).
- **PWA y notificaciones (Fase 7, [ADR-0017](decisions/ADR-0017-pwa-y-web-push.md)):** el service worker del frontend guarda lecturas para verlas sin conexión y muestra el resumen diario de Web Push que envía el backend.

Frontend y API se sirven bajo **el mismo dominio** para que la cookie de sesión sea de primera parte (ver [ADR-0005](decisions/ADR-0005-autenticacion-y-sesiones.md)).

## Contratos

| Contrato | Documento | Fuente de verdad |
|----------|-----------|------------------|
| API pública | [api-contracts.md](api-contracts.md) | Decoradores OpenAPI de NestJS → `docs/architecture/openapi.json` |
| Servicio lingüístico | [language-service-contract.md](language-service-contract.md) | Modelos Pydantic → JSON Schema exportado en `services/language-ai/contracts/` |
| Base de datos | [docs/database](../database/README.md) | `backend/prisma/schema.prisma` |

## Observabilidad mínima

- Cada petición recibe un `requestId` (cabecera `X-Request-Id`, generada si no viene) que se propaga a `language-ai` y aparece en logs y errores.
- Logs estructurados en JSON (pino en NestJS, logging estándar en Python) **sin textos completos de usuario**.
- `GET /api/v1/health` (vivo) y `GET /api/v1/health/ready` (base y servicio lingüístico) en NestJS; `GET /health` en `language-ai`.
