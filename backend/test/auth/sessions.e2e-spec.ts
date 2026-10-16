/**
 * Sesiones opacas (ADR-0005): CSRF double submit, expiración deslizante y absoluta,
 * revocación, sesiones por dispositivo (con acceso cruzado), Bearer móvil y rotación.
 */
import request from 'supertest';
import { MaintenanceService } from '../../src/modules/auth/maintenance.service';
import { createUser, mobileTokenFor, webSessionFor } from '../factories/users';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const DAY = 24 * 60 * 60 * 1000;
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(new Date('2026-10-15T12:00:00.000Z'));
  t.google.mobileConfigured = true;
});

afterAll(async () => {
  await t.app.close();
});

describe('autenticación', () => {
  it('sin sesión → 401 unauthenticated con el formato común', async () => {
    const response = await request(t.server).get('/api/v1/me').expect(401);
    expect(response.body).toEqual({
      error: {
        code: 'unauthenticated',
        message: expect.any(String) as string,
        requestId: response.headers['x-request-id'] as string,
      },
    });
  });

  it('token inexistente → 401', async () => {
    await request(t.server).get('/api/v1/me').set('Cookie', 'tipi_session=nope').expect(401);
    await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${'x'.repeat(43)}`)
      .expect(401);
  });

  it('cuenta deshabilitada → 403 account_disabled', async () => {
    const user = await createUser(t);
    const session = await webSessionFor(t, user);
    await t.prisma.user.update({ where: { id: user.id }, data: { disabledAt: t.clock.now() } });
    const response = await request(t.server).get('/api/v1/me').set(session.headers).expect(403);
    expect(response.body.error.code).toBe('account_disabled');
  });

  it('si falta la cookie CSRF en una petición autenticada, se vuelve a emitir', async () => {
    const session = await webSessionFor(t, await createUser(t));
    const response = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', `tipi_session=${session.token}`)
      .expect(200);
    expect(String(response.headers['set-cookie'])).toContain('tipi_csrf=');
  });
});

describe('CSRF (double submit)', () => {
  it('escrituras por cookie sin X-CSRF-Token o con uno distinto → 403 csrf_token_invalid', async () => {
    const session = await webSessionFor(t, await createUser(t));
    const missing = await request(t.server)
      .patch('/api/v1/me')
      .set('Cookie', session.headers.Cookie)
      .send({ displayName: 'Nuevo' })
      .expect(403);
    expect(missing.body.error.code).toBe('csrf_token_invalid');
    await request(t.server)
      .patch('/api/v1/me')
      .set({ ...session.headers, 'X-CSRF-Token': 'otro-valor' })
      .send({ displayName: 'Nuevo' })
      .expect(403);
    await request(t.server).post('/api/v1/auth/logout').set('Cookie', session.headers.Cookie).expect(403);
  });

  it('con el token correcto la escritura funciona; las lecturas no lo necesitan', async () => {
    const session = await webSessionFor(t, await createUser(t));
    await request(t.server).get('/api/v1/me').set('Cookie', session.headers.Cookie).expect(200);
    const response = await request(t.server).patch('/api/v1/me').set(session.headers).send({ displayName: 'Nuevo' });
    expect(response.status).toBe(200);
    expect(response.body.displayName).toBe('Nuevo');
  });

  it('los clientes Bearer no usan CSRF', async () => {
    const { token } = await mobileTokenFor(t, await createUser(t));
    await request(t.server)
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ displayName: 'Desde el teléfono' })
      .expect(200);
  });
});

describe('expiración', () => {
  it('vence a los 30 días sin uso', async () => {
    const session = await webSessionFor(t, await createUser(t));
    t.clock.advance(30 * DAY + 1000);
    await request(t.server).get('/api/v1/me').set(session.headers).expect(401);
  });

  it('el uso desliza el vencimiento (como máximo una escritura por hora)', async () => {
    const session = await webSessionFor(t, await createUser(t));
    t.clock.advance(20 * DAY);
    await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
    const touched = await t.prisma.authSession.findUniqueOrThrow({ where: { id: session.sessionId } });
    expect(touched.lastUsedAt.toISOString()).toBe(t.clock.now().toISOString());
    expect(touched.expiresAt.getTime()).toBe(t.clock.now().getTime() + 30 * DAY);

    t.clock.advance(30 * 60 * 1000); // 30 minutos: no vuelve a escribir
    await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
    const untouched = await t.prisma.authSession.findUniqueOrThrow({ where: { id: session.sessionId } });
    expect(untouched.lastUsedAt).toEqual(touched.lastUsedAt);

    t.clock.advance(20 * DAY); // día 40 desde el login: sigue válida
    await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
  });

  it('vence a los 90 días aunque se use', async () => {
    const session = await webSessionFor(t, await createUser(t));
    for (let day = 20; day <= 80; day += 20) {
      t.clock.advance(20 * DAY);
      await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
    }
    t.clock.set(new Date(new Date('2026-10-15T12:00:00.000Z').getTime() + 90 * DAY + 1000));
    await request(t.server).get('/api/v1/me').set(session.headers).expect(401);
  });
});

describe('logout', () => {
  it('POST /auth/logout revoca la sesión actual y borra las cookies', async () => {
    const session = await webSessionFor(t, await createUser(t));
    const response = await request(t.server).post('/api/v1/auth/logout').set(session.headers).expect(204);
    const cookies = String(response.headers['set-cookie']);
    expect(cookies).toContain('tipi_session=;');
    expect(cookies).toContain('tipi_csrf=;');
    expect(
      (await t.prisma.authSession.findUniqueOrThrow({ where: { id: session.sessionId } })).revokedAt,
    ).not.toBeNull();
    await request(t.server).get('/api/v1/me').set(session.headers).expect(401);
  });

  it('POST /auth/logout-all revoca todas las sesiones del usuario y ninguna ajena', async () => {
    const user = await createUser(t);
    const other = await createUser(t);
    const first = await webSessionFor(t, user);
    const second = await webSessionFor(t, user);
    const mobile = await mobileTokenFor(t, user);
    const othersSession = await webSessionFor(t, other);

    await request(t.server).post('/api/v1/auth/logout-all').set(first.headers).expect(204);
    await request(t.server).get('/api/v1/me').set(second.headers).expect(401);
    await request(t.server).get('/api/v1/me').set('Authorization', `Bearer ${mobile.token}`).expect(401);
    await request(t.server).get('/api/v1/me').set(othersSession.headers).expect(200);
  });
});

describe('sesiones por dispositivo', () => {
  it('lista las sesiones activas y marca la actual', async () => {
    const user = await createUser(t);
    const current = await webSessionFor(t, user);
    const other = await webSessionFor(t, user);
    const revoked = await webSessionFor(t, user);
    await t.prisma.authSession.update({ where: { id: revoked.sessionId }, data: { revokedAt: t.clock.now() } });

    const response = await request(t.server).get('/api/v1/auth/sessions').set(current.headers).expect(200);
    const sessions = response.body.data as { id: string; current: boolean; userAgent: string }[];
    expect(sessions.map((session) => session.id).sort()).toEqual([current.sessionId, other.sessionId].sort());
    expect(sessions.find((session) => session.current)?.id).toBe(current.sessionId);
    expect(sessions[0]).not.toHaveProperty('tokenHash');
  });

  it('DELETE /auth/sessions/:id revoca una sesión propia', async () => {
    const user = await createUser(t);
    const current = await webSessionFor(t, user);
    const other = await webSessionFor(t, user);
    await request(t.server).delete(`/api/v1/auth/sessions/${other.sessionId}`).set(current.headers).expect(204);
    await request(t.server).get('/api/v1/me').set(other.headers).expect(401);
    await request(t.server).get('/api/v1/me').set(current.headers).expect(200);
  });

  it('acceso cruzado: la sesión de otro usuario responde 404 y sigue activa', async () => {
    const alice = await webSessionFor(t, await createUser(t));
    const bob = await webSessionFor(t, await createUser(t));
    const response = await request(t.server)
      .delete(`/api/v1/auth/sessions/${bob.sessionId}`)
      .set(alice.headers)
      .expect(404);
    expect(response.body.error.code).toBe('not_found');
    await request(t.server).get('/api/v1/me').set(bob.headers).expect(200);
  });

  it('un id inválido también responde 404', async () => {
    const session = await webSessionFor(t, await createUser(t));
    await request(t.server).delete('/api/v1/auth/sessions/no-es-un-uuid').set(session.headers).expect(404);
  });
});

describe('clientes móviles (Bearer)', () => {
  it('POST /auth/mobile/google emite un token opaco que funciona como Bearer', async () => {
    t.google.registerMobileToken('mobile-id-token-123456789', { sub: 'mobile-sub' });
    const response = await request(t.server)
      .post('/api/v1/auth/mobile/google')
      .send({ idToken: 'mobile-id-token-123456789' })
      .expect(201);
    expect(response.body.user.email).toBe('mobile-sub@example.com');
    expect(response.headers['set-cookie']).toBeUndefined();
    await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${response.body.accessToken as string}`)
      .expect(200);
    expect((await t.prisma.authSession.findFirstOrThrow()).clientType).toBe('mobile');
  });

  it('id_token inválido → 401; sin GOOGLE_MOBILE_CLIENT_IDS → 404', async () => {
    await request(t.server).post('/api/v1/auth/mobile/google').send({ idToken: 'unknown-token-123456789' }).expect(401);
    t.google.mobileConfigured = false;
    await request(t.server).post('/api/v1/auth/mobile/google').send({ idToken: 'unknown-token-123456789' }).expect(404);
  });

  it('email no verificado → 403 email_not_verified', async () => {
    t.google.registerMobileToken('unverified-token-12345', { sub: 'x', emailVerified: false });
    const response = await request(t.server)
      .post('/api/v1/auth/mobile/google')
      .send({ idToken: 'unverified-token-12345' })
      .expect(403);
    expect(response.body.error.code).toBe('email_not_verified');
  });

  it('un token web no sirve como Bearer ni un token móvil como cookie', async () => {
    const user = await createUser(t);
    const web = await webSessionFor(t, user);
    const mobile = await mobileTokenFor(t, user);
    await request(t.server).get('/api/v1/me').set('Authorization', `Bearer ${web.token}`).expect(401);
    await request(t.server).get('/api/v1/me').set('Cookie', `tipi_session=${mobile.token}`).expect(401);
  });

  it('POST /auth/token/rotate emite un token nuevo y revoca el anterior; con cookie → 400', async () => {
    const user = await createUser(t);
    const { token } = await mobileTokenFor(t, user);
    const rotated = await request(t.server)
      .post('/api/v1/auth/token/rotate')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    await request(t.server).get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(401);
    await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken as string}`)
      .expect(200);

    const web = await webSessionFor(t, user);
    const response = await request(t.server).post('/api/v1/auth/token/rotate').set(web.headers).expect(400);
    expect(response.body.error.code).toBe('bearer_token_required');
  });
});

describe('limpieza programada', () => {
  it('borra sesiones vencidas o revocadas hace más de 30 días y conserva las recientes', async () => {
    const user = await createUser(t);
    const old = await webSessionFor(t, user);
    await t.prisma.authSession.update({ where: { id: old.sessionId }, data: { revokedAt: t.clock.now() } });
    const recent = await webSessionFor(t, user);
    t.clock.advance(31 * DAY);
    const recentRevoked = await webSessionFor(t, user);
    await t.prisma.authSession.update({ where: { id: recentRevoked.sessionId }, data: { revokedAt: t.clock.now() } });

    const result = await t.app.get(MaintenanceService).purge();
    expect(result.sessions).toBe(1);
    const remaining = (await t.prisma.authSession.findMany()).map((session) => session.id).sort();
    expect(remaining).toEqual([recent.sessionId, recentRevoked.sessionId].sort());
  });
});
