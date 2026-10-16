/**
 * /me, /preferences y /languages: validación, eliminación de cuenta en cascada y
 * aislamiento entre usuarios (P0-15).
 */
import request from 'supertest';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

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

const VALID_PREFERENCES = {
  nativeLanguage: 'es',
  learningLanguage: 'fr',
  proficiencyLevel: 'B1',
  sessionSize: 8,
  streaksEnabled: false,
  notificationsEnabled: true,
  reminderLocalTime: '19:30',
  quietHoursStart: '22:00',
  quietHoursEnd: '08:00',
};

async function signedIn(): Promise<WebSession & { userId: string }> {
  const user = await createUser(t);
  return { ...(await webSessionFor(t, user)), userId: user.id };
}

describe('GET /me', () => {
  it('devuelve el usuario con preferencias y banderas', async () => {
    const session = await signedIn();
    const response = await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
    expect(response.body).toEqual({
      id: session.userId,
      displayName: expect.any(String) as string,
      email: expect.stringMatching(/@example\.com$/) as string,
      avatarUrl: null,
      timezone: 'UTC',
      isDemo: false,
      demoExpiresAt: null,
      onboardingCompleted: false,
      preferences: {
        nativeLanguage: 'es',
        learningLanguage: 'en',
        proficiencyLevel: null,
        sessionSize: 10,
        streaksEnabled: true,
        notificationsEnabled: false,
        reminderLocalTime: null,
        quietHoursStart: null,
        quietHoursEnd: null,
      },
    });
  });
});

describe('PATCH /me', () => {
  it('actualiza nombre (normalizando espacios), zona horaria y onboarding', async () => {
    const session = await signedIn();
    const response = await request(t.server)
      .patch('/api/v1/me')
      .set(session.headers)
      .send({ displayName: '  Ana   María ', timezone: 'America/Montevideo', onboardingCompleted: true })
      .expect(200);
    expect(response.body).toMatchObject({
      displayName: 'Ana María',
      timezone: 'America/Montevideo',
      onboardingCompleted: true,
    });
  });

  it.each([
    [{ displayName: '   ' }, 'displayName'],
    [{ displayName: 'x'.repeat(121) }, 'displayName'],
    [{ timezone: 'Marte/Olympus' }, 'timezone'],
    [{ onboardingCompleted: false }, 'onboardingCompleted'],
    [{ email: 'otro@example.com' }, 'email'],
    [{ isDemo: true }, 'isDemo'],
  ])('rechaza %j', async (body, field) => {
    const session = await signedIn();
    const response = await request(t.server).patch('/api/v1/me').set(session.headers).send(body).expect(400);
    expect(response.body.error.code).toBe('validation_failed');
    expect((response.body.error.details as { field: string }[]).map((detail) => detail.field)).toContain(field);
  });
});

