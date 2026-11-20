/**
 * GET /me/export (P1-04, P1-07): JSON completo y CSV del vocabulario, sin datos internos,
 * con protección contra inyección de fórmulas y aislamiento entre usuarios.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createUser, webSessionFor } from '../factories/users';
import { createWord } from '../factories/vocabulary';
import { FakeLanguageService, languageError } from '../support/fake-language-service';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const NOW = new Date('2026-10-15T12:00:00.000Z');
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
  // Sin ejercicios generados: la sesión usa los de respaldo.
  fake.respondWith('/internal/v1/exercises', () => ({ status: 502, body: languageError('provider_error', true) }));
});

afterAll(async () => {
  await t.app.close();
  await fake.stop();
});

/** Persona con una palabra practicada y reportada, y otra con una fórmula en las notas. */
async function personWithHistory() {
  const user = await createUser(t, { email: 'ana@example.com', displayName: 'Ana' });
  const session = await webSessionFor(t, user);
  const wordId = await createWord(t, user, {
    term: 'bark',
    meaning: 'ladrar',
    examples: ['Dogs bark, loudly.'],
    nextReviewAt: new Date(NOW.getTime() - 60_000),
  });
  const formulaId = await createWord(t, user, { term: 'sum', meaning: 'suma', nextReviewAt: new Date('2026-11-01') });
  await t.prisma.vocabularyItem.update({ where: { id: formulaId }, data: { notes: '=HYPERLINK("http://x")' } });

  const started = await request(t.server).post('/api/v1/practice-sessions').set(session.headers).send({}).expect(200);
  const item = started.body.session.items[0] as { id: string; type: string };
  const answer = item.type === 'recall' ? 'good' : item.type === 'cloze' ? 'bark' : 'a';
  await request(t.server)
    .post('/api/v1/reviews/attempts')
    .set(session.headers)
    .send({ sessionItemId: item.id, answer, idempotencyKey: randomUUID() })
    .expect(200);
  await request(t.server)
    .post('/api/v1/exercise-reports')
    .set(session.headers)
    .send({ sessionItemId: item.id, reason: 'unclear', comment: 'No se entiende' })
    .expect(200);
  return { user, session, wordId };
}

describe('GET /me/export', () => {
  it('JSON: todos los datos de la persona, como archivo y sin datos internos', async () => {
    const { session, wordId } = await personWithHistory();
    const response = await request(t.server).get('/api/v1/me/export').set(session.headers).expect(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="tipi-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(response.headers['cache-control']).toBe('no-store');

    const body = JSON.parse(response.text) as Record<string, unknown> & {
      vocabulary: unknown[];
    };
    expect(body).toMatchObject({
      schemaVersion: 'tipi-export-v1',
      exportedAt: NOW.toISOString(),
      account: { email: 'ana@example.com', displayName: 'Ana', timezone: 'UTC', isDemo: false },
      preferences: { nativeLanguage: 'es', learningLanguage: 'en', sessionSize: 10 },
    });
    expect(body.vocabulary).toHaveLength(2);
    expect(body.vocabulary[0]).toMatchObject({
      id: wordId,
      term: 'bark',
      meaning: 'ladrar',
      examples: [{ sentence: 'Dogs bark, loudly.', translation: null }],
      review: { reviewCount: 1 },
    });
    expect(body.reviewAttempts).toEqual([
      expect.objectContaining({ vocabularyId: wordId, isCorrect: true, answeredAt: NOW.toISOString() }),
    ]);
    expect(body.practiceSessions).toEqual([expect.objectContaining({ status: 'completed', answeredCount: 1 })]);
    expect(body.exerciseReports).toEqual([
      expect.objectContaining({ vocabularyId: wordId, reason: 'unclear', comment: 'No se entiende' }),
    ]);
    expect(body.devices).toHaveLength(1);
    expect(body.pushSubscriptions).toEqual([]);

    // Nada de hashes de sesión, idempotencia, proveedores ni claves internas.
    expect(response.text).not.toMatch(
      /tokenHash|token_hash|idempotency|termNormalized|providerAccountId|"provider":|userId/,
    );
  });

  it('CSV: una fila por palabra, UTF-8 con BOM y fórmulas neutralizadas', async () => {
    const { session } = await personWithHistory();
    const response = await request(t.server).get('/api/v1/me/export?format=csv').set(session.headers).expect(200);
    expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(response.headers['content-disposition']).toMatch(/filename="tipi-export-\d{4}-\d{2}-\d{2}\.csv"$/);
    const lines = response.text.split('\r\n');
    expect(lines[0]).toBe(
      '﻿term,meaning,learning_language,native_language,part_of_speech,definition,notes,examples,status,next_review_at,' +
        'review_count,correct_count,created_at,archived_at',
    );
    expect(lines).toHaveLength(4); // encabezado + 2 palabras + línea final vacía
    expect(lines[1]).toMatch(/^bark,ladrar,en,es,,,,"Dogs bark, loudly\.",/);
    expect(lines[2]).toContain(`"'=HYPERLINK(""http://x"")"`);
  });

  it('formato inválido → 400; sin sesión → 401; cada persona exporta solo lo suyo', async () => {
    const { session } = await personWithHistory();
    await request(t.server).get('/api/v1/me/export?format=xml').set(session.headers).expect(400);
    await request(t.server).get('/api/v1/me/export').expect(401);

    const other = await createUser(t, { email: 'otra@example.com' });
    const response = await request(t.server)
      .get('/api/v1/me/export')
      .set((await webSessionFor(t, other)).headers)
      .expect(200);
    const body = JSON.parse(response.text) as Record<string, unknown[]> & { account: { email: string } };
    expect(body.account.email).toBe('otra@example.com');
    expect(body.vocabulary).toEqual([]);
    expect(body.reviewAttempts).toEqual([]);
    expect(body.exerciseReports).toEqual([]);
  });

  it('hasta 10 exportaciones por hora por persona; después 429 con Retry-After', async () => {
    const user = await createUser(t);
    const session = await webSessionFor(t, user);
    for (let i = 0; i < 10; i += 1) {
      await request(t.server).get('/api/v1/me/export?format=csv').set(session.headers).expect(200);
    }
    const blocked = await request(t.server).get('/api/v1/me/export').set(session.headers).expect(429);
    expect(blocked.body.error.code).toBe('rate_limited');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // El resto de la API sigue disponible.
    await request(t.server).get('/api/v1/me').set(session.headers).expect(200);
  });
});
