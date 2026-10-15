/**
 * El seeder es idempotente (docs/database/seed-data.md): ejecutarlo varias veces
 * no duplica datos, no reactiva idiomas deshabilitados y la cuenta demo local
 * se restablece en lugar de duplicarse.
 */
import { Client } from 'pg';
import { createScriptClient } from '../../prisma/seed/client';
import { LOCAL_DEMO_USER_ID, loadDemoData, seedLocalDemoUser } from '../../prisma/seed/demo';
import { loadLanguages, seedLanguages, setLanguageEnabled } from '../../prisma/seed/reference';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { truncateAll } from '../support/global-setup';

let prisma: PrismaClient;
let pg: Client;

async function counts(): Promise<Record<string, number>> {
  const tables = [
    'languages',
    'users',
    'user_preferences',
    'vocabulary_items',
    'vocabulary_examples',
    'exercises',
    'review_states',
  ];
  const result: Record<string, number> = {};
  for (const table of tables) {
    const { rows } = await pg.query<{ count: string }>(`SELECT count(*) FROM "${table}"`);
    result[table] = Number(rows[0]?.count);
  }
  return result;
}

beforeAll(async () => {
  prisma = createScriptClient(process.env.DATABASE_URL);
  pg = new Client({ connectionString: process.env.DATABASE_URL });
  await pg.connect();
  await truncateAll(pg);
});

afterAll(async () => {
  await truncateAll(pg);
  await pg.end();
  await prisma.$disconnect();
});

describe('seeder de referencia', () => {
  it('siembra los cinco idiomas iniciales en orden', async () => {
    await seedLanguages(prisma);
    const languages = await prisma.language.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(languages.map((language) => language.code)).toEqual(['es', 'en', 'pt', 'fr', 'it']);
    expect(languages.every((language) => language.isEnabled)).toBe(true);
  });

  it('repetirlo no duplica', async () => {
    const before = await counts();
    await seedLanguages(prisma);
    await seedLanguages(prisma);
    expect(await counts()).toEqual(before);
  });

  it('no reactiva un idioma deshabilitado a propósito', async () => {
    await setLanguageEnabled(prisma, 'it:false');
    await seedLanguages(prisma);
    expect((await prisma.language.findUniqueOrThrow({ where: { code: 'it' } })).isEnabled).toBe(false);
    await setLanguageEnabled(prisma, 'it:true');
    expect((await prisma.language.findUniqueOrThrow({ where: { code: 'it' } })).isEnabled).toBe(true);
  });

  it('actualiza nombres y orden de idiomas existentes', async () => {
    await prisma.language.update({ where: { code: 'fr' }, data: { nameEs: 'otro', sortOrder: 99 } });
    await seedLanguages(prisma);
    const french = await prisma.language.findUniqueOrThrow({ where: { code: 'fr' } });
    expect({ nameEs: french.nameEs, sortOrder: french.sortOrder }).toEqual({ nameEs: 'francés', sortOrder: 40 });
  });

  it('rechaza valores inválidos de --set-language-enabled', async () => {
    await expect(setLanguageEnabled(prisma, 'en')).rejects.toThrow('Formato');
    await expect(setLanguageEnabled(prisma, 'de:true')).rejects.toThrow('No existe');
  });

  it('el archivo de idiomas tiene exactamente es, en, pt, fr, it', () => {
    expect(loadLanguages().map((language) => language.code)).toEqual(['es', 'en', 'pt', 'fr', 'it']);
  });
});

describe('cuenta demo local (--demo-user)', () => {
  const now = new Date('2026-10-15T19:00:00.000Z');

  it('crea la cuenta con el vocabulario y los estados de la plantilla', async () => {
    const { template, dictionary } = loadDemoData();
    const result = await seedLocalDemoUser(prisma, { now });
    expect(result.vocabularyItems).toBe(template.items.length);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: LOCAL_DEMO_USER_ID },
      include: { preferences: true },
    });
    expect(user).toMatchObject({ isDemo: true, email: null, displayName: 'Demo local' });
    expect(user.demoExpiresAt?.toISOString()).toBe('2026-10-16T19:00:00.000Z');
    expect(user.preferences).toMatchObject({ nativeLanguageCode: 'es', learningLanguageCode: 'en' });

    const states = await prisma.reviewState.findMany({ where: { userId: LOCAL_DEMO_USER_ID } });
    const byStep = states.reduce<Record<number, number>>((acc, state) => {
      acc[state.step] = (acc[state.step] ?? 0) + 1;
      return acc;
    }, {});
    expect(byStep).toEqual({ 0: 4, 2: 3, 4: 2, 6: 1 });
    const due = states.filter((state) => state.nextReviewAt <= now);
    expect(due).toHaveLength(4);

    const items = await prisma.vocabularyItem.findMany({
      where: { userId: LOCAL_DEMO_USER_ID },
      include: { examples: true, exercises: true },
    });
    expect(items.every((item) => item.origin === 'demo')).toBe(true);
    expect(items.every((item) => item.examples.every((example) => example.origin === 'demo'))).toBe(true);
    expect(items.every((item) => item.exercises.length > 0 && item.exercises.every((e) => e.origin === 'demo'))).toBe(
      true,
    );
    const bark = items.find((item) => item.term === 'bark');
    const barkEntry = dictionary.entries.find((entry) => entry.term === 'bark');
    expect(bark?.meaning).toBe(barkEntry?.primary_translation);
    expect(bark?.exercises.find((exercise) => exercise.type === 'multiple_choice')?.solution).toEqual({
      correctOptionId: 'a',
    });
  });

  it('repetirlo restablece la cuenta sin duplicar', async () => {
    const before = await counts();
    await seedLocalDemoUser(prisma, { now });
    await seedLocalDemoUser(prisma, { now });
    expect(await counts()).toEqual(before);
  });
});
