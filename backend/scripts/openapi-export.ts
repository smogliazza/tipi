/**
 * Exporta el OpenAPI de la API pública a docs/architecture/openapi.json
 * (`pnpm openapi:export`, incluido en `make contracts`). No abre puertos ni consulta la base.
 */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { API_PREFIX } from '../src/app.factory';
import { loadEnvFile } from '../src/config/load-env-file';
import { buildOpenApiDocument } from '../src/openapi';

export const OPENAPI_PATH = resolve(process.cwd(), '../docs/architecture/openapi.json');

/** Valores de relleno solo para poder construir el módulo si no hay .env (no son secretos reales). */
const PLACEHOLDERS: Record<string, string> = {
  NODE_ENV: 'development',
  APP_URL: 'http://localhost:5173',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://openapi:openapi@localhost:5432/openapi',
  SESSION_COOKIE_SECRET: 'openapi-export-placeholder-0123456789',
  LANGUAGE_SERVICE_URL: 'http://localhost:8000',
  INTERNAL_SERVICE_TOKEN: 'openapi-export-placeholder-0123456789',
};

export function serializeOpenApi(document: object): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

async function main(): Promise<void> {
  loadEnvFile();
  for (const [name, value] of Object.entries(PLACEHOLDERS)) {
    process.env[name] ||= value;
  }
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix(API_PREFIX);
  writeFileSync(OPENAPI_PATH, serializeOpenApi(buildOpenApiDocument(app)));
  await app.close();
  console.log(`OpenAPI exportado en ${OPENAPI_PATH}`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
