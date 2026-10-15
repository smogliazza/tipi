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
