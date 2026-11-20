import type { Exercise, Prisma } from '../../generated/prisma/client';
import type { ReviewGrade } from '../../generated/prisma/enums';
import {
  expectedAnswer,
  type ExerciseContent,
  type ExercisePrompt,
  type RecallSolution,
} from './domain/exercise-content';
import type { AttemptResultDto, ExercisePromptDto, PracticeSessionDto, SessionItemDto } from './dto/practice.dto';

export const sessionInclude = {
  items: {
    orderBy: { position: 'asc' },
    include: {
      // Solo la persona dueña de la palabra puede reportar sus ejercicios: alcanza con saber si hay uno.
      exercise: { include: { reports: { select: { id: true }, take: 1 } } },
      vocabularyItem: {
        select: {
          id: true,
          term: true,
          meaning: true,
          definition: true,
          learningLanguageCode: true,
          nativeLanguageCode: true,
        },
      },
      reviewAttempt: true,
    },
  },
} satisfies Prisma.PracticeSessionInclude;

export type SessionRow = Prisma.PracticeSessionGetPayload<{ include: typeof sessionInclude }>;
type ExerciseRow = Exercise;
type AttemptRow = NonNullable<SessionRow['items'][number]['reviewAttempt']>;

export function content(exercise: ExerciseRow): Pick<ExerciseContent, 'type' | 'prompt' | 'solution'> {
  return {
    type: exercise.type,
    prompt: exercise.prompt as unknown as ExercisePrompt,
    solution: exercise.solution as unknown as ExerciseContent['solution'],
  };
}

/** Enunciado sin solución: se copian solo los campos conocidos. */
function promptDto(prompt: ExercisePrompt): ExercisePromptDto {
  const raw = prompt as unknown as Record<string, unknown>;
  const out: ExercisePromptDto = { instruction: typeof raw.instruction === 'string' ? raw.instruction : '' };
  if (typeof raw.context === 'string') out.context = raw.context;
  if (typeof raw.hint === 'string') out.hint = raw.hint;
  if (typeof raw.term === 'string') out.term = raw.term;
  if (Array.isArray(raw.options)) {
    out.options = (raw.options as Array<{ id: unknown; text: unknown }>).map((option) => ({
      id: String(option.id),
      text: String(option.text),
    }));
  }
  return out;
}

export function feedbackFor(isCorrect: boolean, grade: ReviewGrade, expected: string, typoOf?: string): string {
  if (typoOf) return `¡Bien! Ojo con la ortografía: «${typoOf}».`;
  if (isCorrect) return '¡Bien!';
  return grade === 'again' && expected ? `Casi. Era «${expected}».` : 'Casi.';
}

/**
 * Pista de un `cloze` según la elegida al armar la sesión (PRD-03): la definición en el idioma que
 * se aprende, con la traducción aparte para «Ver en español», o la traducción. Siempre a partir de
 * la palabra (no del ejercicio guardado), así respeta el significado y la definición actuales.
 */
function withHint(prompt: ExercisePromptDto, item: SessionRow['items'][number]): ExercisePromptDto {
  if (item.exercise.type !== 'cloze' || item.hintKind === null) return prompt;
  const word = item.vocabularyItem;
  if (item.hintKind === 'definition' && word.definition) {
    return {
      ...prompt,
      hint: word.definition,
      hintKind: 'definition',
      hintLanguage: word.learningLanguageCode,
      translationHint: word.meaning,
    };
  }
  return { ...prompt, hint: word.meaning, hintKind: 'translation', hintLanguage: word.nativeLanguageCode };
}

export function toItemDto(item: SessionRow['items'][number]): SessionItemDto {
  const exercise = item.exercise;
  const attempt = item.reviewAttempt;
  const parts = content(exercise);
  return {
    id: item.id,
    position: item.position,
    type: exercise.type,
    origin: exercise.origin,
    isExtraPractice: !item.affectsSchedule,
    vocabulary: {
      id: item.vocabularyItem.id,
      term: item.vocabularyItem.term,
      learningLanguage: item.vocabularyItem.learningLanguageCode,
      nativeLanguage: item.vocabularyItem.nativeLanguageCode,
    },
    prompt: withHint(promptDto(parts.prompt), item),
    // Recuerdo: la persona ve el significado y se autoevalúa (docs/domain/practice-and-exercises.md).
    reveal: exercise.type === 'recall' ? (parts.solution as RecallSolution).expectedMeaning : null,
    answered: item.answeredAt !== null,
    reported: exercise.reports.length > 0,
    result: attempt
      ? {
          attemptId: attempt.id,
          isCorrect: attempt.isCorrect,
          userAnswer: attempt.userAnswer,
          expected: expectedAnswer(parts),
          explanation: exercise.explanation,
          grade: attempt.grade,
          nextReviewAt: attempt.nextReviewAtAfter?.toISOString() ?? null,
        }
      : null,
  };
}

export function toSessionDto(session: SessionRow): PracticeSessionDto {
  return {
    id: session.id,
    status: session.status,
    plannedCount: session.plannedCount,
    answeredCount: session.answeredCount,
    correctCount: session.correctCount,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    items: session.items.map(toItemDto),
  };
}

export function toAttemptResult(
  attempt: Pick<AttemptRow, 'id' | 'isCorrect' | 'grade' | 'affectsSchedule' | 'nextReviewAtAfter' | 'hintRevealed'>,
  exercise: ExerciseRow | null,
  session: { answeredCount: number; plannedCount: number; correctCount: number; status: string } | null,
  typoOf?: string,
): AttemptResultDto {
  const expected = exercise ? expectedAnswer(content(exercise)) : '';
  return {
    attemptId: attempt.id,
    isCorrect: attempt.isCorrect,
    expected,
    explanation: exercise?.explanation ?? '',
    feedback: feedbackFor(attempt.isCorrect, attempt.grade, expected, typoOf),
    grade: attempt.grade,
    nextReviewAt: attempt.nextReviewAtAfter?.toISOString() ?? null,
    canAdjustGrade: attempt.isCorrect && attempt.affectsSchedule && !attempt.hintRevealed,
    session: session
      ? {
          answered: session.answeredCount,
          planned: session.plannedCount,
          correct: session.correctCount,
          completed: session.status === 'completed',
        }
      : null,
  };
}
