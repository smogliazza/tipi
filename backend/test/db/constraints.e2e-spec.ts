/**
 * Verifica contra PostgreSQL real cada restricción escrita a mano en la migración
 * inicial (docs/database/indexes-and-constraints.md): CHECK, índice único parcial,
 * índices parciales y claves foráneas compuestas. Así no se pierden si alguien
 * regenera migraciones.
 */
import { randomUUID } from 'node:crypto';
import { Client, DatabaseError } from 'pg';
import { truncateAll } from '../support/global-setup';

type Row = Record<string, unknown>;

let client: Client;

/** Inserta una fila con SQL parametrizado y devuelve el resultado. */
async function insert(table: string, row: Row): Promise<void> {
  const columns = Object.keys(row);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  await client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
    Object.values(row),
  );
}

/** Ejecuta `action` dentro de un SAVEPOINT y espera la violación indicada. */
async function expectViolation(
  action: () => Promise<unknown>,
  expected: { code: '23514' | '23505' | '23503'; constraint: string },
): Promise<void> {
  await client.query('SAVEPOINT attempt');
  let caught: unknown;
  try {
    await action();
  } catch (error) {
    caught = error;
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
  }
  expect(caught).toBeInstanceOf(DatabaseError);
  const error = caught as DatabaseError;
  expect({ code: error.code, constraint: error.constraint }).toEqual(expected);
}

/** Ejecuta `action` dentro de un SAVEPOINT y espera que no falle. */
async function expectAccepted(action: () => Promise<unknown>): Promise<void> {
  await client.query('SAVEPOINT attempt');
  try {
    await action();
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
  }
}

// --- Filas válidas de base (cada test cambia solo lo que viola una regla) ------

const ids = {
  userA: randomUUID(),
  userB: randomUUID(),
  itemA: randomUUID(),
  itemB: randomUUID(),
  exerciseA: randomUUID(),
  sessionA: randomUUID(),
  sessionItemA: randomUUID(),
};
const now = new Date('2026-10-15T19:00:00Z');
const later = new Date('2026-10-16T19:00:00Z');

const validUser = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  email: `${randomUUID()}@example.com`,
  display_name: 'Ana',
  updated_at: now,
  ...overrides,
});
const validSession = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  user_id: ids.userA,
  token_hash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
  client_type: 'web',
  created_at: now,
  expires_at: later,
  absolute_expires_at: later,
  ...overrides,
});
const validPreferences = (overrides: Row = {}): Row => ({ user_id: ids.userB, updated_at: now, ...overrides });
const validCache = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  source_language_code: 'en',
  target_language_code: 'es',
  examples_language_code: 'en',
  query_normalized: randomUUID(),
  provider: 'demo',
  schema_version: 'translation-v1',
  result: '{}',
  expires_at: later,
  ...overrides,
});
const validItem = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  user_id: ids.userA,
  learning_language_code: 'en',
  native_language_code: 'es',
  term: 'bark',
  term_normalized: randomUUID(),
  meaning: 'ladrar',
  lookup_direction: 'to_native',
  origin: 'demo',
  updated_at: now,
  ...overrides,
});
const validExample = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  vocabulary_item_id: ids.itemA,
  sentence: 'Dogs bark at night.',
  position: 5,
  origin: 'demo',
  ...overrides,
});
const validScenario = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  vocabulary_item_id: ids.itemA,
  situation_type: 'daily_life',
  title: 'Un vecino ruidoso',
  content: '{}',
  schema_version: 'scenario-v1',
  origin: 'demo',
  ...overrides,
});
const validExercise = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  vocabulary_item_id: ids.itemA,
  type: 'cloze',
  prompt: '{}',
  solution: '{}',
  explanation: 'Explicación breve.',
  schema_version: 'exercise-v1',
  origin: 'fallback',
  ...overrides,
});
const validReviewState = (overrides: Row = {}): Row => ({
  vocabulary_item_id: ids.itemB,
  user_id: ids.userA,
  next_review_at: later,
  updated_at: now,
  ...overrides,
});
const validPracticeSession = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  user_id: ids.userB,
  status: 'completed',
  planned_count: 5,
  answered_count: 5,
  correct_count: 3,
  completed_at: now,
  ...overrides,
});
const validSessionItem = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  session_id: ids.sessionA,
  position: 1,
  vocabulary_item_id: ids.itemB,
  exercise_id: ids.exerciseA,
  ...overrides,
});
const validAttempt = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  user_id: ids.userA,
  vocabulary_item_id: ids.itemA,
  exercise_type: 'cloze',
  is_correct: true,
  evaluation_method: 'normalized_match',
  grade: 'good',
  affects_schedule: true,
  scheduler_version: 'ladder-v1',
  step_before: 0,
  step_after: 1,
  next_review_at_after: later,
  idempotency_key: randomUUID(),
  ...overrides,
});
const validUsageLog = (overrides: Row = {}): Row => ({
  id: randomUUID(),
  request_id: 'req_test',
  operation: 'translate',
  provider: 'demo',
  status: 'demo',
  latency_ms: 10,
  ...overrides,
});

