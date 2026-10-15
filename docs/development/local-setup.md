# Entorno local

> Estado: **plan (Fase 0)**. Los comandos de esta página se vuelven ejecutables y se verifican en la Fase 1; hasta entonces el repositorio solo contiene documentación.

## Requisitos

| Opción | Necesitás |
|--------|-----------|
| A — Docker (recomendada) | Docker Desktop o Docker Engine con Compose v2, `make` (en Windows: WSL2) |
| B — Sin Docker | Node.js 22 + Corepack (pnpm), Python 3.12+ y `uv`, PostgreSQL 16 |

## Opción A — Docker Compose

```bash
git clone https://github.com/smogliazza/tipi.git
cd tipi
cp .env.example .env          # completar si querés Google o un proveedor de IA; sin eso funciona en modo demo
make up                       # docker compose up -d --build
make db-migrate db-seed       # migraciones y datos iniciales (desde el contenedor backend)
```

Servicios:

| Servicio | URL |
|----------|-----|
| Frontend (Vite) | http://localhost:5173 |
| API (vía proxy de Vite) | http://localhost:5173/api/v1/health |
| API directa | http://localhost:3000/api/v1/health |
| OpenAPI | http://localhost:3000/api/docs |
| Servicio lingüístico | solo red interna (en desarrollo, publicado en http://localhost:8000/health para diagnóstico) |
| PostgreSQL | localhost:5432 |

## Opción B — Sin Docker

```bash
# 1. Base de datos (PostgreSQL 16 instalado localmente)
createuser tipi --pwprompt         # contraseña de ejemplo: tipi_local_only
createdb tipi -O tipi
createdb tipi_test -O tipi

# 2. Dependencias
make install                       # o: (cd backend && pnpm install) (cd frontend && pnpm install) (cd services/language-ai && uv sync)

# 3. Variables
cp .env.example .env               # ajustar DATABASE_URL a localhost y LANGUAGE_SERVICE_URL=http://localhost:8000

# 4. Base
make db-migrate db-seed

# 5. Levantar (tres terminales, o `make dev`)
cd services/language-ai && uv run uvicorn app.main:app --reload --port 8000
cd backend && pnpm start:dev
cd frontend && pnpm dev
```

## Configurar Google OAuth (opcional)

1. En Google Cloud Console → *APIs & Services* → *Credentials*, crear un **OAuth client ID** de tipo *Web application*.
2. *Authorized JavaScript origins*: `http://localhost:5173`.
3. *Authorized redirect URIs*: `http://localhost:5173/api/v1/auth/google/callback`.
4. Copiar *Client ID* y *Client secret* a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env`.
5. Reiniciar el backend. `GET /api/v1/auth/providers` debe informar `google: true`.

Sin estas variables, la aplicación funciona con la cuenta demo (si `DEMO_MODE=true`) y la landing explica que el login con Google no está configurado.

## Configurar un proveedor de IA (opcional)

Ver [ai-providers.md](../architecture/ai-providers.md). Sin proveedor, el servicio lingüístico funciona en **modo demo** con un diccionario limitado y lo indica en cada respuesta.