describe('DELETE /me', () => {
  it('exige la confirmación ELIMINAR', async () => {
    const session = await signedIn();
    await request(t.server).delete('/api/v1/me').set(session.headers).send({}).expect(400);
    await request(t.server).delete('/api/v1/me').set(session.headers).send({ confirmation: 'eliminar' }).expect(400);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('elimina la cuenta y todos sus datos, conserva métricas anónimas y no toca a otros usuarios', async () => {
    const demo = await request(t.server).post('/api/v1/auth/demo').send({}).expect(201);
    const cookies = (demo.headers['set-cookie'] as unknown as string[]).map((value) => value.split(';')[0] as string);
    const csrf = (cookies.find((value) => value.startsWith('tipi_csrf=')) as string).split('=')[1] as string;
    const headers = { Cookie: cookies.join('; '), 'X-CSRF-Token': csrf };
    const userId = demo.body.id as string;
    await t.prisma.providerUsageLog.create({
      data: { requestId: 'req_x', userId, operation: 'translate', provider: 'demo', status: 'demo', latencyMs: 5 },
    });
    const bystander = await signedIn();

    const response = await request(t.server)
      .delete('/api/v1/me')
      .set(headers)
      .send({ confirmation: 'ELIMINAR' })
      .expect(204);
    expect(String(response.headers['set-cookie'])).toContain('tipi_session=;');

    expect(await t.prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    for (const count of [
      t.prisma.vocabularyItem.count({ where: { userId } }),
      t.prisma.reviewState.count({ where: { userId } }),
      t.prisma.authSession.count({ where: { userId } }),
      t.prisma.userPreference.count({ where: { userId } }),
    ]) {
      expect(await count).toBe(0);
    }
    expect((await t.prisma.providerUsageLog.findFirstOrThrow()).userId).toBeNull();
    await request(t.server).get('/api/v1/me').set(headers).expect(401);
    await request(t.server).get('/api/v1/me').set(bystander.headers).expect(200);
  });
});

describe('/preferences', () => {
  it('PUT reemplaza y GET devuelve lo guardado', async () => {
    const session = await signedIn();
    const put = await request(t.server)
      .put('/api/v1/preferences')
      .set(session.headers)
      .send(VALID_PREFERENCES)
      .expect(200);
    expect(put.body).toEqual(VALID_PREFERENCES);
    const get = await request(t.server).get('/api/v1/preferences').set(session.headers).expect(200);
    expect(get.body).toEqual(VALID_PREFERENCES);
  });

  it('acepta nivel nulo y horarios vacíos', async () => {
    const session = await signedIn();
    const body = {
      ...VALID_PREFERENCES,
      proficiencyLevel: null,
      reminderLocalTime: null,
      quietHoursStart: null,
      quietHoursEnd: null,
    };
    const response = await request(t.server).put('/api/v1/preferences').set(session.headers).send(body).expect(200);
    expect(response.body).toEqual(body);
  });

  it.each([
    [{ learningLanguage: 'es' }, 'learningLanguage', 'same_as_native_language'],
    [{ learningLanguage: 'de' }, 'learningLanguage', 'language_not_available'],
    [{ nativeLanguage: 'xx' }, 'nativeLanguage', 'language_not_available'],
    [{ sessionSize: 2 }, 'sessionSize', 'min'],
    [{ sessionSize: 21 }, 'sessionSize', 'max'],
    [{ proficiencyLevel: 'D1' }, 'proficiencyLevel', 'is_in'],
    [{ reminderLocalTime: '25:00' }, 'reminderLocalTime', 'matches'],
    [{ quietHoursEnd: null }, 'quietHoursEnd', 'quiet_hours_incomplete'],
  ])('rechaza %j', async (override, field, issue) => {
    const session = await signedIn();
    const response = await request(t.server)
      .put('/api/v1/preferences')
      .set(session.headers)
      .send({ ...VALID_PREFERENCES, ...override })
      .expect(400);
    expect(response.body.error.details).toContainEqual({ field, issue });
  });

  it('rechaza un idioma deshabilitado', async () => {
    await t.prisma.language.update({ where: { code: 'fr' }, data: { isEnabled: false } });
    const session = await signedIn();
    const response = await request(t.server)
      .put('/api/v1/preferences')
      .set(session.headers)
      .send(VALID_PREFERENCES)
      .expect(400);
    expect(response.body.error.details).toContainEqual({ field: 'learningLanguage', issue: 'language_not_available' });
  });

  it('acceso cruzado: cambiar las preferencias de A no afecta a B', async () => {
    const alice = await signedIn();
    const bob = await signedIn();
    await request(t.server).put('/api/v1/preferences').set(alice.headers).send(VALID_PREFERENCES).expect(200);
    const bobs = await request(t.server).get('/api/v1/preferences').set(bob.headers).expect(200);
    expect(bobs.body).toMatchObject({ learningLanguage: 'en', sessionSize: 10 });
  });

  it('sin sesión → 401', async () => {
    await request(t.server).get('/api/v1/preferences').expect(401);
    await request(t.server).put('/api/v1/preferences').send(VALID_PREFERENCES).expect(401);
  });
});

describe('GET /languages', () => {
  it('es público, cacheable y solo lista idiomas habilitados en orden', async () => {
    await t.prisma.language.update({ where: { code: 'it' }, data: { isEnabled: false } });
    const response = await request(t.server).get('/api/v1/languages').expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=3600');
    expect(response.body).toEqual({
      data: [
        { code: 'es', name: 'español', nativeName: 'español' },
        { code: 'en', name: 'inglés', nativeName: 'English' },
        { code: 'pt', name: 'portugués', nativeName: 'português' },
        { code: 'fr', name: 'francés', nativeName: 'français' },
      ],
    });
  });
});
