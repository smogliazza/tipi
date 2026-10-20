# ADR-0016 — E2E con la aplicación real y Google simulado

- Estado: Aceptado
- Fecha: 2026-10-20

## Contexto

La Fase 6 pide un test E2E con Playwright del recorrido completo, con proveedores demo y **Google simulado**. Regla de [testing.md](../../development/testing.md): ningún test automático llama a Google ni a proveedores de IA. Los tests de integración del backend (Fase 2) ya simulan Google, pero reemplazando la clase `GoogleIdentityProvider` dentro del proceso de Jest. Un E2E en el navegador corre contra el backend real, en otro proceso, así que no puede usar ese reemplazo.

## Opciones consideradas

1. **Interceptar las rutas `/api/v1/auth/*` en el navegador** (`page.route`). No prueba el backend: el login, la cookie y el CSRF quedan sin probar.
2. **Un "login de pruebas" en el backend** que cree una sesión sin OAuth. Agrega una puerta de entrada que en producción sería un riesgo grave y no prueba el flujo real.
3. **Un servidor OIDC simulado con las mismas rutas que Google**, y una variable que solo cambia de dónde salen la pantalla de autorización, el endpoint de tokens y las claves públicas.

## Decisión

Opción 3.

- `GOOGLE_OAUTH_TEST_BASE_URL` (opcional) reemplaza `accounts.google.com` por el servidor simulado en la URL de autorización y en los `endpoints` de `OAuth2Client` (`/token` y `/oauth2/v1/certs`). Todo lo demás es igual: `state` firmado, PKCE S256, `nonce`, `email_verified` y la verificación del `id_token` con `google-auth-library` (firma RS256, `iss`, `aud`, `exp`).
- **Prohibida en producción:** con `NODE_ENV=production` el esquema de entorno la rechaza y el backend no arranca (test en `env.schema.spec.ts`). No aparece en `.env.example` ni en `compose.yaml`.
- `frontend/tests/e2e/support/fake-google.mjs` (solo Node, sin dependencias): pantalla para elegir la cuenta, `code` de un solo uso, verificación de `code_verifier`, `client_id`, `client_secret` y `redirect_uri`, y un `id_token` firmado con una clave RSA generada al arrancar.
- `playwright.config.ts` levanta los cuatro procesos en puertos propios (Google 4011, language-ai 8011, backend 3011, frontend 5181), con el servicio lingüístico **siempre en demo** aunque el `.env` tenga un proveedor real, secretos generados en cada corrida y una base propia `tipi_e2e` que prepara `backend/scripts/prepare-e2e-db.ts` (exige el sufijo `_e2e`).

## Consecuencias

- El E2E recorre el mismo código de login que producción, salvo el origen de las claves.
- El E2E necesita PostgreSQL en `localhost:5432`, `uv` y pnpm; tarda unos 35 s después de compilar. En CI corre en un job aparte (`.github/workflows/ci.yml`).
- La verificación contra el Google real sigue pendiente hasta tener un OAuth client (ver [privacidad y amenazas](../../security/privacy-and-threat-model.md)).
