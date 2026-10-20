# Variables de entorno

> Estado: implementado en la Fase 1. El archivo [`.env.example`](../../.env.example) de la raíz contiene exactamente estas variables con valores de ejemplo y **sin secretos reales**. Cada servicio valida sus variables al arrancar y se niega a iniciar con un mensaje claro si falta una obligatoria o tiene un formato inválido. El mensaje nombra la variable, **nunca su valor**.

Reglas comunes (verificadas con tests):

- Una variable vacía (`GOOGLE_CLIENT_ID=`) equivale a no definida.
- Validación: backend en `backend/src/config/env.schema.ts` (Zod); servicio lingüístico en `services/language-ai/app/config.py` (pydantic-settings).
- En desarrollo sin Docker, backend y servicio lingüístico leen el `.env` de la raíz del monorepo; el frontend también (Vite con `envDir: '..'`). Las variables ya definidas en el entorno tienen prioridad.
- En Docker Compose cada contenedor recibe **solo su lista explícita** de variables (`compose.yaml` no usa `env_file`). Compose reemplaza las URLs internas: `DATABASE_URL` → `postgres:5432`, `LANGUAGE_SERVICE_URL` → `http://language-ai:8000`, `VITE_DEV_API_PROXY_TARGET` → `http://backend:3000`.

Validaciones adicionales del backend: `SESSION_COOKIE_SECRET` e `INTERNAL_SERVICE_TOKEN` con 32+ caracteres; `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` juntas o ninguna (y entonces `GOOGLE_REDIRECT_URI` es obligatoria); `DEMO_MODE=true` con `NODE_ENV=production` exige `DEMO_MODE_ALLOW_IN_PRODUCTION=true`; `SESSION_ABSOLUTE_TTL_DAYS ≥ SESSION_TTL_DAYS`; `SRS_LADDER` con 2–20 escalones estrictamente crecientes; booleanos solo `true`/`false`. El servicio lingüístico exige `INTERNAL_SERVICE_TOKEN` con 32+ caracteres y que exista el archivo de cada `PROMPT_VERSION_*` (`app/prompts/<tarea>/<versión>.md`).

Leyenda: **Oblig.** = obligatoria siempre; **Prod.** = obligatoria en producción; **Opc.** = opcional.

## Compartidas / Docker Compose

| Variable | Ejemplo | Requisito | Descripción |
|----------|---------|-----------|-------------|
| `COMPOSE_PROJECT_NAME` | `tipi` | Opc. | Prefijo de contenedores y volúmenes. |
| `POSTGRES_USER` | `tipi` | Oblig. (compose) | Usuario de PostgreSQL local. |
| `POSTGRES_PASSWORD` | `tipi_local_only` | Oblig. (compose) | Solo para desarrollo local. |
| `POSTGRES_DB` | `tipi` | Oblig. (compose) | Base de desarrollo. |

## Backend (NestJS)

