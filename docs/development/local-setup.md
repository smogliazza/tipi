# Entorno local

> Estado: **verificado en la Fase 1** (2026-10-15). Los comandos de esta página se ejecutaron de verdad; los resultados están en el [informe de la Fase 1](phase-reports.md#fase-1--infraestructura-y-base-de-datos-2026-10-15). Si algo falla, ver [troubleshooting.md](troubleshooting.md).

## Requisitos

| Opción | Necesitás |
|--------|-----------|
| A — Docker (recomendada) | Docker Engine o Docker Desktop con Compose v2, `make` (en Windows: WSL2) |
| B — Sin Docker | Node.js 22 + Corepack, Python 3.12+ y [`uv`](https://docs.astral.sh/uv/), PostgreSQL 16, `make` |

Para correr lint, tipos y tests (`make lint typecheck test`) hacen falta las herramientas de la opción B, aunque la aplicación corra en Docker. La base de los tests de integración puede ser la del contenedor `postgres`.

pnpm se instala solo: cada `package.json` fija `"packageManager": "pnpm@10.34.7"` y Corepack lo descarga la primera vez (`corepack enable` si todavía no lo habilitaste).

## Opción A — Docker Compose

```bash
git clone https://github.com/smogliazza/tipi.git
cd tipi
cp .env.example .env          # sin cambios funciona en modo demo
make up                       # docker compose up -d --build
make db-migrate DOCKER=1      # migraciones, desde el contenedor backend
make db-seed DOCKER=1         # idiomas + validación de datos demo
```

`make up` construye las imágenes de desarrollo (`docker/<componente>/Dockerfile`) y levanta cuatro servicios. Los healthchecks de Compose esperan a que cada uno responda antes de arrancar el siguiente (`postgres` → `language-ai` → `backend` → `frontend`). `docker compose ps` debe mostrar los cuatro como `healthy`.

| Servicio | URL | Qué responde |
|----------|-----|--------------|
| Frontend (Vite) | http://localhost:5173 | Página "Estado del sistema" |
| API vía proxy de Vite | http://localhost:5173/api/v1/health | `{"status":"ok"}` |
| API directa | http://localhost:3000/api/v1/health/ready | Base, servicio lingüístico y modo de proveedores |
| Servicio lingüístico | http://localhost:8000/health | Solo para diagnóstico; en producción no se publica |
| PostgreSQL | `localhost:5432` (solo desde la máquina local) | Bases `tipi` y `tipi_test` |

Detalles:

- El código fuente se monta en los contenedores (`src/`, `prisma/`, `app/`): los cambios se recargan solos.
- La base de tests `tipi_test` se crea la primera vez que se inicializa el volumen (`docker/postgres/initdb/`).
- Cada contenedor recibe **solo sus variables** (lista explícita en `compose.yaml`): `language-ai` no recibe `DATABASE_URL`, el backend no recibe claves de proveedores de IA y el frontend solo recibe variables `VITE_*`.
- Los comandos de base de datos sin `DOCKER=1` corren en tu máquina contra `localhost:5432`, que también es el `postgres` del contenedor. Ambas formas sirven.

Detener y limpiar:

```bash
make down                     # detiene los contenedores, conserva los datos
docker compose down -v        # además borra el volumen de PostgreSQL (tipi_pgdata)
```

## Opción B — Sin Docker

```bash
# 1. Base de datos (PostgreSQL 16 instalado localmente)
createuser tipi --pwprompt         # contraseña de ejemplo: tipi_local_only
createdb tipi -O tipi
createdb tipi_test -O tipi
# Alternativa: solo la base en Docker →  docker compose up -d postgres

# 2. Variables (los valores de ejemplo ya apuntan a localhost)
cp .env.example .env

# 3. Dependencias (pnpm install en backend y frontend, prisma generate, uv sync)
make install

# 4. Base
make db-migrate
make db-seed

# 5. Levantar los tres servicios (Ctrl+C detiene todo)
make dev
```

`make dev` equivale a abrir tres terminales:

```bash
cd services/language-ai && uv run uvicorn app.main:app --reload --port 8000
cd backend && pnpm start:dev
cd frontend && pnpm dev
```

Sin `make` (por ejemplo, en Windows sin WSL), cada objetivo del `Makefile` es una línea de comandos nativos del componente: abrí el `Makefile` y copiá la línea.

## Comandos habituales

| Objetivo | `make` | Comando del componente |
|----------|--------|------------------------|
| Lint y formato | `make lint` | `pnpm lint && pnpm format:check` · `uv run ruff check . && uv run ruff format --check .` |
| Tipos | `make typecheck` | `pnpm typecheck` · `uv run mypy app` |
| Todos los tests | `make test` | ver [testing.md](testing.md) |
| E2E en el navegador | `make test-e2e` | necesita PostgreSQL en `localhost:5432`; ver [testing.md](testing.md#cómo-correr-el-e2e) |
| Aplicar migraciones | `make db-migrate` | `cd backend && pnpm db:migrate` |
| Nueva migración | `make db-migrate-new name=<nombre>` | `pnpm prisma migrate dev --create-only --name <nombre>` |
| Estado de migraciones | `make db-status` | `pnpm db:status` |
| Sembrar (idempotente) | `make db-seed` | `pnpm db:seed` |
| Cuenta demo local | — | `cd backend && pnpm seed --demo-user` |
| Reiniciar la base local | `make db-reset` (`YES=1` para no preguntar) | `pnpm db:reset [--yes]` |
| Regenerar artefactos derivados | `make contracts` | ver el `Makefile` |

Agregá `DOCKER=1` a cualquier `make db-*` para ejecutarlo dentro del contenedor `backend`.

## Comprobar que todo funciona

```bash
curl http://localhost:5173/api/v1/health          # {"status":"ok"}
curl http://localhost:3000/api/v1/health/ready    # {"status":"ok","checks":{"database":"ok","languageService":"ok","languageProviderMode":"demo"}}
curl http://localhost:8000/health                 # {"status":"ok","mode":"demo",...}
curl -i http://localhost:8000/internal/v1/ping    # 401 sin X-Internal-Token
```

En el navegador, http://localhost:5173 muestra la landing; con `DEMO_MODE=true`, "Probar la demo" entra al panel con una cuenta de ejemplo. El diagnóstico de servicios está en http://localhost:5173/estado.

## Probar la autenticación (sin Google)

Con `DEMO_MODE=true` (valor de `.env.example`) se puede probar el ciclo completo de sesión con `curl`, a través del proxy de Vite como lo haría el navegador:

```bash
B=http://localhost:5173/api/v1
curl -s $B/auth/providers                                   # {"google":false,"demo":true,"mobileGoogle":false}
curl -s -c jar -b jar -X POST -H 'Content-Type: application/json' -d '{}' $B/auth/demo   # crea la cuenta demo
curl -s -b jar $B/me                                         # usuario demo
CSRF=$(awk '$6=="tipi_csrf"{print $7}' jar)
curl -s -b jar -X PATCH -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
  -d '{"timezone":"America/Montevideo"}' $B/me              # escritura con CSRF
curl -s -b jar -c jar -X POST -H "X-CSRF-Token: $CSRF" $B/auth/logout   # 204
```

La documentación interactiva está en http://localhost:3000/api/docs (con `OPENAPI_ENABLED=true`).

## Configurar Google OAuth (opcional)

1. En Google Cloud Console → *APIs & Services* → *Credentials*, crear un **OAuth client ID** de tipo *Web application*.
2. *Authorized JavaScript origins*: `http://localhost:5173`.
3. *Authorized redirect URIs*: `http://localhost:5173/api/v1/auth/google/callback`.
4. Copiar *Client ID* y *Client secret* a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env` (las dos o ninguna: el backend no arranca con una sola).
5. Reiniciar el backend. `GET /api/v1/auth/providers` debe informar `google: true` y http://localhost:5173/api/v1/auth/google/start inicia el login (al volver, redirige a `/app`; la pantalla llega en la Fase 3).
6. Para apps móviles (futuro): `GOOGLE_MOBILE_CLIENT_IDS` con los client IDs de Android/iOS separados por coma.

## Probar el traductor (Fase 4)

Sin configurar nada, el servicio lingüístico funciona en **modo demo** (diccionario de 22 palabras en–es) y el traductor del panel lo marca como "Modo demo". Con la sesión del ejemplo anterior:

```bash
curl -s -b jar -X POST -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
  -d '{"text":"bark","sourceLanguage":"en","targetLanguage":"es"}' $B/translations
```

Una palabra fuera del diccionario responde `422 demo_term_not_available` con sugerencias; nunca se inventa una traducción.

## Configurar un proveedor de IA (opcional)

Ver [ai-providers.md](../architecture/ai-providers.md) y los ejemplos de [environment-variables.md](../operations/environment-variables.md#servicio-lingüístico-python) (OpenAI u Ollama local). Si se configura `TRANSLATION_PROVIDER=llm` sin `LLM_BASE_URL` o `LLM_MODEL`, el servicio no arranca (no cae al modo demo en silencio). Antes de usar un modelo, conviene medirlo con `make eval-language` (cuesta tokens).

## Probar la PWA y las notificaciones (Fase 7)

- **Sin conexión:** el service worker solo guarda copias en el build de producción. Probalo con `cd frontend && pnpm build && pnpm preview` (o con `make test-e2e`, que incluye el proyecto `pwa`). En `pnpm dev` el service worker se registra con `?cache=off` y no intercepta nada.
- **Notificaciones:** generá las claves con `cd backend && pnpm push:keys`, copialas al `.env` y reiniciá el backend (`docker compose up -d backend`). En Configuración → Notificaciones, tocá "Activar notificaciones" y después "Enviar una de prueba". Hace falta un navegador con interfaz (Chrome, Edge o Firefox); en iPhone, la PWA instalada y servida por HTTPS.
- **Producción en tu máquina:** [deployment.md](../operations/deployment.md) explica cómo levantar `compose.prod.yaml` con `SITE_ADDRESS=localhost` y otros puertos.

