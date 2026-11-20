/**
 * Sesiones de práctica y respuestas (Fase 5): armado con límite, ejercicios generados y de
 * respaldo, evaluación, planificador, idempotencia, práctica extra, ajuste de calificación,
 * abandono y acceso cruzado. El servicio lingüístico es un servidor HTTP simulado.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { User } from '../../src/generated/prisma/client';
import { LanguageServiceClient } from '../../src/integrations/language-service/language-service.client';
import { PracticeService } from '../../src/modules/practice/practice.service';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { createWord } from '../factories/vocabulary';
import { FakeLanguageService, languageError } from '../support/fake-language-service';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const EXERCISES = '/internal/v1/exercises';
const NOW = new Date('2026-10-15T12:00:00.000Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const fake = new FakeLanguageService();
let t: TestApp;

interface Item {
  id: string;
  type: string;
  origin: string;
  isExtraPractice: boolean;
  vocabulary: { id: string; term: string };
  prompt: { instruction: string; context?: string; options?: Array<{ id: string; text: string }>; term?: string };
  reveal: string | null;
  answered: boolean;
}

/** Ejercicio de opción múltiple válido (contrato interno) donde la opción `a` es el significado. */
function choiceFor(item: { ref: string; term: string; meaning: string }): Record<string, unknown> {
  return {
    ref: item.ref,
    exercises: [
      {
        type: 'multiple_choice',
        prompt: {
          instruction: `¿Qué significa «${item.term}»?`,
          context: `I ${item.term} every day.`,
          options: [
            { id: 'a', text: item.meaning },
            { id: 'b', text: 'opción b' },
            { id: 'c', text: 'opción c' },
          ],
        },
        solution: { correct_option_id: 'a' },
        explanation: `«${item.term}» es ${item.meaning}.`,
        difficulty: 1,
      },
    ],
    definition: null,
    errors: [],
  };
}

/** Definición que devuelve el servicio simulado cuando se la piden (PRD-03). */
const FAKE_DEFINITION = 'to make the short, loud sound that a dog makes';

function exercisesOk(body: Record<string, unknown>) {
  const items = body.items as Array<{ ref: string; term: string; meaning: string; want_definition?: boolean }>;
  return {
    body: {
      schema_version: 'exercise-v1',
      mode: 'demo',
      data: {
        items: items.map((item) => ({ ...choiceFor(item), definition: item.want_definition ? FAKE_DEFINITION : null })),
      },
      usage: {
        provider: 'demo',
        model: null,
        prompt_version: null,
        attempts: 1,
        latency_ms: 2,
        input_tokens: null,
        output_tokens: null,
        estimated_cost_usd: null,
      },
    },
  };
}

beforeAll(async () => {
  const url = await fake.start();
  t = await createTestApp({ LANGUAGE_SERVICE_URL: url, LANGUAGE_SERVICE_BATCH_TIMEOUT_MS: '1500' });
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(NOW);
  fake.reset();
  fake.respondWith(EXERCISES, exercisesOk);
  t.app.get(LanguageServiceClient).forgetProviderInfo();
});

afterAll(async () => {
  await t.app.close();
  await fake.stop();
});

async function signedIn(sessionSize = 10): Promise<{ user: User; session: WebSession }> {
  const user = await createUser(t);
  await t.prisma.userPreference.update({ where: { userId: user.id }, data: { sessionSize } });
  return { user, session: await webSessionFor(t, user) };
}

const ago = (ms: number) => new Date(NOW.getTime() - ms);
const later = (ms: number) => new Date(NOW.getTime() + ms);

function start(session: WebSession, body: Record<string, unknown> = {}): request.Test {
  return request(t.server).post('/api/v1/practice-sessions').set(session.headers).send(body);
}

function answer(
  session: WebSession,
  sessionItemId: string,
  value: string,
  idempotencyKey = randomUUID(),
): request.Test {
  return request(t.server)
    .post('/api/v1/reviews/attempts')
    .set(session.headers)
    .send({ sessionItemId, answer: value, idempotencyKey, responseMs: 1200 });
}

