# Estrategia de pruebas

> Estado: aprobado (Fase 0); comandos implementados y ejecutados en la Fase 1.

## Principio

Una función no está terminada porque compile o se vea bien: está terminada cuando sus tests pasan **ejecutados de verdad** y su documentación está al día. Todo informe de fase lista los comandos ejecutados y su resultado real; lo que no se pudo ejecutar se declara.

## Niveles

| Nivel | Dónde | Herramientas | Qué cubre |
|-------|-------|--------------|-----------|
| Unitario backend | `backend/src/**/*.spec.ts` | Jest | Lógica pura: planificador, normalización de texto, evaluación de respuestas, mapeo término/significado, construcción de ejercicios de respaldo, validación de contratos. |
| Integración backend | `backend/test/**/*.e2e-spec.ts` | Jest + Supertest + PostgreSQL real | Endpoints completos con base real: auth (Google simulado), CSRF, aislamiento entre usuarios, vocabulario, sesiones, idempotencia, restricciones de la base. |
| Unitario Python | `services/language-ai/tests/unit` | pytest | Validadores, pipelines con proveedor simulado, normalización, construcción de prompts. |
| Contrato Python | `services/language-ai/tests/contract` | pytest + httpx | Endpoints internos con proveedor `demo` y simulado (válido, inválido, lento, error); JSON Schema actualizado. |
| Contrato backend | `backend/src/integrations/language-service/contracts.spec.ts` y `backend/test/translations/` | Jest + Ajv + servidor HTTP simulado | El cliente interno valida fixtures, rechaza salidas inválidas, maneja timeouts y caídas. |
| Unitario frontend | `frontend/src/**/*.test.tsx` | Vitest + Testing Library | Componentes y hooks: estados de carga/error/vacío, formularios, accesibilidad básica (roles, etiquetas). |
| E2E | `frontend/tests/e2e` | Playwright + axe | Recorrido completo contra la aplicación real (backend, servicio lingüístico en demo, PostgreSQL y Google simulado), accesibilidad y teclado (Fase 6). |
| Evaluación lingüística | `services/language-ai/tests/eval_cases` | `tests/eval/` (demo, sin tokens) y `make eval-language` (manual) | Calidad con proveedores reales (consume tokens; no corre en CI). |

## Reglas

- **Sin tokens en CI.** Ningún test automático llama a proveedores reales de IA ni a Google.
- **Base real para integración.** Los tests de integración usan PostgreSQL (no SQLite ni mocks de Prisma), con una base separada (`DATABASE_URL_TEST`, nombre terminado en `_test`). Antes de todas las suites, `test/support/global-setup.ts` aplica migraciones pendientes con `prisma migrate deploy` (no destructivo) y vacía las tablas con `TRUNCATE … CASCADE`; cada suite limpia lo suyo. Nunca se reinicia la base de test con `migrate reset`.
- **Tests de aislamiento obligatorios.** Cada endpoint de un recurso privado tiene un test donde el usuario B intenta leer/modificar/borrar un recurso del usuario A y recibe `404`.
- **Reloj inyectable.** El planificador y todo lo que depende del tiempo reciben el reloj por parámetro; nada de esperar en los tests.
- **Fixtures compartidas** de contratos en `services/language-ai/contracts/fixtures/`.

## Qué hay en la Fase 1

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Backend unitario | `src/config/env.schema.spec.ts` | Validación de variables, escalera `SRS_LADDER`, mensajes sin valores secretos |
| Backend unitario | `src/common/text/normalize-term.spec.ts` | Normalización de términos |
| Backend unitario | `prisma/seed/demo.spec.ts`, `scripts/db-reset.spec.ts` | Copia del diccionario demo idéntica a la fuente; plantilla; salvaguardas de `db-reset` |
| Backend integración | `test/db/constraints.e2e-spec.ts` | Cada `CHECK`, el índice único parcial, los índices parciales, las FKs compuestas y las reglas de borrado, contra PostgreSQL |
| Backend integración | `test/db/seed.e2e-spec.ts` | Idempotencia del seeder y cuenta demo local |
| Backend integración | `test/health.e2e-spec.ts` | `/health` y `/health/ready` con base real y servicio lingüístico simulado |
| Python | `tests/unit/`, `tests/contract/` | Configuración, `/health`, autenticación de `/internal/v1`, forma del diccionario demo |
| Frontend | `src/features/status/SystemStatus.test.tsx` | Página de estado: éxito, degradado, base caída, API sin respuesta |

