/**
 * Prepara la base del E2E de Playwright (`frontend/tests/e2e`): la crea si falta, aplica
 * migraciones, la vacía y siembra los idiomas. Solo acepta bases cuyo nombre termina en `_e2e`
 * para no tocar nunca la de desarrollo ni la de los tests de integración.
 *
 *   DATABASE_URL=postgresql://…/tipi_e2e pnpm exec tsx scripts/prepare-e2e-db.ts
 */
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { truncateAll } from '../test/support/global-setup';

export function e2eDatabaseName(rawUrl: string | undefined): string {
  if (!rawUrl) throw new Error('Falta DATABASE_URL.');
  const name = decodeURIComponent(new URL(rawUrl).pathname.replace(/^\//, ''));
  if (!/^[a-z0-9_]+_e2e$/.test(name)) {
    throw new Error(`La base del E2E debe llamarse "…_e2e" (minúsculas, dígitos y _); se recibió "${name}".`);
  }
  return name;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const name = e2eDatabaseName(url);

  const admin = new URL(url as string);
  admin.pathname = '/postgres';
  const server = new Client({ connectionString: admin.toString() });
  await server.connect();
  try {
    const { rowCount } = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    // El nombre ya pasó la validación estricta de arriba: es seguro interpolarlo como identificador.
    if (!rowCount) await server.query(`CREATE DATABASE "${name}"`);
  } finally {
    await server.end();
  }

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { stdio: 'pipe', env: process.env });
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await truncateAll(client);
  } finally {
    await client.end();
  }
  execFileSync('pnpm', ['exec', 'tsx', 'prisma/seed.ts', '--only=reference'], { stdio: 'inherit', env: process.env });
  console.log(`Base ${name} lista para el E2E.`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
