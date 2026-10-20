/**
 * Web Push (Fase 7): configuración, suscripciones (anti-SSRF, cifrado, aislamiento) y el
 * resumen diario (hora local, horario silencioso, uno por día, solo con pendientes).
 * El envío lo hace FakePushSender: nunca sale a la red.
 */
import request from 'supertest';
import type { User } from '../../src/generated/prisma/client';
import { decryptKeys } from '../../src/modules/notifications/push-crypto';
import { MAX_PUSH_FAILURES, PushService } from '../../src/modules/notifications/push.service';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { createWord } from '../factories/vocabulary';
import { createTestApp, resetDatabase, TEST_ENV, type TestApp } from '../support/test-app';

// 19:05 en Montevideo (UTC−3).
const EVENING = new Date('2026-10-20T22:05:00.000Z');
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-a:token';
const KEYS = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(EVENING);
  t.push.reset();
});

afterAll(async () => {
  await t.app.close();
});

async function person(): Promise<{ user: User; session: WebSession }> {
  const user = await createUser(t, { timezone: 'America/Montevideo' });
  return { user, session: await webSessionFor(t, user) };
}

function subscribe(session: WebSession, body: Record<string, unknown> = { endpoint: ENDPOINT, keys: KEYS }) {
  return request(t.server).post('/api/v1/push-subscriptions').set(session.headers).send(body);
}

/** Notificaciones activadas a las 19:00 con una palabra vencida. */
async function readyForDigest(extra: Record<string, unknown> = {}) {
  const { user, session } = await person();
  await subscribe(session).expect(200);
  await t.prisma.userPreference.update({
    where: { userId: user.id },
    data: { notificationsEnabled: true, reminderLocalTime: new Date('1970-01-01T19:00:00Z'), ...extra },
  });
  await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: new Date(EVENING.getTime() - 60_000) });
  return { user, session };
}

const digests = () => t.app.get(PushService).sendDailyDigests();

