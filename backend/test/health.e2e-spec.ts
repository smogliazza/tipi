/**
 * /api/v1/health y /api/v1/health/ready con la base de test real y un servicio
 * lingüístico simulado (servidor HTTP local, sin proveedores ni tokens de IA).
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureApp } from '../src/app.factory';
import { AppModule } from '../src/app.module';

const TOKEN = 'test-internal-token-0123456789abcdef';

interface FakeLanguageService {
  server: Server;
  url: string;
}

async function startFakeLanguageService(mode: 'demo' | 'live', acceptedToken = TOKEN): Promise<FakeLanguageService> {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/health') {
      res.end(
        JSON.stringify({ status: 'ok', mode, translation_provider: mode, content_provider: mode, version: 'test' }),
      );
      return;
    }
    if (req.url === '/internal/v1/ping') {
      const ok = req.headers['x-internal-token'] === acceptedToken;
      res.statusCode = ok ? 200 : 401;
      res.end(JSON.stringify(ok ? { status: 'ok' } : { error: { code: 'unauthorized' } }));
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}` };
}

async function createApp(
  languageServiceUrl: string,
  databaseUrl = process.env.DATABASE_URL,
): Promise<INestApplication> {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    APP_URL: 'http://localhost:5173',
    FRONTEND_URL: 'http://localhost:5173',
    SESSION_COOKIE_SECRET: 'test-cookie-secret-0123456789abcdef',
    INTERNAL_SERVICE_TOKEN: TOKEN,
    LANGUAGE_SERVICE_URL: languageServiceUrl,
    DATABASE_URL: databaseUrl,
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

/** Servidor HTTP de la app, tipado para Supertest. */
function server(app: INestApplication): App {
  return app.getHttpServer() as App;
}

describe('health', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let fake: FakeLanguageService | undefined;
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    fake?.server.close();
    app = undefined;
    fake = undefined;
    process.env.DATABASE_URL = originalDatabaseUrl;
  });

  it('GET /api/v1/health responde ok con X-Request-Id', async () => {
    fake = await startFakeLanguageService('demo');
    app = await createApp(fake.url);
    const response = await request(server(app)).get('/api/v1/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^req_/);
  });

  it('propaga un X-Request-Id válido', async () => {
    fake = await startFakeLanguageService('demo');
    app = await createApp(fake.url);
    const response = await request(server(app)).get('/api/v1/health').set('X-Request-Id', 'req_abc-123');
    expect(response.headers['x-request-id']).toBe('req_abc-123');
  });

  it('GET /api/v1/health/ready: base y servicio lingüístico ok (modo demo)', async () => {
    fake = await startFakeLanguageService('demo');
    app = await createApp(fake.url);
    const response = await request(server(app)).get('/api/v1/health/ready').expect(200);
    expect(response.body).toEqual({
      status: 'ok',
      checks: { database: 'ok', languageService: 'ok', languageProviderMode: 'demo' },
    });
  });

  it('informa modo live', async () => {
    fake = await startFakeLanguageService('live');
    app = await createApp(fake.url);
    const response = await request(server(app)).get('/api/v1/health/ready').expect(200);
    expect(response.body.checks.languageProviderMode).toBe('live');
  });

  it('degraded si el token interno no coincide', async () => {
    fake = await startFakeLanguageService('demo', 'another-token-0123456789abcdefghij');
    app = await createApp(fake.url);
    const response = await request(server(app)).get('/api/v1/health/ready').expect(200);
    expect(response.body).toEqual({
      status: 'degraded',
      checks: { database: 'ok', languageService: 'unauthorized', languageProviderMode: 'demo' },
    });
  });

  it('degraded si el servicio lingüístico no responde', async () => {
    app = await createApp('http://127.0.0.1:1');
    const response = await request(server(app)).get('/api/v1/health/ready').expect(200);
    expect(response.body).toEqual({
      status: 'degraded',
      checks: { database: 'ok', languageService: 'unreachable', languageProviderMode: 'unknown' },
    });
  });

  it('503 si la base no responde', async () => {
    fake = await startFakeLanguageService('demo');
    app = await createApp(fake.url, 'postgresql://tipi:wrong@127.0.0.1:1/tipi_test');
    const response = await request(server(app)).get('/api/v1/health/ready').expect(503);
    expect(response.body).toEqual({
      status: 'error',
      checks: { database: 'error', languageService: 'ok', languageProviderMode: 'demo' },
    });
  });
});
