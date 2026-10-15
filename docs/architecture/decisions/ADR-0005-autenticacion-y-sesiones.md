# ADR-0005 — Google OAuth y sesiones opacas revocables

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

El login es con Google, gestionado por el backend. La web necesita una sesión segura en el navegador; las futuras apps móviles necesitan tokens revocables que no dependan de cookies. Se quiere poder "cerrar sesión en todos los dispositivos" y eliminar cuentas.

## Opciones consideradas

1. **JWT de corta duración + refresh token** — sin consulta a la base por petición, pero la revocación inmediata exige listas negras y añade complejidad de rotación.
2. **Passport.js (`passport-google-oauth20`)** — popular, pero esconde el flujo, usa sesiones de Express por defecto y añade una capa más.
3. **Sesiones opacas guardadas en la base** — un token aleatorio cuyo hash se guarda en `auth_sessions`; revocar es marcar una fila. Una consulta indexada por petición, perfectamente aceptable para la escala del MVP.

Para el flujo OAuth: `google-auth-library` (librería oficial de Google) frente a `openid-client` (genérica OIDC). Ambas son buenas; la oficial reduce configuración para un solo proveedor.

## Decisión

**Sesiones opacas en la tabla `auth_sessions`** (ver [base de datos](../../database/schema.md#autenticación)) y flujo OAuth explícito con `google-auth-library`, sin Passport.

### Flujo web (Authorization Code + PKCE)

1. `GET /api/v1/auth/google/start` genera `state`, `nonce` y `code_verifier` (PKCE), los guarda en una cookie firmada `httpOnly` de 10 minutos (`tipi_oauth`) y redirige a Google.
2. `GET /api/v1/auth/google/callback`:
   - compara `state` con la cookie (si no coincide o expiró → redirige al frontend con `?authError=state_mismatch`);
   - si Google devolvió `error=access_denied` → `?authError=cancelled`;
   - intercambia el `code` con el `code_verifier`;
   - **verifica el `id_token`** (firma, `aud`, `iss`, `exp`, `nonce`) y exige `email_verified = true`. Nunca confía en email o ID enviados por el frontend;
   - busca o crea el usuario por `(provider='google', provider_account_id=sub)` en `oauth_accounts`;
   - crea una fila en `auth_sessions` y responde con cookies y redirección a `FRONTEND_URL/app`.
3. Cookies:
   - `tipi_session`: token aleatorio de 32 bytes (base64url). `httpOnly`, `SameSite=Lax`, `Secure` en producción, `Path=/api`. En la base solo se guarda `SHA-256(token)`.
   - `tipi_csrf`: token aleatorio **no** `httpOnly`. El frontend lo copia en la cabecera `X-CSRF-Token` en todo `POST/PUT/PATCH/DELETE` (patrón *double submit*). El backend rechaza escrituras autenticadas por cookie si no coinciden.
4. Expiración deslizante: 30 días desde el último uso; `last_used_at` se actualiza como máximo una vez por hora para no escribir en cada petición. Expiración absoluta: 90 días desde el login.
5. `POST /api/v1/auth/logout` revoca la sesión actual; `POST /api/v1/auth/logout-all` revoca todas las del usuario.

### Clientes móviles (preparado, se usa cuando existan las apps)

- `POST /api/v1/auth/mobile/google` con `{ idToken }` obtenido por el SDK nativo de Google. El backend verifica el token contra `GOOGLE_MOBILE_CLIENT_IDS` y emite un token opaco (`client_type = 'mobile'`) que el cliente envía como `Authorization: Bearer <token>`.
- Mismo almacenamiento, misma revocación, sin cookies ni CSRF (el token no viaja automáticamente).
- Rotación: el cliente puede llamar a `POST /api/v1/auth/token/rotate` para recibir un token nuevo y revocar el anterior.

### Cuenta demo

`POST /api/v1/auth/demo` crea una sesión para una cuenta demo efímera. Solo existe si `DEMO_MODE=true`; en `NODE_ENV=production` además exige `DEMO_MODE_ALLOW_IN_PRODUCTION=true` (decisión explícita). Ver ADR-0009.

## Consecuencias

- Revocación inmediata y "cerrar sesión en todos lados" triviales.
- Una consulta por petición a `auth_sessions` por hash (índice único). Si en el futuro pesa, se agrega caché en memoria de corta duración.
- Frontend y API deben servirse bajo el mismo sitio (en desarrollo, el proxy de Vite) para que `SameSite=Lax` funcione sin configurar CORS con credenciales entre dominios.
- El rate limiting de login se aplica a `start`, `callback`, `mobile/google` y `demo`.
