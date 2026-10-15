import { resolveTestDatabaseUrl } from './test-database';

// Cada archivo de test usa la base de test como DATABASE_URL.
process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
