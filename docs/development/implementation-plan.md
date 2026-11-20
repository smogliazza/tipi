# Plan de implementación

> Estado: aprobado (Fase 0). Basado en el plan incremental del fundador. Al cerrar cada fase se actualiza la columna **Estado** y se agrega un resumen en [phase-reports.md](phase-reports.md).
> Regla: no se avanza a la siguiente fase con errores críticos sin resolver. Cada fase termina con tests/comprobaciones ejecutados de verdad y documentación actualizada.

| Fase | Objetivo | Estado |
|------|----------|--------|
| 0 | Inspección, documentación, decisiones, estructura | ✅ Completa |
| 1 | Infraestructura y base de datos | ✅ Completa (2026-10-15) |
| 2 | Backend de producto y autenticación | ✅ Completa (2026-10-16) |
| 3 | Frontend funcional | ✅ Completa (2026-10-16) |
| 4 | Traducción y generación lingüística | ✅ Completa (2026-10-17) — calidad con proveedor real pendiente de `make eval-language` |
| 5 | Vocabulario, práctica y repetición espaciada | ✅ Completa (2026-10-17) |
| 6 | Integración y calidad | ✅ Completa (2026-10-20) |
| 7 | PWA y preparación para despliegue | ✅ Completa (2026-10-20) — falta el despliegue real (servidor, dominio y credenciales) |

## Fase 0 — Inspección y planificación

**Entregables:** documentación de producto, arquitectura, base de datos, dominio, API, contrato interno, seguridad, variables de entorno; ADRs 0001–0010; `README.md`, `AGENTS.md`, `CONTRIBUTING.md` de raíz y de cada componente; `.editorconfig`, `.gitignore`.

**Criterios de aceptación:** cualquier persona o agente puede entender alcance, límites, modelo de datos y orden de trabajo sin esta conversación. Sin código de producto.

## Fase 1 — Infraestructura y base de datos

**Entregables**
- `compose.yaml` con `postgres` (16, volumen persistente, healthcheck), `backend`, `frontend`, `language-ai`; Dockerfiles en `docker/`.
- Esqueletos ejecutables: NestJS con `/api/v1/health` y `/health/ready`; FastAPI con `/health` y autenticación por token interno; React con una página que consulta `/api/v1/health`.
- Validación de variables de entorno al arrancar (backend y Python).
- `backend/prisma/schema.prisma` completo según `docs/database/`, migración inicial con restricciones manuales, `seed.ts` idempotente (referencia + plantilla demo).
- `.env.example`, `Makefile` con `install`, `dev`, `test`, `lint`, `typecheck`, `db-*`.
- `docs/development/local-setup.md` y `troubleshooting.md` verificados.

**Criterios de aceptación**
- `make db-reset` funciona dos veces seguidas desde una base vacía; `make db-seed` repetido no duplica.
- Test de integración que verifica cada restricción manual (CHECK, índices parciales, FKs compuestas).
- Healthchecks responden en los tres servicios.
- Si Docker no está disponible en el entorno de desarrollo del agente, se verifica con PostgreSQL local y se deja constancia.

## Fase 2 — Backend de producto y autenticación

**Entregables**
- Módulos `auth` (Google OAuth web, sesiones, CSRF, logout, demo, preparación móvil), `users` (`/me`, eliminar cuenta), `preferences`, `languages`.
- Filtro global de errores con formato común, `ValidationPipe`, `helmet`, rate limiting, logger estructurado con `requestId`.
- OpenAPI en `/api/docs` y exportado a `docs/architecture/openapi.json`.
- Tests unitarios (servicios) e integración (Supertest + base real): flujo OAuth con Google simulado, CSRF, revocación, acceso cruzado, eliminación de cuenta.

**Criterios de aceptación:** `pnpm test` y `pnpm test:e2e` pasan; ningún secreto en el frontend; acceso cruzado probado.

## Fase 3 — Frontend funcional

**Entregables:** landing, login, onboarding, dashboard con traductor (conectado a la API; en esta fase la traducción real depende de la Fase 4, así que se muestra el modo demo **identificado** si el backend lo informa), preferencias, biblioteca (lista/detalle/editar/borrar contra la API real), estados completos, navegación accesible, diseño mobile-first con tokens.

