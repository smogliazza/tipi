# Solución de problemas

Problemas **reales** encontrados al construir y verificar el entorno (Fase 1, 2026-10-15), con su síntoma, causa y solución. Si encontrás uno nuevo, agregalo acá en el mismo PR que lo resuelve.

## Instalación

### Corepack no logra ejecutar pnpm 12

**Síntoma:** `pnpm -v` descarga `pnpm-12.x.tgz` y falla con `Cannot find module '…/corepack/v1/pnpm/12.x/bin/pnpm.cjs'`.

**Causa:** en el entorno verificado (Node 22.22 con su Corepack), Corepack descargó pnpm 12 pero no encontró su ejecutable. No se investigó más a fondo: pnpm 10 funciona sin problemas.

**Solución:** ya está resuelta en el repo: cada `package.json` fija `"packageManager": "pnpm@10.34.7"` y Corepack usa esa versión dentro de `backend/` y `frontend/`. Ejecutá `pnpm` siempre desde la carpeta del componente (o con `make`). Ver [ADR-0011](../architecture/decisions/ADR-0011-versiones-iniciales.md).

### Avisos de "Ignored build scripts" al instalar

**Síntoma:** `pnpm install` avisa que ignoró scripts de `prisma`, `@prisma/engines`, `esbuild`.

**Causa:** pnpm 10 no ejecuta scripts de instalación de dependencias salvo que se autoricen.

**Solución:** ya están autorizados en `pnpm.onlyBuiltDependencies` de cada `package.json`. Si agregás una dependencia que necesita su script, sumala a esa lista (no uses `pnpm approve-builds` de forma interactiva en el repo).

## Docker

### `docker info` dice que no puede conectarse al daemon

**Síntoma:** `failed to connect to the docker API at unix:///var/run/docker.sock`.

**Causa:** está instalado el cliente de Docker pero el servicio no está corriendo.

**Solución:** abrí Docker Desktop, o en Linux `sudo systemctl start docker`. (En el entorno del agente se inició a mano con `dockerd`.)

### `429 Too Many Requests` al descargar imágenes de Docker Hub

**Síntoma:** `docker compose build` falla en `FROM python:3.13-slim` con `unexpected status … 429 Too Many Requests`.

**Causa:** Docker Hub limita las descargas anónimas por IP (frecuente en redes compartidas o CI).

**Solución:** `docker login` con una cuenta gratuita (sube el límite), o descargar la imagen desde un espejo y etiquetarla con el nombre original, sin tocar los Dockerfiles:

```bash
docker pull mirror.gcr.io/library/python:3.13-slim && docker tag mirror.gcr.io/library/python:3.13-slim python:3.13-slim
docker pull mirror.gcr.io/library/node:22-bookworm-slim && docker tag mirror.gcr.io/library/node:22-bookworm-slim node:22-bookworm-slim
docker pull mirror.gcr.io/library/node:22-bookworm && docker tag mirror.gcr.io/library/node:22-bookworm node:22-bookworm
```

### `CERTIFICATE_VERIFY_FAILED` / `self-signed certificate in certificate chain` durante el build

**Síntoma:** dentro del build, `pip`, `uv` o `pnpm` fallan al descargar paquetes por un certificado no confiable.

**Causa:** la red pasa por un proxy que inspecciona TLS (habitual en redes corporativas) y su CA no está dentro de la imagen.

**Solución:** no desactives la verificación TLS. Sin modificar los Dockerfiles del repo, usá un override local que **no se versiona** y que agrega la CA a cada imagen. Con BuildKit, copiá la CA a una carpeta (`./ca/ca.crt`), generá copias de los Dockerfiles que, después de cada `FROM`, agreguen:

```dockerfile
COPY --from=ca ca.crt /opt/corporate-ca.crt
ENV SSL_CERT_FILE=/opt/corporate-ca.crt NODE_EXTRA_CA_CERTS=/opt/corporate-ca.crt PIP_CERT=/opt/corporate-ca.crt REQUESTS_CA_BUNDLE=/opt/corporate-ca.crt
```

y apuntá a ellas con un `compose.override.local.yaml` (`build.dockerfile` + `build.additional_contexts: { ca: ./ca }`): `docker compose -f compose.yaml -f compose.override.local.yaml build`. Si `SSL_CERT_FILE` apunta solo a la CA corporativa, tiene que ser un *bundle* que incluya también las raíces públicas. Así se verificaron las imágenes en el entorno del agente.

### El backend no puede ejecutar migraciones dentro de una imagen `-slim`

