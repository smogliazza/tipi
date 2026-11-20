/**
 * Tipos del contrato interno (snake_case, como lo define el servicio lingüístico).
 * Fuente de verdad: los JSON Schema de `./contracts/` (copia generada por `make contracts`
 * desde `services/language-ai/contracts/`). Estos tipos los describen; Ajv los verifica.
 */

export type ProviderMode = 'live' | 'demo';

export interface LanguageUsage {
  provider: string;
  model: string | null;
  prompt_version: string | null;
  attempts: number;
  latency_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost_usd: number | null;
}

export interface Envelope<T> {
  schema_version: string;
  mode: ProviderMode;
  data: T;
  usage: LanguageUsage;
}

export type PartOfSpeechValue =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'pronoun'
  | 'preposition'
  | 'conjunction'
  | 'interjection'
  | 'determiner'
  | 'phrase'
  | 'idiom'
  | 'other';
export type RegisterValue = 'neutral' | 'formal' | 'informal' | 'colloquial' | 'slang' | 'technical';
export type CefrLevelValue = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface TranslationRequest {
  request_id: string;
  text: string;
  source_language: string;
  target_language: string;
  max_senses: number;
  max_examples: number;
  examples_language: string;
  learner_level: CefrLevelValue | null;
}

export interface TranslationSense {
  meaning: string;
  part_of_speech: PartOfSpeechValue | null;
  register: RegisterValue | null;
  note: string | null;
  definition: string | null;
}

export interface TranslationExample {
  sentence: string;
  translation: string;
}

export interface TranslationData {
  source_text: string;
  source_language: string;
  target_language: string;
  primary_translation: string;
  /** Definición en el idioma que se aprende (PRD-03); `null` si no pasó las reglas de calidad. */
  definition: string | null;
  part_of_speech: PartOfSpeechValue | null;
  register: RegisterValue | null;
  senses: TranslationSense[];
  examples: TranslationExample[];
}

export interface ScenarioRequest {
  request_id: string;
  term: string;
  meaning: string;
  learning_language: string;
  native_language: string;
  known_senses: string[];
  target_sense: string | null;
  learner_level: CefrLevelValue | null;
  situation_types: string[];
  count: number;
  max_text_chars: number;
}

export interface ScenarioData {
  scenarios: Array<{
    situation_type: string;
    level: CefrLevelValue | null;
    title: string;
    text: string;
    translation: string;
    target_span: { start: number; end: number };
    communicative_goal: string | null;
  }>;
}

export type ExerciseTypeValue = 'multiple_choice' | 'cloze' | 'meaning_in_context' | 'recall';

export interface ExercisesRequest {
  request_id: string;
  learning_language: string;
  native_language: string;
  learner_level: CefrLevelValue | null;
  items: Array<{
    ref: string;
    term: string;
    meaning: string;
    known_senses: string[];
    examples: string[];
    scenario: { text: string; target_span: { start: number; end: number } } | null;
    exercise_types: ExerciseTypeValue[];
    /** Pedir también la definición de `term` en el sentido de `meaning` (PRD-03). */
    want_definition?: boolean;
  }>;
}

export interface GeneratedExercise {
  type: ExerciseTypeValue;
  prompt: Record<string, unknown>;
  solution: Record<string, unknown>;
  explanation: string;
  difficulty: number;
}

export interface ExerciseBatchData {
  items: Array<{
    ref: string;
    exercises: GeneratedExercise[];
    definition: string | null;
    errors: Array<{ code: string; message: string }>;
  }>;
}

export interface LanguageErrorBody {
  error: { code: string; message: string; retryable: boolean; suggestions: string[] | null };
}
