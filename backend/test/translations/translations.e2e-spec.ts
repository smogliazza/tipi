/**
 * POST /translations contra un servicio lingüístico simulado (servidor HTTP real, cero
 * tokens): caché, saveHint, registro de uso, validación de contrato, errores, reintentos,
 * timeouts y límites. También el origen verificado al guardar desde una traducción.
 */
import request from 'supertest';
import { LanguageServiceClient } from '../../src/integrations/language-service/language-service.client';
import { createUser, webSessionFor, type WebSession } from '../factories/users';
import { FakeLanguageService, fixture, languageError } from '../support/fake-language-service';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

const PATH = '/internal/v1/translations';
const fake = new FakeLanguageService();
let t: TestApp;
let fakeUrl = '';

const DEMO = fixture('valid/translation.response.demo');
const LIVE = fixture('valid/translation.response.live');

beforeAll(async () => {
  fakeUrl = await fake.start();
  t = await createTestApp({ LANGUAGE_SERVICE_URL: fakeUrl, LANGUAGE_SERVICE_TIMEOUT_MS: '1500' });
});

beforeEach(async () => {
  await resetDatabase();
  fake.reset();
  fake.on(PATH, { body: DEMO });
  t.app.get(LanguageServiceClient).forgetProviderInfo();
});

afterAll(async () => {
  await t.app.close();
  await fake.stop();
});

async function signedIn(): Promise<WebSession> {
  return webSessionFor(t, await createUser(t));
}

function translate(session: WebSession, body: Record<string, unknown>): request.Test {
  return request(t.server)
    .post('/api/v1/translations')
    .set(session.headers)
    .send({ text: 'bark', sourceLanguage: 'en', targetLanguage: 'es', ...body });
}

