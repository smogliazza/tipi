/**
 * /reviews/due, /reviews/summary y /progress: conteos, días locales en la zona del usuario,
 * rachas (desactivables) e hitos. Sin castigos por atraso.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { User } from '../../src/generated/prisma/client';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { createWord } from '../factories/vocabulary';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const NOW = new Date('2026-10-15T12:00:00.000Z'); // 09:00 en Montevideo (UTC−3)
const HOUR = 60 * 60 * 1000;
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(NOW);
});

afterAll(async () => {
  await t.app.close();
});

async function signedIn(): Promise<{ user: User; session: WebSession }> {
  const user = await createUser(t, { timezone: 'America/Montevideo' });
  return { user, session: await webSessionFor(t, user) };
}

async function attemptAt(user: User, wordId: string, answeredAt: string, isCorrect = true): Promise<void> {
  await t.prisma.reviewAttempt.create({
    data: {
      userId: user.id,
      vocabularyItemId: wordId,
      exerciseType: 'recall',
      isCorrect,
      evaluationMethod: 'self_assessed',
      grade: isCorrect ? 'good' : 'again',
      affectsSchedule: false,
      schedulerVersion: 'ladder-v1',
      stepBefore: 0,
      idempotencyKey: randomUUID(),
      answeredAt: new Date(answeredAt),
    },
  });
}

function get(session: WebSession, path: string): request.Test {
  return request(t.server).get(`/api/v1${path}`).set(session.headers);
}

it('/reviews/due: vencidas sin archivadas, las más atrasadas primero, y la próxima futura', async () => {
  const { user, session } = await signedIn();
  await createWord(t, user, { term: 'late', meaning: 'tarde', nextReviewAt: new Date(NOW.getTime() - HOUR) });
  await createWord(t, user, { term: 'later', meaning: 'más tarde', nextReviewAt: new Date(NOW.getTime() - 10 * HOUR) });
  await createWord(t, user, {
    term: 'gone',
    meaning: 'ida',
    nextReviewAt: new Date(NOW.getTime() - HOUR),
    archived: true,
  });
  await createWord(t, user, { term: 'soon', meaning: 'pronto', nextReviewAt: new Date(NOW.getTime() + 2 * HOUR) });
  const response = await get(session, '/reviews/due').expect(200);
  expect(response.body.dueCount).toBe(2);
  const items = response.body.items as Array<{ term: string }>;
  expect(items.map((item) => item.term)).toEqual(['later', 'late']);
  expect(response.body.nextDueAt).toBe(new Date(NOW.getTime() + 2 * HOUR).toISOString());
});

it('/reviews/summary: estados, pendientes de hoy en la zona del usuario, días activos y racha', async () => {
  const { user, session } = await signedIn();
  const word = await createWord(t, user, {
    term: 'bark',
    meaning: 'ladrar',
    step: 3,
    status: 'reviewing',
    nextReviewAt: new Date(NOW.getTime() - HOUR),
  });
  // Hoy local termina 2026-10-16T02:59:59.999Z.
  await createWord(t, user, { term: 'tonight', meaning: 'esta noche', nextReviewAt: new Date('2026-10-16T02:00:00Z') });
  await createWord(t, user, {
    term: 'tomorrow',
    meaning: 'mañana',
    step: 6,
    status: 'mastered',
    nextReviewAt: new Date('2026-10-16T04:00:00Z'),
  });
  await createWord(t, user, { term: 'old', meaning: 'viejo', archived: true, nextReviewAt: NOW });
  // Días locales: 15 (hoy), 14 (incluye 2026-10-15T01:00Z = 14 a las 22:00), 13; y antes 8–11.
  for (const at of ['2026-10-15T11:00:00Z', '2026-10-15T01:00:00Z', '2026-10-13T15:00:00Z'])
    await attemptAt(user, word, at);
  for (const day of ['08', '09', '10', '11']) await attemptAt(user, word, `2026-10-${day}T15:00:00Z`);

  const response = await get(session, '/reviews/summary').expect(200);
  expect(response.body).toEqual({
    byStatus: { new: 1, learning: 0, reviewing: 1, mastered: 1 },
    archived: 1,
    totalWords: 3,
    dueNow: 1,
    dueToday: 2,
    activeDaysLast7: 6, // 9, 10, 11, 13, 14, 15
    streak: { current: 3, longest: 4 },
    byLanguage: [{ learningLanguage: 'en', totalWords: 3, dueNow: 1 }],
  });
});

it('la racha actual sigue viva si hoy todavía no practicaste (cuenta hasta ayer)', async () => {
  const { user, session } = await signedIn();
  const word = await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: NOW });
  await attemptAt(user, word, '2026-10-14T15:00:00Z');
  await attemptAt(user, word, '2026-10-13T15:00:00Z');
  expect((await get(session, '/reviews/summary').expect(200)).body.streak).toEqual({ current: 2, longest: 2 });
});

it('con las rachas desactivadas no se informan (ni el hito de racha)', async () => {
  const { user, session } = await signedIn();
  await t.prisma.userPreference.update({ where: { userId: user.id }, data: { streaksEnabled: false } });
  expect((await get(session, '/reviews/summary').expect(200)).body.streak).toBeNull();
  const progress = await get(session, '/progress').expect(200);
  expect(progress.body.streak).toBeNull();
  const milestones = progress.body.milestones as Array<{ key: string }>;
  expect(milestones.map((m) => m.key)).not.toContain('streak_7');
});

it('/progress: 56 días de actividad local, hitos y conteos', async () => {
  const { user, session } = await signedIn();
  const word = await createWord(t, user, {
    term: 'bark',
    meaning: 'ladrar',
    step: 6,
    status: 'mastered',
    nextReviewAt: NOW,
  });
  await attemptAt(user, word, '2026-10-15T11:00:00Z');
  await attemptAt(user, word, '2026-10-15T11:30:00Z', false);
  await attemptAt(user, word, '2026-08-01T15:00:00Z'); // fuera de la ventana

  const body = (await get(session, '/progress').expect(200)).body as {
    activity: Array<{ date: string; attempts: number; correct: number }>;
    activeDays: number;
    milestones: Array<{ key: string; achieved: boolean }>;
    byStatus: Record<string, number>;
  };
  expect(body.activity).toHaveLength(56);
  expect(body.activity[55]).toEqual({ date: '2026-10-15', attempts: 2, correct: 1 });
  expect(body.activity[0]?.date).toBe('2026-08-21');
  expect(body.activeDays).toBe(1);
  expect(body.byStatus.mastered).toBe(1);
  const achieved = Object.fromEntries(body.milestones.map((m) => [m.key, m.achieved]));
  expect(achieved).toMatchObject({
    first_word: true,
    words_10: false,
    first_mastered: true,
    reviews_100: false,
    streak_7: false,
  });
});

it('cada usuario ve solo lo suyo', async () => {
  const a = await signedIn();
  await createWord(t, a.user, { term: 'bark', meaning: 'ladrar', nextReviewAt: NOW });
  const b = await signedIn();
  expect((await get(b.session, '/reviews/due').expect(200)).body.dueCount).toBe(0);
  expect((await get(b.session, '/progress').expect(200)).body.totalWords).toBe(0);
});

it('filtro por idioma (ADR-0020): conteos y actividad del idioma; racha, hitos y desglose de todos', async () => {
  const { user, session } = await signedIn();
  const bark = await createWord(t, user, {
    term: 'bark',
    meaning: 'ladrar',
    nextReviewAt: new Date(NOW.getTime() - HOUR),
  });
  await createWord(t, user, { term: 'soon', meaning: 'pronto', nextReviewAt: new Date(NOW.getTime() + 2 * HOUR) });
  const chien = await createWord(t, user, {
    term: 'chien',
    meaning: 'perro',
    learningLanguage: 'fr',
    nextReviewAt: new Date(NOW.getTime() - HOUR),
  });
  await attemptAt(user, bark, '2026-10-14T15:00:00.000Z');
  await attemptAt(user, chien, '2026-10-15T11:00:00.000Z');

  const all = await get(session, '/reviews/summary').expect(200);
  expect(all.body).toMatchObject({ totalWords: 3, dueNow: 2 });
  expect(all.body.byLanguage).toEqual([
    { learningLanguage: 'en', totalWords: 2, dueNow: 1 },
    { learningLanguage: 'fr', totalWords: 1, dueNow: 1 },
  ]);

  const french = await get(session, '/reviews/summary?learningLanguage=fr').expect(200);
  expect(french.body).toMatchObject({ totalWords: 1, dueNow: 1, streak: { current: 2 } });
  expect(french.body.byLanguage).toEqual(all.body.byLanguage);

  const due = await get(session, '/reviews/due?learningLanguage=en').expect(200);
  expect(due.body.dueCount).toBe(1);
  expect((due.body.items as Array<{ term: string }>).map((item) => item.term)).toEqual(['bark']);

  const progress = await get(session, '/progress?learningLanguage=fr').expect(200);
  expect(progress.body.totalWords).toBe(1);
  const active = (progress.body.activity as Array<{ date: string; attempts: number }>).filter((day) => day.attempts);
  expect(active).toEqual([expect.objectContaining({ date: '2026-10-15', attempts: 1 })]);
  expect(progress.body.streak).toMatchObject({ current: 2 });
  const milestones = progress.body.milestones as Array<{ key: string; achieved: boolean }>;
  expect(milestones.find((milestone) => milestone.key === 'first_word')?.achieved).toBe(true);

  await get(session, '/progress?learningLanguage=EN').expect(400);
});
