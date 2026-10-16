# Privacidad y modelo de amenazas

> Estado: aprobado (Fase 0); revisado al cerrar la Fase 2 (ver [Revisión de la Fase 2](#revisión-de-la-fase-2)). Se revisa de nuevo al final de las Fases 4, 6 y 7.

## Inventario de datos personales

| Dato | Dónde | Para qué | Retención |
|------|-------|----------|-----------|
| Email, nombre, foto (de Google) | `users`, `oauth_accounts` | Identificar la cuenta y mostrar el perfil | Hasta que se elimine la cuenta |
| `sub` de Google | `oauth_accounts` | Vincular el login | Ídem |
| Hash del token de sesión, user agent | `auth_sessions` | Sesiones revocables, lista de dispositivos | Purga 30 días después de vencer o revocarse |
| Zona horaria, preferencias | `users`, `user_preferences` | Mostrar fechas y configurar la práctica | Hasta eliminar la cuenta |
| Vocabulario, notas, ejemplos | `vocabulary_*` | Función principal | Hasta que la persona lo borre o elimine la cuenta |
| Respuestas a ejercicios | `review_attempts` | Planificación e historial | Hasta eliminar la cuenta |
| Consultas de traducción (sin usuario) | `translation_cache` | Ahorrar coste y latencia | 30 días |
| Metadatos de llamadas a proveedores | `provider_usage_logs` | Coste y fiabilidad | 90 días; `user_id` se anula al borrar la cuenta |
| Logs de aplicación | stdout del contenedor | Diagnóstico | Según el alojamiento (objetivo ≤ 14 días) |

**No se guarda:** dirección IP en la base, contraseñas, prompts completos, claves de proveedores, contenido de menores, datos de pago.

## Qué se envía a terceros

| Tercero | Qué recibe | Cuándo |
|---------|-----------|--------|
| Google (OAuth) | El flujo de login estándar | Al iniciar sesión |
| Proveedor de IA/traducción | El término o frase a traducir, idiomas, nivel y, para ejercicios, el término con su significado y ejemplos. **Nunca** IDs, emails ni nombres de usuario. | Al traducir y generar contenido |

La política de datos de cada proveedor (retención, uso para entrenamiento) se documenta en la evaluación de la Fase 4 y se elige la opción que no use datos para entrenar cuando el proveedor lo permita.

## Derechos de la persona usuaria

- **Eliminar cuenta:** `DELETE /api/v1/me` borra en cascada todos sus datos (P1-07, implementado en la Fase 2).
- **Exportar datos:** exportación CSV/JSON del vocabulario e historial (P1-04, Fase 6). Hasta entonces, se documenta como pendiente.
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