describe('POST /practice-sessions', () => {
  it('sin nada vencido → session null con la próxima revisión', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: later(3 * HOUR) });
    const response = await start(session).expect(200);
    expect(response.body).toEqual({
      session: null,
      reason: 'nothing_due',
      nextDueAt: later(3 * HOUR).toISOString(),
    });
  });

  it('nunca supera sessionSize, ordena por atraso y no envía soluciones', async () => {
    const { user, session } = await signedIn(3);
    for (let i = 0; i < 5; i += 1) {
      await createWord(t, user, { term: `word${i}`, meaning: `palabra${i}`, nextReviewAt: ago((i + 1) * HOUR) });
    }
    const response = await start(session, { size: 20 }).expect(200);
    const body = response.body as { session: { plannedCount: number; items: Item[] } };
    expect(body.session.plannedCount).toBe(3);
    expect(body.session.items.map((item) => item.vocabulary.term)).toEqual(['word4', 'word3', 'word2']);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/correct_?option_?id|accepted_?answers|expected_?meaning|solution/i);
    expect(body.session.items[0]).toMatchObject({
      type: 'multiple_choice',
      origin: 'demo',
      answered: false,
      reveal: null,
    });

    // Lote al servicio lingüístico: payload mínimo y plazo de lote.
    const [call] = fake.calls(EXERCISES);
    expect(call?.body).toMatchObject({ learning_language: 'en', native_language: 'es' });
    expect((call?.body?.items as unknown[]).length).toBe(3);
    expect(Number(call?.headers['x-deadline-ms'])).toBeLessThanOrEqual(1500);
    expect(await t.prisma.exercise.count({ where: { timesServed: 1 } })).toBe(3);

    // La segunda sesión reutiliza los ejercicios guardados (no vuelve a llamar).
    await start(session).expect(200);
    expect(fake.calls(EXERCISES)).toHaveLength(1);
  });

  it('el cliente puede pedir menos que sessionSize', async () => {
    const { user, session } = await signedIn(10);
    for (let i = 0; i < 4; i += 1) {
      await createWord(t, user, { term: `w${i}`, meaning: `p${i}`, nextReviewAt: ago(HOUR) });
    }
    expect((await start(session, { size: 2 }).expect(200)).body.session.plannedCount).toBe(2);
  });

  it('learningLanguage: solo practica las palabras de ese idioma (ADR-0020)', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(2 * HOUR) });
    await createWord(t, user, {
      term: 'chien',
      meaning: 'perro',
      learningLanguage: 'fr',
      nextReviewAt: ago(HOUR),
    });
    await createWord(t, user, {
      term: 'gatto',
      meaning: 'gato',
      learningLanguage: 'it',
      nextReviewAt: later(5 * HOUR),
    });

    const french = await start(session, { learningLanguage: 'fr' }).expect(200);
    const items = (french.body as { session: { items: Item[] } }).session.items;
    expect(items.map((item) => item.vocabulary.term)).toEqual(['chien']);

    // Sin vencidas en ese idioma: la próxima revisión también es de ese idioma.
    expect((await start(session, { learningLanguage: 'it' }).expect(200)).body).toEqual({
      session: null,
      reason: 'nothing_due',
      nextDueAt: later(5 * HOUR).toISOString(),
    });

    // Sin filtro, como antes: todos los idiomas.
    const all = await start(session).expect(200);
    expect((all.body as { session: { items: Item[] } }).session.items.map((item) => item.vocabulary.term)).toEqual([
      'bark',
      'chien',
    ]);

    await start(session, { learningLanguage: 'francés' }).expect(400);
  });

  it('sin servicio lingüístico usa ejercicios de respaldo (opción múltiple, huecos, recuerdo)', async () => {
    fake.respondWith(EXERCISES, () => ({ status: 502, body: languageError('provider_error', true) }));
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(3 * HOUR) });
    await createWord(t, user, {
      term: 'cozy',
      meaning: 'acogedor',
      step: 2,
      status: 'learning',
      examples: ['The cabin was small but cozy.'],
      nextReviewAt: ago(2 * HOUR),
    });
    await createWord(t, user, { term: 'lend', meaning: 'prestar', nextReviewAt: later(HOUR) });
    await createWord(t, user, { term: 'bank', meaning: 'banco', nextReviewAt: later(HOUR) });
    const items = (await start(session).expect(200)).body.session.items as Item[];
    expect(items.map((item) => [item.vocabulary.term, item.type, item.origin])).toEqual([
      ['bark', 'multiple_choice', 'fallback'],
      ['cozy', 'cloze', 'fallback'],
    ]);
    expect(items[1]?.prompt.context).toBe('The cabin was small but ____.');
    expect(new Set(items[0]?.prompt.options?.map((option) => option.text))).toEqual(
      new Set(['ladrar', 'acogedor', 'prestar', 'banco']),
    );
  });

  it('con pocas palabras y sin servicio, el respaldo es recuerdo con el significado visible', async () => {
    fake.respondWith(EXERCISES, () => ({ status: 504, body: languageError('provider_timeout', true) }));
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    expect(item).toMatchObject({ type: 'recall', origin: 'fallback', reveal: 'ladrar', prompt: { term: 'bark' } });
  });

  it('salida del proveedor que no cumple las reglas de negocio → no se guarda, respaldo', async () => {
    fake.respondWith(EXERCISES, (body) => {
      const ok = exercisesOk(body);
      const items = ok.body.data.items as unknown as Array<{ exercises: Array<{ solution: Record<string, unknown> }> }>;
      for (const item of items) item.exercises[0]!.solution = { correct_option_id: 'd' }; // no existe
      return ok;
    });
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    expect(item?.origin).toBe('fallback');
    expect(await t.prisma.exercise.count({ where: { origin: { not: 'fallback' } } })).toBe(0);
  });

  it('práctica extra: completa hasta 5 con próximas a vencer, marcadas como extra', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'due', meaning: 'vencida', nextReviewAt: ago(MIN) });
    for (let i = 0; i < 6; i += 1) {
      await createWord(t, user, { term: `soon${i}`, meaning: `pronto${i}`, nextReviewAt: later((i + 1) * HOUR) });
    }
    const items = (await start(session, { includeExtra: true }).expect(200)).body.session.items as Item[];
    expect(items.map((item) => [item.vocabulary.term, item.isExtraPractice])).toEqual([
      ['due', false],
      ['soon0', true],
      ['soon1', true],
      ['soon2', true],
      ['soon3', true],
    ]);
  });

  it('archivadas no entran; una sesión nueva abandona la anterior', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    await createWord(t, user, { term: 'old', meaning: 'viejo', nextReviewAt: ago(HOUR), archived: true });
    const first = (await start(session).expect(200)).body.session as { id: string; plannedCount: number };
    expect(first.plannedCount).toBe(1);
    const second = (await start(session).expect(200)).body.session as { id: string };
    const sessions = await t.prisma.practiceSession.findMany({ orderBy: { startedAt: 'asc' } });
    expect(sessions.map((s) => [s.id, s.status])).toEqual([
      [first.id, 'abandoned'],
      [second.id, 'in_progress'],
    ]);
    const current = await request(t.server).get('/api/v1/practice-sessions/current').set(session.headers).expect(200);
    expect(current.body.session.id).toBe(second.id);
  });
});

