/**
 * Reinicia la base LOCAL: borra todo, aplica todas las migraciones y corre el seeder.
 * (`pnpm db:reset` / `make db-reset`). Ver docs/database/migrations.md.
 *
 * Salvaguardas: se niega con NODE_ENV=production o si DATABASE_URL no apunta a
 * localhost / 127.0.0.1 / postgres (servicio de Docker Compose). Pide confirmación
 * salvo que se pase --yes.
 *
 * En Prisma 7, `prisma migrate reset` ya no ejecuta el seeder: se ejecuta acá aparte.
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { loadEnvFile } from '../src/config/load-env-file';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'postgres']);

export function assertLocalDatabase(env: NodeJS.ProcessEnv): URL {
  if (env.NODE_ENV === 'production') {
    throw new Error('db-reset no se ejecuta con NODE_ENV=production.');
  }
  if (!env.DATABASE_URL) {
    throw new Error('Falta DATABASE_URL (ver .env.example).');
  }
  const url = new URL(env.DATABASE_URL);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`db-reset solo funciona con bases locales; DATABASE_URL apunta a "${url.hostname}".`);
  }
  return url;
}

function run(args: string[]): void {
  const result = spawnSync('pnpm', ['exec', ...args], { stdio: 'inherit', env: process.env });
  if (result.status !== 0) {
    throw new Error(`Falló: ${args.join(' ')}`);
  }
}

async function confirm(database: string): Promise<boolean> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await readline.question(`Se van a BORRAR todos los datos de "${database}". ¿Continuar? [s/N] `);
    return ['s', 'si', 'sí', 'y', 'yes'].includes(answer.trim().toLowerCase());
  } finally {
    readline.close();
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  const url = assertLocalDatabase(process.env);
  const database = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  const autoConfirm = process.argv.includes('--yes');
  if (!autoConfirm && !(await confirm(database))) {
    console.log('Cancelado.');
    return;
  }
  run(['prisma', 'migrate', 'reset', '--force']);
  run(['prisma', 'db', 'seed']);
  console.log(`Base local reiniciada: ${database}`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