## Qué se agregó en la Fase 2

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Backend unitario | `src/modules/auth/oauth-flow.spec.ts` | `returnTo`, PKCE (vector RFC 7636), estado OAuth, avatares https |
| Backend unitario | `src/modules/auth/session-policy.spec.ts` | Vencimientos deslizante y absoluto, tokens, comparación en tiempo constante |
| Backend unitario | `src/modules/auth/google/google-oauth.client.spec.ts` | URL de autorización real (sin red) |
| Backend unitario | `src/common/errors/validation.spec.ts` | `details` de validación |
| Backend integración | `test/auth/google-oauth.e2e-spec.ts` | Flujo OAuth web completo con Google simulado y todos sus errores |
| Backend integración | `test/auth/sessions.e2e-spec.ts` | CSRF, expiración, logout, sesiones por dispositivo (acceso cruzado), Bearer móvil, rotación, purga |
| Backend integración | `test/auth/demo-and-platform.e2e-spec.ts` | Cuentas demo, rate limiting, formato de errores, cabeceras de seguridad |
| Backend integración | `test/users/me-and-preferences.e2e-spec.ts` | `/me`, eliminación de cuenta en cascada, `/preferences` (acceso cruzado), `/languages` |
| Backend integración | `test/openapi.e2e-spec.ts` | `openapi.json` al día; `/api/docs` según `OPENAPI_ENABLED` |

Soportes: `test/support/test-app.ts` (app completa con reloj y Google simulados), `test/support/fake-google.ts` (verifica PKCE y devuelve el `nonce` de la URL de autorización), `test/factories/users.ts` (usuarios y sesiones web o móviles listas para Supertest).

## Qué se agregó en la Fase 3

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Backend integración | `test/vocabulary/vocabulary.e2e-spec.ts` | `/vocabulary`: alta con estado inicial, duplicados, validación, filtros (estado, próxima práctica en la zona del usuario), búsqueda con comodines literales, orden, edición, archivado, borrado en cascada, acceso cruzado |
| Backend unitario | `src/common/time/time-zone.spec.ts` | Fin del día local en varias zonas |
| Frontend | `src/lib/api/client.test.ts` | CSRF solo en escrituras, errores comunes, falla de red |
| Frontend | `src/features/**/*.test.tsx` | Landing (botones según proveedores, errores de login, demo), rutas privadas, onboarding, panel, biblioteca, detalle, configuración; cada pantalla con auditoría axe |
| Frontend | `src/components/OfflineBanner.test.tsx` | Estado sin conexión |

Además, en cada cierre de fase se recorre la aplicación en Chromium con Playwright (teclado, axe con contraste, tema claro y oscuro, 390 px). El script de la Fase 3 no se versionó; desde la Fase 6 el E2E formal está en `frontend/tests/e2e`.

## Qué se agregó en la Fase 4

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Python unitario | `tests/unit/test_llm_client.py` | Cliente compatible con OpenAI contra un transporte HTTP simulado: forma de la petición, `json_schema` estricto, errores 429/5xx/4xx, timeout, conexión rechazada, respuesta malformada, bloque `<think>` |
| Python unitario | `tests/unit/test_quality.py`, `tests/unit/test_demo_dictionary.py` | Reglas de calidad (formas del término, huecos, sentidos repetidos); el diccionario demo cumple el contrato y las reglas |
| Python contrato | `tests/contract/test_translations.py`, `test_content.py` | Endpoints con demo y con `FakeLLM` (válido, inválido, regeneración acotada, por ítem en lotes, proveedor lento, 429/5xx, plazo `X-Deadline-Ms`, inyección de instrucciones) |
| Python contrato | `tests/contract/test_contracts.py` | JSON Schema exportado al día; fixtures válidas sin pérdidas |
| Python evaluación | `tests/eval/test_eval_demo.py` | Casos de evaluación con el demo y detección de errores conocidos con un LLM simulado |
| Backend unitario | `src/integrations/language-service/contracts.spec.ts` | Copia de los JSON Schema idéntica; Ajv acepta las fixtures válidas y rechaza las inválidas |
| Backend integración | `test/translations/translations.e2e-spec.ts` | `POST /translations` contra un servidor HTTP simulado (`test/support/fake-language-service.ts`): caché y su clave, `saveHint`, registro de uso sin texto, salida fuera de contrato, errores tipados, reintento, timeout, servicio caído, límite por usuario, origen verificado al guardar |
| Frontend | `src/features/dashboard/Translator.test.tsx` | Traducir, Modo demo, guardar (dirección y origen), ya guardada, sugerencias del demo, validación y errores, axe |

