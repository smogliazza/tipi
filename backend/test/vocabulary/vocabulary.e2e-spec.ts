/**
 * /vocabulary: guardar, listar con filtros, detalle, editar, archivar, borrar y
 * acceso cruzado (P0-07, P0-08, P0-15).
 */
import request from 'supertest';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const MINUTE = 60_000;
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

beforeEach(async () => {
  await resetDatabase();
  t.clock.set(new Date('2026-10-15T12:00:00.000Z'));
});

afterAll(async () => {
  await t.app.close();
});

const BARK = {
  term: '  Bark ',
  meaning: 'ladrar',
  learningLanguage: 'en',
  nativeLanguage: 'es',
  lookupDirection: 'to_native',
  partOfSpeech: 'verb',
  senses: [{ meaning: 'corteza', partOfSpeech: 'noun' }],
  examples: [{ sentence: 'Dogs bark at night.', translation: 'Los perros ladran de noche.' }],
  notes: 'Lo vi en una serie',
  origin: 'manual',
};

async function signedIn(timezone = 'UTC'): Promise<WebSession> {
  return webSessionFor(t, await createUser(t, { timezone }));
}

async function save(session: WebSession, body: Record<string, unknown>): Promise<request.Response> {
  return request(t.server).post('/api/v1/vocabulary').set(session.headers).send(body);
}

describe('POST /vocabulary', () => {
  it('guarda la palabra con estado de repaso inicial (+5 min)', async () => {
    const session = await signedIn();
    const response = await save(session, BARK);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      term: 'Bark',
      meaning: 'ladrar',
      learningLanguage: 'en',
      nativeLanguage: 'es',
      partOfSpeech: 'verb',
      senses: [{ meaning: 'corteza', partOfSpeech: 'noun' }],
      notes: 'Lo vi en una serie',
      origin: 'manual',
      archived: false,
      review: { status: 'new', step: 0, nextReviewAt: '2026-10-15T12:05:00.000Z', reviewCount: 0 },
    });
    const stored = await t.prisma.vocabularyItem.findFirstOrThrow({ include: { examples: true } });
    expect(stored.termNormalized).toBe('bark');
    expect(stored.examples).toHaveLength(1);
  });

  it('409 vocabulary_already_exists con el id existente (sin distinguir mayúsculas ni puntuación)', async () => {
    const session = await signedIn();
    const first = await save(session, BARK);
    const duplicate = await save(session, { ...BARK, term: '¿bark?' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatchObject({
      code: 'vocabulary_already_exists',
      details: [{ field: 'term', issue: 'already_exists', existingId: first.body.id as string }],
    });
  });

  it('la misma palabra en otro par de idiomas o de otro usuario no es duplicado', async () => {
    const session = await signedIn();
    await save(session, BARK);
    expect((await save(session, { ...BARK, nativeLanguage: 'pt', meaning: 'latir' })).status).toBe(201);
    expect((await save(await signedIn(), BARK)).status).toBe(201);
  });

  it.each([
    [{ term: '   ' }, 'term', 'matches'],
    [{ meaning: 'x'.repeat(301) }, 'meaning', 'max_length'],
    [{ learningLanguage: 'es' }, 'nativeLanguage', 'same_as_learning_language'],
    [{ learningLanguage: 'de' }, 'learningLanguage', 'language_not_available'],
    [{ origin: 'fallback' }, 'origin', 'is_in'],
    [{ origin: 'unknown' }, 'origin', 'is_in'],
    [{ examples: [1, 2, 3, 4].map((n) => ({ sentence: `S ${n}` })) }, 'examples', 'array_max_size'],
    [{ senses: [{ meaning: '' }] }, 'senses.0.meaning', 'matches'],
    [{ lookupDirection: 'sideways' }, 'lookupDirection', 'is_in'],
  ])('rechaza %j', async (override, field, issue) => {
    const response = await save(await signedIn(), { ...BARK, ...override });
    expect(response.status).toBe(400);
    expect(response.body.error.details).toContainEqual({ field, issue });
  });

  it('sin CSRF → 403; sin sesión → 401', async () => {
    const session = await signedIn();
    await request(t.server).post('/api/v1/vocabulary').set('Cookie', session.headers.Cookie).send(BARK).expect(403);
    await request(t.server).post('/api/v1/vocabulary').send(BARK).expect(401);
  });
});

