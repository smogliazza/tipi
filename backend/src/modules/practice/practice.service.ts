import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Clock } from '../../common/clock';
import { Errors } from '../../common/errors/app-error';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  CreatePracticeSessionDto,
  PracticeSessionDto,
  PracticeSessionEnvelopeDto,
  SessionSummaryDto,
} from './dto/practice.dto';
import type { HintKind } from '../../generated/prisma/enums';
import { hintKindFor } from './domain/hint';
import { ExerciseSupplyService, type WordForPractice } from './exercise-supply.service';
import { sessionInclude, toSessionDto } from './practice.mapper';

/** Mínimo de palabras al completar con práctica extra (docs/domain/practice-and-exercises.md). */
export const EXTRA_PRACTICE_TARGET = 5;
/** Sesiones `in_progress` sin actividad por más de esto pasan a `abandoned`. */
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;

const wordInclude = {
  vocabularyItem: {
    include: { examples: { orderBy: { position: 'asc' }, select: { sentence: true } } },
  },
} satisfies Prisma.ReviewStateInclude;

type StateWithWord = Prisma.ReviewStateGetPayload<{ include: typeof wordInclude }>;

function sensesOf(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((sense) =>
    typeof sense === 'object' && sense !== null && !Array.isArray(sense) && typeof sense.meaning === 'string'
      ? [sense.meaning]
      : [],
  );
}

function toWord(state: StateWithWord): WordForPractice {
  const item = state.vocabularyItem;
  return {
    id: item.id,
    term: item.term,
    meaning: item.meaning,
    learningLanguage: item.learningLanguageCode,
    nativeLanguage: item.nativeLanguageCode,
    step: state.step,
    senses: sensesOf(item.senses),
    examples: item.examples.map((example) => example.sentence),
    needsDefinition: item.definition === null && item.definitionRequestedAt === null,
  };
}

/**
 * Sesiones de práctica (`/practice-sessions`). La sesión nunca supera `sessionSize`;
 * el contenido se elige en `ExerciseSupplyService` y las respuestas se registran en
 * `ReviewsService`.
 */
@Injectable()
export class PracticeService {
  private readonly logger = new Logger(PracticeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly supply: ExerciseSupplyService,
  ) {}

