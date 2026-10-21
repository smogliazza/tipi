/**
 * E2E de TIPI (docs/development/testing.md): levanta la aplicación completa en puertos propios
 * (no choca con `make up` ni `make dev`), con proveedores demo y Google simulado. Necesita
 * PostgreSQL en localhost:5432 (por ejemplo, `docker compose up -d postgres`).
 *
 *   make test-e2e        o        cd frontend && pnpm test:e2e
 *
 * Nunca llama a Google ni a proveedores reales: no gasta tokens.
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const rootEnv: Record<string, string | undefined> = existsSync(resolve(ROOT, '.env'))
  ? parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'))
  : {};

const PORTS = { google: 4011, language: 8011, backend: 3011, frontend: 5181, preview: 5182 };
const APP_URL = `http://localhost:${PORTS.frontend}`;
const GOOGLE_URL = `http://127.0.0.1:${PORTS.google}`;
const GOOGLE_CLIENT_ID = 'tipi-e2e.apps.googleusercontent.com';
const GOOGLE_CLIENT_SECRET = 'tipi-e2e-secret';

/** Base propia del E2E (el script del backend exige que termine en `_e2e`). */
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  `postgresql://${encodeURIComponent(process.env.POSTGRES_USER ?? rootEnv.POSTGRES_USER ?? 'tipi')}:${encodeURIComponent(
    process.env.POSTGRES_PASSWORD ?? rootEnv.POSTGRES_PASSWORD ?? 'tipi',
  )}@localhost:5432/tipi_e2e`;
// Secretos de un solo uso: el E2E no lee los del .env.
const INTERNAL_SERVICE_TOKEN = randomBytes(24).toString('hex');
const SESSION_COOKIE_SECRET = randomBytes(24).toString('hex');

/**
 * Web Push siempre activo en el E2E, con claves VAPID descartables (P-256, como `pnpm push:keys`):
 * así la bienvenida tiene sus 3 pasos igual en CI que en local, tenga o no claves el .env.
 */
function vapidKeys(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  const priv = privateKey.export({ format: 'jwk' });
  const raw = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(pub.x as string, 'base64url'),
    Buffer.from(pub.y as string, 'base64url'),
  ]);
  return { publicKey: raw.toString('base64url'), privateKey: priv.d as string };
}
const VAPID = vapidKeys();

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    locale: 'es-UY',
    timezoneId: 'America/Montevideo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
    // Chromium completo (headless nuevo), no el headless shell: en el shell `Notification.permission`
    // queda en `denied` aunque se conceda, y la bienvenida no ofrecería los recordatorios como a una persona.
    channel: 'chromium',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  projects: [
    { name: 'chromium', testIgnore: /pwa\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    // El recorrido demo otra vez en un celular (Pixel 7, 412 px) con tema oscuro: contraste y diseño.
    {
      name: 'movil-oscuro',
      grep: /cuenta demo/,
      testIgnore: /pwa\.spec\.ts/,
      use: { ...devices['Pixel 7'], colorScheme: 'dark' },
    },
    // PWA: contra el build de producción (el service worker solo guarda copias en producción).
    {
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORTS.preview}` },
    },
  ],
  webServer: [
    {
      name: 'google-simulado',
      command: 'node tests/e2e/support/fake-google.mjs',
      url: `${GOOGLE_URL}/health`,
      env: {
        FAKE_GOOGLE_PORT: String(PORTS.google),
        FAKE_GOOGLE_CLIENT_ID: GOOGLE_CLIENT_ID,
        FAKE_GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT_SECRET,
      },
      reuseExistingServer: false,
    },
    {
      name: 'language-ai',
      cwd: resolve(ROOT, 'services/language-ai'),
      command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${PORTS.language}`,
      url: `http://127.0.0.1:${PORTS.language}/health`,
      timeout: 120_000,
      env: {
        APP_ENV: 'test',
        INTERNAL_SERVICE_TOKEN,
        // Siempre demo, aunque el .env tenga un proveedor real configurado.
        TRANSLATION_PROVIDER: 'demo',
        CONTENT_PROVIDER: 'demo',
        LLM_BASE_URL: '',
        LLM_API_KEY: '',
        LLM_MODEL: '',
        LOG_LEVEL: 'warn',
      },
      reuseExistingServer: false,
    },
    {
      name: 'backend',
      cwd: resolve(ROOT, 'backend'),
      command: 'pnpm exec tsx scripts/prepare-e2e-db.ts && pnpm build && node dist/main.js',
      url: `http://127.0.0.1:${PORTS.backend}/api/v1/health/ready`,
      timeout: 240_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(PORTS.backend),
        APP_URL,
        FRONTEND_URL: APP_URL,
        DATABASE_URL,
        DATABASE_URL_TEST: '',
        SESSION_COOKIE_SECRET,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GOOGLE_REDIRECT_URI: `${APP_URL}/api/v1/auth/google/callback`,
        GOOGLE_MOBILE_CLIENT_IDS: '',
        GOOGLE_OAUTH_TEST_BASE_URL: GOOGLE_URL,
        DEMO_MODE: 'true',
        LANGUAGE_SERVICE_URL: `http://127.0.0.1:${PORTS.language}`,
        INTERNAL_SERVICE_TOKEN,
        SRS_LADDER: '',
        OPENAPI_ENABLED: 'false',
        CORS_ALLOWED_ORIGINS: '',
        VAPID_PUBLIC_KEY: VAPID.publicKey,
        VAPID_PRIVATE_KEY: VAPID.privateKey,
        VAPID_SUBJECT: 'mailto:e2e@example.com',
        PUSH_SUBSCRIPTION_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
        LOG_LEVEL: 'warn',
      },
      reuseExistingServer: false,
    },
    {
      name: 'frontend',
      command: `pnpm exec vite --host 127.0.0.1 --port ${PORTS.frontend} --strictPort`,
      url: `http://127.0.0.1:${PORTS.frontend}/`,
      timeout: 120_000,
      env: { VITE_API_BASE_URL: '/api/v1', VITE_DEV_API_PROXY_TARGET: `http://127.0.0.1:${PORTS.backend}` },
      reuseExistingServer: false,
    },
    {
      name: 'frontend-produccion',
      // `vite preview` usa el mismo proxy de /api que el servidor de desarrollo.
      command: `pnpm exec vite build --outDir dist-e2e --emptyOutDir && pnpm exec vite preview --outDir dist-e2e --host 127.0.0.1 --port ${PORTS.preview} --strictPort`,
      url: `http://127.0.0.1:${PORTS.preview}/`,
      timeout: 180_000,
      env: { VITE_API_BASE_URL: '/api/v1', VITE_DEV_API_PROXY_TARGET: `http://127.0.0.1:${PORTS.backend}` },
      reuseExistingServer: false,
    },
  ],
});
