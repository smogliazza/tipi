import { defineConfig } from 'prisma/config';
import { loadEnvFile } from './src/config/load-env-file';

// La CLI de Prisma no lee .env por sí sola: se carga el .env de la raíz del
// monorepo (si existe) sin pisar variables ya definidas en el entorno.
loadEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` no necesita conexión; las demás órdenes fallan con un
    // mensaje claro si DATABASE_URL falta.
    url: process.env.DATABASE_URL ?? '',
  },
});
