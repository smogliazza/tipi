import { PrismaPg } from '@prisma/adapter-pg';
import { loadEnvFile } from '../../src/config/load-env-file';
import { PrismaClient } from '../../src/generated/prisma/client';

/** Cliente para scripts (seeders): carga el .env de la raíz y exige DATABASE_URL. */
export function createScriptClient(databaseUrl?: string): PrismaClient {
  loadEnvFile();
  const connectionString = databaseUrl ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Falta DATABASE_URL (ver .env.example).');
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
