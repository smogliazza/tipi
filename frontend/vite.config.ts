/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Las variables se leen del .env de la raíz del monorepo (envDir: '..').
// En Docker Compose, VITE_DEV_API_PROXY_TARGET llega por el entorno (http://backend:3000).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', 'VITE_');
  const proxyTarget = process.env.VITE_DEV_API_PROXY_TARGET || env.VITE_DEV_API_PROXY_TARGET || 'http://localhost:3000';

  return {
    envDir: '..',
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      // Mismo origen en desarrollo: la cookie de sesión será de primera parte (ADR-0005).
      proxy: { '/api': { target: proxyTarget, changeOrigin: false } },
    },
    preview: { port: 4173 },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
    },
  };
});
