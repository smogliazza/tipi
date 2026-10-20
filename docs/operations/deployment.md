# Despliegue en producción

> Estado: **implementado en la Fase 7** ([ADR-0018](../architecture/decisions/ADR-0018-despliegue-un-servidor.md)). Verificado de punta a punta con `SITE_ADDRESS=localhost` (certificado local de Caddy) en el entorno del agente: imágenes, migraciones, HTTPS, cabeceras, smoke test, backup y restauración. **Todavía no se desplegó en un servidor público.**

## Arquitectura

```
Internet ──443──▶ web (Caddy: HTTPS, frontend estático, cabeceras)
                     │ /api/*
                     ▼
                  backend (NestJS) ──▶ postgres (red interna, sin salida)
                     │
                     ▼
                  language-ai (FastAPI, sin base) ──▶ proveedor de IA
```

Solo `web` publica puertos (80 y 443). `migrate` corre `prisma migrate deploy` y siembra los idiomas en cada `up`, y el backend arranca cuando terminó bien.

## Requisitos

- Un servidor Linux con Docker Engine y el plugin Compose. **Mínimo 2 GB de RAM; recomendado 4 GB.** Estimación (no medida): los servicios en marcha usan alrededor de 1–1,5 GB, y construir las imágenes en el servidor necesita más.
- Un dominio con un registro `A` (y `AAAA` si hay IPv6) apuntando al servidor.
- Puertos 80 y 443 abiertos (80 lo usa Let's Encrypt y redirige a HTTPS). Firewall con solo 22, 80 y 443; SSH solo con clave, sin contraseña ni root.
- Credenciales: un OAuth client de Google (tipo "Aplicación web") y una clave del proveedor de IA elegido (ver [ai-providers.md](../architecture/ai-providers.md)).

## Primer despliegue

```bash
git clone https://github.com/smogliazza/tipi.git && cd tipi
cp .env.prod.example .env.prod && chmod 600 .env.prod
# Completar .env.prod: dominio, email, contraseña de PostgreSQL, secretos (openssl rand -hex 32),
# Google OAuth, proveedor de IA y, si se quieren notificaciones, las claves de `pnpm push:keys`.
make prod-up            # docker compose -f compose.prod.yaml --env-file .env.prod up -d --build
make prod-logs          # seguir los logs; Caddy pide el certificado en el primer acceso
make smoke URL=https://tipi.example.com
```

En Google Cloud Console, el OAuth client necesita:

- **Origen autorizado:** `https://<dominio>`.
- **URI de redirección:** `https://<dominio>/api/v1/auth/google/callback`. Tiene que coincidir con `GOOGLE_REDIRECT_URI`.

Las claves de notificaciones se generan en una máquina con el repositorio instalado (`cd backend && pnpm push:keys`) y se copian a `.env.prod`. **Si se cambian, todas las suscripciones dejan de servir** (las existentes quedan cifradas con la clave anterior y el navegador está atado a la clave VAPID anterior).

## Actualizar

```bash
git pull
make prod-backup        # siempre antes de actualizar
make prod-up            # reconstruye, migra y reinicia
make smoke URL=https://tipi.example.com
```

Las migraciones son *roll forward* ([migrations.md](../database/migrations.md)). Si una versión falla después de migrar: volver al commit anterior y `make prod-up`. Si la migración destruyó datos, restaurar el backup ([backup-restore.md](backup-restore.md)).

## Verificación después de desplegar

`make smoke URL=…` (Playwright, `frontend/tests/smoke`) comprueba:

- HTTPS y las cabeceras (HSTS, CSP, `nosniff`);
- `/api/v1/health/ready` (base y servicio lingüístico);
- que `/api/docs` no esté expuesto;
- la página sin errores de CSP y sin violaciones de axe;
- el manifest y el service worker;
- si la demo está habilitada, entrar y salir con la cookie `httpOnly` y `Secure`.

Se probó contra el stack local, donde pasó (con `SMOKE_IGNORE_HTTPS_ERRORS=1` por el certificado local).

**Notificaciones (prueba manual, una vez):** el envío real a los servicios de push no se pudo probar en el entorno del agente. Con las claves configuradas:

1. Entrar desde Chrome o Firefox de escritorio y, en Configuración → Notificaciones, tocar "Activar notificaciones" → "Enviar una de prueba". Tiene que llegar "Así se van a ver tus recordatorios."
2. En iPhone, instalar la PWA (Compartir → Agregar a inicio), abrirla desde el ícono y repetir.

## Operación

| Tarea | Cómo |
|-------|------|
| Logs | `make prod-logs` (JSON; sin cuerpos, cookies ni tokens) |
| Estado | `docker compose -f compose.prod.yaml --env-file .env.prod ps` y `https://<dominio>/api/v1/health/ready` |
| Backups | `make prod-backup` diario por cron + copia fuera del servidor ([backup-restore.md](backup-restore.md)) |
| Actualizaciones del sistema | `unattended-upgrades` (Debian/Ubuntu) y reconstruir las imágenes una vez por mes para tomar parches de las imágenes base |
| Secretos | Solo en `.env.prod` (permisos 600) o en un gestor de secretos; nunca en el repositorio |
| Demo en producción | Apagada (`DEMO_MODE=false`). Encenderla exige `DEMO_MODE_ALLOW_IN_PRODUCTION=true`, una decisión explícita (ADR-0009) |

## Límites conocidos

- Una sola instancia: el rate limiting y la tarea del resumen diario viven en memoria del backend (ADR-0012).
- La imagen `prod` del backend pesa ~430 MB (era ~850 MB): `backend/scripts/prune-prod-deps.mjs` saca de `node_modules` lo que el servidor no carga (la CLI de Prisma, que `@prisma/client` declara como *peer* opcional, y todo lo que trae; los compiladores de otros motores y los source maps), y la imagen final no tiene npm ni corepack. Si una dependencia nueva necesitara en tiempo de ejecución algo que la poda saca, el backend fallaría al arrancar o el smoke test lo mostraría: por eso `make smoke` va después de cada despliegue.
- El certificado lo emite Let's Encrypt al primer acceso: el DNS tiene que apuntar al servidor antes de `make prod-up`.