describe('POST /reviews/attempts', () => {
  async function oneWordSession(step = 0, status: 'new' | 'learning' | 'reviewing' = 'new') {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, {
      term: 'bark',
      meaning: 'ladrar',
      step,
      status,
      nextReviewAt: ago(HOUR),
    });
    const body = (await start(session).expect(200)).body.session as { id: string; items: Item[] };
    return { user, session, wordId, sessionId: body.id, item: body.items[0] as Item };
  }

  it('correcta: good, sube un escalón, +8 h, y completa la sesión', async () => {
    const { session, wordId, sessionId, item } = await oneWordSession();
    t.clock.advance(MIN);
    const response = await answer(session, item.id, 'a').expect(200);
    expect(response.body).toMatchObject({
      isCorrect: true,
      expected: 'ladrar',
      feedback: '¡Bien!',
      grade: 'good',
      nextReviewAt: new Date(NOW.getTime() + MIN + 8 * HOUR).toISOString(),
      canAdjustGrade: true,
      session: { answered: 1, planned: 1, correct: 1, completed: true },
    });
    const state = await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } });
    expect(state).toMatchObject({ step: 1, status: 'learning', reviewCount: 1, correctCount: 1, lastGrade: 'good' });
    const stored = await t.prisma.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(stored).toMatchObject({ status: 'completed', answeredCount: 1, correctCount: 1 });

    const full = await request(t.server).get(`/api/v1/practice-sessions/${sessionId}`).set(session.headers).expect(200);
    expect(full.body.items[0].result).toMatchObject({ isCorrect: true, userAnswer: 'a', expected: 'ladrar' });
  });

  it('incorrecta: again, baja dos escalones, cuenta un lapso desde reviewing', async () => {
    const { session, wordId, item } = await oneWordSession(4, 'reviewing');
    const response = await answer(session, item.id, 'b').expect(200);
    expect(response.body).toMatchObject({
      isCorrect: false,
      feedback: 'Casi. Era «ladrar».',
      grade: 'again',
      canAdjustGrade: false,
      nextReviewAt: new Date(NOW.getTime() + 24 * HOUR).toISOString(),
    });
    const state = await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } });
    expect(state).toMatchObject({ step: 2, status: 'learning', lapseCount: 1, correctCount: 0, reviewCount: 1 });
  });

  it('idempotente: el mismo envío dos veces no duplica; otra clave para el mismo ítem → 409', async () => {
    const { session, wordId, item } = await oneWordSession();
    const key = randomUUID();
    const first = await answer(session, item.id, 'a', key).expect(200);
    const replay = await answer(session, item.id, 'a', key).expect(200);
    expect(replay.body).toEqual(first.body);
    expect(await t.prisma.reviewAttempt.count()).toBe(1);
    expect((await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } })).reviewCount).toBe(1);

    const again = await answer(session, item.id, 'b').expect(409);
    expect(again.body.error.code).toBe('session_item_already_answered');
  });

  it('envíos simultáneos con la misma clave: un solo intento', async () => {
    const { session, item } = await oneWordSession();
    const key = randomUUID();
    const responses = await Promise.all([answer(session, item.id, 'a', key), answer(session, item.id, 'a', key)]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(responses[0]?.body.attemptId).toBe(responses[1]?.body.attemptId);
    expect(await t.prisma.reviewAttempt.count()).toBe(1);
  });

  it('reusar una clave para otro ítem → 409 idempotency_key_reused', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(2 * HOUR) });
    await createWord(t, user, { term: 'bank', meaning: 'banco', nextReviewAt: ago(HOUR) });
    const items = (await start(session).expect(200)).body.session.items as Item[];
    const key = randomUUID();
    await answer(session, items[0]!.id, 'a', key).expect(200);
    expect((await answer(session, items[1]!.id, 'a', key).expect(409)).body.error.code).toBe('idempotency_key_reused');
  });

  it('sesión terminada antes → 409; ítem ajeno → 404', async () => {
    const { session, sessionId, item } = await oneWordSession();
    const other = await signedIn();
    expect((await answer(other.session, item.id, 'a').expect(404)).body.error.code).toBe('not_found');
    await request(t.server).get(`/api/v1/practice-sessions/${sessionId}`).set(other.session.headers).expect(404);
    const finished = await request(t.server)
      .post(`/api/v1/practice-sessions/${sessionId}/finish`)
      .set(session.headers)
      .expect(200);
    expect(finished.body.status).toBe('abandoned');
    expect((await answer(session, item.id, 'a').expect(409)).body.error.code).toBe('practice_session_not_active');
  });

  it('práctica extra no cambia la programación', async () => {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, { term: 'soon', meaning: 'pronto', nextReviewAt: later(HOUR) });
    const [item] = (await start(session, { includeExtra: true }).expect(200)).body.session.items as Item[];
    const response = await answer(session, item!.id, 'a').expect(200);
    expect(response.body).toMatchObject({ isCorrect: true, nextReviewAt: null, canAdjustGrade: false });
    const state = await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } });
    expect(state).toMatchObject({ step: 0, reviewCount: 0, nextReviewAt: later(HOUR) });
    expect(await t.prisma.reviewAttempt.count({ where: { affectsSchedule: false, stepAfter: null } })).toBe(1);
  });

  it('huecos: tolera un error de tipeo con calificación hard', async () => {
    fake.respondWith(EXERCISES, () => ({ status: 502, body: languageError('provider_error', true) }));
    const { user, session } = await signedIn();
    await createWord(t, user, {
      term: 'overwhelmed',
      meaning: 'abrumado',
      step: 2,
      status: 'learning',
      examples: ['She felt overwhelmed by work.'],
      nextReviewAt: ago(HOUR),
    });
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    expect(item?.type).toBe('cloze');
    const response = await answer(session, item!.id, 'overwhelmd').expect(200);
    expect(response.body).toMatchObject({
      isCorrect: true,
      grade: 'hard',
      feedback: '¡Bien! Ojo con la ortografía: «overwhelmed».',
    });
  });

  it('recuerdo: la respuesta es la autoevaluación; otra cosa → 400', async () => {
    fake.respondWith(EXERCISES, () => ({ status: 502, body: languageError('provider_error', true) }));
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    expect((await answer(session, item!.id, 'ladrar').expect(400)).body.error.code).toBe('validation_failed');
    const response = await answer(session, item!.id, 'easy').expect(200);
    expect(response.body).toMatchObject({ isCorrect: true, grade: 'easy', expected: 'ladrar' });
  });
});

