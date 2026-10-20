/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';

/**
 * Variables públicas (VITE_*) del .env de la raíz del monorepo.
 *
 * No se usa `envDir: '..'`: Vite toma el `NODE_ENV` de cualquier .env que lea, y el de la
 * raíz trae `NODE_ENV=development` (es del backend). Con eso, `vite build` empaquetaba las
 * versiones de desarrollo de React. Acá solo se leen las claves VITE_*; las variables ya
 * definidas en el entorno (Docker Compose, CI) tienen prioridad.
 */
function publicRootEnv(): Record<string, string> {
  const path = resolve(import.meta.dirname, '../.env');
  const fromFile = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...fromFile, ...process.env })) {
    if (key.startsWith('VITE_') && typeof value === 'string') {
      merged[key] = value;
    }
  }
  return merged;
}

export default defineConfig(() => {
  const env = publicRootEnv();
  const proxyTarget = env.VITE_DEV_API_PROXY_TARGET || 'http://localhost:3000';

  return {
    plugins: [react(), tailwindcss()],
    define: Object.fromEntries(
      Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
    ),
    server: {
      port: 5173,
      strictPort: true,
      // Mismo origen en desarrollo: la cookie de sesión es de primera parte (ADR-0005).
      proxy: { '/api': { target: proxyTarget, changeOrigin: false } },
    },
    preview: { port: 4173 },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
      // El E2E corre con Playwright (`pnpm test:e2e`).
      exclude: [...configDefaults.exclude, 'tests/e2e/**'],
    },
  };
});