describe('POST /translations', () => {
  it('traduce en modo demo, con saveHint, y registra el uso sin texto del usuario', async () => {
    const session = await signedIn();
    const response = await translate(session, {}).set('X-Request-Id', 'req_e2e-1').expect(200);
    expect(response.body).toMatchObject({
      sourceText: 'bark',
      sourceLanguage: 'en',
      targetLanguage: 'es',
      primaryTranslation: 'ladrar',
      partOfSpeech: 'verb',
      register: 'neutral',
      mode: 'demo',
      cached: false,
      saveHint: {
        lookupDirection: 'to_native',
        term: 'bark',
        meaning: 'ladrar',
        learningLanguage: 'en',
        nativeLanguage: 'es',
        alreadySavedId: null,
      },
    });
    expect(response.body.senses[0]).toEqual({
      meaning: 'corteza (de un árbol)',
      partOfSpeech: 'noun',
      register: 'neutral',
      note: 'Sustantivo, no confundir con el verbo.',
      definition: 'the hard outer covering of a tree',
    });
    expect(response.body.definition).toBe('to make the short, loud sound that a dog makes');
    expect(response.body.examples.length).toBeGreaterThan(0);

    // Petición interna: token, request id, plazo y payload mínimo (sin datos personales).
    const [call] = fake.calls(PATH);
    expect(call?.headers['x-internal-token']).toBe('test-internal-token-0123456789abcdef');
    expect(call?.headers['x-request-id']).toBe('req_e2e-1');
    expect(Number(call?.headers['x-deadline-ms'])).toBeLessThanOrEqual(1500);
    expect(call?.body).toEqual({
      request_id: 'req_e2e-1',
      text: 'bark',
      source_language: 'en',
      target_language: 'es',
      max_senses: 4,
      max_examples: 3,
      examples_language: 'en',
      learner_level: null,
    });

    const [log] = await t.prisma.providerUsageLog.findMany();
    expect(log).toMatchObject({ requestId: 'req_e2e-1', operation: 'translate', provider: 'demo', status: 'demo' });
    expect(JSON.stringify(log)).not.toContain('bark');
  });

  it('la segunda consulta igual sale de la caché (sin llamar al servicio)', async () => {
    const session = await signedIn();
    await translate(session, {}).expect(200);
    const second = await translate(session, { text: '  BARK? ' }).expect(200);
    expect(second.body).toMatchObject({ cached: true, mode: 'demo', primaryTranslation: 'ladrar' });
    expect(fake.calls(PATH)).toHaveLength(1);
    const [entry] = await t.prisma.translationCache.findMany();
    expect(entry).toMatchObject({ queryNormalized: 'bark', provider: 'demo', hitCount: 1, examplesLanguageCode: 'en' });
    expect(entry?.expiresAt.toISOString()).toBe('2026-11-14T12:00:00.000Z'); // +30 días
    expect(entry).not.toHaveProperty('userId');
  });

  it('la caché distingue el proveedor: un resultado demo no se sirve como real', async () => {
    const session = await signedIn();
    await translate(session, {}).expect(200);
    fake.health = { ...fake.health, mode: 'live', translation_adapter: 'openai_compatible' };
    t.app.get(LanguageServiceClient).forgetProviderInfo();
    fake.on(PATH, { body: LIVE });
    const response = await translate(session, {}).expect(200);
    expect(response.body).toMatchObject({ mode: 'live', cached: false });
    expect(await t.prisma.translationCache.count()).toBe(2);
    const live = await t.prisma.providerUsageLog.findFirstOrThrow({ where: { status: 'success' } });
    expect(live).toMatchObject({ provider: 'openai_compatible', model: 'gpt-5.4-nano', inputTokens: 412 });
    expect(live.estimatedCostUsd?.toString()).toBe('0.00037');
  });

  it('no cachea consultas de más de 80 caracteres', async () => {
    const session = await signedIn();
    const long = `bark ${'x'.repeat(90)}`;
    fake.on(PATH, { body: { ...DEMO, data: { ...(DEMO.data as object), source_text: long } } });
    await translate(session, { text: long }).expect(200);
    await translate(session, { text: long }).expect(200);
    expect(fake.calls(PATH)).toHaveLength(2);
    expect(await t.prisma.translationCache.count()).toBe(0);
  });

  it('hacia el idioma que se aprende: el término es la traducción (ADR-0008)', async () => {
    const session = await signedIn();
    fake.on(PATH, {
      body: {
        ...DEMO,
        data: {
          ...(DEMO.data as object),
          source_text: 'ladrar',
          source_language: 'es',
          target_language: 'en',
          primary_translation: 'bark',
          senses: [],
        },
      },
    });
    const response = await translate(session, { text: 'ladrar', sourceLanguage: 'es', targetLanguage: 'en' });
    expect(response.status).toBe(200);
    expect(response.body.saveHint).toMatchObject({ lookupDirection: 'to_learning', term: 'bark', meaning: 'ladrar' });
    expect(fake.calls(PATH)[0]?.body).toMatchObject({ examples_language: 'en' });
  });

  it('saveHint informa si ya está guardada', async () => {
    const session = await signedIn();
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({
        term: 'Bark',
        meaning: 'ladrar',
        learningLanguage: 'en',
        nativeLanguage: 'es',
        lookupDirection: 'to_native',
        origin: 'manual',
      })
      .expect(201);
    const response = await translate(session, {}).expect(200);
    expect(response.body.saveHint.alreadySavedId).toBe(saved.body.id);
  });

  it('valida idiomas: distintos, habilitados y uno del usuario', async () => {
    const session = await signedIn();
    for (const body of [
      { targetLanguage: 'en' },
      { sourceLanguage: 'de' },
      { sourceLanguage: 'fr', targetLanguage: 'it' },
      { text: '   ' },
      { text: 'x'.repeat(201) },
      { text: '¿?' },
    ]) {
      const response = await translate(session, body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('validation_failed');
    }
    expect(fake.calls(PATH)).toHaveLength(0);
  });

  it('sin el idioma nativo no hay saveHint (en → fr con nativo es)', async () => {
    const session = await signedIn();
    fake.on(PATH, { body: { ...DEMO, data: { ...(DEMO.data as object), target_language: 'fr' } } });
    const response = await translate(session, { targetLanguage: 'fr' }).expect(200);
    expect(response.body.saveHint).toBeNull();
  });

  it('exige sesión', async () => {
    await request(t.server).post('/api/v1/translations').send({ text: 'bark' }).expect(401);
  });

  it('demo: palabra fuera del diccionario → 422 con sugerencias, sin inventar', async () => {
    const session = await signedIn();
    fake.on(PATH, { status: 422, body: languageError('demo_term_not_available', false, ['bark', 'bank']) });
    const response = await translate(session, { text: 'serendipity' }).expect(422);
    expect(response.body.error.code).toBe('demo_term_not_available');
    expect(response.body.error.details[0].suggestions).toEqual(['bark', 'bank']);
    expect(fake.calls(PATH)).toHaveLength(1); // no se reintenta
    const [log] = await t.prisma.providerUsageLog.findMany();
    expect(log).toMatchObject({ status: 'demo', errorCode: 'demo_term_not_available' });
    expect(await t.prisma.translationCache.count()).toBe(0);
  });

  it.each([
    ['invalid/translation.empty-primary'],
    ['invalid/translation.extra-field'],
    ['invalid/translation.unknown-mode'],
    ['invalid/translation.missing-usage'],
  ])('respuesta fuera de contrato (%s) → 502, sin cachear', async (name) => {
    const session = await signedIn();
    fake.on(PATH, { body: fixture(name) });
    const response = await translate(session, {}).expect(502);
    expect(response.body.error.code).toBe('language_service_invalid_output');
    expect(await t.prisma.translationCache.count()).toBe(0);
    const [log] = await t.prisma.providerUsageLog.findMany();
    expect(log).toMatchObject({ status: 'invalid_output', errorCode: 'invalid_output' });
  });

  it('JSON roto → 502', async () => {
    const session = await signedIn();
    fake.on(PATH, { body: '{"schema_version": ' });
    expect((await translate(session, {}).expect(502)).body.error.code).toBe('language_service_invalid_output');
  });

  it('generation_failed_validation → 502 sin reintentar', async () => {
    const session = await signedIn();
    fake.on(PATH, { status: 422, body: languageError('generation_failed_validation', false) });
    await translate(session, {}).expect(502);
    expect(fake.calls(PATH)).toHaveLength(1);
  });

  it('error reintentable: reintenta una vez y responde si el segundo intento funciona', async () => {
    const session = await signedIn();
    fake.queue(PATH, { status: 502, body: languageError('provider_error', true) });
    const response = await translate(session, {}).expect(200);
    expect(response.body.primaryTranslation).toBe('ladrar');
    expect(fake.calls(PATH)).toHaveLength(2);
    const statuses = (await t.prisma.providerUsageLog.findMany({ orderBy: { id: 'asc' } })).map((log) => log.status);
    expect(statuses).toEqual(['provider_error', 'demo']);
  });

  it.each([
    [504, 'provider_timeout', 504, 'language_service_timeout'],
    [429, 'provider_rate_limited', 429, 'rate_limited'],
    [502, 'provider_error', 503, 'language_service_unavailable'],
  ])('Python %i %s (dos veces) → %i %s', async (status, code, publicStatus, publicCode) => {
    const session = await signedIn();
    fake.on(PATH, { status, body: languageError(code, true) });
    const response = await translate(session, {});
    expect(response.status).toBe(publicStatus);
    expect(response.body.error.code).toBe(publicCode);
    expect(fake.calls(PATH)).toHaveLength(2);
  });

  it('token interno incorrecto → 503, sin reintentar', async () => {
    const session = await signedIn();
    fake.on(PATH, { status: 401, body: languageError('unauthorized', false) });
    expect((await translate(session, {}).expect(503)).body.error.code).toBe('language_service_unavailable');
    expect(fake.calls(PATH)).toHaveLength(1);
  });

  it('error de NestJS en la petición (400 de Python) → 500', async () => {
    const session = await signedIn();
    fake.on(PATH, { status: 400, body: languageError('invalid_request', false) });
    expect((await translate(session, {}).expect(500)).body.error.code).toBe('internal_error');
  });

  it('el servicio no responde a tiempo → 504 (no reintenta pasada la mitad del plazo)', async () => {
    const session = await signedIn();
    fake.on(PATH, { body: DEMO, delayMs: 3000 });
    const started = Date.now();
    const response = await translate(session, {});
    expect(response.status).toBe(504);
    expect(response.body.error.code).toBe('language_service_timeout');
    expect(Date.now() - started).toBeLessThan(2500);
    expect(fake.calls(PATH)).toHaveLength(1);
    const [log] = await t.prisma.providerUsageLog.findMany();
    expect(log).toMatchObject({ status: 'timeout', errorCode: 'client_timeout' });
  });
});

describe('POST /translations con el servicio caído', () => {
  it('conexión rechazada → 503', async () => {
    const down = await createTestApp({ LANGUAGE_SERVICE_URL: 'http://127.0.0.1:1' });
    try {
      await resetDatabase();
      const session = await webSessionFor(down, await createUser(down));
      const response = await request(down.server)
        .post('/api/v1/translations')
        .set(session.headers)
        .send({ text: 'bark', sourceLanguage: 'en', targetLanguage: 'es' });
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe('language_service_unavailable');
    } finally {
      await down.app.close();
    }
  });
});

describe('límites de traducción', () => {
  it('RATE_LIMIT_TRANSLATIONS_PER_MINUTE por usuario → 429 con Retry-After', async () => {
    const limited = await createTestApp({
      LANGUAGE_SERVICE_URL: fakeUrl,
      LANGUAGE_SERVICE_TIMEOUT_MS: '1500',
      RATE_LIMIT_TRANSLATIONS_PER_MINUTE: '2',
    });
    try {
      await resetDatabase();
      const session = await webSessionFor(limited, await createUser(limited));
      const send = (): request.Test =>
        request(limited.server)
          .post('/api/v1/translations')
          .set(session.headers)
          .send({ text: 'bark', sourceLanguage: 'en', targetLanguage: 'es' });
      await send().expect(200);
      await send().expect(200);
      const response = await send().expect(429);
      expect(response.body.error.code).toBe('rate_limited');
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      // Otro usuario no comparte el límite.
      const other = await webSessionFor(limited, await createUser(limited));
      await request(limited.server)
        .post('/api/v1/translations')
        .set(other.headers)
        .send({ text: 'bark', sourceLanguage: 'en', targetLanguage: 'es' })
        .expect(200);
    } finally {
      await limited.app.close();
    }
  });
});

describe('guardar desde una traducción (origen verificado)', () => {
  const body = {
    term: 'bark',
    meaning: 'ladrar',
    learningLanguage: 'en',
    nativeLanguage: 'es',
    lookupDirection: 'to_native',
  };

  it('toma origen, proveedor y ejemplos de la caché', async () => {
    const session = await signedIn();
    const translation = await translate(session, {}).expect(200);
    const example = translation.body.examples[0] as { sentence: string; translation: string };
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, origin: 'provider', examples: [example, { sentence: 'Mine: the dog barks.' }] })
      .expect(201);
    expect(saved.body.origin).toBe('demo');
    const item = await t.prisma.vocabularyItem.findUniqueOrThrow({
      where: { id: saved.body.id as string },
      include: { examples: { orderBy: { position: 'asc' } } },
    });
    expect(item).toMatchObject({ origin: 'demo', provider: 'demo', model: null });
    expect(item.examples.map((e) => e.origin)).toEqual(['demo', 'manual']);
  });

  it('sin una traducción que lo respalde queda como manual', async () => {
    const session = await signedIn();
    const unbacked = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, origin: 'provider' })
      .expect(201);
    expect(unbacked.body.origin).toBe('manual');
  });

  it('elegir otro sentido de la traducción conserva el origen, pero no hereda los ejemplos', async () => {
    const session = await signedIn();
    const translation = await translate(session, {}).expect(200);
    const example = translation.body.examples[0] as { sentence: string; translation: string };
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, meaning: 'Corteza (de un árbol)', origin: 'provider', examples: [example] })
      .expect(201);
    expect(saved.body.origin).toBe('demo');
    const item = await t.prisma.vocabularyItem.findUniqueOrThrow({
      where: { id: saved.body.id as string },
      include: { examples: true },
    });
    // Los ejemplos de la traducción ilustran «ladrar»: con «corteza» quedan como propios.
    expect(item.examples.map((e) => e.origin)).toEqual(['manual']);
  });

  it('en sentido inverso (es → en) los sentidos no son significados: queda como manual', async () => {
    const session = await signedIn();
    await translate(session, {}).expect(200);
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, meaning: 'corteza (de un árbol)', lookupDirection: 'to_learning', origin: 'provider' })
      .expect(201);
    expect(saved.body.origin).toBe('manual');
  });

  it('guarda la definición del significado elegido, tomada de la caché (PRD-03)', async () => {
    const session = await signedIn();
    await translate(session, {}).expect(200);
    const save = (meaning: string, definition?: string) =>
      request(t.server)
        .post('/api/v1/vocabulary')
        .set(session.headers)
        .send({ ...body, meaning, origin: 'provider', ...(definition ? { definition } : {}) });
    const primary = await save('ladrar').expect(201);
    expect(primary.body.definition).toBe('to make the short, loud sound that a dog makes');

    await request(t.server)
      .delete(`/api/v1/vocabulary/${primary.body.id as string}`)
      .set(session.headers)
      .expect(204);
    const sense = await save('corteza (de un árbol)').expect(201);
    expect(sense.body.definition).toBe('the hard outer covering of a tree');
  });

  it('sin traducción que la respalde no hay definición (el cliente no la decide)', async () => {
    const session = await signedIn();
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, origin: 'manual', definition: 'inventada por el cliente' });
    // El campo no existe al crear: se rechaza, como cualquier campo desconocido.
    expect(saved.status).toBe(400);
  });

  it('el significado editado no hereda el origen del proveedor', async () => {
    const session = await signedIn();
    await translate(session, {}).expect(200);
    const saved = await request(t.server)
      .post('/api/v1/vocabulary')
      .set(session.headers)
      .send({ ...body, meaning: 'ladrar fuerte', origin: 'provider' })
      .expect(201);
    expect(saved.body.origin).toBe('manual');
  });
});
