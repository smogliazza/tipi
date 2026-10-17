import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import type { ContentOrigin, ExerciseType } from '../../generated/prisma/enums';
import { LanguageServiceClient } from '../../integrations/language-service/language-service.client';
import { LanguageServiceError } from '../../integrations/language-service/language-service.errors';
import type { CefrLevelValue } from '../../integrations/language-service/language-service.types';
import { PrismaService } from '../../prisma/prisma.service';
import { contentIssues, fromGenerated, RECOGNITION_TYPES, type ExerciseContent } from './domain/exercise-content';
import { fallbackChoice, fallbackCloze, fallbackRecall, seededRandom, type FallbackWord } from './domain/fallback';

export const EXERCISE_SCHEMA_VERSION = 'exercise-v1';
const BATCH_SIZE = 10;
const GENERATED_TYPES: ExerciseType[] = ['multiple_choice', 'cloze'];

export interface WordForPractice {
  id: string;
  term: string;
  meaning: string;
  learningLanguage: string;
  nativeLanguage: string;
  step: number;
  senses: string[];
  examples: string[];
}

export interface ChosenExercise {
  exerciseId: string;
  type: ExerciseType;
  origin: ContentOrigin;
}

type ExerciseRow = {
  id: string;
  vocabularyItemId: string;
  type: ExerciseType;
  origin: ContentOrigin;
  timesServed: number;
  createdAt: Date;
};

