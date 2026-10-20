/**
 * La API sirve a clientes móviles (Fase 7): el recorrido completo con un token Bearer, sin
 * cookies ni CSRF y sin redirecciones. Login con Google simulado (`/auth/mobile/google`).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { FakeLanguageService, fixture, languageError } from '../support/fake-language-service';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const NOW = new Date('2026-10-20T12:00:00.000Z');
const fake = new FakeLanguageService();
let t: TestApp;

beforeAll(async () => {
  const url = await fake.start();
  t = await createTestApp({ LANGUAGE_SERVICE_URL: url, LANGUAGE_SERVICE_BATCH_TIMEOUT_MS: '1000' });
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(NOW);
  fake.reset();
  fake.on('/internal/v1/translations', { body: fixture('valid/translation.response.demo') });
  // Sin ejercicios generados: la sesión usa los de respaldo.
  fake.respondWith('/internal/v1/exercises', () => ({ status: 502, body: languageError('provider_error', true) }));
});

afterAll(async () => {
  await t.app.close();
  await fake.stop();
});

/** Petición como la haría una app: solo `Authorization`, nunca cookies ni `X-CSRF-Token`. */
function api(token: string) {
  const auth = (test: request.Test) =>
    test.set('Authorization', `Bearer ${token}`).set('User-Agent', 'TIPI Android 1.0');
  return {
    get: (path: string) => auth(request(t.server).get(`/api/v1${path}`)),
    post: (path: string, body: unknown = {}) => auth(request(t.server).post(`/api/v1${path}`)).send(body as object),
    put: (path: string, body: unknown) => auth(request(t.server).put(`/api/v1${path}`)).send(body as object),
    patch: (path: string, body: unknown) => auth(request(t.server).patch(`/api/v1${path}`)).send(body as object),
    delete: (path: string, body?: unknown) => auth(request(t.server).delete(`/api/v1${path}`)).send(body as object),
  };
}

it('recorrido completo con Bearer: login, preferencias, traducir, guardar, practicar, progreso, push, exportar, rotar y salir', async () => {
  t.google.registerMobileToken('android-id-token-123456789', { sub: 'android-1', name: 'Ana Móvil' });
  const login = await request(t.server)
    .post('/api/v1/auth/mobile/google')
    .send({ idToken: 'android-id-token-123456789' })
    .expect(201);
  expect(login.headers['set-cookie']).toBeUndefined();
  let token = login.body.accessToken as string;
  let app = api(token);

  const me = await app.get('/me').expect(200);
  expect(me.body).toMatchObject({ displayName: 'Ana Móvil', onboardingCompleted: false });
  await app.patch('/me', { timezone: 'America/Montevideo', onboardingCompleted: true }).expect(200);
  const preferences = (await app.get('/preferences').expect(200)).body as Record<string, unknown>;
  await app.put('/preferences', { ...preferences, sessionSize: 5 }).expect(200);
  expect((await app.get('/languages').expect(200)).body.data.length).toBeGreaterThan(1);

  const translated = await app
    .post('/translations', { text: 'bark', sourceLanguage: 'en', targetLanguage: 'es' })
    .expect(200);
  expect(translated.body).toMatchObject({ primaryTranslation: 'ladrar', mode: 'demo' });
  const hint = translated.body.saveHint as Record<string, unknown>;
  const saved = await app
    .post('/vocabulary', {
      term: hint.term,
      meaning: hint.meaning,
      learningLanguage: hint.learningLanguage,
      nativeLanguage: hint.nativeLanguage,
      lookupDirection: hint.lookupDirection,
      origin: 'demo',
    })
    .expect(201);
  await app
    .post('/vocabulary', {
      term: 'cozy',
      meaning: 'acogedor',
      learningLanguage: 'en',
      nativeLanguage: 'es',
      lookupDirection: 'to_native',
      origin: 'manual',
    })
    .expect(201);
  expect((await app.get('/vocabulary').expect(200)).body.meta.total).toBe(2);
  await app.get(`/vocabulary/${saved.body.id as string}`).expect(200);

  // A los 5 minutos vencen: practicar, responder (idempotente) y reportar.
  t.clock.set(new Date(NOW.getTime() + 6 * 60_000));
  expect((await app.get('/reviews/due').expect(200)).body.dueCount).toBe(2);
  const session = (await app.post('/practice-sessions', {}).expect(200)).body.session as {
    id: string;
    items: Array<{ id: string; type: string; prompt: { options?: Array<{ id: string }> } }>;
  };
  expect(session.items).toHaveLength(2);
  for (const item of session.items) {
    const answer = item.type === 'recall' ? 'good' : (item.prompt.options?.[0]?.id ?? 'x');
    const key = randomUUID();
    const first = await app
      .post('/reviews/attempts', { sessionItemId: item.id, answer, idempotencyKey: key })
      .expect(200);
    const again = await app
      .post('/reviews/attempts', { sessionItemId: item.id, answer, idempotencyKey: key })
      .expect(200);
    expect(again.body.attemptId).toBe(first.body.attemptId);
  }
  await app.post('/exercise-reports', { sessionItemId: session.items[0]?.id, reason: 'unclear' }).expect(200);
  expect((await app.get(`/practice-sessions/${session.id}/summary`).expect(200)).body.answeredCount).toBe(2);
  expect((await app.get('/reviews/summary').expect(200)).body).toBeDefined();
  expect((await app.get('/progress').expect(200)).body.totalWords).toBe(2);

  // Web Push también está disponible para una app web instalada que use Bearer.
  expect((await app.get('/push/config').expect(200)).body.enabled).toBe(true);

  const exported = await app.get('/me/export').expect(200);
  expect(JSON.parse(exported.text).vocabulary).toHaveLength(2);

  // Rotar el token: el anterior deja de servir.
  const rotated = await app.post('/auth/token/rotate').expect(201);
  await app.get('/me').expect(401);
  token = rotated.body.accessToken as string;
  app = api(token);
  const sessions = (await app.get('/auth/sessions').expect(200)).body.data as Array<{
    clientType: string;
    current: boolean;
  }>;
  expect(sessions).toEqual([expect.objectContaining({ clientType: 'mobile', current: true })]);

  await app.post('/auth/logout').expect(204);
  await app.get('/me').expect(401);
});

it('ninguna respuesta de la API depende de cookies ni redirige (salvo el OAuth web)', async () => {
  t.google.registerMobileToken('android-id-token-abcdefghi', { sub: 'android-2' });
  const token = (
    await request(t.server).post('/api/v1/auth/mobile/google').send({ idToken: 'android-id-token-abcdefghi' })
  ).body.accessToken as string;
  const app = api(token);
  for (const path of [
    '/me',
    '/preferences',
    '/vocabulary',
    '/reviews/due',
    '/reviews/summary',
    '/progress',
    '/practice-sessions/current',
    '/push/config',
  ]) {
    const response = await app.get(path);
    expect({ path, status: response.status }).toEqual({ path, status: 200 });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['content-type']).toMatch(/^application\/json/);
  }
  // Errores con el formato común también para la app.
  const missing = await app.get(`/vocabulary/${randomUUID()}`).expect(404);
  expect(missing.body.error).toMatchObject({ code: 'not_found', message: expect.any(String) });
});