describe('suscripciones', () => {
  it('config informa la clave pública; la suscripción guarda las claves cifradas', async () => {
    const { user, session } = await person();
    const config = await request(t.server).get('/api/v1/push/config').set(session.headers).expect(200);
    expect(config.body).toEqual({ enabled: true, publicKey: TEST_ENV.VAPID_PUBLIC_KEY });

    const created = await subscribe(session).set('User-Agent', 'Navegador de prueba').expect(200);
    expect(created.body).toMatchObject({ id: expect.any(String), createdAt: EVENING.toISOString() });
    const stored = await t.prisma.pushSubscription.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.userAgent).toBe('Navegador de prueba');
    expect(stored.keysEncrypted).not.toContain(KEYS.auth);
    expect(stored.keysEncrypted).not.toContain(KEYS.p256dh);
    const key = Buffer.from(TEST_ENV.PUSH_SUBSCRIPTION_ENCRYPTION_KEY as string, 'base64');
    expect(decryptKeys(stored.keysEncrypted, key)).toEqual(KEYS);

    // Repetir actualiza (un navegador, una suscripción).
    await subscribe(session).expect(200);
    expect(await t.prisma.pushSubscription.count()).toBe(1);
  });

  it('rechaza hosts que no son servicios de push (SSRF) y datos inválidos', async () => {
    const { session } = await person();
    for (const endpoint of [
      'https://169.254.169.254/latest/meta-data',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://localhost:3000/api/v1/me',
    ]) {
      const response = await subscribe(session, { endpoint, keys: KEYS }).expect(400);
      expect(response.body.error.code).toBe('validation_failed');
    }
    await subscribe(session, { endpoint: ENDPOINT, keys: { p256dh: 'no base64!', auth: KEYS.auth } }).expect(400);
    await subscribe(session, { endpoint: ENDPOINT }).expect(400);
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });

  it('el navegador que cambia de cuenta pasa a la cuenta nueva; borrar solo afecta lo propio', async () => {
    const a = await person();
    const b = await person();
    await subscribe(a.session).expect(200);
    await subscribe(b.session).expect(200);
    expect((await t.prisma.pushSubscription.findFirstOrThrow()).userId).toBe(b.user.id);

    await request(t.server)
      .delete('/api/v1/push-subscriptions')
      .set(a.session.headers)
      .send({ endpoint: ENDPOINT })
      .expect(204);
    expect(await t.prisma.pushSubscription.count()).toBe(1);
    await request(t.server)
      .delete('/api/v1/push-subscriptions')
      .set(b.session.headers)
      .send({ endpoint: ENDPOINT })
      .expect(204);
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });

  it('notificación de prueba: llega sin datos personales; 10 por hora', async () => {
    const { session } = await person();
    await subscribe(session).expect(200);
    const response = await request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(200);
    expect(response.body).toEqual({ sent: 1, failed: 0, removed: 0, problem: null });
    expect(t.push.sent[0]).toMatchObject({ endpoint: ENDPOINT, keys: KEYS, payload: { tag: 'tipi-test' } });
    for (let i = 1; i < 10; i += 1) {
      await request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(200);
    }
    await request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(429);
  });

  it('cerrar sesión en todos los dispositivos borra las suscripciones de la cuenta', async () => {
    const { session } = await person();
    const other = await person();
    await subscribe(session).expect(200);
    await subscribe(other.session, { endpoint: 'https://web.push.apple.com/other', keys: KEYS }).expect(200);
    await request(t.server).post('/api/v1/auth/logout-all').set(session.headers).expect(204);
    expect((await t.prisma.pushSubscription.findMany()).map((row) => row.userId)).toEqual([other.user.id]);
  });

  it('la prueba informa por qué falló: claves rechazadas, red, anulada', async () => {
    const { session } = await person();
    await subscribe(session).expect(200);
    const test = () => request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(200);

    t.push.results.set(ENDPOINT, { result: 'failed', statusCode: 403, reason: 'VAPID credentials do not correspond' });
    expect((await test()).body).toEqual({ sent: 0, failed: 1, removed: 0, problem: 'credentials' });
    t.push.results.set(ENDPOINT, { result: 'failed', reason: 'getaddrinfo ENOTFOUND' });
    expect((await test()).body).toMatchObject({ failed: 1, problem: 'network' });
    t.push.results.set(ENDPOINT, { result: 'failed', statusCode: 400, reason: 'bad request' });
    expect((await test()).body).toMatchObject({ failed: 1, problem: 'rejected' });
    t.push.results.set(ENDPOINT, { result: 'gone', statusCode: 410 });
    expect((await test()).body).toEqual({ sent: 0, failed: 0, removed: 1, problem: null });
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });

  it('al borrar la cuenta se borran sus suscripciones', async () => {
    const { session } = await person();
    await subscribe(session).expect(200);
    await request(t.server).delete('/api/v1/me').set(session.headers).send({ confirmation: 'ELIMINAR' }).expect(204);
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });
});

