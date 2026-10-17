import type { EvaluationMethod, ExerciseType, ReviewGrade } from '../../../generated/prisma/enums';
import { normalizeTerm } from '../../../common/text/normalize-term';
import { isChoiceType, type ChoiceSolution, type ClozeSolution, type ExerciseSolution } from './exercise-content';

/**
 * Evaluación de respuestas (docs/domain/practice-and-exercises.md#evaluación-de-respuestas).
 * La decisión final siempre es de NestJS.
 */
export interface Evaluation {
  isCorrect: boolean;
  method: EvaluationMethod;
  /** Calificación provisional: again si es incorrecta, good (o hard con error de tipeo) si es correcta. */
  grade: ReviewGrade;
  /** Variante aceptada cuando la respuesta entró por la tolerancia ortográfica. */
  typoOf?: string;
}

export const SELF_ASSESSED_GRADES: readonly ReviewGrade[] = ['again', 'hard', 'good', 'easy'];
const TOLERANCE_MIN_LENGTH = 6;

/** Distancia de Damerau-Levenshtein (variante "optimal string alignment") sobre code points. */
export function editDistance(a: string, b: string): number {
  const s = [...a];
  const t = [...b];
  const d: number[][] = Array.from({ length: s.length + 1 }, (_, i) =>
    Array.from({ length: t.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= s.length; i += 1) {
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      const row = d[i] as number[];
      const prev = d[i - 1] as number[];
      row[j] = Math.min((prev[j] as number) + 1, (row[j - 1] as number) + 1, (prev[j - 1] as number) + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        row[j] = Math.min(row[j] as number, ((d[i - 2] as number[])[j - 2] as number) + 1);
      }
    }
  }
  return (d[s.length] as number[])[t.length] as number;
}

export class InvalidAnswerError extends Error {}

export function evaluate(
  type: ExerciseType,
  solution: ExerciseSolution,
  answer: string,
  learningLanguage: string,
): Evaluation {
  if (isChoiceType(type)) {
    const isCorrect = answer === (solution as ChoiceSolution).correctOptionId;
    return { isCorrect, method: 'option_match', grade: isCorrect ? 'good' : 'again' };
  }
  if (type === 'cloze') {
    const given = normalizeTerm(answer, learningLanguage);
    const variants = (solution as ClozeSolution).acceptedAnswers;
    if (given && variants.some((variant) => normalizeTerm(variant, learningLanguage) === given)) {
      return { isCorrect: true, method: 'normalized_match', grade: 'good' };
    }
    const near = given
      ? variants.find((variant) => {
          const normalized = normalizeTerm(variant, learningLanguage);
          return [...normalized].length >= TOLERANCE_MIN_LENGTH && editDistance(normalized, given) === 1;
        })
      : undefined;
    if (near) {
      return { isCorrect: true, method: 'normalized_match', grade: 'hard', typoOf: near };
    }
    return { isCorrect: false, method: 'normalized_match', grade: 'again' };
  }
  // recall: la persona se autoevalúa.
  if (!SELF_ASSESSED_GRADES.includes(answer as ReviewGrade)) {
    throw new InvalidAnswerError('recall_answer_must_be_a_grade');
  }
  const grade = answer as ReviewGrade;
  return { isCorrect: grade !== 'again', method: 'self_assessed', grade };
}