describe('PATCH /reviews/attempts/:id (ajustar la calificación)', () => {
  async function answered(value = 'a') {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, {
      term: 'bark',
      meaning: 'ladrar',
      step: 1,
      status: 'learning',
      nextReviewAt: ago(HOUR),
    });
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    const result = await answer(session, item!.id, value).expect(200);
    return { session, wordId, attemptId: result.body.attemptId as string };
  }

  function adjust(session: WebSession, id: string, grade: string): request.Test {
    return request(t.server).patch(`/api/v1/reviews/attempts/${id}`).set(session.headers).send({ grade });
  }

  it('"Fácil" recalcula desde el escalón anterior y la hora de respuesta', async () => {
    const { session, wordId, attemptId } = await answered();
    t.clock.advance(2 * MIN);
    const response = await adjust(session, attemptId, 'easy').expect(200);
    expect(response.body).toMatchObject({
      grade: 'easy',
      nextReviewAt: new Date(NOW.getTime() + 3 * 24 * HOUR).toISOString(),
    });
    expect(await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } })).toMatchObject({
      step: 3,
      status: 'reviewing',
      lastGrade: 'easy',
      reviewCount: 1,
    });
    // Se puede volver a cambiar (sigue siendo el último intento).
    await adjust(session, attemptId, 'hard').expect(200);
    expect((await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } })).step).toBe(1);
  });

  it('no se permite después de 10 minutos, en incorrectas, ni con valores inválidos', async () => {
    const late = await answered();
    t.clock.advance(11 * MIN);
    expect((await adjust(late.session, late.attemptId, 'easy').expect(409)).body.error.code).toBe(
      'grade_adjustment_not_allowed',
    );
    t.clock.set(NOW);
    const wrong = await answered('b');
    await adjust(wrong.session, wrong.attemptId, 'easy').expect(409);
    await adjust(wrong.session, wrong.attemptId, 'again').expect(400);
    const other = await signedIn();
    await adjust(other.session, wrong.attemptId, 'easy').expect(404);
  });
});

