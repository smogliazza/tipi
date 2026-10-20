# Privacidad y modelo de amenazas

> Estado: aprobado (Fase 0); revisado al cerrar la Fase 2 ([Revisión de la Fase 2](#revisión-de-la-fase-2)), completo al cerrar la Fase 6 ([Revisión de la Fase 6](#revisión-de-la-fase-6)) y para el despliegue en la Fase 7 ([Revisión de la Fase 7](#revisión-de-la-fase-7)). Se revisa de nuevo antes de abrir el registro al público y ante cualquier integración nueva.

## Inventario de datos personales

| Dato | Dónde | Para qué | Retención |
|------|-------|----------|-----------|
| Email, nombre, foto (de Google) | `users`, `oauth_accounts` | Identificar la cuenta y mostrar el perfil | Hasta que se elimine la cuenta |
| `sub` de Google | `oauth_accounts` | Vincular el login | Ídem |
| Hash del token de sesión, user agent | `auth_sessions` | Sesiones revocables, lista de dispositivos | Purga 30 días después de vencer o revocarse |
| Zona horaria, preferencias | `users`, `user_preferences` | Mostrar fechas y configurar la práctica | Hasta eliminar la cuenta |
| Vocabulario, notas, ejemplos | `vocabulary_*` | Función principal | Hasta que la persona lo borre o elimine la cuenta |
| Respuestas a ejercicios | `review_attempts` | Planificación e historial | Hasta eliminar la cuenta |
| Suscripciones Web Push (URL del servicio de push, claves cifradas, navegador) | `push_subscriptions` | Mandar el resumen diario | Hasta desactivar, cerrar sesión en el navegador, cerrar todas las sesiones o eliminar la cuenta; se borran solas si el navegador las anula |
| Copia offline de lecturas (vocabulario, progreso, perfil) | Cache Storage del navegador (`tipi-data`) | Ver la biblioteca sin conexión | Hasta cerrar sesión, eliminar la cuenta o un 401 |
| Backups de la base | `BACKUP_DIR` en el servidor + almacenamiento externo | Recuperación ante desastres | 14 días locales; la copia externa según su política (documentar al contratarla) |
| Reportes de ejercicios (motivo y comentario opcional) | `exercise_reports` | Retirar contenido defectuoso y revisarlo | Hasta eliminar la cuenta o la palabra |
| Consultas de traducción (sin usuario) | `translation_cache` | Ahorrar coste y latencia | 30 días |
| Metadatos de llamadas a proveedores | `provider_usage_logs` | Coste y fiabilidad | 90 días; `user_id` se anula al borrar la cuenta |
| Logs de aplicación | stdout del contenedor | Diagnóstico | Según el alojamiento (objetivo ≤ 14 días) |

**No se guarda:** dirección IP en la base, contraseñas, prompts completos, claves de proveedores, contenido de menores, datos de pago.

## Qué se envía a terceros

| Tercero | Qué recibe | Cuándo |
|---------|-----------|--------|
| Google (OAuth) | El flujo de login estándar | Al iniciar sesión |
| Servicio de push del navegador (Google FCM, Mozilla, Apple, Microsoft) | Un aviso cifrado de extremo a extremo (RFC 8291) con "Tenés N palabras para repasar". Nunca palabras, nombre ni email | Una vez por día, si la persona activó las notificaciones |
| Let's Encrypt | El dominio, para emitir el certificado | Al desplegar y renovar |
| Proveedor de IA/traducción | El término o frase a traducir, idiomas, nivel y, para ejercicios, el término con su significado y ejemplos. **Nunca** IDs, emails ni nombres de usuario. | Al traducir y generar contenido |

La política de datos de cada proveedor (retención, uso para entrenamiento) se documenta en la evaluación de la Fase 4 y se elige la opción que no use datos para entrenar cuando el proveedor lo permita.

## Derechos de la persona usuaria

- **Eliminar cuenta:** `DELETE /api/v1/me` borra en cascada todos sus datos (P1-07, implementado en la Fase 2).
- **Exportar datos:** `GET /api/v1/me/export` (Fase 6), desde Configuración → "Descargar tus datos". JSON con todo lo que la persona aportó o generó (cuenta, preferencias, vocabulario con ejemplos y estado de repaso, respuestas, sesiones, reportes y dispositivos) o CSV del vocabulario. Formato en [api-contracts.md](../architecture/api-contracts.md#usuario-y-preferencias). No incluye hashes de sesión ni metadatos internos. La importación (P1-04) queda para después del MVP.
- **Cerrar sesiones:** por dispositivo o en todos.

## Menores

- El MVP es para adultos y jóvenes; **no** hay perfiles infantiles ni se recogen datos escolares.
- Antes de cualquier prueba con menores o integración con Plan Ceibal: evaluación legal (normativa uruguaya de protección de datos y la que corresponda), consentimiento de responsables, minimización, retención y controles específicos, con asesoramiento.
- Los términos de uso indicarán una edad mínima, a definir con asesoramiento legal.

## Modelo de amenazas (resumen STRIDE)

| Amenaza | Ejemplo | Mitigación |
|---------|---------|-----------|
| **Suplantación** | Robo de cookie de sesión | `httpOnly`, `Secure`, `SameSite=Lax`, HTTPS obligatorio en producción, sesiones revocables, expiración deslizante y absoluta. |
| Suplantación | Falsificar identidad en el callback OAuth | `state` + PKCE + `nonce`; verificación del `id_token` con las claves de Google; `email_verified` obligatorio. |
| Suplantación | Llamar al servicio lingüístico directamente | No expuesto a Internet + token de servicio. |
| **Manipulación** | CSRF en escrituras | Cookie `SameSite=Lax` + token *double submit* en `X-CSRF-Token`. |
| Manipulación | Modificar vocabulario de otro usuario (IDOR) | Toda consulta filtra por `user_id` del contexto autenticado; 404 para recursos ajenos; FKs compuestas en la base; tests de acceso cruzado por recurso. |
| Manipulación | Reintentos que duplican intentos o adelantan repasos | Claves de idempotencia únicas; bloqueo de fila en `review_states`. |
| Manipulación | Inyección SQL | Prisma con consultas parametrizadas; prohibido `$queryRawUnsafe` (regla de lint). |
| Manipulación | *Prompt injection* a través del texto a traducir | Texto como dato delimitado, salida estructurada validada dos veces, ningún texto generado se ejecuta. |
| **Repudio** | "Yo no respondí eso" | `review_attempts` con fecha y método de evaluación; logs con `requestId`. |
| **Divulgación** | Filtrar soluciones de ejercicios antes de responder | DTO de ítem de sesión sin `solution`; test específico. |
| Divulgación | Errores con trazas o SQL | Filtro global de excepciones con formato común; detalles solo en logs. |
| Divulgación | Logs con texto de usuario | Logger con lista de campos permitidos; no se registra el cuerpo de las peticiones. |
| Divulgación | XSS mostrando contenido generado | React escapa por defecto; prohibido `dangerouslySetInnerHTML` (regla de lint); cabecera CSP. |
| **Denegación de servicio** | Abuso de traducción para generar coste | Rate limit por usuario y por día; caché; límite de tamaño de entrada; alertas por coste en `provider_usage_logs`. |
| Denegación | Proveedor de IA caído | Timeouts, errores tipados, ejercicios de respaldo. |
| **Elevación de privilegios** | Cuenta demo usada en producción para abusar | Demo deshabilitada por defecto en producción; cuentas efímeras con rate limit más estricto. |

## Cabeceras y configuración

- `helmet` en NestJS: `Content-Security-Policy` (sin `unsafe-inline` para scripts), `Strict-Transport-Security` en producción, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`.
- CORS: deshabilitado por defecto (mismo origen). Si se sirve el frontend desde otro dominio, lista explícita en `CORS_ALLOWED_ORIGINS`, nunca `*` con credenciales.
- Secretos solo en variables de entorno o gestor de secretos; `.env.example` sin valores reales; el backend valida al arrancar que las variables obligatorias existan y se niega a arrancar con mensajes claros.
- Dependencias: `pnpm audit` / `pip-audit` en CI; actualizaciones con Dependabot o Renovate.

## Revisión de seguridad por fase

| Fase | Revisión |
|------|---------|
| 2 | Flujo OAuth, cookies, CSRF, aislamiento por usuario con tests. |
| 4 | Contrato interno, *prompt injection*, datos enviados a proveedores. |
| 6 | Revisión completa de esta tabla, cabeceras, dependencias, accesibilidad. |
| 7 | HTTPS, backups, Web Push (cifrado de claves de suscripción), despliegue. |

## Revisión de la Fase 2

Estado de las mitigaciones de autenticación, sesiones y aislamiento, con la prueba que las respalda (`backend/test/`).

| Amenaza | Mitigación implementada | Verificación |
|---------|------------------------|--------------|
| Robo de cookie de sesión | `tipi_session` `httpOnly`, `SameSite=Lax`, `Path=/api`, `Secure` en producción; en la base solo el SHA-256; vencimiento deslizante (30 d) y absoluto (90 d); revocación inmediata | `auth/google-oauth.e2e-spec.ts`, `auth/sessions.e2e-spec.ts` |
| Callback OAuth falsificado | `state` en cookie firmada de 10 min (comparación en tiempo constante), PKCE S256, `nonce`, `email_verified`; el `id_token` lo verifica `google-auth-library` | e2e con Google simulado (state alterado/vencido, nonce distinto, PKCE incorrecto, email sin verificar); vector RFC 7636 en unitarios |
| Redirección abierta tras el login | `returnTo` solo rutas relativas (sin `//`, `\`, esquemas ni caracteres de control) | unitarios de `sanitizeReturnTo` + e2e |
| CSRF en escrituras | Double submit `X-CSRF-Token` = cookie `tipi_csrf` en toda escritura autenticada por cookie | e2e (sin token, token distinto, Bearer sin CSRF) |
| *Login CSRF* con la cuenta demo | `POST /auth/demo` exige `Content-Type: application/json` | e2e (formulario → 415) |
| Fijación de sesión | Cada login crea un token nuevo y revoca la sesión previa del navegador | e2e |
| IDOR en sesiones y preferencias | Consultas filtradas por el usuario autenticado; recurso ajeno → 404 | e2e de acceso cruzado (sesiones, preferencias, `logout-all`, eliminación de cuenta) |
| Cuenta deshabilitada | Sesiones rechazadas con `403 account_disabled`; login rechazado | e2e |
| Divulgación en errores | Filtro global: formato común, sin trazas; `details` sin los valores enviados; JSON mal formado sin mensajes del parser | e2e |
| Divulgación en logs | `nestjs-pino` registra solo método, ruta sin query, estado y `requestId` | verificado en los logs del contenedor |
| Abuso de login / demo | Límite por IP en rutas de login (`RATE_LIMIT_LOGIN_PER_MINUTE`), general por usuario; cuentas demo de 24 h purgadas cada hora | e2e (429 + `Retry-After`; purga) |
| Inyección SQL | Prisma parametrizado; regla de ESLint que prohíbe `$queryRawUnsafe` / `$executeRawUnsafe` | lint |
| Cabeceras | `helmet`: CSP con `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, HSTS en producción; sin `X-Powered-By`; sin CORS salvo `CORS_ALLOWED_ORIGINS` | e2e |
| Dependencias | `pnpm audit --prod`: sin vulnerabilidades conocidas en backend y frontend (2026-10-16), después de forzar `js-yaml ≥ 5.4.1` (dependencia de `@nestjs/swagger`, aviso moderado GHSA-r3ph-w7gj-g6xm) | `pnpm audit --prod` |

**Pendiente o aceptado:**

- La verificación criptográfica real del `id_token` (firma, `iss`, `aud`, `exp`) depende de `google-auth-library` y no se probó contra Google: no hay credenciales en el entorno del agente. Hay que probar el login real al configurar un OAuth client.
- Los contadores de rate limiting viven en memoria: con varias instancias, cada una tiene su propio límite (ADR-0012).
- `pip-audit` del servicio Python y la automatización de auditorías en CI quedan para la Fase 6.

## Revisión de la Fase 6

Revisión completa de la tabla STRIDE, las cabeceras, las dependencias, el aislamiento, los fallos de proveedor y la accesibilidad. Fecha: 2026-10-20.

### Amenazas

| Amenaza | Estado | Verificación |
|---------|--------|--------------|
| Robo de cookie de sesión | Sin cambios desde la Fase 2. Cookie `httpOnly`, `SameSite=Lax`, `Path=/api`, `Secure` en producción. | `auth/sessions.e2e-spec.ts`; el E2E comprueba que después de "Cerrar sesión" la API responde 401 |
| Callback OAuth falsificado | Sin cambios. El flujo completo (state, PKCE S256, nonce, verificación RS256 del `id_token`) ahora también corre en el navegador contra el backend real, con Google simulado ([ADR-0016](../architecture/decisions/ADR-0016-e2e-google-simulado.md)). La variable `GOOGLE_OAUTH_TEST_BASE_URL` se rechaza en producción. | `frontend/tests/e2e/journey.spec.ts`; `env.schema.spec.ts` |
| Llamar al servicio lingüístico directamente | Sin cambios: red interna + `X-Internal-Token`. | `services/language-ai/tests/contract` |
| CSRF en escrituras | `POST /exercise-reports` pasa por el mismo guard. La exportación es `GET` y sin efectos: otro sitio no puede leer la respuesta (sin CORS). | e2e de reportes con sesión web (envía `X-CSRF-Token`) |
| IDOR | Revisados todos los endpoints con identificador. Se agregaron pruebas de acceso cruzado para `POST /practice-sessions/{id}/finish`, `GET /practice-sessions/{id}/summary` y `POST /exercise-reports`; la exportación solo lee datos del usuario autenticado. | `practice.e2e-spec.ts`, `export.e2e-spec.ts` |
| Reintentos que duplican | Reportar dos veces (o a la vez) devuelve el reporte original: único `(user_id, exercise_id)`. | `practice.e2e-spec.ts`, `constraints.e2e-spec.ts` |
| Inyección SQL | Sin `$queryRawUnsafe`. El único SQL armado a mano es `CREATE DATABASE` del script del E2E, con un nombre validado por `^[a-z0-9_]+_e2e$`. | lint; `prepare-e2e-db.spec.ts` |
| Inyección de fórmulas en el CSV exportado | Celdas que empiezan con `=`, `+`, `-`, `@`, tabulación o retorno de carro llevan `'` adelante. | `csv.spec.ts`, `export.e2e-spec.ts` |
| *Prompt injection* | Sin cambios desde la Fase 4. | `services/language-ai/tests/contract` |
| Filtrar soluciones | El ítem de sesión agrega `reported` (booleano) y nada más. | `practice.e2e-spec.ts` (sin `solution` en la respuesta) |
| Divulgación en la exportación | Sin `token_hash`, `idempotency_key`, `term_normalized`, ids de proveedor ni métricas internas. `Cache-Control: no-store` para que no quede en cachés compartidas. | `export.e2e-spec.ts` |
| Logs con texto de usuario | Los comentarios de los reportes no se registran (el logger solo anota método, ruta, estado y `requestId`). | revisión de código |
| XSS | Los comentarios y el contenido generado se muestran como texto (React). Sigue prohibido `dangerouslySetInnerHTML` por lint. | lint |
| Abuso de coste / carga | Exportación: 10 por hora por persona (recorre todos sus datos). | `export.e2e-spec.ts` (429 con `Retry-After`) |
| Proveedor de IA caído o que no sabe responder | Sin cambios: errores tipados, reintento acotado y ejercicios de respaldo. En el E2E, una palabra que el demo no conoce sale como "Ejercicio simple" y una traducción fuera del diccionario demo muestra el aviso, sin inventar. | `translations.e2e-spec.ts`, `practice.e2e-spec.ts`, E2E |
| Cuenta demo en producción | Sin cambios. | `env.schema.spec.ts` |

### Cabeceras

`helmet` sin cambios: CSP `default-src 'self'; script-src 'self'; frame-ancestors 'none'; object-src 'none'`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS en producción (`auth/demo-and-platform.e2e-spec.ts`). Esa CSP cubre las respuestas de la API. **Pendiente para la Fase 7:** la página del frontend en producción la sirve otro proceso (todavía sin definir) y necesita sus propias cabeceras; en desarrollo la sirve Vite, que no las agrega.

### Dependencias (2026-10-20)

| Componente | Comando | Resultado |
|------------|---------|-----------|
| Backend (producción) | `pnpm audit --prod` | Sin vulnerabilidades conocidas |
| Backend (todo) | `pnpm audit` | 1 moderada en `sprintf-js` ≤ 1.1.3 (GHSA-hp3w-g68c-fv3c), solo en desarrollo: llega por `jest` → `babel-plugin-istanbul` → `js-yaml@3` → `argparse`. No hay versión corregida; no se usa con datos externos. **Aceptada.** |
| Frontend | `pnpm audit --prod` y `pnpm audit` | Sin vulnerabilidades conocidas |
| Servicio lingüístico | `uvx pip-audit` sobre `uv export --frozen --no-dev` | Sin vulnerabilidades conocidas |

Las auditorías de producción ahora corren en CI (`.github/workflows/ci.yml`) y fallan el build.

### Accesibilidad

- Cada pantalla del recorrido pasa axe (WCAG 2.1 A y AA, incluido contraste) en el E2E: portada, bienvenida, panel con traducción, biblioteca, práctica, reporte, resumen, configuración y progreso. El recorrido demo se repite en un celular (Pixel 7) con tema oscuro.
- Un recorrido solo con teclado: entrar a la demo, traducir con Enter, ir a Practicar, elegir la opción con las flechas y responder. El foco pasa al resultado.
- Las pantallas siguen con su auditoría axe en los tests unitarios (Vitest).
- No se probó con lectores de pantalla reales (NVDA, VoiceOver). Queda recomendado antes del lanzamiento.

### Pendiente o aceptado

- Login real con Google: sigue sin probarse contra Google (no hay credenciales en el entorno del agente).
- Contadores de rate limiting en memoria (ADR-0012): con varias instancias, cada una tiene su propio límite.
- Cabeceras de la página del frontend en producción: Fase 7.
- Un reporte no corrige la calificación de una respuesta evaluada con una solución equivocada (se evalúa en una fase posterior).

## Revisión de la Fase 7

Despliegue, HTTPS, backups, PWA y Web Push. Fecha: 2026-10-20.

| Amenaza | Mitigación | Verificación |
|---------|-----------|--------------|
| Tráfico sin cifrar / *downgrade* | Caddy con HTTPS automático, redirección 80 → 443, HSTS de un año en la página y en la API; cookies `Secure` en producción | Stack de producción local: `curl` (308 a HTTPS, cabeceras) y smoke test (cookie `httpOnly` + `Secure`) |
| XSS / *clickjacking* en la página | CSP de la página en Caddy (`script-src 'self'`, sin scripts inline; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` y `form-action 'self'`), `nosniff`, `COOP`, `Permissions-Policy`. El `index.html` del build no tiene scripts inline | `curl` + smoke test: ningún error de CSP en consola |
| Exposición de servicios internos | Solo Caddy publica puertos. PostgreSQL en una red `internal` (sin salida); language-ai sin puertos; `/api/docs` apagado | `compose.prod.yaml`; smoke test (`/api/docs` → 404) |
| Contenedores con privilegios | Backend con usuario `node` y language-ai con un usuario de sistema; sin herramientas de desarrollo en las imágenes `prod` | Dockerfiles |
| Secretos filtrados | Solo en `.env.prod` (600, ignorado por git) o en un gestor; logs de Caddy sin query strings, cookies, `Authorization` ni `X-CSRF-Token` | `.gitignore`, Caddyfile |
| Pérdida de datos | Backup diario en formato custom, verificado con `pg_restore --list`; copia externa con versionado; restauración de prueba mensual | Backup → `--check` → borrado → restauración real (10/10 palabras) |
| Backups robados | Carpeta 700 y archivos 600; la copia externa debería cifrarse (por ejemplo `rclone crypt`) | Documentado; **el cifrado de la copia externa queda a cargo de quien la configure** |
| SSRF con Web Push | `endpoint` solo HTTPS, sin puerto ni credenciales, hacia hosts de FCM/Mozilla/Apple/Windows; `CHECK` en la base | `notifications.spec.ts` (metadata de nube, localhost, sufijos falsos) y `push.e2e-spec.ts` |
| Claves de suscripción robadas de la base | AES-256-GCM con una clave de aplicación fuera de la base; IV aleatorio por fila | `notifications.spec.ts`, `push.e2e-spec.ts` (no aparecen en claro) |
| Avisos que exponen datos en la pantalla bloqueada | El texto solo dice cuántas palabras hay; sin palabras ni nombre | `push.e2e-spec.ts` |
| Notificaciones no deseadas | Permiso pedido solo al tocar el botón, después de explicar; horario silencioso; uno por día; desactivar en un toque | `NotificationsSection.test.tsx`, `push.e2e-spec.ts` |
| Avisos de una cuenta en un navegador compartido | Al cerrar sesión se quita la suscripción del navegador; "cerrar sesión en todos los dispositivos" las borra todas | `LandingPage.test.tsx`, `push.e2e-spec.ts` |
| Datos personales en un dispositivo compartido (PWA) | Solo se guardan lecturas; se borran al cerrar sesión, al eliminar la cuenta y ante un 401 | E2E `pwa.spec.ts` (sin `tipi-data` después de salir) |
| Abuso de la notificación de prueba | 10 por hora por persona | `push.e2e-spec.ts` (429) |
| Apps móviles | El recorrido completo funciona con Bearer, sin cookies, CSRF ni redirecciones | `mobile/mobile-client.e2e-spec.ts` |

**Pendiente o aceptado:**

- **Entrega real de Web Push** (FCM, Mozilla, Apple) sin probar: Chromium sin interfaz no admite suscribirse. Prueba manual descrita en [deployment.md](../operations/deployment.md).
- **Login con el Google real:** sin probar (no hay credenciales en el entorno del agente).
- **Un solo servidor:** sin alta disponibilidad (ADR-0018). Mitigado con backups y un procedimiento de reconstrucción.
- Faltan en el servidor un firewall (solo 22, 80 y 443) y SSH solo con clave. Son parte del aprovisionamiento ([deployment.md](../operations/deployment.md)); no los gestiona el repositorio.
- Antes de abrir el registro al público: términos de uso con edad mínima y política de privacidad publicada (con asesoramiento legal; ver "Menores").