**Criterios de aceptación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` pasan; sin datos ficticios silenciosos; revisión de teclado y lector de pantalla en las pantallas principales.

> Nota: la biblioteca necesita `POST/GET/PATCH/DELETE /vocabulary`, que se implementa al inicio de esta fase en el backend (adelantando parte de la Fase 5) para poder conectar la interfaz a la API real.

## Fase 4 — Traducción y generación lingüística

**Entregables**
- Evaluación documentada de proveedores con fuentes y ADR de proveedor inicial.
- Servicio Python: adaptadores (`demo`, `openai_compatible`, opcional dedicado), pipelines de traducción, escenarios y ejercicios, validación Pydantic, regeneración acotada, prompts versionados, JSON Schema exportado, fixtures.
- NestJS: cliente interno con Ajv, caché de traducciones, `provider_usage_logs`, `POST /translations`.

**Criterios de aceptación:** tests de contrato sin tokens en ambos lados; timeouts, salida inválida y proveedor caído cubiertos; modo demo identificado.

## Fase 5 — Vocabulario, práctica y repetición espaciada

**Entregables:** planificador `ladder-v1` (función pura + tests de tabla), estados de repaso, sesiones, armado con ejercicios generados y de respaldo, evaluación, intentos idempotentes, ajuste de calificación, `/reviews/*`, `/practice-sessions/*`, `/progress`; pantallas de práctica, resumen y progreso.

**Criterios de aceptación:** recorrido traducir → guardar → practicar → próxima revisión correcta; sesión nunca supera el límite; reintentos no duplican.

## Fase 6 — Integración y calidad

**Entregables:** test E2E (Playwright) del recorrido completo con proveedores demo y Google simulado; revisión de accesibilidad, seguridad (tabla de amenazas), aislamiento y fallos de proveedor; exportación de datos; botón de reporte de ejercicios; documentación actualizada.

## Fase 7 — PWA y despliegue

**Entregables:** evaluación PWA (manifest, service worker, offline de solo lectura), Web Push si es viable (con `push_subscriptions`), `docs/operations/deployment.md` y `backup-restore.md`, revisión de costes y dependencias, verificación de que la API sirve a clientes móviles.

## Próximas mejoras (backlog)

Ideas aprobadas o en discusión, todavía sin implementar. Cada una se planifica y documenta al tomarla.

> Lo pendiente está organizado en sprints con id, categoría y prioridad en [sprints.md](sprints.md): el punto 2 es IA-01 + IA-02 y el punto 3 es PRD-01.

1. ✅ **Hecho (PR #17). Ofrecer las notificaciones al empezar** (pedido después del primer despliegue, 2026-10-21). Hoy quedan en Más → Configuración y casi nadie las encuentra.
   - Paso 3 de la bienvenida: "¿Te avisamos cuando tengas palabras para repasar?", con la hora ya elegida (editable), **Sí, avisame** (activa, pide el permiso y guarda la hora en el mismo toque) y **Ahora no**.
   - El permiso del navegador solo se pide desde un toque del usuario, nunca al cargar.
   - iPhone sin la app instalada: en vez del botón, cómo instalarla (Compartir → Agregar a inicio); sin botones que no funcionan.
   - Quien ya pasó la bienvenida: una sola invitación discreta, por ejemplo al terminar la primera práctica.
   - Sin cambios de backend ni de base: activar ya guarda la suscripción y la hora.
2. **Contenido compartido entre usuarios para bajar el gasto de IA** (acordado, falta ADR). Hoy la caché de traducciones ya es compartida pero vence a 30 días y depende del proveedor; los ejercicios son por usuario y hay 1 por tipo.
   - Traducciones: vencimiento de 180 días que se renueva con cada uso; el proveedor deja de ser parte de la clave.
   - Banco de ejercicios compartido (sin usuario) por idioma + término + significado: cada persona nunca repite una variante; se genera una nueva solo cuando ya vio todas; tope de 8 por tipo (cubre el recorrido de la escalera, ~4–6 por tipo, con margen). 2–3 variantes por llamada al modelo.
   - Los reportes retiran la variante para todos. Las palabras agregadas a mano no entran al banco (pueden tener datos personales).
   - PostgreSQL (JSONB), sin otra base de datos.
3. **Más de un significado por palabra** (importante, a diseñar con cuidado). Poder practicar, por ejemplo, *bark* = «ladrar» y *bark* = «corteza», cada uno con su calendario.
   - Hoy hay una sola entrada por palabra (`vocabulary_items_user_term_key`): requiere migración y revisar la exportación, la biblioteca y el detalle.
   - UI: cómo se muestran dos entradas de la misma palabra sin confundir (biblioteca, contador, "Ya está en tu biblioteca").
   - Ejercicios: el otro significado de la misma palabra no puede ser distractor ni respuesta ambigua; las preguntas tienen que dejar claro qué sentido se practica.
   - Antecedente: elegir un significado al guardar (rama `elegir-significado`) ya resuelve el caso de uno solo.