describe('resumen, abandono y recorrido completo', () => {
  it('resumen con próxima revisión por palabra', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(2 * HOUR) });
    await createWord(t, user, { term: 'bank', meaning: 'banco', nextReviewAt: ago(HOUR) });
    const body = (await start(session).expect(200)).body.session as { id: string; items: Item[] };
    await answer(session, body.items[0]!.id, 'a').expect(200);
    const summary = await request(t.server)
      .get(`/api/v1/practice-sessions/${body.id}/summary`)
      .set(session.headers)
      .expect(200);
    expect(summary.body).toMatchObject({ status: 'in_progress', plannedCount: 2, answeredCount: 1, correctCount: 1 });
    expect(summary.body.items).toEqual([
      expect.objectContaining({
        term: 'bark',
        answered: true,
        isCorrect: true,
        grade: 'good',
        nextReviewAt: later(8 * HOUR).toISOString(),
      }),
      expect.objectContaining({ term: 'bank', answered: false, isCorrect: null, grade: null }),
    ]);

    // Acceso cruzado: el resumen y "terminar" de una sesión ajena responden 404 y no la cambian.
    const other = await signedIn();
    await request(t.server).get(`/api/v1/practice-sessions/${body.id}/summary`).set(other.session.headers).expect(404);
    await request(t.server).post(`/api/v1/practice-sessions/${body.id}/finish`).set(other.session.headers).expect(404);
    expect((await t.prisma.practiceSession.findUniqueOrThrow({ where: { id: body.id } })).status).toBe('in_progress');
  });

  it('las sesiones sin actividad por más de 2 h pasan a abandoned', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    await start(session).expect(200);
    t.clock.advance(HOUR);
    expect(await t.app.get(PracticeService).abandonIdle()).toBe(0);
    t.clock.advance(HOUR + MIN);
    expect(await t.app.get(PracticeService).abandonIdle()).toBe(1);
    expect((await t.prisma.practiceSession.findFirstOrThrow()).status).toBe('abandoned');
  });

  it('traducir → guardar → practicar a los 5 min → próxima revisión +8 h', async () => {
    fake.on('/internal/v1/translations', {
      body: {
        schema_version: 'translation-v1',
        mode: 'demo',
        data: {
          source_text: 'bark',
          source_language: 'en',
          target_language: 'es',
          primary_translation: 'ladrar',
          definition: null,
          part_of_speech: 'verb',
          register: 'neutral',
          senses: [],
          examples: [{ sentence: 'Dogs bark at night.', translation: 'Los perros ladran de noche.' }],
        },
        usage: {
          provider: 'demo',
          model: null,
          prompt_version: null,
          attempts: 1,
          latency_ms: 1,
          input_tokens: null,
          output_tokens: null,
          estimated_cost_usd: null,
        },
      },
    });
    const { session } = await signedIn();
    const translation = await request(t.server)
      .post('/api/v1/translations')
      .set(session.headers)
      .send({ text: 'bark', sourceLanguage: 'en', targetLanguage: 'es' })
      .expect(200);
    const hint = translation.body.saveHint as Record<string, string>;
    await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...hint, alreadySavedId: undefined, examples: translation.body.examples, origin: 'demo' })
      .expect(201);

    expect((await start(session).expect(200)).body.reason).toBe('nothing_due'); // todavía no pasaron 5 min
    t.clock.advance(5 * MIN);
    const [item] = (await start(session).expect(200)).body.session.items as Item[];
    const result = await answer(session, item!.id, 'a').expect(200);
    expect(result.body.nextReviewAt).toBe(new Date(NOW.getTime() + 5 * MIN + 8 * HOUR).toISOString());
    const due = await request(t.server).get('/api/v1/reviews/due').set(session.headers).expect(200);
    expect(due.body).toMatchObject({ dueCount: 0, nextDueAt: result.body.nextReviewAt });
  });
});