  async create(user: User, input: CreatePracticeSessionDto, requestId: string): Promise<PracticeSessionEnvelopeDto> {
    const preferences = await this.prisma.userPreference.findUnique({ where: { userId: user.id } });
    const limit = Math.min(input.size ?? preferences?.sessionSize ?? 10, preferences?.sessionSize ?? 10);
    const now = this.clock.now();
    const active = {
      userId: user.id,
      isSuspended: false,
      vocabularyItem: {
        archivedAt: null,
        ...(input.learningLanguage ? { learningLanguageCode: input.learningLanguage } : {}),
      },
    };

    const due = await this.prisma.reviewState.findMany({
      where: { ...active, nextReviewAt: { lte: now } },
      orderBy: [{ nextReviewAt: 'asc' }, { vocabularyItemId: 'asc' }],
      take: limit,
      include: wordInclude,
    });
    let extra: StateWithWord[] = [];
    const target = Math.min(EXTRA_PRACTICE_TARGET, limit);
    if (input.includeExtra && due.length < target) {
      extra = await this.prisma.reviewState.findMany({
        where: { ...active, nextReviewAt: { gt: now } },
        orderBy: [{ nextReviewAt: 'asc' }, { vocabularyItemId: 'asc' }],
        take: target - due.length,
        include: wordInclude,
      });
    }

    if (due.length + extra.length === 0) {
      const next = await this.prisma.reviewState.findFirst({
        where: active,
        orderBy: { nextReviewAt: 'asc' },
        select: { nextReviewAt: true },
      });
      return { session: null, reason: 'nothing_due', nextDueAt: next?.nextReviewAt.toISOString() ?? null };
    }

    const planned = [
      ...due.map((state) => ({ word: toWord(state), affectsSchedule: true })),
      ...extra.map((state) => ({ word: toWord(state), affectsSchedule: false })),
    ];
    const chosen = await this.supply.choose(
      user.id,
      planned.map((entry) => entry.word),
      { requestId, seed: `${user.id}:${now.toISOString()}`, learnerLevel: preferences?.proficiencyLevel ?? null },
    );
    const hints = await this.hintKinds(
      user.id,
      planned.filter((entry) => chosen.get(entry.word.id)?.type === 'cloze').map((entry) => entry.word.id),
    );

    try {
      const sessionId = await this.prisma.$transaction(async (tx) => {
        await tx.practiceSession.updateMany({
          where: { userId: user.id, status: 'in_progress' },
          data: { status: 'abandoned', completedAt: now },
        });
        const session = await tx.practiceSession.create({
          data: {
            userId: user.id,
            plannedCount: planned.length,
            startedAt: now,
            lastActivityAt: now,
            items: {
              create: planned.map((entry, position) => ({
                position,
                vocabularyItemId: entry.word.id,
                exerciseId: (chosen.get(entry.word.id) as { exerciseId: string }).exerciseId,
                affectsSchedule: entry.affectsSchedule,
                hintKind: hints.get(entry.word.id) ?? null,
              })),
            },
          },
        });
        await tx.exercise.updateMany({
          where: { id: { in: [...chosen.values()].map((choice) => choice.exerciseId) } },
          data: { timesServed: { increment: 1 } },
        });
        return session.id;
      });
      return { session: await this.load(user, sessionId) };
    } catch (error) {
      // Dos sesiones creadas a la vez: el índice único parcial deja pasar solo una.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw Errors.practiceSessionConflict();
      }
      throw error;
    }
  }

  /**
   * Pista de cada `cloze` (PRD-03): se fija al armar la sesión, así no cambia si se recarga.
   * Se lee la definición de la base (puede haber llegado recién, en el lote de ejercicios).
   */
  private async hintKinds(userId: string, wordIds: string[]): Promise<Map<string, HintKind>> {
    if (wordIds.length === 0) return new Map();
    const [words, attempts] = await Promise.all([
      this.prisma.vocabularyItem.findMany({
        where: { id: { in: wordIds }, userId },
        select: { id: true, definition: true },
      }),
      this.prisma.reviewAttempt.findMany({
        where: {
          userId,
          vocabularyItemId: { in: wordIds },
          affectsSchedule: true,
          OR: [{ exerciseType: 'cloze', isCorrect: true }, { isCorrect: false }],
        },
        select: { vocabularyItemId: true, isCorrect: true, answeredAt: true },
      }),
    ]);
    const latest = (id: string, correct: boolean) =>
      attempts
        .filter((attempt) => attempt.vocabularyItemId === id && attempt.isCorrect === correct)
        .reduce<Date | null>((max, attempt) => (max && max > attempt.answeredAt ? max : attempt.answeredAt), null);
    return new Map(
      words.map((word) => [
        word.id,
        hintKindFor({
          hasDefinition: word.definition !== null,
          lastCorrectClozeAt: latest(word.id, true),
          lastFailureAt: latest(word.id, false),
        }),
      ]),
    );
  }

  async current(user: User): Promise<PracticeSessionEnvelopeDto> {
    const session = await this.prisma.practiceSession.findFirst({
      where: { userId: user.id, status: 'in_progress' },
      include: sessionInclude,
    });
    return { session: session ? toSessionDto(session) : null };
  }

  async get(user: User, id: string): Promise<PracticeSessionDto> {
    return this.load(user, id);
  }

  /** Terminar antes: `abandoned` (la interfaz dice "Terminaste antes"); conserva lo respondido. */
  async finish(user: User, id: string): Promise<PracticeSessionDto> {
    const now = this.clock.now();
    const result = await this.prisma.practiceSession.updateMany({
      where: { id, userId: user.id, status: 'in_progress' },
      data: { status: 'abandoned', completedAt: now, lastActivityAt: now },
    });
    if (result.count === 0) {
      await this.load(user, id); // 404 si no existe o es ajena
    }
    return this.load(user, id);
  }

  async summary(user: User, id: string): Promise<SessionSummaryDto> {
    const session = await this.prisma.practiceSession.findFirst({
      where: { id, userId: user.id },
      include: {
        items: {
          orderBy: { position: 'asc' },
          include: {
            reviewAttempt: { select: { isCorrect: true, grade: true } },
            vocabularyItem: { select: { id: true, term: true, reviewState: { select: { nextReviewAt: true } } } },
          },
        },
      },
    });
    if (!session) throw Errors.notFound('No encontramos esa sesión.');
    return {
      id: session.id,
      status: session.status,
      plannedCount: session.plannedCount,
      answeredCount: session.answeredCount,
      correctCount: session.correctCount,
      items: session.items.map((item) => ({
        vocabularyId: item.vocabularyItem.id,
        term: item.vocabularyItem.term,
        answered: item.answeredAt !== null,
        isCorrect: item.reviewAttempt?.isCorrect ?? null,
        grade: item.reviewAttempt?.grade ?? null,
        isExtraPractice: !item.affectsSchedule,
        nextReviewAt: item.vocabularyItem.reviewState?.nextReviewAt.toISOString() ?? null,
      })),
    };
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'practice-abandon-idle' })
  async abandonIdleScheduled(): Promise<void> {
    try {
      const count = await this.abandonIdle();
      if (count > 0) this.logger.log({ count }, 'Sesiones inactivas marcadas como abandonadas');
    } catch (error) {
      this.logger.error({ err: error instanceof Error ? error.message : 'unknown' }, 'Falló el cierre de sesiones');
    }
  }

  async abandonIdle(): Promise<number> {
    const now = this.clock.now();
    const result = await this.prisma.practiceSession.updateMany({
      where: { status: 'in_progress', lastActivityAt: { lt: new Date(now.getTime() - SESSION_IDLE_MS) } },
      data: { status: 'abandoned', completedAt: now },
    });
    return result.count;
  }

  private async load(user: User, id: string): Promise<PracticeSessionDto> {
    const session = await this.prisma.practiceSession.findFirst({
      where: { id, userId: user.id },
      include: sessionInclude,
    });
    if (!session) throw Errors.notFound('No encontramos esa sesión.');
    return toSessionDto(session);
  }
}
