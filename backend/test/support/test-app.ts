import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import type { App } from 'supertest/types';
import { configureApp } from '../../src/app.factory';
import { AppModule } from '../../src/app.module';
import { Clock } from '../../src/common/clock';
import { GoogleIdentityProvider } from '../../src/modules/auth/google/google-identity';
import { PushSender } from '../../src/modules/notifications/push-sender';
import { PrismaService } from '../../src/prisma/prisma.service';
import { FakeClock } from './fake-clock';
import { FakeGoogleProvider } from './fake-google';
import { FakePushSender } from './fake-push';
import { truncateAll } from './global-setup';

export const TEST_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:5173',
  FRONTEND_URL: 'http://localhost:5173',
  SESSION_COOKIE_SECRET: 'test-cookie-secret-0123456789abcdef',
  SESSION_TTL_DAYS: '30',
  SESSION_ABSOLUTE_TTL_DAYS: '90',
  INTERNAL_SERVICE_TOKEN: 'test-internal-token-0123456789abcdef',
  LANGUAGE_SERVICE_URL: 'http://127.0.0.1:1',
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:5173/api/v1/auth/google/callback',
  GOOGLE_MOBILE_CLIENT_IDS: 'test-mobile.apps.googleusercontent.com',
  DEMO_MODE: 'true',
  DEMO_MODE_ALLOW_IN_PRODUCTION: 'false',
  RATE_LIMIT_LOGIN_PER_MINUTE: '1000',
  RATE_LIMIT_DEFAULT_PER_MINUTE: '1000',
  OPENAPI_ENABLED: 'false',
  CORS_ALLOWED_ORIGINS: '',
  // Web Push configurado; el envío lo hace FakePushSender (nunca sale a la red).
  VAPID_PUBLIC_KEY: 'BTestPublicKey_only-for-tests',
  VAPID_PRIVATE_KEY: 'test-private-key',
  VAPID_SUBJECT: 'mailto:tests@example.com',
  PUSH_SUBSCRIPTION_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
};

export interface TestApp {
  app: INestApplication;
  server: App;
  clock: FakeClock;
  google: FakeGoogleProvider;
  push: FakePushSender;
  prisma: PrismaService;
}

/** App completa contra la base de test, con reloj y Google simulados. */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  Object.assign(process.env, TEST_ENV, env);
  const clock = new FakeClock();
  const google = new FakeGoogleProvider();
  const push = new FakePushSender();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(GoogleIdentityProvider)
    .useValue(google)
    .overrideProvider(PushSender)
    .useValue(push)
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ bufferLogs: true }));
  await app.init();
  return { app, server: app.getHttpServer() as App, clock, google, push, prisma: app.get(PrismaService) };
}

const LANGUAGES = [
  ['es', 'español', 'español', 10],
  ['en', 'inglés', 'English', 20],
  ['pt', 'portugués', 'português', 30],
  ['fr', 'francés', 'français', 40],
  ['it', 'italiano', 'italiano', 50],
] as const;

/** Vacía la base de test y carga los idiomas de referencia. */
export async function resetDatabase(): Promise<void> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await truncateAll(client);
    for (const [code, nameEs, nativeName, sortOrder] of LANGUAGES) {
      await client.query(
        'INSERT INTO languages (code, name_es, native_name, sort_order, updated_at) VALUES ($1, $2, $3, $4, now())',
        [code, nameEs, nativeName, sortOrder],
      );
    }
  } finally {
    await client.end();
  }
}
