import type { ReviewGrade, ReviewStatus } from '../../../generated/prisma/enums';

/**
 * Planificador `ladder-v1` (docs/domain/spaced-repetition.md, ADR-0006).
 * Función pura: sin base de datos, reloj ni configuración global.
 */
export const SCHEDULER_VERSION = 'ladder-v1';

export interface ScheduleInput {
  /** Escalón actual. Si supera el último de la escalera, se trata como el último. */
  step: number;
  /** Estado actual (para contar lapsos). */
  status: ReviewStatus;
  grade: ReviewGrade;
  /** Momento real de la respuesta (UTC). */
  answeredAt: Date;
  /** Intervalos en milisegundos, estrictamente crecientes. */
  ladder: readonly number[];
}

export interface ScheduleOutput {
  step: number;
  status: ReviewStatus;
  nextReviewAt: Date;
  isLapse: boolean;
}

/** Estado mostrado según el escalón: último → mastered; primeros ⌈n/3⌉ → learning; resto → reviewing. */
export function statusForStep(step: number, ladderLength: number): ReviewStatus {
  const last = ladderLength - 1;
  if (step >= last) return 'mastered';
  return step < Math.ceil(ladderLength / 3) ? 'learning' : 'reviewing';
}

export function nextStep(step: number, grade: ReviewGrade, ladderLength: number): number {
  const last = ladderLength - 1;
  const current = Math.min(Math.max(step, 0), last);
  switch (grade) {
    case 'again':
      return Math.max(0, current - 2);
    case 'hard':
      return current;
    case 'good':
      return Math.min(last, current + 1);
    case 'easy':
      return Math.min(last, current + 2);
  }
}

export function schedule(input: ScheduleInput): ScheduleOutput {
  if (input.ladder.length < 2) {
    throw new Error('La escalera necesita al menos 2 escalones');
  }
  const step = nextStep(input.step, input.grade, input.ladder.length);
  const interval = input.ladder[step] as number;
  return {
    step,
    status: statusForStep(step, input.ladder.length),
    nextReviewAt: new Date(input.answeredAt.getTime() + interval),
    isLapse: input.grade === 'again' && (input.status === 'reviewing' || input.status === 'mastered'),
  };
}