describe('GET /vocabulary', () => {
  async function seedLibrary(session: WebSession): Promise<Record<string, string>> {
    const ids: Record<string, string> = {};
    for (const [term, meaning] of [
      ['bark', 'ladrar'],
      ['cozy', 'acogedor'],
      ['deadline', 'fecha límite'],
      ['actually', 'en realidad'],
    ] as const) {
      ids[term] = (await save(session, { ...BARK, term, meaning, senses: [], examples: [] })).body.id as string;
      t.clock.advance(MINUTE);
    }
    return ids;
  }

  it('lista paginada, la más reciente primero', async () => {
    const session = await signedIn();
    await seedLibrary(session);
    const page1 = await request(t.server).get('/api/v1/vocabulary?pageSize=3').set(session.headers).expect(200);
    expect(page1.body.meta).toEqual({ page: 1, pageSize: 3, total: 4 });
    expect((page1.body.data as { term: string }[]).map((item) => item.term)).toEqual(['actually', 'deadline', 'cozy']);
    const page2 = await request(t.server).get('/api/v1/vocabulary?pageSize=3&page=2').set(session.headers).expect(200);
    expect((page2.body.data as { term: string }[]).map((item) => item.term)).toEqual(['bark']);
  });

  it('busca en término y significado sin distinguir mayúsculas', async () => {
    const session = await signedIn();
    await seedLibrary(session);
    const byTerm = await request(t.server).get('/api/v1/vocabulary?q=COZ').set(session.headers).expect(200);
    expect((byTerm.body.data as { term: string }[]).map((item) => item.term)).toEqual(['cozy']);
    const byMeaning = await request(t.server).get('/api/v1/vocabulary').query({ q: 'límite' }).set(session.headers);
    expect((byMeaning.body.data as { term: string }[]).map((item) => item.term)).toEqual(['deadline']);
  });

  it('los comodines de SQL se buscan literalmente', async () => {
    const session = await signedIn();
    await seedLibrary(session);
    for (const q of ['%', '_', '\\']) {
      const response = await request(t.server).get('/api/v1/vocabulary').query({ q }).set(session.headers).expect(200);
      expect(response.body.meta.total).toBe(0);
    }
  });

  it('orden alfabético y por próxima revisión', async () => {
    const session = await signedIn();
    await seedLibrary(session);
    const alphabetical = await request(t.server).get('/api/v1/vocabulary?sort=alphabetical').set(session.headers);
    expect((alphabetical.body.data as { term: string }[]).map((item) => item.term)).toEqual([
      'actually',
      'bark',
      'cozy',
      'deadline',
    ]);
    const next = await request(t.server).get('/api/v1/vocabulary?sort=next_review').set(session.headers);
    expect((next.body.data as { term: string }[])[0]?.term).toBe('bark');
  });

  it('filtros por estado, archivadas y próxima práctica', async () => {
    const session = await signedIn('America/Montevideo');
    const ids = await seedLibrary(session);
    await t.prisma.reviewState.update({
      where: { vocabularyItemId: ids.cozy },
      data: { status: 'learning', step: 2, nextReviewAt: new Date('2026-10-17T12:00:00.000Z') },
    });
    await t.prisma.reviewState.update({
      where: { vocabularyItemId: ids.deadline },
      data: { status: 'reviewing', step: 4, nextReviewAt: new Date('2026-10-30T12:00:00.000Z') },
    });
    await request(t.server)
      .patch(`/api/v1/vocabulary/${ids.actually}`)
      .set(session.headers)
      .send({ archived: true })
      .expect(200);

    const terms = async (query: string): Promise<string[]> =>
      (
        (await request(t.server).get(`/api/v1/vocabulary?${query}&sort=alphabetical`).set(session.headers)).body
          .data as { term: string }[]
      ).map((item) => item.term);

    expect(await terms('status=learning')).toEqual(['cozy']);
    expect(await terms('status=new')).toEqual(['bark']); // la archivada no aparece
    expect(await terms('status=archived')).toEqual(['actually']);
    // Ahora: 2026-10-15T12:04Z. bark vence 12:05Z → hoy (fin del día en Montevideo: 2026-10-16T02:59:59Z).
    expect(await terms('due=overdue')).toEqual([]);
    expect(await terms('due=today')).toEqual(['bark']);
    expect(await terms('due=week')).toEqual(['bark', 'cozy']);
    t.clock.advance(10 * MINUTE);
    expect(await terms('due=overdue')).toEqual(['bark']);
  });

  it('valida la consulta', async () => {
    const session = await signedIn();
    for (const query of ['pageSize=101', 'page=0', 'status=forgotten', 'due=yesterday', 'sort=random']) {
      await request(t.server).get(`/api/v1/vocabulary?${query}`).set(session.headers).expect(400);
    }
  });
});

