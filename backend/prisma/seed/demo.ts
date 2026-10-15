import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { parseLadder } from '../../src/config/env.schema';
import { normalizeTerm } from '../../src/common/text/normalize-term';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client';

/**
 * Datos de demostración (docs/database/seed-data.md#datos-de-demostración).
 *
 * - Diccionario demo: copia de services/language-ai/app/providers/demo_data/dictionary.en-es.json
 *   (fuente única; `make contracts` actualiza la copia y un test verifica que coinciden).
 * - Plantilla: qué palabras recibe una cuenta demo y con qué estado de repaso inicial.
 *
 * El seeder no crea cuentas demo por defecto. `--demo-user` crea o restablece UNA cuenta
 * demo local para pruebas manuales en desarrollo.
 */

const SEED_DATA_DIR = join(__dirname, '../seed-data');

const partOfSpeech = z.enum([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'interjection',
  'determiner',
  'phrase',
  'idiom',
  'other',
]);
const register = z.enum(['neutral', 'formal', 'informal', 'colloquial', 'slang', 'technical']);

const choicePrompt = z.object({
  instruction: z.string().min(1),
  context: z.string().min(1),
  options: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .min(3)
    .max(4),
});

const exerciseSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.enum(['multiple_choice', 'meaning_in_context']),
    prompt: choicePrompt,
    solution: z.object({ correct_option_id: z.string().min(1) }),
    explanation: z.string().min(1).max(500),
    difficulty: z.number().int().min(1).max(5),
  }),
  z.object({
    type: z.literal('cloze'),
    prompt: z.object({
      instruction: z.string().min(1),
      context: z.string().includes('____'),
      hint: z.string().min(1).optional(),
    }),
    solution: z.object({ accepted_answers: z.array(z.string().min(1)).min(1).max(5), case_sensitive: z.boolean() }),
    explanation: z.string().min(1).max(500),
    difficulty: z.number().int().min(1).max(5),
  }),
]);

const dictionarySchema = z.object({
  schema_version: z.literal('demo-dictionary-v1'),
  source_language: z.string(),
  target_language: z.string(),
  entries: z
    .array(
      z.object({
        term: z.string().min(1).max(200),
        primary_translation: z.string().min(1).max(300),
        part_of_speech: partOfSpeech,
        register: register,
        senses: z
          .array(
            z.object({
              meaning: z.string().min(1).max(120),
              part_of_speech: partOfSpeech.optional(),
              register: register.optional(),
              note: z.string().max(200).optional(),
            }),
          )
          .max(8),
        examples: z
          .array(z.object({ sentence: z.string().min(1).max(400), translation: z.string().min(1).max(400) }))
          .max(10),
        exercises: z.array(exerciseSchema).min(1),
      }),
    )
    .min(20)
    .max(30),
});

const templateSchema = z.object({
  schemaVersion: z.literal('demo-template-v1'),
  learningLanguage: z.string(),
  nativeLanguage: z.string(),
  items: z
    .array(
      z
        .object({
          term: z.string().min(1),
          step: z.number().int().min(0).max(19),
          status: z.enum(['new', 'learning', 'reviewing', 'mastered']),
          dueInMinutes: z.number().int(),
          reviewCount: z.number().int().min(0),
          correctCount: z.number().int().min(0),
        })
        .refine((item) => item.correctCount <= item.reviewCount, 'correctCount no puede superar reviewCount'),
    )
    .min(1),
});

export type DemoDictionary = z.infer<typeof dictionarySchema>;
export type DemoTemplate = z.infer<typeof templateSchema>;
type DictionaryEntry = DemoDictionary['entries'][number];
type DictionaryExercise = z.infer<typeof exerciseSchema>;

export interface DemoData {
  dictionary: DemoDictionary;
  template: DemoTemplate;
}

/** Lee y valida diccionario y plantilla. Falla con un mensaje claro si algo no coincide. */
export function loadDemoData(directory = SEED_DATA_DIR): DemoData {
  const dictionary = dictionarySchema.parse(JSON.parse(readFileSync(join(directory, 'demo-dictionary.json'), 'utf8')));
  const template = templateSchema.parse(JSON.parse(readFileSync(join(directory, 'demo-template.json'), 'utf8')));

  if (
    template.learningLanguage !== dictionary.source_language ||
    template.nativeLanguage !== dictionary.target_language
  ) {
    throw new Error('La plantilla demo y el diccionario demo usan pares de idiomas distintos.');
  }
  const known = new Set(dictionary.entries.map((entry) => entry.term));
  const missing = template.items.filter((item) => !known.has(item.term)).map((item) => item.term);
  if (missing.length > 0) {
    throw new Error(`La plantilla demo usa términos que no están en el diccionario: ${missing.join(', ')}`);
  }
  const duplicated = template.items.length !== new Set(template.items.map((item) => item.term)).size;
  if (duplicated) {
    throw new Error('La plantilla demo repite términos.');
  }
  return { dictionary, template };
}

