# Informes de fase

Cada fase cierra con un informe: qué se hizo, comandos ejecutados con resultados reales, limitaciones y próximos pasos.

---

## Fase 0 — Inspección y planificación (2026-10-15)

### Inspección inicial

- Repositorio `smogliazza/tipi`: solo `LICENSE` (MIT) y un `README.md` de una línea. Sin código previo.
- Entorno de trabajo del agente: Node.js 22.22, pnpm, Python 3.13, `uv`, binarios de PostgreSQL 16. Docker CLI instalado pero **sin daemon disponible**; en la Fase 1 la base se verificará con PostgreSQL local y `compose.yaml` quedará documentado para ejecutarse en una máquina con Docker.
- Especificaciones de referencia: *TIPI — Especificación técnica v2* (arquitectura NestJS + Python + PostgreSQL) y el plan incremental por fases del fundador. La v2 reemplaza a la v1 (Laravel) donde difieren.

### Entregables

- Producto: visión, requisitos con identificadores, flujos A–G, glosario.
- Arquitectura: visión general con diagramas, límites entre componentes, contrato de la API pública, contrato interno con el servicio lingüístico, arquitectura de proveedores (preliminar).
- **Base de datos completa**: 15 tablas, enums, formatos JSONB, diagrama ER, diccionario de datos, índices y restricciones con justificación, procedimiento de migraciones y seeders.
- Dominio: estrategia de repetición espaciada `ladder-v1` con ejemplos verificados a mano; práctica, ejercicios, evaluación y respaldo sin IA.
- Seguridad y privacidad: inventario de datos, terceros, menores, modelo de amenazas.
- Operación: variables de entorno.
- ADRs 0001–0010.
- `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.editorconfig`, `.gitignore` de raíz; `README.md` y `AGENTS.md` de `frontend/`, `backend/` y `services/language-ai/`.

### Comprobaciones ejecutadas

| Comprobación | Resultado |
|--------------|-----------|
| Script de verificación de enlaces internos y anclas en todos los `.md` | 0 problemas (tras corregir 3 anclas y 1 enlace a un documento de la Fase 7) |
| Validación automática de Mermaid con `mermaid` + `jsdom` | **No ejecutada**: el registro de npm no es accesible desde el entorno del agente (ver limitaciones). Se hizo revisión manual: etiquetas con caracteres especiales entre comillas y sin `;` en mensajes de diagramas de secuencia. Conviene confirmar que se ven bien en GitHub. |
| Ejemplos numéricos del planificador (`spaced-repetition.md`) | Verificados a mano paso por paso |
| Índice de destino del término en el ejemplo de `scenarios.content` (`targetSpan` 32–36) | Verificado a mano |

### Decisiones confirmadas por el fundador (2026-10-15)

Las seis decisiones siguientes quedaron confirmadas; los ADR correspondientes se mantienen en estado *Aceptado*.

1. **Término + significado** en lugar de "texto original + traducción" ([ADR-0008](../architecture/decisions/ADR-0008-modelo-termino-significado.md)).
2. **Escalera de intervalos** con `again → −2`, `hard → =`, `good → +1`, `easy → +2` ([ADR-0006](../architecture/decisions/ADR-0006-repeticion-espaciada.md)).
3. **Toda llamada a proveedores (incluida la traducción) en Python** ([ADR-0003](../architecture/decisions/ADR-0003-servicio-linguistico-python.md)).
4. **Sesiones opacas en la base** en lugar de JWT ([ADR-0005](../architecture/decisions/ADR-0005-autenticacion-y-sesiones.md)).
5. **Cuentas demo efímeras por visitante** en lugar de una cuenta demo compartida ([ADR-0009](../architecture/decisions/ADR-0009-modo-demo-y-respaldo.md)).
6. ~~Idiomas iniciales: es, en, pt, fr, it, de~~ → **Confirmado por el fundador (2026-10-15): es, en, pt, fr, it.** El alemán queda fuera de la primera etapa para acotar la complejidad (además del inglés, todos los idiomas iniciales son romances); se puede agregar después con una entrada en el seeder y una evaluación de calidad propia.

### Limitaciones

- Sin código ejecutable: es lo esperado en esta fase.
- Docker no disponible en el entorno del agente (ver arriba).
- **Los registros de paquetes no son accesibles desde el entorno del agente**: `registry.npmjs.org` responde 403 por política del proxy de salida y no hay resolución DNS directa (lo mismo para `pypi.org`). Esto **bloquea la Fase 1** en este entorno (no se pueden instalar NestJS, Prisma, React ni FastAPI). Opciones: habilitar el acceso a npm y PyPI para la sesión, o ejecutar la Fase 1 en un entorno con acceso a esos registros.
- La elección de proveedor de IA queda para la Fase 4, con investigación y fuentes.

### Próximo paso

Fase 1 — infraestructura y base de datos: `compose.yaml`, esqueletos con health checks, `schema.prisma` a partir de `docs/database/`, migración inicial con restricciones manuales, seeders idempotentes, `.env.example` y `Makefile`.

---

## Fase 1 — Infraestructura y base de datos (2026-10-15)

### Entorno verificado

| Comprobación | Resultado real |
|--------------|----------------|
| `node -v` | `v22.22.0` |
| `corepack enable && pnpm -v` | Falla con pnpm 12.11.2 (Corepack no encuentra `bin/pnpm.cjs`). Con `packageManager: pnpm@10.34.7` → `10.34.7` ✅ |
| `python3 --version` / `uv --version` | `Python 3.13.16` / `uv 0.11.32` |
| Acceso a npm (`npm view react version`) | `19.3.1` ✅ (el bloqueo de la Fase 0 ya no existe) |
| Acceso a PyPI (`uv pip install --dry-run fastapi`) | Resuelve `fastapi==0.143.2` ✅ |
| `docker info` | Cliente 29.8.2, **daemon apagado**; se inició a mano con `dockerd` y funcionó |
| `docker compose version` | `v5.6.0` |
| PostgreSQL 16 local | Binarios instalados (clúster apagado); se usó el contenedor `postgres:16-alpine` |

### Entregables