describe('GET/PATCH/DELETE /vocabulary/:id', () => {
  it('detalle con ejemplos, estado e intentos', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    const detail = await request(t.server).get(`/api/v1/vocabulary/${id}`).set(session.headers).expect(200);
    expect(detail.body).toMatchObject({
      id,
      examples: [
        { sentence: 'Dogs bark at night.', translation: 'Los perros ladran de noche.', position: 0, origin: 'manual' },
      ],
      recentAttempts: [],
      review: { status: 'new' },
    });
  });

  it('edita significado, notas, sentidos y ejemplos', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    const response = await request(t.server)
      .patch(`/api/v1/vocabulary/${id}`)
      .set(session.headers)
      .send({
        meaning: 'ladrar (perro)',
        notes: null,
        senses: [],
        examples: [{ sentence: 'It barks.' }, { sentence: 'They bark.' }],
      })
      .expect(200);
    expect(response.body).toMatchObject({ meaning: 'ladrar (perro)', notes: null, senses: [] });
    expect(
      (response.body.examples as { sentence: string; position: number }[]).map((e) => [e.position, e.sentence]),
    ).toEqual([
      [0, 'It barks.'],
      [1, 'They bark.'],
    ]);
  });

  it('cambiar el significado retira los ejercicios del significado anterior; lo demás no', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    const exercise = await t.prisma.exercise.create({
      data: {
        vocabularyItemId: id,
        type: 'recall',
        prompt: { term: 'bark' },
        solution: { expected_meaning: 'ladrar' },
        explanation: 'x',
        schemaVersion: 'exercise-v1',
        origin: 'fallback',
      },
    });
    const patch = (data: Record<string, unknown>) =>
      request(t.server).patch(`/api/v1/vocabulary/${id}`).set(session.headers).send(data).expect(200);

    // Mismo significado (otra capitalización) o solo notas: el ejercicio sigue activo.
    await patch({ meaning: 'Ladrar', notes: 'otra nota' });
    expect((await t.prisma.exercise.findUniqueOrThrow({ where: { id: exercise.id } })).retiredAt).toBeNull();

    await patch({ meaning: 'corteza', examples: [] });
    const retired = await t.prisma.exercise.findUniqueOrThrow({ where: { id: exercise.id } });
    expect(retired.retiredAt).not.toBeNull();
    // El calendario de la palabra no cambia.
    expect(await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: id } })).toMatchObject({
      step: 0,
      isSuspended: false,
    });
  });

  it('definición (PRD-03): se edita, se borra, y al cambiar el significado se vuelve a pedir', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    const patch = (data: Record<string, unknown>) =>
      request(t.server).patch(`/api/v1/vocabulary/${id}`).set(session.headers).send(data).expect(200);

    expect((await patch({ definition: '  to make a loud sound  ' })).body.definition).toBe('to make a loud sound');
    await t.prisma.vocabularyItem.update({ where: { id }, data: { definitionRequestedAt: new Date() } });
    // Otro cambio no la toca.
    expect((await patch({ notes: 'x' })).body.definition).toBe('to make a loud sound');

    // Cambia el significado sin mandar definición: la vieja describía el anterior.
    expect((await patch({ meaning: 'corteza' })).body.definition).toBeNull();
    const word = await t.prisma.vocabularyItem.findUniqueOrThrow({ where: { id } });
    expect(word.definitionRequestedAt).toBeNull();

    // Cambia el significado mandando la definición del sentido nuevo.
    expect((await patch({ meaning: 'ladrar', definition: 'the sound a dog makes' })).body.definition).toBe(
      'the sound a dog makes',
    );
    expect((await patch({ definition: null })).body.definition).toBeNull();
    await request(t.server)
      .patch(`/api/v1/vocabulary/${id}`)
      .set(session.headers)
      .send({ definition: 'x'.repeat(301) })
      .expect(400);
  });

  it('archivar suspende los repasos y desarchivar los reanuda', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    await request(t.server).patch(`/api/v1/vocabulary/${id}`).set(session.headers).send({ archived: true }).expect(200);
    expect((await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: id } })).isSuspended).toBe(true);
    const restored = await request(t.server)
      .patch(`/api/v1/vocabulary/${id}`)
      .set(session.headers)
      .send({ archived: false })
      .expect(200);
    expect(restored.body.archived).toBe(false);
    expect((await t.prisma.reviewState.findUniqueOrThrow({ where: { vocabularyItemId: id } })).isSuspended).toBe(false);
  });

  it('no permite cambiar el término ni los idiomas', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    const response = await request(t.server)
      .patch(`/api/v1/vocabulary/${id}`)
      .set(session.headers)
      .send({ term: 'meow', learningLanguage: 'fr' })
      .expect(400);
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'term', issue: 'unknown_field' },
        { field: 'learningLanguage', issue: 'unknown_field' },
      ]),
    );
  });

  it('borra en cascada', async () => {
    const session = await signedIn();
    const id = (await save(session, BARK)).body.id as string;
    await request(t.server).delete(`/api/v1/vocabulary/${id}`).set(session.headers).expect(204);
    await request(t.server).get(`/api/v1/vocabulary/${id}`).set(session.headers).expect(404);
    expect(await t.prisma.reviewState.count()).toBe(0);
    expect(await t.prisma.vocabularyExample.count()).toBe(0);
  });

  it('acceso cruzado: leer, editar o borrar una palabra ajena responde 404 y no la modifica', async () => {
    const alice = await signedIn();
    const bob = await signedIn();
    const id = (await save(alice, BARK)).body.id as string;

    for (const response of [
      await request(t.server).get(`/api/v1/vocabulary/${id}`).set(bob.headers),
      await request(t.server).patch(`/api/v1/vocabulary/${id}`).set(bob.headers).send({ meaning: 'hackeado' }),
      await request(t.server).delete(`/api/v1/vocabulary/${id}`).set(bob.headers),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('not_found');
    }
    const list = await request(t.server).get('/api/v1/vocabulary').set(bob.headers).expect(200);
    expect(list.body.meta.total).toBe(0);
    const stored = await t.prisma.vocabularyItem.findUniqueOrThrow({ where: { id } });
    expect(stored.meaning).toBe('ladrar');
  });

  it('id inválido → 404', async () => {
    const session = await signedIn();
    await request(t.server).get('/api/v1/vocabulary/abc').set(session.headers).expect(404);
  });
});