## Qué se agregó en la Fase 5

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Backend unitario | `src/modules/reviews/scheduler/ladder.spec.ts` | Tests de tabla de `ladder-v1`: cada calificación en cada escalón, topes, estado por escalón, lapsos, escaleras distintas y los ejemplos del documento de dominio |
| Backend unitario | `src/modules/practice/domain/domain.spec.ts` | Evaluación (opción, huecos normalizados con tolerancia Damerau-Levenshtein, autoevaluación), ejercicios de respaldo con azar determinista, revalidación del contenido generado |
| Backend integración | `test/practice/practice.e2e-spec.ts` | Sesiones (límite de `sessionSize`, orden por atraso, sin soluciones, lote al servicio lingüístico, reutilización, respaldo cuando falla, práctica extra, archivadas, abandono), respuestas (planificador, lapsos, idempotencia también simultánea, claves reutilizadas, sesión terminada, acceso cruzado, tipeo tolerado, recuerdo), ajuste de calificación y el recorrido traducir → guardar → practicar → próxima revisión |
| Backend integración | `test/reviews/progress.e2e-spec.ts` | `/reviews/due`, `/reviews/summary` y `/progress`: días locales con zona horaria, racha actual y máxima, rachas desactivadas, hitos, aislamiento |
| Frontend | `src/features/practice/PracticePage.test.tsx` | Recorrido de práctica con reintento sin duplicar, ajuste "Fácil", recuerdo, retomar, terminar antes, sin pendientes; progreso con y sin rachas; axe |

Soportes nuevos: `test/factories/vocabulary.ts` (palabra con estado de repaso) y `FakeLanguageService.respondWith()` (respuesta calculada a partir de la petición).

## Qué se agregó en la Fase 6

| Suite | Archivo | Cubre |
|-------|---------|-------|
| E2E | `frontend/tests/e2e/journey.spec.ts` | (1) Google simulado: login con PKCE, bienvenida, traducir (Modo demo), guardar, agregar a mano, biblioteca con el primer repaso a 5 minutos, práctica extra con respaldo "Ejercicio simple", reporte, resumen, exportación JSON y CSV, salir (la API responde 401). (2) Cuenta demo: palabra fuera del diccionario (aviso honesto), las 4 vencidas respondidas bien → "dentro de 8 horas", sin pendientes, progreso. (3) Solo con teclado. axe en cada pantalla; (2) se repite en un Pixel 7 con tema oscuro |
| E2E (soporte) | `frontend/tests/e2e/support/fake-google.mjs`, `helpers.ts` | Google simulado ([ADR-0016](../architecture/decisions/ADR-0016-e2e-google-simulado.md)); responder bien según el tipo de ejercicio; auditoría axe |
| Backend integración | `test/practice/practice.e2e-spec.ts` | `POST /exercise-reports`: retiro, idempotencia, sin efecto en el repaso, el siguiente armado usa otro ejercicio, validación, acceso cruzado. Acceso cruzado de `finish` y `summary` |
| Backend integración | `test/users/export.e2e-spec.ts` | `GET /me/export`: JSON completo sin datos internos, CSV con BOM y fórmulas neutralizadas, formato inválido, sin sesión, aislamiento, límite de 10 por hora |
| Backend integración | `test/db/constraints.e2e-spec.ts` | `exercise_reports_comment_not_blank`, único por persona y ejercicio, cascada al borrar la cuenta; 16 tablas |
| Backend unitario | `src/modules/users/export/csv.spec.ts`, `scripts/prepare-e2e-db.spec.ts`, `env.schema.spec.ts`, `google-oauth.client.spec.ts` | CSV (comillas, saltos, fórmulas); base del E2E solo `*_e2e`; Google simulado prohibido en producción y URL de autorización |
| Frontend | `PracticePage.test.tsx`, `SettingsPage.test.tsx` | Reporte (motivo obligatorio, foco, comentario, ya reportado); enlaces de exportación |

### Cómo correr el E2E

Necesita PostgreSQL en `localhost:5432` con el usuario y la contraseña del `.env` (por ejemplo `docker compose up -d postgres`), `uv` y las dependencias (`make install`). La primera vez, instalá Chromium para Playwright: `cd frontend && pnpm exec playwright install chromium`. Después:

```bash
make test-e2e
```

