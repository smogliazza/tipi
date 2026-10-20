/**
 * Smoke test de un despliegue (docs/operations/deployment.md): no levanta nada, apunta a una
 * URL ya publicada. No crea datos salvo una cuenta demo efímera, si la demo está habilitada.
 *
 *   SMOKE_BASE_URL=https://tipi.example.com pnpm test:smoke
 */
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.SMOKE_BASE_URL;
if (!baseURL) throw new Error('Definí SMOKE_BASE_URL (por ejemplo https://tipi.example.com).');

export default defineConfig({
  testDir: './tests/smoke',
  outputDir: './test-results/smoke',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL,
    ...devices['Desktop Chrome'],
    // Solo para un certificado local (`SITE_ADDRESS=localhost`); nunca contra un dominio real.
    ignoreHTTPSErrors: process.env.SMOKE_IGNORE_HTTPS_ERRORS === '1',
    launchOptions: {
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
        : {}),
      // Con un certificado local, Chromium solo registra el service worker con este flag.
      ...(process.env.SMOKE_IGNORE_HTTPS_ERRORS === '1' ? { args: ['--ignore-certificate-errors'] } : {}),
    },
  },
});