describe('POST /exercise-reports ("Este ejercicio está mal")', () => {
  function report(session: WebSession, body: Record<string, unknown>): request.Test {
    return request(t.server).post('/api/v1/exercise-reports').set(session.headers).send(body);
  }

  it('retira el ejercicio, no lo vuelve a servir y es idempotente', async () => {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    const first = (await start(session).expect(200)).body.session as {
      id: string;
      items: Array<Item & { reported: boolean }>;
    };
    const item = first.items[0] as Item & { reported: boolean };
    expect(item.reported).toBe(false);
    await answer(session, item.id, 'a').expect(200);
    const stateBefore = await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } });

    const created = await report(session, {
      sessionItemId: item.id,
      reason: 'wrong_answer',
      comment: '  Hay dos correctas ',
    }).expect(200);
    expect(created.body).toMatchObject({ reason: 'wrong_answer', alreadyReported: false });
    const stored = await t.prisma.exerciseReport.findFirstOrThrow({ include: { exercise: true } });
    expect(stored.comment).toBe('Hay dos correctas');
    expect(stored.exercise.retiredAt?.toISOString()).toBe(NOW.toISOString());

    // Repetir devuelve el original; no duplica.
    const again = await report(session, { sessionItemId: item.id, reason: 'other' }).expect(200);
    expect(again.body).toMatchObject({ id: created.body.id, reason: 'wrong_answer', alreadyReported: true });
    expect(await t.prisma.exerciseReport.count()).toBe(1);

    // No toca el intento ni la programación.
    const stateAfter = await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: wordId } });
    expect(stateAfter.nextReviewAt).toEqual(stateBefore.nextReviewAt);

    // La sesión muestra que ya se reportó; la próxima usa otro ejercicio.
    const reloaded = await request(t.server)
      .get(`/api/v1/practice-sessions/${first.id}`)
      .set(session.headers)
      .expect(200);
    expect(reloaded.body.items[0].reported).toBe(true);
    await t.prisma.reviewState.update({ where: { vocabularyItemId: wordId }, data: { nextReviewAt: ago(MIN) } });
    const next = (await start(session).expect(200)).body.session as { items: Item[] };
    const used = await t.prisma.practiceSessionItem.findUniqueOrThrow({ where: { id: next.items[0]?.id } });
    expect(used.exerciseId).not.toBe(stored.exerciseId);
  });

  it('validación y acceso cruzado', async () => {
    const { user, session } = await signedIn();
    await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    const item = ((await start(session).expect(200)).body.session as { items: Item[] }).items[0] as Item;
    expect((await report(session, { sessionItemId: item.id, reason: 'bad' }).expect(400)).body.error.code).toBe(
      'validation_failed',
    );
    await report(session, { sessionItemId: item.id, reason: 'other', comment: 'x'.repeat(301) }).expect(400);
    await report(session, { sessionItemId: randomUUID(), reason: 'other' }).expect(404);
    const other = await signedIn();
    expect((await report(other.session, { sessionItemId: item.id, reason: 'other' }).expect(404)).body.error.code).toBe(
      'not_found',
    );
    expect(await t.prisma.exerciseReport.count()).toBe(0);
    // Un comentario en blanco equivale a no enviarlo.
    await report(session, { sessionItemId: item.id, reason: 'unclear', comment: '   ' }).expect(200);
    expect((await t.prisma.exerciseReport.findFirstOrThrow()).comment).toBeNull();
  });
});