Playwright levanta Google simulado (4011), el servicio lingüístico en demo (8011), el backend compilado (3011), Vite (5181) y, para la PWA, el build de producción con `vite preview` (5182). No choca con `make up` ni `make dev`. La base `tipi_e2e` se crea si falta y se vacía en cada corrida. Ante un fallo, quedan capturas y trazas en `frontend/test-results/` (`pnpm exec playwright show-trace …`). Si tenés un Chromium propio, `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/ruta/a/chrome make test-e2e`.

### CI

`.github/workflows/ci.yml` corre en cada PR y en `main`: lint, formato, tipos y tests de los tres componentes (con PostgreSQL de servicio), auditorías de dependencias de producción (`pnpm audit --prod`, `pip-audit`), que `make contracts` no deje diferencias y el E2E. Sin tokens ni llamadas a Google.

## Qué se agregó en la Fase 7

| Suite | Archivo | Cubre |
|-------|---------|-------|
| Backend unitario | `src/modules/notifications/notifications.spec.ts` | Cifrado AES-GCM de las claves (ida y vuelta, IV distinto, alteraciones), lista de hosts de push (anti-SSRF) y política del resumen diario (hora local, margen de 3 h, uno por día, horario silencioso que cruza la medianoche) |
| Backend unitario | `src/config/env.schema.spec.ts` | Variables de Web Push: las cuatro juntas, `VAPID_SUBJECT`, clave de 32 bytes sin mostrar su valor |
| Backend integración | `test/notifications/push.e2e-spec.ts` | `/push/config`, suscripción cifrada, rechazo de hosts internos, cambio de cuenta, borrado (propio, `logout-all`, cuenta), prueba con límite, resumen diario (agrupado, sin palabras, una vez por día, horario silencioso, sin pendientes, apagado), suscripciones anuladas y desactivadas, servidor sin claves (`503`) |
| Backend integración | `test/mobile/mobile-client.e2e-spec.ts` | Recorrido completo de una app solo con Bearer: sin cookies, CSRF ni redirecciones |
| Backend integración | `test/db/constraints.e2e-spec.ts`, `test/users/export.e2e-spec.ts` | `CHECK` de `push_subscriptions`, cascada; exportación de suscripciones sin URL completa |
| Frontend | `src/features/settings/NotificationsSection.test.tsx` | Navegador sin soporte, activar (permiso solo al tocar, validación del horario silencioso, suscripción y preferencias), prueba, desactivar y permiso denegado; axe |
| Frontend | `src/lib/pwa/serviceWorker.test.ts`, `LandingPage.test.tsx`, `PracticePage.test.tsx` | Registro del service worker, copia offline borrada al salir, práctica sin conexión |
| E2E | `frontend/tests/e2e/pwa.spec.ts` (proyecto `pwa`, contra `vite build` + `vite preview`) | Manifest e íconos, service worker activo, biblioteca sin conexión con aviso, práctica sin conexión, copia borrada al salir; axe |
| Smoke de despliegue | `frontend/tests/smoke/deployment.spec.ts` (`make smoke URL=…`) | HTTPS y cabeceras, API lista, `/api/docs` cerrado, sin errores de CSP, PWA, axe y, con demo, entrar y salir con cookie `Secure` |

Soporte nuevo: `test/support/fake-push.ts` (emisor de Web Push simulado; `createTestApp` lo usa siempre, así ningún test sale a la red).

## Comandos

| Acción | Raíz | Componente |
|--------|------|-----------|
| Todo | `make test` | — |
| Backend unitarios | `make test-backend` | `cd backend && pnpm test` |
| Backend integración | `make test-backend-e2e` | `cd backend && pnpm test:e2e` |
| Python | `make test-language` | `cd services/language-ai && uv run pytest` |
| Evaluación con proveedor real (cuesta tokens) | `make eval-language` | `cd services/language-ai && uv run python -m app.evaluation` |
| Frontend | `make test-frontend` | `cd frontend && pnpm test` |
| E2E (Playwright) | `make test-e2e` | `cd frontend && pnpm test:e2e` |
| Smoke de un despliegue | `make smoke URL=https://…` | `cd frontend && SMOKE_BASE_URL=… pnpm test:smoke` |
| Lint | `make lint` | `pnpm lint` / `uv run ruff check` |
| Tipos | `make typecheck` | `pnpm typecheck` / `uv run mypy app` |

## Cobertura

No se fija un porcentaje global. Sí se exige cobertura de: planificador (todas las ramas), evaluación de respuestas, autenticación, aislamiento por usuario, cliente interno y validadores de contenido generado.