**Síntoma (previsto y confirmado):** la imagen `node:22-bookworm-slim` no trae `libssl`/`libcrypto`, que el motor de migraciones de Prisma necesita. Instalarlo con `apt-get` exige acceso a `deb.debian.org`, que algunas redes bloquean.

**Solución adoptada:** la imagen de **desarrollo** del backend usa `node:22-bookworm` (completa, con OpenSSL). La imagen de producción, más liviana, se define en la Fase 7.

### Un contenedor recibe variables que no le corresponden

**Síntoma:** con `env_file: .env`, todos los contenedores reciben **todo** el `.env` (por ejemplo, `language-ai` recibía `DATABASE_URL`, lo que viola [ADR-0002](../architecture/decisions/ADR-0002-nestjs-prisma-dueno-del-esquema.md)).

**Solución adoptada:** `compose.yaml` no usa `env_file`; cada servicio declara la lista explícita de variables que necesita (`environment:` con `${VAR:-}`). Si agregás una variable, sumala solo al servicio que la usa. Comprobación: `docker compose exec language-ai env | grep DATABASE_URL` no debe mostrar nada.

## Configuración

### El servicio lingüístico no arranca con el `.env` de ejemplo

**Síntoma:** `Input should be a valid number, unable to parse string as a number` para `LLM_PRICE_INPUT_PER_MTOK` (variables vacías como `LLM_PRICE_INPUT_PER_MTOK=`).

**Causa:** pydantic-settings trataba la cadena vacía como valor.

**Solución:** ya corregido (`env_ignore_empty=True`): una variable vacía equivale a no definida, igual que en el backend. Hay un test que lo cubre.

### El backend o el servicio lingüístico se niegan a arrancar

Es intencional: validan sus variables al arrancar y muestran **qué** variable falla, nunca su valor. Ejemplos reales:

```text
Configuración inválida. Revisá las variables de entorno:
  - INTERNAL_SERVICE_TOKEN: debe tener al menos 32 caracteres
```

Revisá `.env` contra `.env.example` y [environment-variables.md](../operations/environment-variables.md).

### El servicio lingüístico no arranca: «no existe el prompt …»

**Causa:** `PROMPT_VERSION_TRANSLATE`, `_SCENARIOS` o `_EXERCISES` apuntan a una versión sin archivo en `services/language-ai/app/prompts/<tarea>/`.

**Solución:** usar una versión existente (`v1`) o crear el archivo con su encabezado. Es intencional: no se cae a otra versión en silencio.

## Traducción y proveedores de IA (Fase 4)

### El traductor muestra «Modo demo» aunque configuré una clave

**Causa:** `TRANSLATION_PROVIDER` sigue en `demo` (la clave sola no cambia el adaptador), o el backend cacheó el modo hasta 30 s.

**Solución:** `TRANSLATION_PROVIDER=llm` y `CONTENT_PROVIDER=llm` con `LLM_BASE_URL` y `LLM_MODEL`, reiniciar `language-ai` y comprobar `curl http://localhost:8000/health` (`"mode": "live"`, `"translation_adapter": "openai_compatible"`). Los resultados demo ya cacheados no se sirven como reales: el adaptador es parte de la clave de la caché.

### Con un proveedor real, las traducciones fallan con `502 language_service_invalid_output`

**Causa:** el modelo devolvió dos veces una salida que no cumple el esquema o las reglas de calidad (por ejemplo, ejemplos que no contienen la palabra). Pasa más con modelos chicos o con proveedores que ignoran `response_format` (Ollama anterior a 0.5 lo ignora en silencio).

**Solución:** actualizar Ollama, probar un modelo más capaz o subir `GENERATION_MAX_RETRIES` a 2. Los logs de `language-ai` muestran cuántos problemas tuvo cada intento (nunca el texto). Para medir un modelo antes de usarlo: `make eval-language`.

### DeepSeek responde 400 o las traducciones fallan siempre

**Causa:** la API Chat Completions de DeepSeek no admite `response_format` de tipo `json_schema`, solo `json_object`.

**Solución:** `LLM_STRUCTURED_OUTPUT=json_object` (el esquema se envía en el mensaje de sistema y la salida se valida igual). Ver [ADR-0015](../architecture/decisions/ADR-0015-portabilidad-proveedor.md).

### Con Qwen3 (Ollama/vLLM) cada traducción tarda muchísimo

**Causa real (verificada):** Qwen3 "piensa" antes de responder. En CPU, con el modo de pensamiento activo, una consulta mínima tardó 25 s; con `reasoning_effort: none`, 1 s.

**Solución:** `LLM_REASONING_EFFORT=none`. Aun así, un modelo de 8B en CPU tarda del orden de minutos por traducción completa: para producción hace falta GPU.