describe('pista de los huecos: traducción → definición (PRD-03)', () => {
  const DEFINITION = 'to make the short, loud sound that a dog makes';

  /** Palabra en el escalón 2 (toca completar), con definición y un `cloze` ya guardado. */
  async function clozeWord() {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, {
      term: 'bark',
      meaning: 'ladrar',
      step: 2,
      status: 'learning',
      nextReviewAt: ago(HOUR),
    });
    await t.prisma.vocabularyItem.update({ where: { id: wordId }, data: { definition: DEFINITION } });
    await t.prisma.exercise.create({
      data: {
        vocabularyItemId: wordId,
        type: 'cloze',
        prompt: {
          instruction: 'Completá con la palabra que falta.',
          context: 'The dogs ____ at night.',
          hint: 'vieja',
        },
        solution: { acceptedAnswers: ['bark'], caseSensitive: false },
        explanation: 'Es lo que hacen los perros.',
        schemaVersion: 'exercise-v1',
        origin: 'provider',
      },
    });
    return { user, session, wordId };
  }

  async function pastAttempt(user: User, wordId: string, minutesAgo: number, isCorrect: boolean, type = 'cloze') {
    await t.prisma.reviewAttempt.create({
      data: {
        userId: user.id,
        vocabularyItemId: wordId,
        exerciseType: type as 'cloze',
        isCorrect,
        evaluationMethod: 'normalized_match',
        grade: isCorrect ? 'good' : 'again',
        affectsSchedule: true,
        schedulerVersion: 'ladder-v1',
        stepBefore: 2,
        stepAfter: isCorrect ? 3 : 0,
        nextReviewAtAfter: ago(HOUR),
        idempotencyKey: randomUUID(),
        answeredAt: ago(minutesAgo * MIN),
      },
    });
  }

  async function clozeItem(session: WebSession) {
    const body = (await start(session).expect(200)).body.session as {
      items: Array<Item & { prompt: Item['prompt'] & Record<string, unknown> }>;
    };
    const item = body.items[0] as Item & { prompt: Record<string, unknown> };
    expect(item.type).toBe('cloze');
    return item;
  }

  it('el primer completar lleva la traducción; después de acertar uno, la definición; tras fallar, otra vez la traducción', async () => {
    const { user, session, wordId } = await clozeWord();

    const first = await clozeItem(session);
    expect(first.prompt).toMatchObject({ hint: 'ladrar', hintKind: 'translation', hintLanguage: 'es' });
    expect(first.prompt.translationHint).toBeUndefined();

    await pastAttempt(user, wordId, 30, true);
    const second = await clozeItem(session);
    expect(second.prompt).toMatchObject({
      hint: DEFINITION,
      hintKind: 'definition',
      hintLanguage: 'en',
      translationHint: 'ladrar',
    });

    // Un fallo posterior (de cualquier tipo) vuelve a la traducción hasta acertar otro completar.
    await pastAttempt(user, wordId, 10, false, 'multiple_choice');
    expect((await clozeItem(session)).prompt).toMatchObject({ hint: 'ladrar', hintKind: 'translation' });

    // Sin definición (ya se pidió y no vino ninguna que sirva), siempre la traducción.
    await pastAttempt(user, wordId, 5, true);
    await t.prisma.vocabularyItem.update({
      where: { id: wordId },
      data: { definition: null, definitionRequestedAt: ago(HOUR) },
    });
    expect((await clozeItem(session)).prompt).toMatchObject({ hint: 'ladrar', hintKind: 'translation' });
  });

  it('«Ver en español»: acertar cuenta como "Me costó" y no se puede cambiar la calificación', async () => {
    const { user, session, wordId } = await clozeWord();
    await pastAttempt(user, wordId, 30, true);
    const item = await clozeItem(session);
    expect(item.prompt.hintKind).toBe('definition');

    const response = await request(t.server)
      .post('/api/v1/reviews/attempts')
      .set(session.headers)
      .send({ sessionItemId: item.id, answer: 'bark', idempotencyKey: randomUUID(), hintRevealed: true })
      .expect(200);
    expect(response.body).toMatchObject({ isCorrect: true, grade: 'hard', canAdjustGrade: false });
    const attempt = await t.prisma.reviewAttempt.findUniqueOrThrow({
      where: { id: response.body.attemptId as string },
    });
    expect(attempt.hintRevealed).toBe(true);
    await request(t.server)
      .patch(`/api/v1/reviews/attempts/${attempt.id}`)
      .set(session.headers)
      .send({ grade: 'easy' })
      .expect(409);
  });

  it('«Ver en español» se ignora si la pista ya era la traducción', async () => {
    const { session } = await clozeWord();
    const item = await clozeItem(session);
    const response = await request(t.server)
      .post('/api/v1/reviews/attempts')
      .set(session.headers)
      .send({ sessionItemId: item.id, answer: 'bark', idempotencyKey: randomUUID(), hintRevealed: true })
      .expect(200);
    expect(response.body).toMatchObject({ isCorrect: true, grade: 'good', canAdjustGrade: true });
  });

  it('a una palabra sin definición se le pide una sola vez, junto con un completar extra', async () => {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    await start(session).expect(200);
    const [call] = fake.calls(EXERCISES);
    const items = call?.body?.items as Array<{ ref: string; want_definition: boolean; exercise_types: string[] }>;
    expect(items).toEqual([expect.objectContaining({ ref: wordId, want_definition: true })]);
    const word = await t.prisma.vocabularyItem.findUniqueOrThrow({ where: { id: wordId } });
    expect(word.definition).toBe(FAKE_DEFINITION);
    expect(word.definitionRequestedAt).toEqual(NOW);

    // Ya tiene ejercicios y definición: la próxima sesión no vuelve a pedir nada.
    await t.prisma.vocabularyItem.update({ where: { id: wordId }, data: { definition: null } });
    await start(session).expect(200);
    expect(fake.calls(EXERCISES)).toHaveLength(1);
  });

  it('con ejercicios guardados pero sin definición, pide solo un completar con la definición', async () => {
    const { user, session } = await signedIn();
    const wordId = await createWord(t, user, { term: 'bark', meaning: 'ladrar', nextReviewAt: ago(HOUR) });
    await start(session).expect(200); // genera los ejercicios (y marca la definición pedida)
    await t.prisma.vocabularyItem.update({
      where: { id: wordId },
      data: { definition: null, definitionRequestedAt: null },
    });
    await start(session).expect(200);
    const second = fake.calls(EXERCISES)[1];
    expect(second?.body?.items).toEqual([
      expect.objectContaining({ ref: wordId, want_definition: true, exercise_types: ['cloze'] }),
    ]);
  });
});