describe('resumen diario', () => {
  it('a la hora elegida, con pendientes: un aviso agrupado y sin palabras; una vez por día', async () => {
    const { user } = await readyForDigest();
    await createWord(t, user, {
      term: 'cozy',
      meaning: 'acogedor',
      nextReviewAt: new Date(EVENING.getTime() - 60_000),
    });
    expect(await digests()).toBe(1);
    expect(t.push.sent).toHaveLength(1);
    expect(t.push.sent[0]?.payload).toEqual({
      title: 'TIPI',
      body: 'Tenés 2 palabras para repasar.',
      url: '/app/practica',
      tag: 'tipi-daily',
    });
    expect(JSON.stringify(t.push.sent[0]?.payload)).not.toMatch(/bark|cozy|ladrar/);
    const prefs = await t.prisma.userPreference.findFirstOrThrow();
    expect(prefs.lastReminderOn?.toISOString().slice(0, 10)).toBe('2026-10-20');

    // Cinco minutos después, no se repite; al día siguiente, sí.
    t.clock.set(new Date(EVENING.getTime() + 5 * 60_000));
    expect(await digests()).toBe(0);
    t.clock.set(new Date(EVENING.getTime() + 24 * 60 * 60_000));
    expect(await digests()).toBe(1);
  });

  it('no avisa: antes de hora, en horario silencioso, sin pendientes o con notificaciones apagadas', async () => {
    const { user } = await readyForDigest({
      quietHoursStart: new Date('1970-01-01T19:00:00Z'),
      quietHoursEnd: new Date('1970-01-01T20:00:00Z'),
    });
    expect(await digests()).toBe(0); // 19:05 está dentro del horario silencioso

    await t.prisma.userPreference.update({
      where: { userId: user.id },
      data: { quietHoursStart: null, quietHoursEnd: null },
    });
    t.clock.set(new Date('2026-10-20T21:55:00.000Z')); // 18:55
    expect(await digests()).toBe(0);

    t.clock.set(EVENING);
    await t.prisma.userPreference.update({ where: { userId: user.id }, data: { notificationsEnabled: false } });
    expect(await digests()).toBe(0);

    await t.prisma.userPreference.update({ where: { userId: user.id }, data: { notificationsEnabled: true } });
    await t.prisma.reviewState.updateMany({ data: { nextReviewAt: new Date('2026-10-25T00:00:00Z') } });
    expect(await digests()).toBe(0);
    expect(t.push.sent).toHaveLength(0);
  });

  it('suscripción anulada por el navegador → se borra; fallas repetidas → se desactiva', async () => {
    await readyForDigest();
    t.push.results.set(ENDPOINT, 'gone');
    await digests();
    expect(await t.prisma.pushSubscription.count()).toBe(0);

    const { user, session } = await person();
    await subscribe(session, { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', keys: KEYS }).expect(
      200,
    );
    t.push.results.set('https://updates.push.services.mozilla.com/wpush/v2/x', 'failed');
    for (let i = 0; i < MAX_PUSH_FAILURES; i += 1) {
      await request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(200);
    }
    const stored = await t.prisma.pushSubscription.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.failureCount).toBe(MAX_PUSH_FAILURES);
    expect(stored.disabledAt).not.toBeNull();
    // Desactivada: ya no se intenta.
    const before = t.push.sent.length;
    expect(
      (await request(t.server).post('/api/v1/push-subscriptions/test').set(session.headers).expect(200)).body,
    ).toEqual({ sent: 0, failed: 0, removed: 0, problem: null });
    expect(t.push.sent.length).toBe(before);
  });
});

describe('sin claves VAPID', () => {
  let off: TestApp;

  beforeAll(async () => {
    await t.app.close();
    off = await createTestApp({
      VAPID_PUBLIC_KEY: '',
      VAPID_PRIVATE_KEY: '',
      VAPID_SUBJECT: '',
      PUSH_SUBSCRIPTION_ENCRYPTION_KEY: '',
    });
  });

  afterAll(async () => {
    await off.app.close();
    t = await createTestApp(); // para el afterAll general
  });

  it('config dice que no está disponible y suscribirse responde 503', async () => {
    const user = await createUser(off);
    const session = await webSessionFor(off, user);
    expect((await request(off.server).get('/api/v1/push/config').set(session.headers).expect(200)).body).toEqual({
      enabled: false,
      publicKey: null,
    });
    const response = await request(off.server)
      .post('/api/v1/push-subscriptions')
      .set(session.headers)
      .send({ endpoint: ENDPOINT, keys: KEYS })
      .expect(503);
    expect(response.body.error.code).toBe('push_not_configured');
    expect(await off.app.get(PushService).sendDailyDigests()).toBe(0);
  });
});