- **Docker:** `compose.yaml` con `postgres` (16, volumen `tipi_pgdata`, healthcheck, crea `tipi_test`), `language-ai`, `backend` y `frontend`, todos con healthcheck y cada uno con su **lista explícita** de variables. Dockerfiles de desarrollo en `docker/<componente>/`.
- **language-ai:** FastAPI con `GET /health`, `GET /internal/v1/ping` protegido por `X-Internal-Token` (comparación en tiempo constante), configuración validada al arrancar y diccionario demo revisado a mano (22 entradas en → es, con sentidos, ejemplos y ejercicios).
- **backend:** NestJS 11 con `GET /api/v1/health` y `GET /api/v1/health/ready` (base + servicio lingüístico + modo de proveedores), `X-Request-Id`, validación de variables con Zod.
- **Base de datos:** `schema.prisma` con las 15 tablas, 15 enums, FKs compuestas e índices; migración `20261015202956_init` con 34 `CHECK`, el índice único parcial y 3 índices parciales escritos a mano; seeder idempotente (idiomas es, en, pt, fr, it; validación del diccionario y de la plantilla demo; `--demo-user`; `--set-language-enabled`); `db-reset` con salvaguardas.
- **frontend:** página "Estado del sistema" (React 19 + Vite 8 + TanStack Query) que consulta `/api/v1/health` y `/api/v1/health/ready` por el proxy de Vite, con carga, error, degradado y "Modo demo".
- **Raíz:** `.env.example` sin secretos, `Makefile` (`install`, `up`, `down`, `logs`, `dev`, `lint`, `format`, `typecheck`, `test*`, `db-*`, `contracts`; `DOCKER=1` para `db-*` dentro del contenedor).
- **Documentación:** `local-setup.md` verificado, `troubleshooting.md` nuevo, `docs/database/` actualizada, contratos (`/health/ready`, `/internal/v1/ping`), variables de entorno, estrategia de pruebas, READMEs y AGENTS.md, [ADR-0011](../architecture/decisions/ADR-0011-versiones-iniciales.md) (versiones).

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make lint` | ✅ ESLint y Prettier (backend y frontend), Ruff check y format (Python) sin problemas |
| `make typecheck` | ✅ `tsc` backend y frontend; `mypy --strict` sin problemas (8 archivos) |
| `make test-backend` | ✅ 4 suites, **42 tests** |
| `make test-backend-e2e` | ✅ 3 suites, **97 tests** contra PostgreSQL 16 real (`tipi_test`) |
| `make test-language` | ✅ **62 tests** |
| `make test-frontend` | ✅ **4 tests** |
| `make db-reset YES=1` dos veces seguidas | ✅ ambas: migración aplicada, 5 idiomas sembrados, `exit=0`. Ejecutado con el consentimiento explícito del fundador (Prisma 7 lo exige cuando lo corre un agente) |
| `make db-seed` + `pnpm seed --demo-user`, tres veces | ✅ conteos idénticos en cada pasada: 5 idiomas, 1 usuario, 10 palabras, 20 ejercicios, 10 estados de repaso |
| `make db-seed DOCKER=1`, `pnpm db:status` en el contenedor | ✅ |
| `docker compose build` | ✅ las tres imágenes (ver limitaciones: en este entorno, con un override local que agrega la CA del proxy) |
| `docker compose up -d` | ✅ los cuatro servicios `healthy` |
| `curl :5173/api/v1/health` (proxy de Vite) | `{"status":"ok"}` |
| `curl :3000/api/v1/health/ready` | `{"status":"ok","checks":{"database":"ok","languageService":"ok","languageProviderMode":"demo"}}` |
| `curl :8000/health` · `/internal/v1/ping` sin token | `{"status":"ok","mode":"demo",…}` · `401` |
| `env` dentro de cada contenedor | `language-ai` sin `DATABASE_URL`; backend sin `LLM_API_KEY`; frontend sin secretos ✅ |
| `make install`, `make dev` (sin Docker, base en el contenedor) | ✅ los tres servicios responden; Ctrl+C (SIGINT al grupo) no deja procesos |
| Página en Chromium (Playwright, 390 px de ancho) | ✅ muestra API, base y servicio lingüístico conectados y "Modo demo" |
| `prisma migrate dev --create-only` tras la migración inicial | Migración **vacía**: Prisma no intenta borrar las restricciones manuales |

### Correcciones a la documentación de la Fase 0 (y por qué)

1. **"No en blanco"**: `length(trim(col)) > 0` aceptaba textos formados solo por tabulaciones o saltos de línea (`trim()` de PostgreSQL solo quita espacios). Lo detectó el test de restricciones. Ahora es `col ~ '[^[:space:]]'` en las cinco restricciones.
2. **Dos `CHECK` faltaban en `indexes-and-constraints.md`** (`vocabulary_examples_sentence_not_blank`, `exercises_explanation_not_blank`) aunque figuraban en el diccionario de datos. Se agregaron; el test exige que la tabla, la migración y el test tengan exactamente las mismas 34.
3. **`review_states_item_user_key`**: Prisma exige una restricción única sobre los campos de una relación 1:1 con FK compuesta. Es redundante con la PK; se documentó.
4. `auth_sessions.absolute_expires_at >= expires_at` se valida en la aplicación (no es `CHECK`); el diccionario lo decía de forma ambigua.
5. Precisión de `timestamptz` (3, milisegundos) y UUIDv7 generados por Prisma Client: documentados.

### Problemas encontrados y resueltos

Detalle en [troubleshooting.md](troubleshooting.md): pnpm 12 con Corepack; límite de Docker Hub (429); proxy con inspección TLS en el build; `node:22-bookworm-slim` sin `libssl` (la imagen de desarrollo del backend usa `node:22-bookworm`); `env_file` filtraba `DATABASE_URL` al servicio Python (ahora listas explícitas); variables vacías rompían el arranque del servicio Python; `nest start --watch` con un `tsbuildinfo` viejo (también al reiniciar el contenedor); cambios de comportamiento de Prisma 7.

### Limitaciones

- **Builds de Docker en el entorno del agente:** la red pasa por un proxy que inspecciona TLS y bloquea `deb.debian.org`. Las imágenes se construyeron con un override local **no versionado** que solo agrega la CA del proxy; los Dockerfiles del repo no tienen nada específico de este entorno. Conviene confirmar `make up` en una máquina común.
- Las imágenes base se descargaron de `mirror.gcr.io` por el límite de Docker Hub y se etiquetaron con el nombre original.
- La opción B con PostgreSQL **instalado en el sistema** (`createuser`/`createdb`) no se probó: los comandos sin Docker se verificaron contra el PostgreSQL del contenedor.
- Solo hay imágenes de **desarrollo**; las de producción son de la Fase 7.
- `make contracts` solo copia el diccionario demo; OpenAPI y tipos del frontend llegan en la Fase 2, y el JSON Schema del contrato interno en la Fase 4.
- Tailwind CSS (ADR-0007) todavía no se incorporó: la página usa CSS propio sobre los tokens. Se agrega en la Fase 3.
- ADR-0011 fija NestJS 11, TypeScript 5.9 y Prisma 7 en lugar de las últimas versiones mayores; hay que revisarlo como mucho al empezar la Fase 6.

### Próximos pasos (Fase 2, a confirmar)

Módulos `auth` (Google OAuth, sesiones opacas, CSRF, demo efímera), `users`, `preferences`, `languages`; filtro global de errores, `ValidationPipe`, `helmet`, rate limiting, logger estructurado con `requestId`; OpenAPI exportado y `make contracts` completo; factorías de test y tests de acceso cruzado.

---

## Fase 2 — Backend de producto y autenticación (2026-10-16)

### Entregables

- **Autenticación** ([ADR-0005](../architecture/decisions/ADR-0005-autenticacion-y-sesiones.md)):
  - Google OAuth web con Authorization Code + PKCE S256, `state` en cookie firmada de 10 minutos, `nonce` y `email_verified`. El `id_token` lo verifica `google-auth-library` detrás del puerto `GoogleIdentityProvider`.
  - Sesiones opacas (solo el SHA-256 en `auth_sessions`): cookie `tipi_session` + CSRF double submit, vencimiento deslizante de 30 días (escritura como máximo una vez por hora) y absoluto de 90.
  - `logout`, `logout-all`, sesiones por dispositivo, login móvil con Bearer y rotación de token.
  - Cuentas demo efímeras de 24 h. Una tarea programada cada hora borra las demo vencidas y las sesiones de más de 30 días.
  - `returnTo` saneado (sin redirecciones abiertas).
- **Usuario y preferencias:** `GET/PATCH/DELETE /me` (la eliminación borra en cascada), `GET/PUT /preferences` (idiomas habilitados y distintos, horarios `HH:MM`), `GET /languages` (público y cacheable).
- **Infraestructura transversal** ([ADR-0012](../architecture/decisions/ADR-0012-infraestructura-transversal-backend.md)):
  - Formato común de errores en toda respuesta (incluidas 404 de rutas, JSON mal formado, 413 y 429).
  - `ValidationPipe` estricto, `helmet`, rate limiting (login por IP y general por usuario, configurables).
  - Logs JSON con `requestId` y sin datos sensibles; CORS solo con `CORS_ALLOWED_ORIGINS`; servicio `Clock` inyectable.
  - Regla de lint contra `$queryRawUnsafe`.
- **Contratos:** OpenAPI en `/api/docs` y exportado a [`docs/architecture/openapi.json`](../architecture/openapi.json). Tipos generados en `frontend/src/lib/api/schema.d.ts` (`openapi-typescript`), que ya usa la página de estado. `make contracts` regenera todo y un test falla si el contrato queda desactualizado.
- **Documentación:** `api-contracts.md`, `environment-variables.md` (2 variables nuevas), revisión de la Fase 2 en el modelo de amenazas, `testing.md`, `local-setup.md` (cómo probar la autenticación sin Google), `troubleshooting.md`, `seed-data.md`, AGENTS.md y READMEs.

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make lint` | ✅ sin problemas en los tres componentes |
| `make typecheck` | ✅ |
| `make test-backend` | ✅ 8 suites, **78 tests** |
| `make test-backend-e2e` | ✅ 8 suites, **174 tests** contra PostgreSQL 16 |
| `make test-language` / `make test-frontend` | ✅ 62 / 4 tests (sin cambios funcionales) |
| `make contracts` dos veces seguidas | ✅ la segunda no produce cambios |
| `pnpm audit --prod` (backend y frontend) | ✅ sin vulnerabilidades conocidas, después de forzar `js-yaml ≥ 5.4.1` |
| `docker compose build` + `up` | ✅ los cuatro servicios `healthy` con las imágenes nuevas |
| Secuencia de `curl` de `local-setup.md` a través del proxy de Vite | ✅ providers → demo (201) → `/me` → PATCH sin CSRF (403) y con CSRF (200) → logout (204) → `/me` (401) |
| `POST /auth/demo` como formulario | `415` (protección contra *login CSRF*) |
| Swagger UI en Chromium (Playwright) | ✅ 18 operaciones visibles, sin errores de consola con la CSP de `helmet` |
| Logs del contenedor | JSON con `requestId`, método, ruta sin query y estado; sin cuerpos ni cookies |