/** Convierte un ejercicio del diccionario (snake_case, contrato interno) al formato JSONB exercise-v1. */
export function toExerciseV1(exercise: DictionaryExercise): {
  prompt: Prisma.InputJsonObject;
  solution: Prisma.InputJsonObject;
} {
  if (exercise.type === 'cloze') {
    return {
      prompt: { ...exercise.prompt },
      solution: {
        acceptedAnswers: exercise.solution.accepted_answers,
        caseSensitive: exercise.solution.case_sensitive,
      },
    };
  }
  return {
    prompt: { ...exercise.prompt, options: exercise.prompt.options.map((option) => ({ ...option })) },
    solution: { correctOptionId: exercise.solution.correct_option_id },
  };
}

function toSenses(entry: DictionaryEntry): Prisma.InputJsonArray {
  return entry.senses.map((sense) => ({
    meaning: sense.meaning,
    ...(sense.part_of_speech ? { partOfSpeech: sense.part_of_speech } : {}),
    ...(sense.register ? { register: sense.register } : {}),
    ...(sense.note ? { note: sense.note } : {}),
  }));
}

/** Identificador fijo de la cuenta demo local, para poder restablecerla sin duplicar. */
export const LOCAL_DEMO_USER_ID = '01920000-0000-7000-8000-00000000de30';
const DEMO_TTL_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;

export interface LocalDemoUserResult {
  userId: string;
  vocabularyItems: number;
  expiresAt: Date;
}

/**
 * Crea o restablece la cuenta demo local (`pnpm seed --demo-user`): borra la anterior
 * (en cascada) y la vuelve a crear con el vocabulario de la plantilla. Idempotente.
 */
export async function seedLocalDemoUser(
  prisma: PrismaClient,
  {
    now = new Date(),
    data = loadDemoData(),
    ladder = parseLadder(process.env.SRS_LADDER || '5m,8h,24h,3d,7d,30d,180d'),
  } = {},
): Promise<LocalDemoUserResult> {
  const { dictionary, template } = data;
  const entries = new Map(dictionary.entries.map((entry) => [entry.term, entry]));
  const expiresAt = new Date(now.getTime() + DEMO_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.user.deleteMany({ where: { id: LOCAL_DEMO_USER_ID } });
    await tx.user.create({
      data: {
        id: LOCAL_DEMO_USER_ID,
        email: null,
        displayName: 'Demo local',
        isDemo: true,
        demoExpiresAt: expiresAt,
        preferences: {
          create: { nativeLanguageCode: template.nativeLanguage, learningLanguageCode: template.learningLanguage },
        },
      },
    });

    for (const item of template.items) {
      const entry = entries.get(item.term) as DictionaryEntry;
      const nextReviewAt = new Date(now.getTime() + item.dueInMinutes * MINUTE_MS);
      const stepInterval = ladder[Math.min(item.step, ladder.length - 1)] ?? 0;
      const lastReviewedAt = item.reviewCount > 0 ? new Date(nextReviewAt.getTime() - stepInterval) : null;

      const vocabularyItem = await tx.vocabularyItem.create({
        data: {
          userId: LOCAL_DEMO_USER_ID,
          learningLanguageCode: template.learningLanguage,
          nativeLanguageCode: template.nativeLanguage,
          term: entry.term,
          termNormalized: normalizeTerm(entry.term, template.learningLanguage),
          meaning: entry.primary_translation,
          partOfSpeech: entry.part_of_speech,
          register: entry.register,
          senses: toSenses(entry),
          lookupDirection: 'to_native',
          origin: 'demo',
          provider: 'demo',
          examples: {
            create: entry.examples.map((example, position) => ({
              sentence: example.sentence,
              translation: example.translation,
              position,
              origin: 'demo' as const,
              provider: 'demo',
            })),
          },
          exercises: {
            create: entry.exercises.map((exercise) => ({
              type: exercise.type,
              ...toExerciseV1(exercise),
              explanation: exercise.explanation,
              difficulty: exercise.difficulty,
              schemaVersion: 'exercise-v1',
              origin: 'demo' as const,
              provider: 'demo',
            })),
          },
        },
      });
      await tx.reviewState.create({
        data: {
          vocabularyItemId: vocabularyItem.id,
          userId: LOCAL_DEMO_USER_ID,
          status: item.status,
          step: item.step,
          nextReviewAt,
          lastReviewedAt,
          reviewCount: item.reviewCount,
          correctCount: item.correctCount,
          lastGrade: item.reviewCount > 0 ? 'good' : null,
        },
      });
    }
  });

  return { userId: LOCAL_DEMO_USER_ID, vocabularyItems: template.items.length, expiresAt };
}