beforeAll(async () => {
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await truncateAll(client);
  for (const [code, sortOrder] of [
    ['es', 10],
    ['en', 20],
    ['pt', 30],
  ] as const) {
    await insert('languages', { code, name_es: code, native_name: code, sort_order: sortOrder, updated_at: now });
  }
  await insert('users', validUser({ id: ids.userA }));
  await insert('users', validUser({ id: ids.userB }));
  await insert('vocabulary_items', validItem({ id: ids.itemA }));
  await insert('vocabulary_items', validItem({ id: ids.itemB }));
  await insert('exercises', validExercise({ id: ids.exerciseA }));
  await insert('practice_sessions', validPracticeSession({ id: ids.sessionA, user_id: ids.userA }));
  await insert(
    'practice_session_items',
    validSessionItem({ id: ids.sessionItemA, position: 0, vocabulary_item_id: ids.itemA }),
  );
  await client.query('BEGIN');
});

afterAll(async () => {
  await client.query('ROLLBACK');
  await truncateAll(client);
  await client.end();
});

/** Nombres de todas las restricciones CHECK documentadas. */
const DOCUMENTED_CHECKS = [
  'languages_code_format',
  'users_email_required',
  'users_demo_expiry',
  'users_display_name_not_blank',
  'auth_sessions_expiry_order',
  'user_preferences_distinct_languages',
  'user_preferences_session_size',
  'user_preferences_quiet_hours_pair',
  'translation_cache_distinct_languages',
  'translation_cache_hit_count',
  'translation_cache_examples_language',
  'vocabulary_items_distinct_languages',
  'vocabulary_items_term_not_blank',
  'vocabulary_items_meaning_not_blank',
  'vocabulary_items_senses_array',
  'vocabulary_items_notes_length',
  'vocabulary_items_origin',
  'vocabulary_examples_sentence_not_blank',
  'vocabulary_examples_position',
  'vocabulary_examples_origin',
  'scenarios_origin',
  'exercises_explanation_not_blank',
  'exercises_difficulty',
  'exercises_origin',
  'exercises_times_served',
  'review_states_step',
  'review_states_counters',
  'practice_sessions_counts',
  'practice_sessions_completion',
  'practice_session_items_position',
  'review_attempts_grade_consistency',
  'review_attempts_schedule_effect',
  'review_attempts_response_ms',
  'provider_usage_logs_non_negative',
  'exercise_reports_comment_not_blank',
  'push_subscriptions_endpoint_https',
  'push_subscriptions_failure_count',
];