/** Tipos preferidos según el escalón: 0–1 reconocimiento; ≥ 2 recuperación activa con reconocimiento de alternativa. */
export function preferredTypes(step: number): ExerciseType[] {
  return step >= 2 ? ['cloze', ...RECOGNITION_TYPES] : [...RECOGNITION_TYPES];
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/**
 * Elige un ejercicio por palabra (docs/domain/practice-and-exercises.md#armar-una-sesión):
 * 1. Un ejercicio guardado del tipo preferido, el menos servido, sin repetir el último intento.
 * 2. Si falta, los pide al servicio lingüístico en un solo lote (plazo de lote) y guarda los válidos.
 * 3. Si el servicio no responde o no alcanza, arma uno de respaldo sin IA (origen `fallback`).
 */
@Injectable()
export class ExerciseSupplyService {
  private readonly logger = new Logger(ExerciseSupplyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly languageService: LanguageServiceClient,
  ) {}

  async choose(
    userId: string,
    words: WordForPractice[],
    context: { requestId: string; seed: string; learnerLevel: CefrLevelValue | null },
  ): Promise<Map<string, ChosenExercise>> {
    const ids = words.map((word) => word.id);
    const lastExercise = await this.lastExercises(userId, ids);
    let rows = await this.activeExercises(ids);

    const missing = words.filter(
      (word) =>
        !rows.some(
          (row) =>
            row.vocabularyItemId === word.id &&
            row.origin !== 'fallback' &&
            preferredTypes(word.step).includes(row.type),
        ),
    );
    if (missing.length > 0 && (await this.generate(userId, missing, context))) {
      rows = await this.activeExercises(ids);
    }

    const chosen = new Map<string, ChosenExercise>();
    const random = seededRandom(context.seed);
    for (const word of words) {
      const pick = this.pick(word, rows, lastExercise.get(word.id));
      if (pick) {
        chosen.set(word.id, { exerciseId: pick.id, type: pick.type, origin: pick.origin });
        continue;
      }
      const content = await this.buildFallback(userId, word, random);
      const created = await this.store(word.id, content, { origin: 'fallback' });
      chosen.set(word.id, { exerciseId: created.id, type: created.type, origin: 'fallback' });
    }
    return chosen;
  }

  private pick(word: WordForPractice, rows: ExerciseRow[], lastId: string | undefined): ExerciseRow | undefined {
    const own = rows.filter((row) => row.vocabularyItemId === word.id);
    for (const type of [...preferredTypes(word.step), 'recall' as const]) {
      const candidates = own
        .filter((row) => row.type === type)
        .sort(
          (a, b) =>
            Number(a.origin === 'fallback') - Number(b.origin === 'fallback') ||
            a.timesServed - b.timesServed ||
            a.createdAt.getTime() - b.createdAt.getTime(),
        );
      const fresh = candidates.filter((row) => row.id !== lastId);
      // Generados primero; un respaldo de un tipo preferido solo si no hay generados de ningún tipo preferido.
      const pick = fresh[0] ?? candidates[0];
      if (pick && (pick.origin !== 'fallback' || type === 'recall' || !this.hasGenerated(own, word.step))) {
        return pick;
      }
    }
    return undefined;
  }

  private hasGenerated(own: ExerciseRow[], step: number): boolean {
    return own.some((row) => row.origin !== 'fallback' && preferredTypes(step).includes(row.type));
  }

  private activeExercises(ids: string[]): Promise<ExerciseRow[]> {
    return this.prisma.exercise.findMany({
      where: { vocabularyItemId: { in: ids }, retiredAt: null },
      select: { id: true, vocabularyItemId: true, type: true, origin: true, timesServed: true, createdAt: true },
    });
  }

  private async lastExercises(userId: string, ids: string[]): Promise<Map<string, string>> {
    const attempts = await this.prisma.reviewAttempt.findMany({
      where: { userId, vocabularyItemId: { in: ids }, exerciseId: { not: null } },
      orderBy: { answeredAt: 'desc' },
      distinct: ['vocabularyItemId'],
      select: { vocabularyItemId: true, exerciseId: true },
    });
    return new Map(attempts.map((attempt) => [attempt.vocabularyItemId, attempt.exerciseId as string]));
  }

  /** Pide ejercicios en lotes de 10, en paralelo, con el plazo de lote. Devuelve si guardó alguno. */
  private async generate(
    userId: string,
    words: WordForPractice[],
    context: { requestId: string; learnerLevel: CefrLevelValue | null },
  ): Promise<boolean> {
    const groups = new Map<string, WordForPractice[]>();
    for (const word of words) {
      const key = `${word.learningLanguage}|${word.nativeLanguage}`;
      groups.set(key, [...(groups.get(key) ?? []), word]);
    }
    const batches: WordForPractice[][] = [];
    for (const group of groups.values()) {
      for (let i = 0; i < group.length; i += BATCH_SIZE) batches.push(group.slice(i, i + BATCH_SIZE));
    }
    const results = await Promise.all(batches.map((batch) => this.generateBatch(userId, batch, context)));
    return results.some(Boolean);
  }

  private async generateBatch(
    userId: string,
    batch: WordForPractice[],
    context: { requestId: string; learnerLevel: CefrLevelValue | null },
  ): Promise<boolean> {
    const first = batch[0] as WordForPractice;
    let envelope;
    try {
      envelope = await this.languageService.generateExercises(
        {
          request_id: context.requestId,
          learning_language: first.learningLanguage,
          native_language: first.nativeLanguage,
          learner_level: context.learnerLevel,
          items: batch.map((word) => ({
            ref: word.id,
            term: word.term.slice(0, 200),
            meaning: word.meaning.slice(0, 300),
            known_senses: word.senses.slice(0, 8).map((sense) => sense.slice(0, 120)),
            examples: word.examples.slice(0, 3).map((sentence) => sentence.slice(0, 400)),
            scenario: null,
            exercise_types: GENERATED_TYPES,
          })),
        },
        { requestId: context.requestId, userId },
      );
    } catch (error) {
      const code = error instanceof LanguageServiceError ? error.code : 'unknown';
      this.logger.warn({ code, words: batch.length }, 'Sin ejercicios generados: se usa respaldo');
      return false;
    }
    const origin: ContentOrigin = envelope.mode === 'demo' ? 'demo' : 'provider';
    const known = new Set(batch.map((word) => word.id));
    let stored = 0;
    for (const item of envelope.data.items) {
      if (!known.has(item.ref)) continue;
      for (const generated of item.exercises) {
        const content = fromGenerated(generated);
        if (contentIssues(content).length > 0) continue;
        await this.store(item.ref, content, {
          origin,
          provider: envelope.usage.provider,
          model: envelope.usage.model,
          promptVersion: envelope.usage.prompt_version,
        });
        stored += 1;
      }
    }
    return stored > 0;
  }

  private async buildFallback(userId: string, word: WordForPractice, random: () => number): Promise<ExerciseContent> {
    const fallbackWord: FallbackWord = word;
    const cloze = () => (word.step >= 2 ? fallbackCloze(fallbackWord) : null);
    const choice = async () => {
      const others = await this.prisma.vocabularyItem.findMany({
        where: {
          userId,
          learningLanguageCode: word.learningLanguage,
          nativeLanguageCode: word.nativeLanguage,
          id: { not: word.id },
        },
        select: { meaning: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return fallbackChoice(
        fallbackWord,
        others.map((other) => other.meaning),
        random,
      );
    };
    return cloze() ?? (await choice()) ?? fallbackRecall(fallbackWord);
  }

  private store(
    vocabularyItemId: string,
    content: ExerciseContent,
    meta: { origin: ContentOrigin; provider?: string | null; model?: string | null; promptVersion?: string | null },
  ): Promise<{ id: string; type: ExerciseType }> {
    return this.prisma.exercise.create({
      data: {
        vocabularyItemId,
        type: content.type,
        prompt: toJson(content.prompt),
        solution: toJson(content.solution),
        explanation: content.explanation.slice(0, 500),
        difficulty: content.difficulty,
        schemaVersion: EXERCISE_SCHEMA_VERSION,
        promptVersion: meta.promptVersion ?? null,
        origin: meta.origin,
        provider: meta.provider ?? null,
        model: meta.model ?? null,
      },
      select: { id: true, type: true },
    });
  }
}
