import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { resolveTestDatabaseUrl } from './test-database';

/**
 * Antes de todas las suites: aplica migraciones pendientes en la base de test
 * (`prisma migrate deploy`, no destructivo) y deja las tablas vacías.
 */
export default async function globalSetup(): Promise<void> {
  const url = resolveTestDatabaseUrl();
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: url },
  });
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await truncateAll(client);
  } finally {
    await client.end();
  }
}

export async function truncateAll(client: Client): Promise<void> {
  const { rows } = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (rows.length > 0) {
    const tables = rows.map((row) => `"${row.tablename}"`).join(', ');
    await client.query(`TRUNCATE ${tables} CASCADE`);
  }
}