describe('catálogo', () => {
  it('existen exactamente las 17 tablas documentadas', async () => {
    const { rows } = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`,
    );
    expect(rows.map((row) => row.tablename)).toEqual([
      'auth_sessions',
      'exercise_reports',
      'exercises',
      'languages',
      'oauth_accounts',
      'practice_session_items',
      'practice_sessions',
      'provider_usage_logs',
      'push_subscriptions',
      'review_attempts',
      'review_states',
      'scenarios',
      'translation_cache',
      'user_preferences',
      'users',
      'vocabulary_examples',
      'vocabulary_items',
    ]);
  });

  it('existen exactamente las restricciones CHECK documentadas', async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = 'public' AND c.contype = 'c' ORDER BY 1`,
    );
    expect(rows.map((row) => row.conname)).toEqual([...DOCUMENTED_CHECKS].sort());
  });

  it.each([
    [
      'practice_sessions_one_in_progress',
      'practice_sessions',
      true,
      `WHERE (status = 'in_progress'::practice_session_status)`,
    ],
    ['review_states_due_idx', 'review_states', false, 'WHERE (is_suspended = false)'],
    ['exercises_item_active_idx', 'exercises', false, 'WHERE (retired_at IS NULL)'],
    ['users_demo_expires_idx', 'users', false, 'WHERE is_demo'],
  ])('el índice parcial %s existe con su predicado', async (name, table, unique, predicate) => {
    const { rows } = await client.query<{ tablename: string; indexdef: string }>(
      `SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = $1`,
      [name],
    );
    expect(rows).toHaveLength(1);
    const [index] = rows as [{ tablename: string; indexdef: string }];
    expect(index.tablename).toBe(table);
    expect(index.indexdef.startsWith(unique ? 'CREATE UNIQUE INDEX' : 'CREATE INDEX')).toBe(true);
    expect(index.indexdef.endsWith(predicate)).toBe(true);
  });

  it('la consulta de pendientes puede usar review_states_due_idx', async () => {
    await client.query('SAVEPOINT plan');
    try {
      await client.query('SET LOCAL enable_seqscan = off');
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN SELECT vocabulary_item_id FROM review_states
         WHERE user_id = $1 AND is_suspended = false AND next_review_at <= now()
         ORDER BY next_review_at LIMIT 20`,
        [ids.userA],
      );
      expect(rows.map((row) => row['QUERY PLAN']).join('\n')).toContain('review_states_due_idx');
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT plan');
    }
  });
});

/** Textos "en blanco": vacío, espacios, tabulaciones y saltos de línea. */
const BLANKS = ['', '   ', '\t', ' \n\r\t '];

describe('restricciones CHECK', () => {
  const check = (constraint: string) => ({ code: '23514' as const, constraint });

  it('las filas válidas de base se aceptan', async () => {
    await expectAccepted(async () => {
      await insert('auth_sessions', validSession());
      await insert('user_preferences', validPreferences());
      await insert('translation_cache', validCache());
      await insert('vocabulary_examples', validExample());
      await insert('scenarios', validScenario());
      await insert('exercises', validExercise());
      await insert('review_states', validReviewState());
      await insert('practice_sessions', validPracticeSession());
      await insert('practice_session_items', validSessionItem());
      await insert('review_attempts', validAttempt());
      await insert('provider_usage_logs', validUsageLog({ user_id: ids.userA, attempts: 5 }));
      await insert('users', validUser({ email: null, is_demo: true, demo_expires_at: later }));
    });
  });

  it.each([['EN'], ['english'], ['en-us']])('languages_code_format rechaza %j', async (code) => {
    await expectViolation(
      () => insert('languages', { code, name_es: 'x', native_name: 'x', updated_at: now }),
      check('languages_code_format'),
    );
  });

  it('languages_code_format acepta en-US', async () => {
    await expectAccepted(() => insert('languages', { code: 'en-US', name_es: 'x', native_name: 'x', updated_at: now }));
  });

  it('users_email_required: una cuenta real necesita email', async () => {
    await expectViolation(() => insert('users', validUser({ email: null })), check('users_email_required'));
  });

  it('users_demo_expiry: toda demo vence y solo las demo vencen', async () => {
    await expectViolation(
      () => insert('users', validUser({ email: null, is_demo: true, demo_expires_at: null })),
      check('users_demo_expiry'),
    );
    await expectViolation(() => insert('users', validUser({ demo_expires_at: later })), check('users_demo_expiry'));
  });

  it.each(BLANKS)('users_display_name_not_blank rechaza %j', async (blank) => {
    await expectViolation(
      () => insert('users', validUser({ display_name: blank })),
      check('users_display_name_not_blank'),
    );
  });

  it('auth_sessions_expiry_order', async () => {
    await expectViolation(
      () => insert('auth_sessions', validSession({ expires_at: now })),
      check('auth_sessions_expiry_order'),
    );
  });

  it('user_preferences_distinct_languages', async () => {
    await expectViolation(
      () => insert('user_preferences', validPreferences({ native_language_code: 'en', learning_language_code: 'en' })),
      check('user_preferences_distinct_languages'),
    );
  });

  it.each([2, 21])('user_preferences_session_size rechaza %d', async (size) => {
    await expectViolation(
      () => insert('user_preferences', validPreferences({ session_size: size })),
      check('user_preferences_session_size'),
    );
  });

  it('user_preferences_quiet_hours_pair', async () => {
    await expectViolation(
      () => insert('user_preferences', validPreferences({ quiet_hours_start: '22:00' })),
      check('user_preferences_quiet_hours_pair'),
    );
  });

  it('translation_cache_distinct_languages', async () => {
    await expectViolation(
      () => insert('translation_cache', validCache({ target_language_code: 'en' })),
      check('translation_cache_distinct_languages'),
    );
  });

  it('translation_cache_hit_count', async () => {
    await expectViolation(
      () => insert('translation_cache', validCache({ hit_count: -1 })),
      check('translation_cache_hit_count'),
    );
  });

  it('translation_cache_examples_language', async () => {
    await expectViolation(
      () => insert('translation_cache', validCache({ examples_language_code: 'pt' })),
      check('translation_cache_examples_language'),
    );
  });

  it('vocabulary_items_distinct_languages', async () => {
    await expectViolation(
      () => insert('vocabulary_items', validItem({ native_language_code: 'en' })),
      check('vocabulary_items_distinct_languages'),
    );
  });

  it.each(BLANKS)('vocabulary_items_term_not_blank rechaza %j', async (blank) => {
    await expectViolation(
      () => insert('vocabulary_items', validItem({ term: blank })),
      check('vocabulary_items_term_not_blank'),
    );
  });

  it.each(BLANKS)('vocabulary_items_meaning_not_blank rechaza %j', async (blank) => {
    await expectViolation(
      () => insert('vocabulary_items', validItem({ meaning: blank })),
      check('vocabulary_items_meaning_not_blank'),
    );
  });

  it('vocabulary_items_senses_array', async () => {
    await expectViolation(
      () => insert('vocabulary_items', validItem({ senses: '{"meaning":"corteza"}' })),
      check('vocabulary_items_senses_array'),
    );
  });

  it('vocabulary_items_notes_length', async () => {
    await expectAccepted(() => insert('vocabulary_items', validItem({ notes: 'x'.repeat(1000) })));
    await expectViolation(
      () => insert('vocabulary_items', validItem({ notes: 'x'.repeat(1001) })),
      check('vocabulary_items_notes_length'),
    );
  });

  it('vocabulary_items_origin no admite fallback', async () => {
    await expectViolation(
      () => insert('vocabulary_items', validItem({ origin: 'fallback' })),
      check('vocabulary_items_origin'),
    );
  });

  it.each(BLANKS)('vocabulary_examples_sentence_not_blank rechaza %j', async (blank) => {
    await expectViolation(
      () => insert('vocabulary_examples', validExample({ sentence: blank })),
      check('vocabulary_examples_sentence_not_blank'),
    );
  });

  it('vocabulary_examples_position', async () => {
    await expectViolation(
      () => insert('vocabulary_examples', validExample({ position: 10 })),
      check('vocabulary_examples_position'),
    );
  });

  it('vocabulary_examples_origin', async () => {
    await expectViolation(
      () => insert('vocabulary_examples', validExample({ origin: 'fallback' })),
      check('vocabulary_examples_origin'),
    );
  });

  it('scenarios_origin', async () => {
    await expectViolation(() => insert('scenarios', validScenario({ origin: 'manual' })), check('scenarios_origin'));
  });

  it.each(BLANKS)('exercises_explanation_not_blank rechaza %j', async (blank) => {
    await expectViolation(
      () => insert('exercises', validExercise({ explanation: blank })),
      check('exercises_explanation_not_blank'),
    );
  });

  it.each([0, 6])('exercises_difficulty rechaza %d', async (difficulty) => {
    await expectViolation(() => insert('exercises', validExercise({ difficulty })), check('exercises_difficulty'));
  });

  it('exercises_origin', async () => {
    await expectViolation(() => insert('exercises', validExercise({ origin: 'manual' })), check('exercises_origin'));
  });

  it('exercises_times_served', async () => {
    await expectViolation(
      () => insert('exercises', validExercise({ times_served: -1 })),
      check('exercises_times_served'),
    );
  });

  it('exercise_reports_comment_not_blank y un reporte por persona y ejercicio', async () => {
    const report = (extra: Row = {}): Row => ({
      id: randomUUID(),
      user_id: ids.userA,
      exercise_id: ids.exerciseA,
      reason: 'wrong_answer',
      ...extra,
    });
    await expectViolation(
      () => insert('exercise_reports', report({ comment: '   ' })),
      check('exercise_reports_comment_not_blank'),
    );
    await expectViolation(
      async () => {
        await insert('exercise_reports', report());
        await insert('exercise_reports', report({ reason: 'other' }));
      },
      { code: '23505', constraint: 'exercise_reports_user_exercise_key' },
    );
  });

  it('push_subscriptions: solo https y fallas no negativas', async () => {
    const row = (extra: Row = {}): Row => ({
      id: randomUUID(),
      user_id: ids.userA,
      endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      keys_encrypted: 'v1.a.b.c',
      ...extra,
    });
    await expectViolation(
      () => insert('push_subscriptions', row({ endpoint: 'http://fcm.googleapis.com/x' })),
      check('push_subscriptions_endpoint_https'),
    );
    await expectViolation(
      () => insert('push_subscriptions', row({ failure_count: -1 })),
      check('push_subscriptions_failure_count'),
    );
  });

  it('review_states_step', async () => {
    await expectViolation(() => insert('review_states', validReviewState({ step: 20 })), check('review_states_step'));
  });

  it.each([[{ review_count: -1 }], [{ review_count: 2, correct_count: 3 }], [{ lapse_count: -1 }]])(
    'review_states_counters rechaza %j',
    async (overrides) => {
      await expectViolation(
        () => insert('review_states', validReviewState(overrides)),
        check('review_states_counters'),
      );
    },
  );

  it.each([
    [{ planned_count: 0, answered_count: 0, correct_count: 0 }],
    [{ planned_count: 21, answered_count: 0, correct_count: 0 }],
    [{ planned_count: 5, answered_count: 6, correct_count: 0 }],
    [{ planned_count: 5, answered_count: 3, correct_count: 4 }],
  ])('practice_sessions_counts rechaza %j', async (overrides) => {
    await expectViolation(
      () => insert('practice_sessions', validPracticeSession(overrides)),
      check('practice_sessions_counts'),
    );
  });

  it('practice_sessions_completion', async () => {
    await expectViolation(
      () => insert('practice_sessions', validPracticeSession({ completed_at: null })),
      check('practice_sessions_completion'),
    );
    await expectViolation(
      () =>
        insert(
          'practice_sessions',
          validPracticeSession({ status: 'in_progress', answered_count: 0, correct_count: 0 }),
        ),
      check('practice_sessions_completion'),
    );
  });

  it('practice_session_items_position', async () => {
    await expectViolation(
      () => insert('practice_session_items', validSessionItem({ position: 20 })),
      check('practice_session_items_position'),
    );
  });

  it('review_attempts_grade_consistency: una respuesta incorrecta siempre es again', async () => {
    await expectViolation(
      () => insert('review_attempts', validAttempt({ is_correct: false, grade: 'good' })),
      check('review_attempts_grade_consistency'),
    );
    await expectAccepted(() =>
      insert('review_attempts', validAttempt({ is_correct: false, grade: 'again', step_after: 0 })),
    );
  });

  it.each([
    [{ affects_schedule: true, step_after: null }],
    [{ affects_schedule: true, next_review_at_after: null }],
    [{ affects_schedule: false }],
  ])('review_attempts_schedule_effect rechaza %j', async (overrides) => {
    await expectViolation(
      () => insert('review_attempts', validAttempt(overrides)),
      check('review_attempts_schedule_effect'),
    );
  });

  it('review_attempts_schedule_effect acepta práctica extra sin efecto', async () => {
    await expectAccepted(() =>
      insert(
        'review_attempts',
        validAttempt({ affects_schedule: false, step_after: null, next_review_at_after: null }),
      ),
    );
  });

  it.each([-1, 3_600_001])('review_attempts_response_ms rechaza %d', async (responseMs) => {
    await expectViolation(
      () => insert('review_attempts', validAttempt({ response_ms: responseMs })),
      check('review_attempts_response_ms'),
    );
  });

  it.each([
    [{ latency_ms: -1 }],
    [{ input_tokens: -1 }],
    [{ output_tokens: -1 }],
    [{ estimated_cost_usd: -0.000001 }],
    [{ attempts: 0 }],
    [{ attempts: 6 }],
  ])('provider_usage_logs_non_negative rechaza %j', async (overrides) => {
    await expectViolation(
      () => insert('provider_usage_logs', validUsageLog(overrides)),
      check('provider_usage_logs_non_negative'),
    );
  });
});

describe('índice único parcial practice_sessions_one_in_progress', () => {
  const inProgress = (overrides: Row = {}): Row =>
    validPracticeSession({
      status: 'in_progress',
      answered_count: 0,
      correct_count: 0,
      completed_at: null,
      ...overrides,
    });

  it('impide dos sesiones en curso para el mismo usuario', async () => {
    await expectViolation(
      async () => {
        await insert('practice_sessions', inProgress());
        await insert('practice_sessions', inProgress());
      },
      { code: '23505', constraint: 'practice_sessions_one_in_progress' },
    );
  });

  it('permite una en curso junto a varias terminadas, y una en curso por usuario', async () => {
    await expectAccepted(async () => {
      await insert('practice_sessions', inProgress());
      await insert('practice_sessions', validPracticeSession());
      await insert('practice_sessions', validPracticeSession({ status: 'abandoned' }));
      await insert('practice_sessions', inProgress({ user_id: ids.userA }));
    });
  });
});

describe('claves foráneas compuestas (aislamiento por usuario)', () => {
  it('review_states no puede apuntar a una palabra de otro usuario', async () => {
    await expectViolation(() => insert('review_states', validReviewState({ user_id: ids.userB })), {
      code: '23503',
      constraint: 'review_states_vocabulary_item_id_user_id_fkey',
    });
  });

  it('review_attempts no puede apuntar a una palabra de otro usuario', async () => {
    await expectViolation(() => insert('review_attempts', validAttempt({ user_id: ids.userB })), {
      code: '23503',
      constraint: 'review_attempts_vocabulary_item_id_user_id_fkey',
    });
  });
});

describe('reglas de borrado', () => {
  it('borrar un usuario borra sus datos en cascada y anonimiza sus métricas', async () => {
    await expectAccepted(async () => {
      const usageLogId = randomUUID();
      await insert('review_states', validReviewState({ vocabulary_item_id: ids.itemA }));
      await insert('review_attempts', validAttempt({ session_item_id: ids.sessionItemA, exercise_id: ids.exerciseA }));
      await insert('provider_usage_logs', validUsageLog({ id: usageLogId, user_id: ids.userA }));
      await insert('exercise_reports', {
        id: randomUUID(),
        user_id: ids.userA,
        exercise_id: ids.exerciseA,
        reason: 'other',
      });

      await client.query('DELETE FROM users WHERE id = $1', [ids.userA]);

      for (const table of [
        'vocabulary_items',
        'review_states',
        'review_attempts',
        'practice_sessions',
        'exercise_reports',
      ]) {
        const { rows } = await client.query<{ count: string }>(`SELECT count(*) FROM "${table}" WHERE user_id = $1`, [
          ids.userA,
        ]);
        expect({ table, count: rows[0]?.count }).toEqual({ table, count: '0' });
      }
      const { rows } = await client.query<{ user_id: string | null }>(
        'SELECT user_id FROM provider_usage_logs WHERE id = $1',
        [usageLogId],
      );
      expect(rows).toEqual([{ user_id: null }]);
    });
  });

  it('un idioma en uso no se puede borrar', async () => {
    await expectViolation(() => client.query(`DELETE FROM languages WHERE code = 'en'`), {
      code: '23503',
      constraint: 'vocabulary_items_learning_language_code_fkey',
    });
  });
});