Acceso cruzado probado: revocar la sesión de otro usuario (404 y la sesión sigue activa), preferencias de A sin efecto en B, `logout-all` y eliminación de cuenta sin efecto en otros usuarios.

### Decisiones y cambios respecto del diseño

1. **`POST /auth/demo` exige `Content-Type: application/json`** (si no, 415): mitiga el *login CSRF*, ya que es una ruta pública sin token CSRF.
2. **Nuevos códigos de error:** `bearer_token_required` (400), `email_not_verified` (403, login móvil), `payload_too_large` (413, límite de 64 KB), `unsupported_media_type` (415).
3. **Rutas no disponibles responden 404** (`/auth/google/start` sin credenciales, `/auth/demo` sin `DEMO_MODE`, `/auth/mobile/google` sin client IDs). `/auth/providers` informa qué hay, incluido `mobileGoogle`.
4. **Vinculación por email verificado** solo si la cuenta existente no tiene otra identidad de Google (ADR-0012).
5. **Variables nuevas:** `RATE_LIMIT_LOGIN_PER_MINUTE` (10) y `RATE_LIMIT_DEFAULT_PER_MINUTE` (300).
6. **La lógica de cuentas demo pasó a `src/modules/demo/demo-content.ts`** (la usan el endpoint y el seeder).

### Problemas encontrados

- El throttler nombra la cabecera según el límite (`Retry-After-login`); el filtro de errores la normaliza a `Retry-After`, que es lo que promete el contrato.
- `tsx` no emite metadatos de decoradores y rompía la inyección de dependencias en el script de OpenAPI: se usa `ts-node` ([troubleshooting](troubleshooting.md)).
- `@nestjs/swagger` fija `js-yaml` 5.3.0 (aviso moderado): se forzó 5.4.1 con un override de pnpm.
- En el entorno del agente, el daemon de Docker se reinicia junto con la sesión y hubo que volver a levantarlo; no afecta al proyecto.

### Limitaciones

- **El login real con Google no se probó** porque no hay credenciales OAuth en el entorno. Lo cubren tests con Google simulado (estado, PKCE, nonce, errores) y un test de la URL real; la verificación criptográfica del `id_token` queda a cargo de `google-auth-library`. Conviene probarlo al configurar un OAuth client (pasos en `local-setup.md`).
- El rate limiting y las tareas programadas viven en el proceso; están pensados para una sola instancia (ADR-0012).
- No hay interfaz para el login todavía (Fase 3). El frontend solo ganó los tipos generados.

### Próximos pasos (Fase 3, a confirmar)

Landing, login (botones según `/auth/providers`), onboarding, panel, preferencias y biblioteca conectados a la API real, con Tailwind sobre los tokens y estados completos. Al inicio se adelantan los endpoints `/vocabulary` que necesita la biblioteca, como indica el plan.

---

## Fase 3 — Frontend funcional (2026-10-16)

### Entregables

- **Backend (adelantado de la Fase 5):** `POST/GET/PATCH/DELETE /vocabulary`.
  - Al guardar se crea el estado de repaso inicial (`new`, +5 min). Un duplicado devuelve 409 con el id de la palabra existente.
  - Búsqueda en término y significado, con `%` y `_` tratados literalmente. Filtros por estado, idioma y próxima práctica (`today` calculado en la zona horaria del usuario).
  - Orden, paginación, edición (significado, nota, sentidos, ejemplos), archivado que suspende los repasos y borrado en cascada.
  - Hasta la Fase 4 solo se acepta `origin: manual`.
- **Frontend** (React Router 8, TanStack Query, React Hook Form + Zod, Tailwind 4 sobre los tokens, Radix Dialog; [ADR-0013](../architecture/decisions/ADR-0013-frontend-fase-3.md)):
  - **Landing:** botones de ingreso según `/auth/providers` (sin botón falso si Google no está configurado), mensajes para cada `authError` y "Probar la demo".
  - **Onboarding de dos pasos:** idiomas, y explicación del repaso con la zona horaria detectada.
  - **Panel:** pendientes reales, alta manual de palabras con manejo de duplicados y palabras recientes. Traductor y práctica figuran como **"Próximamente"**.
  - **Biblioteca:** búsqueda con espera, filtros y orden sincronizados con la URL, y paginación.
  - **Detalle:** ejemplos y repaso en la zona del usuario, editar, archivar o reactivar, y eliminar con diálogo de confirmación.
  - **Configuración:** idiomas, nivel, tamaño de sesión y rachas; perfil y zona horaria; notificaciones como "Próximamente"; sesiones abiertas y cerrar sesión en todos los dispositivos; privacidad; eliminar la cuenta escribiendo ELIMINAR.
  - En toda la app: etiqueta y aviso de **Modo demo**, aviso de **sin conexión**, avisos accesibles y página 404.
