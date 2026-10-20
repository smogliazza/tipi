# ADR-0018 — Despliegue inicial en un solo servidor con Docker Compose y Caddy

- Estado: Aceptado
- Fecha: 2026-10-20

## Contexto

[overview.md](../overview.md) proponía "un único host o PaaS con un proxy inverso HTTPS que sirve el frontend estático y enruta `/api` al backend", con el servicio lingüístico en red privada y PostgreSQL con copias de seguridad, a confirmar en la Fase 7. Restricciones: nada de microservicios, colas, Kubernetes ni serverless sin un ADR (AGENTS.md); misma web y API bajo un dominio para la cookie de primera parte (ADR-0005); el MVP corre en una sola instancia (contadores de rate limiting y tareas programadas en memoria, ADR-0012).

## Opciones consideradas

1. **Un VPS con Docker Compose y Caddy.** Unos 6–12 USD/mes por la máquina; control total; las mismas imágenes que se prueban acá. Hay que operar el servidor (actualizaciones, backups).
2. **Un PaaS** (Render, Railway, Fly.io). Menos operación, pero cobra cada servicio por separado (web, backend, servicio lingüístico, base gestionada), lo que suele multiplicar el costo, y obliga a adaptarse a cada plataforma.
3. **Kubernetes o serverless.** Fuera de alcance por AGENTS.md y no lo justifica la escala.

## Decisión

Opción 1 para el lanzamiento:

- `compose.prod.yaml` con cinco servicios:
  - **web:** Caddy con el build del frontend, HTTPS automático de Let's Encrypt y `/api` hacia el backend. Es el único que expone puertos.
  - **migrate:** `prisma migrate deploy` e idiomas; corre una vez y termina.
  - **backend.**
  - **language-ai:** sin base de datos ni puertos.
  - **postgres:** en una red `internal` sin salida a Internet.
- Imágenes `prod`:
  - backend sobre `node:22-bookworm-slim`, sin herramientas de desarrollo, usuario `node`;
  - language-ai sin dependencias de desarrollo, usuario sin privilegios;
  - frontend estático en `caddy:2.10-alpine`.
- **Cabeceras de la página en Caddy:** CSP sin `unsafe-inline` para scripts, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` y `COOP`. La API mantiene las de helmet. Caché: `/assets/*` por un año (inmutables) y el resto `no-cache`, para que `sw.js` e `index.html` se revaliden siempre.
- Logs de Caddy en JSON sin query strings, cookies ni `Authorization`.
- **Backups:** `pg_dump` diario en formato custom con retención local y **copia fuera del servidor** obligatoria; restauración probada con `scripts/restore.sh --check` ([backup-restore.md](../../operations/backup-restore.md)).
- **Smoke test** después de cada despliegue: `make smoke URL=https://…`.

## Consecuencias

- Un solo servidor es un punto único de falla. Se acepta para el MVP: los backups permiten reconstruir en otra máquina en menos de una hora (procedimiento documentado).
- Escalar a varias instancias del backend exige mover el rate limiting a un almacenamiento compartido y ejecutar las tareas programadas en una sola (ADR nuevo cuando haga falta).
- PostgreSQL gestionado queda como alternativa: basta cambiar `DATABASE_URL` y quitar el servicio `postgres`.