### `docker compose` no llega a Ollama en `localhost`

**Causa:** dentro del contenedor, `localhost` es el propio contenedor.

**Solución:** `LLM_BASE_URL=http://host.docker.internal:11434/v1` (en Linux, agregar `extra_hosts: ["host.docker.internal:host-gateway"]` al servicio `language-ai` en un override local).

### Un test e2e del backend termina pero Jest no sale

**Causa real (Fase 4):** un test arrancaba un segundo servidor simulado del servicio lingüístico que nadie cerraba. `--detectOpenHandles` lo muestra como `TCPSERVERWRAP`.

**Solución:** un solo `FakeLanguageService` por archivo, arrancado en `beforeAll` y detenido en `afterAll`; los tests que crean otra app reutilizan su URL.

## Base de datos y Prisma 7

### `prisma` no encuentra `DATABASE_URL`

**Causa:** desde Prisma 7 la CLI no lee `.env` por sí sola.

**Solución:** ya resuelto: `backend/prisma.config.ts` carga el `.env` de la raíz del monorepo (sin pisar variables ya definidas). Ejecutá los comandos desde `backend/` o con `make`.

### `prisma migrate reset` no ejecuta el seeder

**Causa:** cambio de comportamiento en Prisma 7.

**Solución:** usá `make db-reset` (`pnpm db:reset`), que corre `prisma migrate reset --force` y después `prisma db seed`.

### `prisma migrate reset` se niega a correr cuando lo ejecuta un agente de IA

**Síntoma:** el comando termina con un mensaje que pide el consentimiento explícito de la persona usuaria y menciona `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`.

**Causa:** Prisma 7 detecta que lo ejecuta un agente de IA y bloquea acciones destructivas.

**Solución:** a una persona que ejecuta `make db-reset` en su terminal no le pasa. Un agente debe pedir permiso explícito a la persona usuaria antes de reiniciar la base y no esquivar la salvaguarda. Los tests de integración no reinician la base: usan `prisma migrate deploy` + `TRUNCATE` sobre `tipi_test`.

### Cambiaste una migración que ya estaba aplicada en tu base local

**Síntoma:** `prisma migrate dev` avisa que la migración fue modificada después de aplicarse y propone reiniciar.

**Solución:** solo en tu base local: `make db-reset`. Para la base de tests: `docker compose exec postgres sh -c 'dropdb -U tipi tipi_test && createdb -U tipi -O tipi tipi_test'` (o `dropdb`/`createdb` locales). **Nunca** se edita una migración aplicada en un entorno compartido: se crea una nueva ([migrations.md](../database/migrations.md)).

## Desarrollo

### `nest start --watch` dice "Found 0 errors" pero falla con `Cannot find module 'dist/main'`

**Causa:** compilación incremental de TypeScript + borrado de `dist/` al iniciar: con un `*.tsbuildinfo` viejo, `tsc` cree que no hay nada que emitir.

**Solución:** ya corregido (`"incremental": false` en `backend/tsconfig.build.json`). Si te pasa con otra configuración, borrá `backend/*.tsbuildinfo`. En Docker se veía al **reiniciar** el contenedor `backend` (el primer arranque funcionaba): si tenés una imagen construida antes de la corrección, reconstruila con `docker compose build backend`.

### `vite build` empaqueta React en modo desarrollo (bundle enorme)

**Síntoma:** el build del frontend pesa cientos de kB de más y el sourcemap incluye `react-dom.development.js`.

**Causa:** Vite toma `NODE_ENV` de cualquier `.env` que lea (lo copia a `VITE_USER_NODE_ENV`). Con `envDir: '..'` leía el `.env` de la raíz, que trae `NODE_ENV=development` para el backend.

**Solución:** ya corregido. `vite.config.ts` no usa `envDir`: lee del `.env` de la raíz solo las claves `VITE_*` y las inyecta con `define` ([ADR-0013](../architecture/decisions/ADR-0013-frontend-fase-3.md)). Para comprobarlo: `pnpm exec vite build --sourcemap` y buscar `development` en `dist/assets/*.map`.

### Un tipo generado de la API aparece como `Record<string, never>`

**Causa:** un `@ApiProperty({ nullable: true })` sin `type` en un DTO del backend: Swagger lo exporta como objeto.

**Solución:** agregar `type: String` (o el tipo que corresponda) y `make contracts`. `backend/test/openapi.e2e-spec.ts` falla si queda alguno.

### Un script con NestJS falla con `Cannot read properties of undefined (reading 'env')`

