import type { ExerciseType } from '../../../generated/prisma/enums';
import type { GeneratedExercise } from '../../../integrations/language-service/language-service.types';

/**
 * Contenido de `exercises.prompt` / `exercises.solution` (formato exercise-v1 en camelCase,
 * docs/database/schema.md). El contrato interno usa snake_case: se convierte al guardar.
 */
export interface ChoiceOption {
  id: string;
  text: string;
}

export interface ChoicePrompt {
  instruction: string;
  context?: string;
  options: ChoiceOption[];
}

export interface ClozePrompt {
  instruction: string;
  context: string;
  hint?: string;
}

export interface RecallPrompt {
  instruction: string;
  term: string;
}

export interface ChoiceSolution {
  correctOptionId: string;
}

export interface ClozeSolution {
  acceptedAnswers: string[];
  caseSensitive: false;
}

export interface RecallSolution {
  expectedMeaning: string;
}

export type ExercisePrompt = ChoicePrompt | ClozePrompt | RecallPrompt;
export type ExerciseSolution = ChoiceSolution | ClozeSolution | RecallSolution;

export interface ExerciseContent {
  type: ExerciseType;
  prompt: ExercisePrompt;
  solution: ExerciseSolution;
  explanation: string;
  difficulty: number | null;
}

export const CLOZE_GAP = '____';
export const RECOGNITION_TYPES: readonly ExerciseType[] = ['multiple_choice', 'meaning_in_context'];

export function isChoiceType(type: ExerciseType): boolean {
  return RECOGNITION_TYPES.includes(type);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Convierte un ejercicio del servicio lingüístico (snake_case) al formato guardado. */
export function fromGenerated(exercise: GeneratedExercise): ExerciseContent {
  const prompt = exercise.prompt;
  const solution = exercise.solution;
  const base = { type: exercise.type, explanation: exercise.explanation, difficulty: exercise.difficulty };
  if (isChoiceType(exercise.type)) {
    const context = str(prompt.context);
    return {
      ...base,
      prompt: {
        instruction: String(prompt.instruction),
        ...(context ? { context } : {}),
        options: (prompt.options as ChoiceOption[]).map(({ id, text }) => ({ id, text })),
      },
      solution: { correctOptionId: String(solution.correct_option_id) },
    };
  }
  if (exercise.type === 'cloze') {
    const hint = str(prompt.hint);
    return {
      ...base,
      prompt: { instruction: String(prompt.instruction), context: String(prompt.context), ...(hint ? { hint } : {}) },
      solution: { acceptedAnswers: (solution.accepted_answers as string[]).slice(0, 5), caseSensitive: false },
    };
  }
  return {
    ...base,
    prompt: { instruction: String(prompt.instruction), term: String(prompt.term) },
    solution: { expectedMeaning: String(solution.expected_meaning) },
  };
}

/**
 * Reglas de negocio que NestJS revalida antes de guardar contenido generado
 * (docs/domain/practice-and-exercises.md#calidad-del-contenido-generado).
 */
export function contentIssues(content: ExerciseContent): string[] {
  const issues: string[] = [];
  if (isChoiceType(content.type)) {
    const prompt = content.prompt as ChoicePrompt;
    const ids = prompt.options.map((option) => option.id);
    const texts = prompt.options.map((option) => option.text.trim().toLocaleLowerCase());
    if (ids.length < 3 || ids.length > 4) issues.push('options_count');
    if (new Set(ids).size !== ids.length) issues.push('option_ids_not_unique');
    if (new Set(texts).size !== texts.length) issues.push('option_texts_not_unique');
    if (ids.filter((id) => id === (content.solution as ChoiceSolution).correctOptionId).length !== 1) {
      issues.push('correct_option_missing');
    }
  } else if (content.type === 'cloze') {
    const context = (content.prompt as ClozePrompt).context;
    if (context.split(CLOZE_GAP).length !== 2 || context.includes(`${CLOZE_GAP}_`)) issues.push('cloze_gap');
    const answers = (content.solution as ClozeSolution).acceptedAnswers;
    if (answers.length < 1 || answers.length > 5) issues.push('accepted_answers_count');
  }
  return issues;
}

/** Respuesta esperada, para mostrar después de responder. */
export function expectedAnswer(content: Pick<ExerciseContent, 'type' | 'prompt' | 'solution'>): string {
  if (isChoiceType(content.type)) {
    const id = (content.solution as ChoiceSolution).correctOptionId;
    return (content.prompt as ChoicePrompt).options.find((option) => option.id === id)?.text ?? '';
  }
  if (content.type === 'cloze') return (content.solution as ClozeSolution).acceptedAnswers[0] ?? '';
  return (content.solution as RecallSolution).expectedMeaning;
}
