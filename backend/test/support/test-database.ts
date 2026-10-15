import { loadEnvFile } from '../../src/config/load-env-file';

/**
 * URL de la base de test. Los tests de integración nunca usan la base de desarrollo:
 * se exige DATABASE_URL_TEST con un nombre de base terminado en `_test`.
 */
export function resolveTestDatabaseUrl(): string {
  loadEnvFile();
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error('Falta DATABASE_URL_TEST (ver .env.example y docs/development/testing.md).');
  }
  const name = new URL(testUrl).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`La base de test debe terminar en "_test" (es "${name}").`);
  }
  return testUrl;
}