**Causa:** `tsx` compila con esbuild, que no emite los metadatos de decoradores (`emitDecoratorMetadata`); sin ellos, la inyección de dependencias de Nest recibe `undefined`. Además, con `logger: false`, `NestFactory.create` termina el proceso sin mostrar el error (`abortOnError`).

**Solución:** los scripts que construyen la aplicación Nest usan `ts-node --transpile-only` (por ejemplo, `pnpm openapi:export`). `tsx` sirve para scripts que no usan inyección de dependencias (seeders, `db-reset`). Para ver el error real, crear la app con `abortOnError: false`.

### `docs/architecture/openapi.json está al día` falla en los tests

**Causa:** cambió un controlador o un DTO y no se regeneró el contrato.

**Solución:** `make contracts` (regenera `openapi.json` y `frontend/src/lib/api/schema.d.ts`) y commitear ambos.

### `make dev` deja procesos vivos

Ctrl+C detiene los tres servicios (el `Makefile` captura la señal y termina el grupo de procesos). Si cerraste la terminal de otra forma y quedó algo escuchando en 3000, 5173 u 8000, buscá el proceso (`lsof -i :3000`) y terminalo.

## Las notificaciones no llegan (Web Push)

Desde la Fase 7 (ajustes), "Enviar una de prueba" dice qué pasó, y el backend registra cada falla con el servicio, el código HTTP y la respuesta, sin la URL de la suscripción: `docker compose logs backend | grep "servicio de push"`.

| Lo que ves | Causa probable | Qué hacer |
|------------|----------------|-----------|
| "Las notificaciones no están disponibles en este servidor" | Faltan las cuatro variables VAPID/PUSH en el `.env` o el backend no se reinició | `cd backend && pnpm push:keys`, copiar al `.env` (con un `VAPID_SUBJECT` real) y `docker compose up -d backend` |
| El backend no arranca: "VAPID_SUBJECT debe ser mailto:<email válido>…" | Se copió el valor de ejemplo | Poner `mailto:tu-email@dominio` |
| "Este navegador no tiene un servicio de notificaciones disponible" | Brave (viene apagado) o un Chromium sin servicios de Google | Brave: brave://settings/privacy → "Usar los servicios de Google para la mensajería push". Si no, probar con Chrome, Edge o Firefox |
| "rechazó las claves del servidor" (403 en el log) | Las claves VAPID se regeneraron después de activar las notificaciones | Desactivar y volver a activar (desde ahora, la app reemplaza sola una suscripción con claves viejas al activar) |
| "no pudo conectarse con el servicio de notificaciones" | El contenedor del backend no tiene salida a Internet o hay un proxy | Probar `docker compose exec backend node -e "fetch('https://fcm.googleapis.com').then(r=>console.log(r.status))"` |
| "Te mandamos una notificación de prueba" pero no aparece | El sistema operativo bloquea las notificaciones del navegador o está en "No molestar" | Windows: Configuración → Sistema → Notificaciones (permitir el navegador). macOS: Configuración del Sistema → Notificaciones → Chrome/Firefox. Revisar "No molestar"/"Asistente de concentración" |
| En iPhone no aparece "Activar notificaciones" | Web Push en iOS solo funciona con la PWA instalada y servida por HTTPS (no en `http://localhost` desde otro dispositivo) | Probar en producción o con HTTPS local, instalando la PWA (Compartir → Agregar a inicio) |

`http://localhost` cuenta como origen seguro: en Chrome, Edge y Firefox de escritorio las notificaciones funcionan en desarrollo (el service worker se registra con `?cache=off`).

## CI: "Failed to start forks worker" en los tests del frontend

**Síntoma:** `pnpm test` falla en CI antes de correr tests, con `TypeError: Cannot read properties of undefined (reading 'bind')` en `undici/lib/interceptor/decompress.js`.

**Causa:** jsdom trae `undici` 8, que exige Node ≥ 22.19 (usa `zlib.createZstdDecompress`). La CI estaba fijada en Node 22.12.

**Solución:** CI en Node 22.22 y `engines.node` en `>=22.19 <23` (frontend y backend). Las imágenes Docker ya usan `node:22`, que es más nuevo.

## `make prod-backup`: "unbound variable" o "unexpected EOF"

**Síntoma:** `./.env.prod: line 11: $3: unbound variable` (o un error de comillas) al hacer backup o restaurar.

**Causa:** hasta octubre de 2026 los scripts ejecutaban `.env.prod` con bash; un valor con `$`, comillas o espacios (por ejemplo, una contraseña) se interpretaba como código.

**Solución:** los scripts leen el archivo literalmente (`scripts/lib/env.sh`). Con una versión vieja, hacer `git pull`.