| Variable | Ejemplo | Requisito | Descripción |
|----------|---------|-----------|-------------|
| `NODE_ENV` | `development` | Oblig. | `development`, `test` o `production`. |
| `PORT` | `3000` | Opc. | Puerto HTTP. |
| `APP_URL` | `http://localhost:5173` | Oblig. | URL pública del sitio (frontend y `/api` bajo el mismo origen). |
| `FRONTEND_URL` | `http://localhost:5173` | Oblig. | A dónde redirigir tras el login. Normalmente igual a `APP_URL`. |
| `DATABASE_URL` | `postgresql://tipi:tipi_local_only@localhost:5432/tipi` | Oblig. | Conexión a PostgreSQL. |
| `DATABASE_URL_TEST` | `postgresql://tipi:tipi_local_only@localhost:5432/tipi_test` | Opc. (tests) | Base aislada para tests de integración. El nombre de la base debe terminar en `_test`. |
| `SESSION_COOKIE_SECRET` | (32+ caracteres aleatorios) | Oblig. | Firma de la cookie temporal del flujo OAuth (`tipi_oauth`). Cambiarlo invalida los logins en curso, no las sesiones. |
| `SESSION_TTL_DAYS` | `30` | Opc. | Expiración deslizante. |
| `SESSION_ABSOLUTE_TTL_DAYS` | `90` | Opc. | Expiración absoluta. |
| `GOOGLE_CLIENT_ID` | `xxxx.apps.googleusercontent.com` | Opc.* | OAuth web. *Sin esto, el login con Google se informa como no disponible. |
| `GOOGLE_CLIENT_SECRET` | (secreto) | Opc.* | OAuth web. |
| `GOOGLE_REDIRECT_URI` | `http://localhost:5173/api/v1/auth/google/callback` | Opc.* | Debe coincidir con lo registrado en Google Cloud. |
| `GOOGLE_MOBILE_CLIENT_IDS` | `id1,id2` | Opc. | Audiencias aceptadas para `id_token` móviles. |
| `GOOGLE_OAUTH_TEST_BASE_URL` | `http://127.0.0.1:4011` | **Solo E2E** | Apunta el flujo OAuth al Google simulado de `frontend/tests/e2e` ([ADR-0016](../architecture/decisions/ADR-0016-e2e-google-simulado.md)). El backend **no arranca** si está definida con `NODE_ENV=production`. No va en `.env` ni en `compose.yaml`: la define `playwright.config.ts`. |
| `DEMO_MODE` | `true` | Opc. | Habilita cuentas demo efímeras. Por defecto `false`. |
| `DEMO_MODE_ALLOW_IN_PRODUCTION` | `false` | Opc. | Debe ser `true` explícitamente para usar demo con `NODE_ENV=production`. |
| `LANGUAGE_SERVICE_URL` | `http://language-ai:8000` | Oblig. | URL interna del servicio lingüístico. |
| `INTERNAL_SERVICE_TOKEN` | (32+ caracteres aleatorios) | Oblig. | Token compartido con el servicio lingüístico. |
| `LANGUAGE_SERVICE_TIMEOUT_MS` | `15000` | Opc. | Timeout de traducción. |
| `LANGUAGE_SERVICE_BATCH_TIMEOUT_MS` | `8000` | Opc. | Timeout del lote de ejercicios. |
| `SRS_LADDER` | `5m,8h,24h,3d,7d,30d,180d` | Opc. | Escalera de intervalos ([estrategia](../domain/spaced-repetition.md)). |
| `PRACTICE_DEFAULT_SESSION_SIZE` | `10` | Opc. | Tamaño de sesión para usuarios nuevos. |
| `TRANSLATION_CACHE_TTL_DAYS` | `30` | Opc. | Vencimiento de la caché. |
| `RATE_LIMIT_TRANSLATIONS_PER_MINUTE` | `30` | Opc. | Ver [límites](../architecture/api-contracts.md#límites-de-uso-rate-limiting). |
| `RATE_LIMIT_TRANSLATIONS_PER_DAY` | `500` | Opc. | — |
| `RATE_LIMIT_LOGIN_PER_MINUTE` | `10` | Opc. | Rutas de login (`/auth/google/start`, `/auth/google/callback`, `/auth/demo`, `/auth/mobile/google`), por IP (Fase 2). |
| `RATE_LIMIT_DEFAULT_PER_MINUTE` | `300` | Opc. | Resto de la API, por usuario (o por IP sin sesión). Los healthchecks no se limitan (Fase 2). |
| `CORS_ALLOWED_ORIGINS` | (vacío) | Opc. | Solo si el frontend se sirve desde otro origen. |
| `LOG_LEVEL` | `info` | Opc. | `debug`, `info`, `warn`, `error`. |
| `OPENAPI_ENABLED` | `true` | Opc. | `/api/docs`. Por defecto `false` en producción. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | — | Opc.* | Web Push (Fase 7). `VAPID_SUBJECT` empieza con `mailto:` o `https://`. Generalas con `cd backend && pnpm push:keys`. |
| `PUSH_SUBSCRIPTION_ENCRYPTION_KEY` | — | Opc.* | 32 bytes en base64: cifra las claves de las suscripciones en reposo (AES-256-GCM). Las cuatro de Web Push van juntas o ninguna; sin ellas, las notificaciones quedan apagadas y la interfaz lo dice. **Cambiarla invalida las suscripciones existentes.** |

## Servicio lingüístico (Python)

| Variable | Ejemplo | Requisito | Descripción |
|----------|---------|-----------|-------------|
| `APP_ENV` | `development` | Oblig. | `development`, `test`, `production`. |
| `INTERNAL_SERVICE_TOKEN` | (igual que el backend) | Oblig. | Autentica las llamadas de NestJS. |
| `TRANSLATION_PROVIDER` | `demo` | Opc. | `demo` (por defecto) o `llm`. La traducción dedicada (DeepL) se descartó en [ADR-0014](../architecture/decisions/ADR-0014-proveedor-inicial.md). |
| `CONTENT_PROVIDER` | `demo` | Opc. | `demo` (por defecto), `llm`. |
| `LLM_BASE_URL` | `https://api.example.com/v1` | Si `llm` | Endpoint compatible con OpenAI (incluye Ollama y vLLM). |
| `LLM_API_KEY` | (secreto) | Si `llm` remoto | Vacío para Ollama local. |
| `LLM_MODEL` | `nombre-del-modelo` | Si `llm` | Modelo. |
| `LLM_TIMEOUT_S` | `12` | Opc. | Timeout por llamada al proveedor. |
| `LLM_STRUCTURED_OUTPUT` | `json_schema` | Opc. | `json_schema` (OpenAI, Ollama, vLLM), `json_object` (DeepSeek) o `prompt`. Ver [ADR-0015](../architecture/decisions/ADR-0015-portabilidad-proveedor.md). |
| `LLM_PROVIDER_LABEL` | `openai_compatible` | Opc. | Nombre del proveedor en métricas, caché y procedencia (`[a-z0-9_]`, no `demo`). |
| `LLM_REASONING_EFFORT` | (vacío) | Opc. | `none`, `minimal`, `low`, `medium` o `high`; se envía tal cual. Útil con modelos que "piensan" (Qwen3, GPT-5). |
| `LLM_PRICE_INPUT_PER_MTOK` | `0.20` | Opc. | USD por millón de tokens de entrada (para estimar coste). Sin configurar, `estimated_cost_usd` es `null`. |
| `LLM_PRICE_OUTPUT_PER_MTOK` | — | Opc. | USD por millón de tokens de salida. |
| `GENERATION_MAX_RETRIES` | `1` | Opc. | Regeneraciones si la salida no valida (máx. 2). |
| `PROMPT_VERSION_TRANSLATE` / `_SCENARIOS` / `_EXERCISES` | `v1` | Opc. | Versión activa de cada prompt. |
| `LOG_LEVEL` | `info` | Opc. | — |

Si `TRANSLATION_PROVIDER` o `CONTENT_PROVIDER` valen `llm` pero falta `LLM_BASE_URL` o `LLM_MODEL`, el servicio **no arranca** (no cae silenciosamente al modo demo). El modo demo solo se usa cuando se configura explícitamente o cuando no se configuró ningún proveedor.

Ejemplos de configuración `llm` (mismo cliente compatible con OpenAI):

```bash
# OpenAI (candidato de lanzamiento, ADR-0014). Precios de la página oficial, revisalos antes de usar.
TRANSLATION_PROVIDER=llm
CONTENT_PROVIDER=llm
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=sk-...
LLM_MODEL=gpt-5.4-nano
LLM_PROVIDER_LABEL=openai
LLM_PRICE_INPUT_PER_MTOK=0.20
LLM_PRICE_OUTPUT_PER_MTOK=1.25

# DeepSeek (solo admite json_object). Precio de tarifa valle; en horario pico es el doble.
LLM_BASE_URL=https://api.deepseek.com
LLM_API_KEY=sk-...
LLM_MODEL=deepseek-flash
LLM_STRUCTURED_OUTPUT=json_object
LLM_PROVIDER_LABEL=deepseek
LLM_PRICE_INPUT_PER_MTOK=0.15
LLM_PRICE_OUTPUT_PER_MTOK=0.60

# Ollama local (desarrollo, sin coste por token). Desde Docker, el host es host.docker.internal.
LLM_BASE_URL=http://localhost:11434/v1
LLM_API_KEY=
LLM_MODEL=qwen3:8b
LLM_PROVIDER_LABEL=self_hosted
LLM_REASONING_EFFORT=none
LLM_TIMEOUT_S=60
LLM_PRICE_INPUT_PER_MTOK=0
LLM_PRICE_OUTPUT_PER_MTOK=0
```

## Frontend (Vite)

Solo variables públicas (todo lo que empieza con `VITE_` termina en el navegador; **nunca** secretos).

| Variable | Ejemplo | Requisito | Descripción |
|----------|---------|-----------|-------------|
| `VITE_API_BASE_URL` | `/api/v1` | Opc. | Base de la API (relativa, mismo origen). |
| `VITE_DEV_API_PROXY_TARGET` | `http://localhost:3000` | Opc. (dev) | Destino del proxy de Vite (`http://backend:3000` en Docker). |

## Producción (`compose.prod.yaml`, Fase 7)

Además de las anteriores, `.env.prod` (plantilla: `.env.prod.example`; guía: [deployment.md](deployment.md)) define:

| Variable | Ejemplo | Obligatoria | Descripción |
|----------|---------|-------------|-------------|
| `SITE_ADDRESS` | `tipi.example.com` | Oblig. | Dominio público, sin `https://`. Caddy pide el certificado; `APP_URL` y `FRONTEND_URL` del backend se derivan de este valor. |
| `ACME_EMAIL` | `ops@example.com` | Oblig. | Contacto para Let's Encrypt. |
| `HTTP_PORT` / `HTTPS_PORT` | `80` / `443` | Opc. | Solo para probar localmente con otros puertos. |
| `BACKUP_DIR` / `BACKUP_RETENTION_DAYS` | `./backups` / `14` | Opc. | `scripts/backup.sh`. |

En producción `OPENAPI_ENABLED` queda en `false` y `DEMO_MODE` en `false` salvo decisión explícita.