- **Documentación:** ADR-0013, `api-contracts.md` (vocabulario), `testing.md`, `troubleshooting.md`, `user-flows.md` (demo sin onboarding), `seed-data.md`, READMEs y `frontend/AGENTS.md` (estructura y convenciones).

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make lint` / `make typecheck` | ✅ sin problemas en los tres componentes |
| `make test-backend` | ✅ **81 tests** |
| `make test-backend-e2e` | ✅ **201 tests** (26 nuevos de vocabulario, incluido acceso cruzado) |
| `make test-language` | ✅ 62 tests (sin cambios) |
| `make test-frontend` | ✅ **43 tests** (9 archivos), con auditoría axe en cada pantalla |
| `pnpm build` (frontend) | ✅ chunk principal de 313 kB (99 kB gzip), sin avisos; sin builds de desarrollo en el bundle |
| `docker compose build` + `up` | ✅ los cuatro servicios `healthy` |
| Recorrido en Chromium (Playwright, 390 px, tema claro y oscuro) | ✅ landing → demo **solo con teclado** → panel → validación y alta de una palabra → biblioteca con búsqueda → detalle → archivar → diálogo de borrado (cerrado con Escape) → configuración |
| axe-core en ese recorrido (contraste incluido) | ✅ **0 violaciones** en las 6 pantallas, en ambos temas |
| Orden de foco | "Saltar al contenido" → "Probar la demo"; al navegar, el foco pasa al título de la página |
| Desborde horizontal a 390 px | ninguno |
| Errores de consola | solo el 401 esperado de `/me` en la landing sin sesión |

### Problemas encontrados y corregidos

1. **El build de producción empaquetaba React en modo desarrollo** (742 kB): Vite tomaba `NODE_ENV=development` del `.env` de la raíz. Se corrigió la carga de variables y se dividió la app por rutas: el chunk principal bajó a 313 kB.
2. **Tipos de la API rotos:** las propiedades `string | null` sin `type` se exportaban al OpenAPI como objetos. Se corrigieron los DTOs y un test nuevo lo impide.
3. **Búsqueda:** Prisma no escapa `%` ni `_` en `contains`, así que buscar `%` devolvía toda la biblioteca. Se escapan.
4. **La demo pasaba por el onboarding:** ahora nace con el onboarding completado y toma la zona horaria del navegador.
5. **Avisos apilados que tapaban controles en móvil:** se muestra solo el último y se puede cerrar.
6. **Al editar una palabra se volvía a pedir su detalle sin necesidad:** ahora se invalidan solo las listas.

### Limitaciones

- **La revisión con un lector de pantalla real (NVDA, VoiceOver) no se hizo:** el entorno del agente no tiene uno. Se cubrió lo verificable automáticamente: roles y nombres accesibles (las consultas de los tests son por rol y etiqueta), axe con contraste en navegador real, orden de foco, diálogo con Escape y foco atrapado (Radix) y avisos con `aria-live`. Conviene una pasada manual con VoiceOver o NVDA.
- El login real con Google sigue sin probarse por falta de credenciales (ver Fase 2). La pantalla de ingreso lo ofrece solo si el backend lo informa configurado.
- Traductor y sesiones de práctica figuran como "Próximamente" (Fases 4 y 5); hasta entonces las palabras se agregan a mano.
- El script de Playwright de verificación no se versionó; el E2E formal llega en la Fase 6.
- El panel todavía no muestra palabras por estado ni días activos (flujo E): necesita `/reviews/summary` (Fase 5).

### Próximos pasos (Fase 4, a confirmar)

Evaluación documentada de proveedores de traducción y LLM (calidad, coste, latencia, licencias) y ADR del proveedor inicial. Además, en el servicio Python: adaptadores (`demo` sobre el diccionario y `openai_compatible`), pipelines con validación Pydantic, regeneración acotada, prompts versionados y JSON Schema exportado. En NestJS: cliente interno con Ajv, caché de traducciones, `provider_usage_logs` y `POST /translations`. Con eso, el traductor del panel reemplaza el "Próximamente".

## Fase 4 — Traducción y generación lingüística (2026-10-17)

### Entregables

- **Evaluación de proveedores** ([ai-providers.md](../architecture/ai-providers.md)) con precios, política de datos, licencias y hardware de fuentes oficiales consultadas el 2026-10-16, y **[ADR-0014](../architecture/decisions/ADR-0014-proveedor-inicial.md)**:
  - Un solo cliente `openai_compatible` (OpenAI, DeepSeek, Ollama, vLLM).
  - Por defecto `demo`.
  - Candidato de lanzamiento: OpenAI GPT-5.4 nano, a confirmar con `make eval-language`.
  - Desarrollo local: Ollama + Qwen3 8B (Apache 2.0).
  - Traducción dedicada (DeepL/Google) descartada: no da sentidos, registro ni ejemplos. Se quitaron `TRANSLATION_PROVIDER=deepl` y `DEEPL_API_KEY`.
- **Servicio lingüístico (Python):**
  - Modelos Pydantic del contrato (`translation-v1`, `scenario-v1`, `exercise-v1`), exportados a `contracts/*.schema.json`, con fixtures válidas e inválidas.
  - `POST /internal/v1/translations`, `/scenarios` y `/exercises` con dos adaptadores: `demo` (diccionario revisado; nunca inventa, responde `demo_term_not_available` con sugerencias) y `llm`.
  - Cliente HTTP con `json_schema` estricto, errores tipados, timeouts y plazo por petición (`X-Deadline-Ms`).
  - Reglas de calidad (el término aparece en los ejemplos, un solo hueco, una sola opción correcta…) y regeneración acotada con retroalimentación; en los lotes, solo de los ítems inválidos.
  - El servicio calcula `target_span` a partir de la forma que devuelve el modelo.
  - Prompts versionados (`app/prompts/<tarea>/v1.md`), casos de evaluación (`tests/eval_cases/`) y `make eval-language`.
- **Backend (NestJS):**
  - Cliente interno que valida toda respuesta con Ajv contra los JSON Schema, mapea los errores, reintenta una vez solo lo reintentable y registra cada llamada en `provider_usage_logs`, sin texto del usuario.
  - `POST /api/v1/translations`: idiomas validados, caché sin `user_id` (≤ 80 caracteres, 30 días; el adaptador es parte de la clave, así un resultado demo nunca se sirve como real) y `saveHint` según ADR-0008.
  - Límites de 30 por minuto y 500 por día por usuario.
  - Al guardar vocabulario con `origin` `provider` o `demo`, el origen, el proveedor y el modelo se **verifican contra la caché**; sin respaldo, se guarda como `manual`.
  - La limpieza programada purga la caché vencida y las métricas de más de 90 días.
- **Frontend:** el panel tiene el **traductor**, que reemplaza a "Próximamente":
  - Dirección invertible.
  - Sentidos, ejemplos y etiqueta **Modo demo**.
  - Guardar con un toque, o enlace si ya está guardada.
  - Sugerencias del demo que traducen de verdad.
  - Errores accesibles.
- **Documentación:** contrato interno, `api-contracts.md`, variables de entorno (con ejemplos de OpenAI y Ollama), `testing.md`, `troubleshooting.md`, `local-setup.md`, READMEs, `seed-data.md` y `overview.md`.

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make contracts` | ✅ regenera los JSON Schema (y su copia en el backend), el OpenAPI, los tipos del frontend y el diccionario, sin diferencias pendientes |
| `make lint` / `make typecheck` | ✅ sin problemas en los tres componentes |
| `make test-backend` | ✅ **95 tests** (14 nuevos: copia de esquemas idéntica, fixtures válidas aceptadas e inválidas rechazadas por Ajv) |
| `make test-backend-e2e` | ✅ **229 tests**: 28 nuevos de traducciones con un servidor HTTP simulado (caché, `saveHint`, salida fuera de contrato, errores, reintento, timeout, servicio caído, límite por usuario, origen verificado), más los de vocabulario actualizados |
| `make test-language` | ✅ **174 tests** (62 antes): cliente HTTP simulado, reglas de calidad, endpoints con demo y `FakeLLM` (válido, inválido, regeneración, lento, 429/5xx, plazo, inyección), esquemas al día, casos de evaluación con demo |
| `make test-frontend` | ✅ **48 tests** (10 archivos; 5 nuevos del traductor, con axe) |
| `pnpm build` (frontend) | ✅ chunk principal de 313 kB (99 kB gzip), sin cambios; el panel pesa 9,3 kB |
| `docker compose build` + `up` | ✅ los cuatro servicios `healthy` |
| Recorrido real por el proxy de Vite (`curl`) | ✅ demo → `POST /translations` 200 en modo demo → segunda consulta con `cached: true` → `es → en` con `saveHint.to_learning` → palabra desconocida con 422 y sugerencias; `provider_usage_logs` y `translation_cache` con las filas esperadas |
| Chromium (Playwright, 390 px, claro y oscuro) | ✅ traducir → **Modo demo** visible → palabra desconocida → sugerencia → guardar **con teclado**; axe **0 violaciones** en ambos temas; sin scroll horizontal |
| `make eval-language` | ⚠️ **no ejecutado**: no hay credenciales de ningún proveedor en el entorno (ver Limitaciones) |

### Problemas encontrados y corregidos

1. **`register` chocaba con un método heredado de Pydantic:** en las subclases, el valor por defecto del campo era el método. Se renombró internamente (`register_`, con alias `register`), sin cambiar el contrato.
2. **El demo informaba `attempts: 0`**, pero la base exige `attempts ≥ 1` (CHECK de `provider_usage_logs`), así que el registro de uso fallaba en silencio. Ahora el demo informa 1, y un test e2e lo detecta.
3. **Un timeout del cliente se informaba como conexión rechazada (503 en vez de 504):** el nombre del error de `fetch` no era el esperado. Ahora se mira `signal.aborted`.
4. **Esquema estricto para el LLM:** al quitar las palabras clave no admitidas se borraba también la *propiedad* `title` de los escenarios. Ahora se recorren por separado los nombres de propiedades y los esquemas; hay un test que lo cubre.
5. **Jest no terminaba:** un test arrancaba un segundo servidor simulado. Documentado en troubleshooting.
6. **Prettier reformateaba la copia generada de los JSON Schema** y rompía la igualdad con la fuente. Se agregó a `.prettierignore`.

### Limitaciones

- **La calidad lingüística real no se midió.** No había claves de OpenAI, DeepSeek ni Anthropic, ni Ollama con un modelo descargado. El código `llm` está probado contra servidores simulados (formato real de la API, errores, timeouts), no contra un modelo. La elección del modelo de lanzamiento queda pendiente de `make eval-language` (ADR-0014).
- **Latencia y coste por usuario son estimaciones**, no mediciones. Las páginas oficiales de DeepL no fueron accesibles, así que DeepL no tiene precio en la tabla.
- **El idioma de cada campo generado no se verifica automáticamente** (no hay un detector liviano confiable). Se revisa en las evaluaciones manuales.
- **Los límites por usuario se cuentan en memoria del proceso:** se reinician al reiniciar el backend y no sirven con varias instancias. Alcanza para el MVP; revisar en la Fase 7.
- **Escenarios y ejercicios todavía no se usan desde el backend.** El cliente ya tiene `generateScenarios`/`generateExercises`; las sesiones de práctica que los consumen son de la Fase 5.
- **Anthropic (Claude Haiku 5.5) quedó como candidato sin adaptador**, por su API distinta.

### Próximos pasos (Fase 5, a confirmar)

- Planificador `ladder-v1` (función pura con tests de tabla), estados de repaso, `/reviews/*`.
- Sesiones de práctica que usan `generateExercises` con el plazo de lote (8 s) y respaldo sin IA donde falte, evaluación de respuestas, intentos idempotentes y ajuste de calificación.
- Pantallas de práctica, resumen y progreso.
- Antes del despliegue (Fase 7): ejecutar `make eval-language` con el candidato de ADR-0014.

## Fase 5 — Vocabulario, práctica y repetición espaciada (2026-10-17)

> Rama `fase-5-practica`, creada sobre `fase-4-traduccion-ia` (la Fase 4 todavía no estaba fusionada en `main`).

### Entregables

- **Planificador `ladder-v1`** (`backend/src/modules/reviews/scheduler/ladder.ts`):
  - Función pura, sin base de datos, reloj ni configuración global.
  - Tests de tabla para cada calificación en cada escalón, los topes, el estado por escalón, los lapsos, escaleras configuradas distintas y la tabla de ejemplos del documento de dominio.
- **Sesiones de práctica** (`/practice-sessions`):
  - Toma las vencidas, las más atrasadas primero, y **nunca supera `sessionSize`**.
  - Práctica extra opcional (hasta 5) que no toca el calendario. Una sesión nueva abandona la anterior.
  - Se puede retomar, terminar antes y ver el resumen. Las sesiones sin actividad por más de 2 h se cierran solas.
  - Los enunciados viajan sin soluciones.
- **Ejercicios:**
  - Se reutilizan los guardados (el menos servido, sin repetir el último).
  - Los que faltan se piden al servicio lingüístico en lotes de hasta 10, con plazo de 8 s, y se revalidan antes de guardar.
  - Si el servicio falla, hay **respaldo sin IA**: opción múltiple con significados de otras palabras (azar con semilla), huecos con un ejemplo guardado y recuerdo con autoevaluación. La interfaz los marca como "Ejercicio simple".
- **Respuestas** (`POST /reviews/attempts`):
  - Evaluación en NestJS: opción, huecos normalizados con tolerancia a un error de tipeo en palabras de 6+ letras, y autoevaluación.
  - El estado de repaso se bloquea (`FOR UPDATE`) mientras se actualiza.
  - **Idempotente** por clave, también ante envíos simultáneos.
  - Ajuste "Me costó"/"Fácil" (`PATCH`) dentro de 10 minutos, recalculado desde el escalón anterior.
- **Pendientes, resumen y progreso** (`/reviews/due`, `/reviews/summary`, `/progress`):
  - Días locales en la zona horaria del usuario y racha actual y máxima (desactivable; la actual no se "pierde" antes de practicar hoy).
  - Actividad de 8 semanas e hitos, sin comparaciones con otras personas.
- **Frontend:**
  - `/app/practica`: opción múltiple, huecos y recuerdo; feedback; ajuste de calificación; reintento sin duplicar; terminar antes; resumen.
  - `/app/progreso`, botón "Practicar ahora" en el panel y navegación nueva.
  - Favicon: faltaba desde la Fase 3 y generaba un 404 en consola.
- **Documentación:**
  - `spaced-repetition.md` y `practice-and-exercises.md`, con las decisiones y diferencias de la implementación.
  - `api-contracts.md`, `testing.md`, READMEs y plan.

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make contracts` | ✅ OpenAPI y tipos del frontend regenerados, sin diferencias pendientes |
| `make lint` / `make typecheck` | ✅ sin problemas en los tres componentes |
| `make test-backend` | ✅ **135 tests** (95 antes): 24 del planificador y 16 de evaluación y respaldo |
| `make test-backend-e2e` | ✅ **257 tests** (229 antes): 22 de práctica y 6 de pendientes y progreso |
| `make test-language` | ✅ 181 tests (sin cambios en esta fase) |
| `make test-frontend` | ✅ **54 tests** (11 archivos; 6 nuevos de práctica y progreso, con axe) |
| `pnpm build` (frontend) | ✅ chunk principal de 315 kB (99 kB gzip); práctica 10,5 kB y progreso 3,3 kB, cargadas por ruta |
| `docker compose build` + `up` | ✅ los cuatro servicios `healthy` |
| Chromium (Playwright, 390 px, claro y oscuro) | ✅ demo → "Practicar ahora" → sesión de 4 ejercicios respondida con teclado → resumen → progreso; axe **0 violaciones** en cada pantalla y tema; sin scroll horizontal; único error de consola, el 401 esperado de `/me` en la portada |

**Criterios de aceptación:**
- **Recorrido traducir → guardar → practicar → próxima revisión correcta:** lo cubre un test e2e. Antes de los 5 minutos no hay nada que practicar; a los 5, la sesión incluye la palabra y la respuesta correcta la reprograma a +8 h, que es lo que informa `/reviews/due`.
- **La sesión nunca supera el límite:** test con `sessionSize = 3`, 5 vencidas y `size: 20`.
- **Los reintentos no duplican:** tests de reintento secuencial y simultáneo con la misma clave; el frontend reusa la clave por ítem.

### Problemas encontrados y corregidos

1. **Contexto de opción múltiple de respaldo:** elegía un ejemplo donde la palabra aparecía dos veces, con otro sentido («The bark of this tree… a bark»). Ahora se prefieren ejemplos con una sola aparición.
2. **Orden de los errores al responder:** un ítem ya respondido en una sesión de un solo ejercicio devolvía "la sesión terminó" en lugar de "ya respondiste". Se invirtió el orden de las comprobaciones.
3. **Pantalla de práctica:** al terminar, la recarga de "sesión en curso" desmontaba el resumen. La sesión activa ahora queda fijada en la página.
4. **Favicon ausente** (404 en consola desde la Fase 3).

### Limitaciones

- **Sin generación en segundo plano al guardar:** los ejercicios se piden al armar la sesión. La primera sesión de una palabra puede tardar hasta el plazo de lote si el proveedor es lento; después se reutilizan. Pasa a la Fase 6.
- **Si el servicio lingüístico está caído,** cada sesión vuelve a intentar generar los ejercicios faltantes antes de usar el respaldo (falla rápido si la conexión se rechaza; como mucho espera el plazo de lote).
- **Con la cuenta demo,** el recorrido en navegador solo mostró opción múltiple (sus palabras vencidas están en escalones bajos). Huecos y recuerdo se probaron en los tests e2e y del frontend, no en el navegador.
- **Lector de pantalla real (NVDA/VoiceOver):** sigue sin probarse (ver Fase 3).
- **El botón "Este ejercicio está mal"** es de la Fase 6, según el diseño.

### Próximos pasos (Fase 6, a confirmar)

- Integración y calidad: E2E versionado con Playwright, generación de ejercicios al guardar, reporte de ejercicios defectuosos.
- Revisión de seguridad y rendimiento de las consultas de práctica.

## Fase 6 — Integración y calidad (2026-10-20)

> Rama `fase-6-integracion`, creada desde `main` con las Fases 4 y 5 ya fusionadas.

### Entregables

- **E2E con Playwright** (`frontend/tests/e2e`, `make test-e2e`; [ADR-0016](../architecture/decisions/ADR-0016-e2e-google-simulado.md)):
  - Corre contra la aplicación real: backend compilado, servicio lingüístico **siempre en demo**, PostgreSQL (`tipi_e2e`, propia) y **Google simulado**. Usa puertos propios, así no choca con `make up`.
  - Google simulado (`fake-google.mjs`): pantalla para elegir cuenta, PKCE S256, `code` de un solo uso e `id_token` RS256. El backend lo verifica con `google-auth-library` como al real. La variable `GOOGLE_OAUTH_TEST_BASE_URL` que lo habilita impide arrancar en producción.
  - Recorrido Google: login → bienvenida → traducir ("Modo demo") → guardar → agregar a mano → biblioteca ("dentro de 5 minutos") → práctica extra con "Ejercicio simple" → reporte → resumen → exportación JSON y CSV → salir (la API responde 401).
  - Recorrido demo: palabra fuera del diccionario (aviso honesto) → 4 vencidas bien respondidas → "dentro de 8 horas" cada una → sin pendientes → progreso. Se repite en un Pixel 7 con tema oscuro.
  - Recorrido solo con teclado. **axe (WCAG 2.1 AA) en cada pantalla.**
- **Reporte de ejercicios** ("Este ejercicio está mal"):
  - Tabla `exercise_reports` (migración `20261020002014_exercise_reports`) y `POST /api/v1/exercise-reports`.
  - Retira el ejercicio en la misma transacción. Una vez por persona y ejercicio; repetir devuelve el original. No cambia la respuesta ni la próxima revisión.
  - En la interfaz: debajo de cada resultado, con motivo obligatorio y detalle opcional; el foco pasa al agradecimiento.
- **Exportación de datos** (`GET /api/v1/me/export`, Configuración → "Descargar tus datos"):
  - JSON `tipi-export-v1` con todo lo que la persona aportó o generó, sin datos internos.
  - CSV del vocabulario (BOM, CRLF, celdas con fórmulas neutralizadas).
  - Descarga como archivo con `no-store`; 10 por hora.
- **Revisión de seguridad, aislamiento y fallos de proveedor:**
  - Toda la tabla STRIDE revisada fila por fila, con su verificación, en [privacidad y amenazas](../security/privacy-and-threat-model.md#revisión-de-la-fase-6).
  - Acceso cruzado agregado para `finish` y `summary` de sesiones ajenas.
  - Auditorías de dependencias de los tres componentes.
- **CI** (`.github/workflows/ci.yml`): lint, formato, tipos y tests de los tres componentes, auditorías de producción, `make contracts` sin diferencias y el E2E.
- **Documentación:**
  - `docs/database/` completa para la tabla nueva y `api-contracts.md`.
  - `practice-and-exercises.md` (reporte; generación al guardar evaluada y descartada por ahora).
  - `environment-variables.md`, `testing.md`, `local-setup.md`, ADR-0016 y el plan.

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make contracts` | ✅ OpenAPI y tipos del frontend regenerados; los JSON Schema internos sin cambios |
| `make lint` / `make typecheck` | ✅ sin problemas en los tres componentes |
| `make test-backend` | ✅ **149 tests** (135 antes): CSV, base del E2E, Google simulado prohibido en producción |
| `make test-backend-e2e` | ✅ **264 tests** (257 antes): reportes, exportación, acceso cruzado, restricciones nuevas |
| `make test-language` | ✅ 181 tests (sin cambios en esta fase) |
| `make test-frontend` | ✅ **57 tests** (54 antes): reporte y exportación, con axe |
| `make test-e2e` | ✅ **4 tests** en 35 s (3 recorridos + el demo en móvil oscuro), axe sin violaciones en cada pantalla |
| `prisma migrate dev --create-only` después de la migración nueva | ✅ migración vacía: el esquema y el SQL coinciden (se descartó) |
| `pnpm build` (frontend) | ✅ chunk principal de 315 kB (99 kB gzip); práctica 12,9 kB y configuración 8,3 kB |
| `pnpm audit --prod` (backend y frontend), `pip-audit` (Python) | ✅ sin vulnerabilidades conocidas |
| `pnpm audit` (backend, con desarrollo) | ⚠️ 1 moderada en `sprintf-js` (solo desarrollo, vía Jest; sin versión corregida). Aceptada y documentada |
| `docker compose up -d` | ✅ los cuatro servicios `healthy`; migración aplicada en la base de desarrollo |

El workflow de CI se validó como YAML y cada uno de sus pasos se ejecutó localmente con los mismos comandos. **No se ejecutó en GitHub Actions** desde este entorno: la primera corrida real va a ser en el PR.

### Problemas encontrados y corregidos

1. **Faltaban pruebas de acceso cruzado** para `POST /practice-sessions/{id}/finish` y `GET /practice-sessions/{id}/summary`. El código ya filtraba por usuario; ahora hay test.
2. **Vitest tomaba el spec de Playwright** (`*.spec.ts`): se excluyó `tests/e2e/**`.
3. **Lint:** el archivo de Vite seguía con la referencia `/// <reference types="vitest/config" />` después de importar `configDefaults`. Además, ESLint no conocía los globals de Node en los archivos del E2E.

### Limitaciones

- **Login con el Google real:** sigue sin probarse (no hay credenciales en el entorno del agente). El E2E prueba el mismo código con otro origen de claves.
- **El reporte no corrige la calificación.** Si un ejercicio tenía la solución equivocada y la persona respondió "bien", el lapso queda. Corregirlo exige decidir cómo deshacer un paso del planificador; queda para una fase posterior.
- **La importación CSV** (la otra mitad de P1-04) no se hizo; solo la exportación.
- **Generación de ejercicios al guardar:** se evaluó y se mantiene la generación al armar la sesión ([practice-and-exercises.md](../domain/practice-and-exercises.md#implementación-fase-5-decisiones-y-diferencias-con-el-diseño)).
- **Cabeceras de la página del frontend en producción:** la CSP actual cubre la API; la página la va a servir otro proceso (Fase 7).
- **Lector de pantalla real (NVDA/VoiceOver):** sigue sin probarse.
- **Rendimiento de las consultas de práctica:** no se hicieron pruebas de carga. Solo hay un test que confirma que la consulta de pendientes puede usar `review_states_due_idx`.
- **Los reportes no tienen pantalla de revisión.** Quedan en la base para consultarlos con SQL (`exercise_reports` por `created_at`); un panel de administración está fuera del MVP.

### Próximos pasos (Fase 7, a confirmar)

- Evaluación PWA (manifest, service worker, lectura offline) y Web Push si es viable.
- Despliegue: cómo se sirve el frontend y sus cabeceras, HTTPS, backups y restauración (`docs/operations/deployment.md`, `backup-restore.md`).
- Revisión de costes y dependencias; verificar que la API sirve a clientes móviles.

## Fase 7 — PWA y preparación para despliegue (2026-10-20)

> Rama `fase-7-pwa-despliegue`, creada sobre `fase-6-integracion` (la Fase 6 todavía no estaba fusionada en `main`).

### Entregables

- **PWA** ([ADR-0017](../architecture/decisions/ADR-0017-pwa-y-web-push.md)):
  - Instalable: manifest e íconos 192/512, *maskable* y de Apple.
  - Service worker escrito a mano, sin dependencias. La interfaz funciona sin conexión y las lecturas (biblioteca, progreso, perfil) se ven con la última copia.
  - Nunca guarda escrituras. La copia de datos se borra al salir, al eliminar la cuenta o ante un 401.
  - Practicar sin conexión no está disponible y la pantalla explica por qué.
- **Web Push con resumen diario** ([notifications.md](../domain/notifications.md)):
  - Tabla `push_subscriptions` con las claves cifradas (AES-256-GCM) y `user_preferences.last_reminder_on`.
  - Endpoints `/push/config` y `/push-subscriptions` (con prueba).
  - Solo URLs de servicios de push conocidos (anti-SSRF).
  - Aviso a la hora local elegida, fuera del horario silencioso, uno por día, solo con pendientes y sin palabras en el texto.
  - Pantalla con consentimiento explícito, horario, prueba y desactivar.
  - Al salir se quita la suscripción del navegador. Sin claves VAPID todo queda apagado y la interfaz lo dice.
- **Producción** ([ADR-0018](../architecture/decisions/ADR-0018-despliegue-un-servidor.md), [deployment.md](../operations/deployment.md)):
  - Imágenes `prod` y `compose.prod.yaml` con Caddy: HTTPS automático, CSP y cabeceras de la página, `/api` al backend.
  - PostgreSQL en una red interna y migraciones en un paso de un solo uso. `.env.prod.example` y `make prod-*`.
- **Backups** ([backup-restore.md](../operations/backup-restore.md)): `scripts/backup.sh` y `scripts/restore.sh` (con `--check`), probados con una pérdida y restauración reales.
- **Smoke test de despliegue:** `make smoke URL=…`.
- **Clientes móviles:** el recorrido completo de una app funciona solo con Bearer, sin cookies, CSRF ni redirecciones (test nuevo).
- **Costes y dependencias:** [costs-and-dependencies.md](../operations/costs-and-dependencies.md) cubre unos 7–14 USD/mes de infraestructura más ≈ 0,15 USD de IA por usuario activo, licencias y actualizaciones pendientes.
- **Documentación:**
  - ADR-0017 y ADR-0018.
  - `docs/database/` completa para la tabla y la columna nuevas, y `api-contracts.md`.
  - Revisión de la Fase 7 en [privacidad y amenazas](../security/privacy-and-threat-model.md#revisión-de-la-fase-7).
  - Variables de entorno, `testing.md`, `local-setup.md`, requisitos y flujos.

### Comandos ejecutados y resultados reales

| Comando | Resultado |
|---------|-----------|
| `make contracts` | ✅ OpenAPI y tipos regenerados; sin diferencias pendientes |
| `make lint` / `make typecheck` | ✅ sin problemas en los tres componentes |
| `make test-backend` | ✅ **168 tests** (149 antes): cifrado, anti-SSRF, política del resumen, variables de push |
| `make test-backend-e2e` | ✅ **277 tests** (264 antes): notificaciones, cliente móvil, restricciones nuevas |
| `make test-language` | ✅ 181 tests (sin cambios en esta fase) |
| `make test-frontend` | ✅ **64 tests** (57 antes): notificaciones, service worker, práctica sin conexión |
| `make test-e2e` | ✅ **5 tests** en 46 s (más el nuevo de la PWA contra el build de producción) |
| `prisma migrate dev --create-only` después de la migración nueva | ✅ vacía (descartada) |
| `pnpm audit --prod` (backend y frontend) | ✅ sin vulnerabilidades conocidas (con `web-push`) |
| `docker compose -f compose.prod.yaml … build` | ✅ las cuatro imágenes: backend 847 MB, language-ai 367 MB, web 84 MB (y `migrate`, solo para el despliegue) |
| `compose.prod.yaml` con `SITE_ADDRESS=localhost` | ✅ `migrate` aplicó 3 migraciones y sembró idiomas; los servicios `healthy`; HTTPS en 8443 y redirección 308 desde HTTP |
| `curl` de la página, assets, `sw.js`, manifest y API | ✅ CSP, HSTS, `nosniff`, `COOP` y `Permissions-Policy` en la página; assets `immutable` con zstd; `sw.js` `no-cache`; `/api/docs` 404 |
| `make smoke URL=https://localhost:8443` (con `SMOKE_IGNORE_HTTPS_ERRORS=1`) | ✅ sin errores de CSP, axe sin violaciones, service worker y demo con cookie `httpOnly` + `Secure` |
| `scripts/backup.sh` → `restore.sh --check` → borrar el vocabulario → `restore.sh` | ✅ backup de 68 KB; la prueba contó 3 migraciones, 1 usuario y 10 palabras; después de borrar las 10, la restauración las devolvió y la API quedó lista |
| `docker compose up -d --build` (desarrollo) | ✅ los cuatro servicios `healthy` con la dependencia nueva y la migración aplicada |

### Problemas encontrados y corregidos

1. **`POST /push-subscriptions` sin `keys` respondía 500:** `ValidateNested` deja pasar un objeto ausente. Se agregó `IsObject` y un test.
2. **Practicar sin conexión** mostraba "No pudimos conectarnos con el servidor" en lugar de explicar que hace falta conexión.
3. **Consultas en pausa sin conexión:** con el modo por defecto de TanStack Query no se llegaba al service worker. Se cambió a `offlineFirst` y las escrituras fallan enseguida.
4. **Caddyfile:** `email` sin valor por defecto y la sintaxis del filtro de logs; se validó con `caddy validate`.
5. **Scripts de backup:** no aceptaban una ruta absoluta para el archivo de variables.
6. **El smoke test con certificado local** no registraba el service worker: hace falta `--ignore-certificate-errors`, que solo se activa con `SMOKE_IGNORE_HTTPS_ERRORS=1`.

### Limitaciones

- **No se desplegó en un servidor público:** no hay dominio ni servidor contratados. Todo lo de producción se probó con `localhost` y certificado local.
- **Entrega real de Web Push sin probar:** Chromium sin interfaz no admite suscribirse (`permission denied`). La lógica está probada con el emisor simulado; la prueba manual está en `deployment.md`.
- **Login con el Google real y `make eval-language` con el proveedor elegido:** siguen pendientes, porque necesitan credenciales.
- **Imagen del backend de 847 MB:** `@prisma/client` arrastra la CLI de Prisma como dependencia *peer*. Reducirla queda como mejora.
- **Un solo servidor**, sin alta disponibilidad (ADR-0018); el rate limiting y las tareas programadas siguen en memoria.
- **Pendientes de etapas anteriores:** la importación CSV, la pantalla para revisar reportes, la prueba con lector de pantalla real y la corrección de calificaciones por ejercicios reportados.
- **`web-push`** no publica versiones desde enero de 2024 (está detrás de un adaptador). **NestJS 12** quedó disponible: actualización mayor a planificar aparte.

### Próximos pasos (a confirmar)

El plan de implementación termina en esta fase. Para lanzar:

1. Contratar el servidor y el dominio, crear el OAuth client de Google y elegir el proveedor de IA. Correr `make eval-language` con ese proveedor.
2. Desplegar con [deployment.md](../operations/deployment.md), programar los backups con copia externa y correr el smoke test.
3. Probar a mano el login real y las notificaciones (escritorio y iPhone con la PWA instalada).
4. Términos de uso y política de privacidad (con asesoramiento legal) antes de abrir el registro.

### Ajustes posteriores (2026-10-20)

Pedidos después de revisar la fase: "las notificaciones no funcionan en localhost" y "optimizar la imagen del backend".

- **Notificaciones:**
  - El problema no se pudo reproducir en el entorno del agente: ni el Chromium con interfaz ni el headless tienen servicio de push.
  - Sí se reprodujo un problema de diagnóstico: si el envío fallaba, la pantalla decía "No encontramos un navegador activo" y el backend no registraba nada.
  - Ahora el backend registra cada falla (servicio, código HTTP y respuesta, sin la URL) y la prueba informa enviados, fallidos, anulados y el motivo. La interfaz explica la causa: claves VAPID rechazadas, problema de red, Brave o Chromium sin servicio de push, y qué revisar si "llegó" pero no aparece (permisos del sistema operativo, "No molestar").
  - Además, la suscripción espera al service worker activo, una suscripción creada con otras claves VAPID se reemplaza al activar, y `VAPID_SUBJECT` exige un `mailto:` válido (`pnpm push:keys` ya no imprime un valor de ejemplo que se pudiera copiar tal cual). Guía en [troubleshooting.md](troubleshooting.md#las-notificaciones-no-llegan-web-push).
  - **Verificado contra FCM real** desde el contenedor de desarrollo y desde el de producción: con una suscripción inventada, FCM respondió 410 (anulada). Eso confirma que la firma VAPID y la conexión del backend funcionan: con claves rechazadas habría respondido 401/403. Falta la prueba con un navegador real (la tuya).
- **Imagen del backend:** de **847 MB a 428 MB**. `node_modules` pasó de 402 MB a 82 MB con `scripts/prune-prod-deps.mjs`, y la imagen final no tiene npm, npx, corepack ni yarn. Verificado: el stack de producción local queda `healthy`, el recorrido de la API (demo, traducción, vocabulario, práctica, intento, reporte, progreso, exportación, push) responde bien sin errores en el log, y el smoke test pasa.

| Comando | Resultado |
|---------|-----------|
| `make lint` / `make typecheck` | ✅ |
| `make test-backend` | ✅ 168 tests |
| `make test-backend-e2e` | ✅ 278 tests |
| `make test-frontend` | ✅ 67 tests (una corrida intermitente con 2 fallas por tiempo de espera de `findBy` bajo carga; las dos siguientes, sin fallas) |
| `make test-e2e` | ✅ 5 tests |
| Stack de producción local + smoke | ✅ |

