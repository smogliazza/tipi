import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { Errors } from '../../common/errors/app-error';
import { AppConfig } from '../../config/app-config';
import { Prisma, type User } from '../../generated/prisma/client';
import type { ReviewStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { schedule, SCHEDULER_VERSION } from '../reviews/scheduler/ladder';
import { evaluate, InvalidAnswerError } from './domain/evaluation';
import type { AdjustGradeDto, AttemptResultDto, CreateAttemptDto } from './dto/practice.dto';
import { content, toAttemptResult } from './practice.mapper';

/** Ventana para cambiar la calificación después de responder (docs/domain/spaced-repetition.md). */
export const GRADE_ADJUSTMENT_WINDOW_MS = 10 * 60 * 1000;

interface LockedState {
  step: number;
  status: ReviewStatus;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Respuestas (`/reviews/attempts`). Toda la lógica de repaso vive acá (AGENTS.md):
 * evaluación, planificador, contadores de la sesión, idempotencia y ajuste de calificación.
 */
@Injectable()
export class AttemptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async answer(user: User, input: CreateAttemptDto): Promise<AttemptResultDto> {
    const replay = await this.replay(user, input);
    if (replay) return replay;
    try {
      return await this.record(user, input);
    } catch (error) {
      // Dos envíos simultáneos con la misma clave: el segundo devuelve el resultado del primero.
      if (isUniqueViolation(error)) {
        const again = await this.replay(user, input);
        if (again) return again;
        throw Errors.sessionItemAlreadyAnswered();
      }
      throw error;
    }
  }

  private async replay(user: User, input: CreateAttemptDto): Promise<AttemptResultDto | null> {
    const existing = await this.prisma.reviewAttempt.findUnique({
      where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } },
      include: {
        exercise: true,
        sessionItem: { include: { session: true } },
        vocabularyItem: { select: { learningLanguageCode: true } },
      },
    });
    if (!existing) return null;
    if (existing.sessionItemId !== input.sessionItemId) throw Errors.idempotencyKeyReused();
    const typoOf =
      existing.exercise && existing.userAnswer !== null && existing.exercise.type === 'cloze'
        ? evaluate(
            'cloze',
            content(existing.exercise).solution,
            existing.userAnswer,
            existing.vocabularyItem.learningLanguageCode,
          ).typoOf
        : undefined;
    return toAttemptResult(existing, existing.exercise, existing.sessionItem?.session ?? null, typoOf);
  }

  private async record(user: User, input: CreateAttemptDto): Promise<AttemptResultDto> {
    const now = this.clock.now();
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.practiceSessionItem.findFirst({
        where: { id: input.sessionItemId, session: { userId: user.id } },
        include: { session: true, exercise: true, vocabularyItem: { select: { learningLanguageCode: true } } },
      });
      if (!item) throw Errors.notFound('No encontramos ese ejercicio.');
      if (item.answeredAt) throw Errors.sessionItemAlreadyAnswered();
      if (item.session.status !== 'in_progress') throw Errors.practiceSessionNotActive();

      let result;
      try {
        result = evaluate(
          item.exercise.type,
          content(item.exercise).solution,
          input.answer,
          item.vocabularyItem.learningLanguageCode,
        );
      } catch (error) {
        if (error instanceof InvalidAnswerError) {
          throw Errors.validation([{ field: 'answer', issue: error.message }]);
        }
        throw error;
      }

      // «Ver en español» en un hueco con definición: acertar igual vale, pero como "Me costó" (PRD-03, E3 a).
      const hintRevealed = input.hintRevealed === true && item.hintKind === 'definition';
      if (hintRevealed && result.isCorrect && result.grade !== 'hard') {
        result = { ...result, grade: 'hard' as const };
      }

      // Bloquear el estado de repaso: dos respuestas a la misma palabra no se pisan.
      const [state] = await tx.$queryRaw<LockedState[]>`
        SELECT step, status FROM review_states WHERE vocabulary_item_id = ${item.vocabularyItemId}::uuid FOR UPDATE`;
      if (!state) throw Errors.notFound('No encontramos esa palabra.');

      let stepAfter: number | null = null;
      let nextReviewAtAfter: Date | null = null;
      if (item.affectsSchedule) {
        const next = schedule({
          step: state.step,
          status: state.status,
          grade: result.grade,
          answeredAt: now,
          ladder: this.config.env.SRS_LADDER,
        });
        stepAfter = next.step;
        nextReviewAtAfter = next.nextReviewAt;
        await tx.reviewState.update({
          where: { vocabularyItemId: item.vocabularyItemId },
          data: {
            step: next.step,
            status: next.status,
            nextReviewAt: next.nextReviewAt,
            lastReviewedAt: now,
            reviewCount: { increment: 1 },
            correctCount: { increment: result.isCorrect ? 1 : 0 },
            lapseCount: { increment: next.isLapse ? 1 : 0 },
            lastGrade: result.grade,
            schedulerVersion: SCHEDULER_VERSION,
          },
        });
      }

      const attempt = await tx.reviewAttempt.create({
        data: {
          userId: user.id,
          vocabularyItemId: item.vocabularyItemId,
          sessionItemId: item.id,
          exerciseId: item.exerciseId,
          exerciseType: item.exercise.type,
          userAnswer: input.answer,
          isCorrect: result.isCorrect,
          evaluationMethod: result.method,
          grade: result.grade,
          responseMs: input.responseMs ?? null,
          affectsSchedule: item.affectsSchedule,
          schedulerVersion: SCHEDULER_VERSION,
          stepBefore: state.step,
          stepAfter,
          nextReviewAtAfter,
          idempotencyKey: input.idempotencyKey,
          answeredAt: now,
          hintRevealed,
        },
      });
      await tx.practiceSessionItem.update({ where: { id: item.id }, data: { answeredAt: now } });
      const answeredCount = item.session.answeredCount + 1;
      const completed = answeredCount >= item.session.plannedCount;
      const session = await tx.practiceSession.update({
        where: { id: item.sessionId },
        data: {
          answeredCount,
          correctCount: { increment: result.isCorrect ? 1 : 0 },
          lastActivityAt: now,
          ...(completed ? { status: 'completed', completedAt: now } : {}),
        },
      });
      return toAttemptResult(attempt, item.exercise, session, result.typoOf);
    });
  }

  /**
   * "Me costó" / "Fácil" después de una respuesta correcta. Recalcula desde `step_before`
   * y `answered_at` guardados (determinista). Si no se cumple alguna condición, 409.
   */
  async adjust(user: User, attemptId: string, input: AdjustGradeDto): Promise<AttemptResultDto> {
    const now = this.clock.now();
    return this.prisma.$transaction(async (tx) => {
      const attempt = await tx.reviewAttempt.findFirst({
        where: { id: attemptId, userId: user.id },
        include: { exercise: true, sessionItem: { include: { session: true } } },
      });
      if (!attempt) throw Errors.notFound('No encontramos esa respuesta.');
      await tx.$queryRaw`SELECT 1 FROM review_states WHERE vocabulary_item_id = ${attempt.vocabularyItemId}::uuid FOR UPDATE`;
      const later = await tx.reviewAttempt.count({
        where: {
          vocabularyItemId: attempt.vocabularyItemId,
          affectsSchedule: true,
          id: { not: attempt.id },
          answeredAt: { gte: attempt.answeredAt },
        },
      });
      const allowed =
        attempt.isCorrect &&
        attempt.affectsSchedule &&
        !attempt.hintRevealed &&
        now.getTime() - attempt.answeredAt.getTime() < GRADE_ADJUSTMENT_WINDOW_MS &&
        later === 0;
      if (!allowed) throw Errors.gradeAdjustmentNotAllowed();

      const next = schedule({
        step: attempt.stepBefore,
        status: 'learning', // con hard/good/easy no hay lapso: el estado previo no influye
        grade: input.grade,
        answeredAt: attempt.answeredAt,
        ladder: this.config.env.SRS_LADDER,
      });
      const updated = await tx.reviewAttempt.update({
        where: { id: attempt.id },
        data: { grade: input.grade, stepAfter: next.step, nextReviewAtAfter: next.nextReviewAt, gradeAdjustedAt: now },
      });
      await tx.reviewState.update({
        where: { vocabularyItemId: attempt.vocabularyItemId },
        data: { step: next.step, status: next.status, nextReviewAt: next.nextReviewAt, lastGrade: input.grade },
      });
      return toAttemptResult(updated, attempt.exercise, attempt.sessionItem?.session ?? null);
    });
  }
}
