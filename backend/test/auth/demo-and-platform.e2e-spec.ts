/**
 * Cuentas demo efímeras (ADR-0009), rate limiting, formato común de errores y cabeceras
 * de seguridad.
 */
import request from 'supertest';
import { MaintenanceService } from '../../src/modules/auth/maintenance.service';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const HOUR = 60 * 60 * 1000;

describe('POST /auth/demo', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await t.app.close();
  });

  it('crea una cuenta demo identificada, con vocabulario de ejemplo y sesión web', async () => {
    const agent = request.agent(t.server);
    const response = await agent.post('/api/v1/auth/demo').send({}).expect(201);
    expect(response.body).toMatchObject({
      isDemo: true,
      email: null,
      displayName: 'Visitante demo',
      demoExpiresAt: '2026-10-16T12:00:00.000Z',
      onboardingCompleted: true,
      preferences: { nativeLanguage: 'es', learningLanguage: 'en' },
    });
    expect(String(response.headers['set-cookie'])).toContain('tipi_session=');

    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: response.body.id as string } });
    expect(user.isDemo).toBe(true);
    expect(await t.prisma.vocabularyItem.count({ where: { userId: user.id, origin: 'demo' } })).toBe(10);
    expect(await t.prisma.reviewState.count({ where: { userId: user.id } })).toBe(10);

    await agent.get('/api/v1/me').expect(200);
  });

  it('exige JSON (protección contra login CSRF con formularios de otros sitios)', async () => {
    const response = await request(t.server).post('/api/v1/auth/demo').type('form').send('x=1').expect(415);
    expect(response.body.error.code).toBe('unsupported_media_type');
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('cada visitante recibe su propia cuenta', async () => {
    const first = await request(t.server).post('/api/v1/auth/demo').send({}).expect(201);
    const second = await request(t.server).post('/api/v1/auth/demo').send({}).expect(201);
    expect(first.body.id).not.toBe(second.body.id);
  });

  it('la sesión demo vence con la cuenta (24 h)', async () => {
    const agent = request.agent(t.server);
    await agent.post('/api/v1/auth/demo').send({}).expect(201);
    const session = await t.prisma.authSession.findFirstOrThrow();
    expect(session.absoluteExpiresAt.toISOString()).toBe('2026-10-16T12:00:00.000Z');
    t.clock.advance(25 * HOUR);
    await agent.get('/api/v1/me').expect(401);
    t.clock.set(new Date('2026-10-15T12:00:00.000Z'));
  });

  it('la limpieza programada borra las cuentas demo vencidas en cascada', async () => {
    await request(t.server).post('/api/v1/auth/demo').send({}).expect(201);
    t.clock.advance(25 * HOUR);
    const result = await t.app.get(MaintenanceService).purge();
    expect(result.demoUsers).toBe(1);
    expect(await t.prisma.user.count()).toBe(0);
    expect(await t.prisma.vocabularyItem.count()).toBe(0);
    t.clock.set(new Date('2026-10-15T12:00:00.000Z'));
  });

  it('iniciar una demo desde una sesión existente revoca la anterior', async () => {
    const first = await request(t.server).post('/api/v1/auth/demo').send({}).expect(201);
    const cookies = (first.headers['set-cookie'] as unknown as string[]).map((value) => value.split(';')[0] as string);
    const csrf = (cookies.find((value) => value.startsWith('tipi_csrf=')) as string).split('=')[1] as string;
    await request(t.server)
      .post('/api/v1/auth/demo')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(201);
    const sessions = await t.prisma.authSession.findMany();
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((session) => session.revokedAt !== null)).toHaveLength(1);
  });
});

describe('POST /auth/demo deshabilitado', () => {
  it('404 si DEMO_MODE=false y /auth/providers lo informa', async () => {
    const t = await createTestApp({ DEMO_MODE: 'false' });
    try {
      await resetDatabase();
      const response = await request(t.server).post('/api/v1/auth/demo').send({}).expect(404);
      expect(response.body.error.code).toBe('not_found');
      expect((await request(t.server).get('/api/v1/auth/providers')).body.demo).toBe(false);
    } finally {
      await t.app.close();
    }
  });
});

describe('rate limiting', () => {
  it('las rutas de login tienen su propio límite por IP → 429 rate_limited con Retry-After', async () => {
    const t = await createTestApp({ RATE_LIMIT_LOGIN_PER_MINUTE: '2', RATE_LIMIT_DEFAULT_PER_MINUTE: '1000' });
    try {
      await resetDatabase();
      t.google.webConfigured = true;
      await request(t.server).get('/api/v1/auth/google/start').expect(302);
      await request(t.server).get('/api/v1/auth/google/start').expect(302);
      const limited = await request(t.server).get('/api/v1/auth/google/start').expect(429);
      expect(limited.body.error.code).toBe('rate_limited');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      // El resto de la API usa el límite general.
      await request(t.server).get('/api/v1/languages').expect(200);
    } finally {
      await t.app.close();
    }
  });

  it('límite general por usuario o IP', async () => {
    const t = await createTestApp({ RATE_LIMIT_DEFAULT_PER_MINUTE: '3' });
    try {
      await resetDatabase();
      for (let i = 0; i < 3; i += 1) {
        await request(t.server).get('/api/v1/languages').expect(200);
      }
      const limited = await request(t.server).get('/api/v1/languages').expect(429);
      expect(limited.body.error.code).toBe('rate_limited');
      expect(limited.headers['retry-after']).toBeDefined();
      // Los healthchecks no se limitan.
      await request(t.server).get('/api/v1/health').expect(200);
    } finally {
      await t.app.close();
    }
  });
});

describe('formato de errores y cabeceras', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase();
  });

  afterAll(async () => {
    await t.app.close();
  });

  it('ruta inexistente → 404 not_found con requestId', async () => {
    const response = await request(t.server).get('/api/v1/no-existe').set('X-Request-Id', 'req_test-404').expect(404);
    expect(response.body).toEqual({
      error: { code: 'not_found', message: 'No encontramos lo que buscás.', requestId: 'req_test-404' },
    });
  });

  it('JSON mal formado → 400 validation_failed sin detalles internos', async () => {
    const response = await request(t.server)
      .post('/api/v1/auth/mobile/google')
      .set('Content-Type', 'application/json')
      .send('{"idToken": ')
      .expect(400);
    expect(response.body.error.code).toBe('validation_failed');
    expect(JSON.stringify(response.body)).not.toMatch(/SyntaxError|at JSON|position/);
  });

  it('cuerpo demasiado grande → 413', async () => {
    const response = await request(t.server)
      .post('/api/v1/auth/mobile/google')
      .send({ idToken: 'x'.repeat(70_000) })
      .expect(413);
    expect(response.body.error.code).toBe('payload_too_large');
  });

  it('DTO inválido → 400 con details por campo, sin repetir valores', async () => {
    const response = await request(t.server)
      .post('/api/v1/auth/mobile/google')
      .send({ idToken: 'corto', extra: 'secreto-que-no-debe-volver' })
      .expect(400);
    expect(response.body.error.code).toBe('validation_failed');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'idToken', issue: 'is_length' },
        { field: 'extra', issue: 'unknown_field' },
      ]),
    );
    expect(JSON.stringify(response.body)).not.toContain('secreto-que-no-debe-volver');
  });

  it('cabeceras de seguridad (helmet) y sin X-Powered-By', async () => {
    const response = await request(t.server).get('/api/v1/health').expect(200);
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['strict-transport-security']).toBeUndefined(); // solo en producción
    expect(response.headers['access-control-allow-origin']).toBeUndefined(); // sin CORS por defecto
  });
});
