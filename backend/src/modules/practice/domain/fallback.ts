import { normalizeTerm } from '../../../common/text/normalize-term';
import { CLOZE_GAP, type ExerciseContent } from './exercise-content';

/**
 * Ejercicios de respaldo sin IA (ADR-0009, docs/domain/practice-and-exercises.md).
 * Funciones puras: el azar viene de un generador con semilla (por sesión), así que el
 * mismo armado produce las mismas opciones.
 */

/** Generador pseudoaleatorio determinista (mulberry32) a partir de un texto. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

export interface FallbackWord {
  term: string;
  meaning: string;
  learningLanguage: string;
  nativeLanguage: string;
  /** Frases de ejemplo guardadas (en el idioma que se aprende). */
  examples: string[];
}

const OPTION_IDS = ['a', 'b', 'c', 'd'];

/** Aparición del término como palabra completa (sin distinguir mayúsculas). */
function termPattern(term: string): RegExp {
  const escaped = term
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
}

function occurrences(sentence: string, term: string): number {
  return [...sentence.matchAll(termPattern(term))].length;
}

/**
 * Opción múltiple: el significado correcto y 3 significados de otras palabras del mismo par.
 * `null` si no hay 3 distractores distintos (hacen falta ≥ 4 palabras en el par).
 */
export function fallbackChoice(
  word: FallbackWord,
  otherMeanings: readonly string[],
  random: () => number,
): ExerciseContent | null {
  const correct = normalizeTerm(word.meaning, word.nativeLanguage);
  const seen = new Set([correct]);
  const distractors: string[] = [];
  for (const meaning of shuffle(otherMeanings, random)) {
    const key = normalizeTerm(meaning, word.nativeLanguage);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push(meaning.trim());
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;
  const texts = shuffle([word.meaning.trim(), ...distractors], random);
  const options = texts.map((text, index) => ({ id: OPTION_IDS[index] as string, text }));
  const context = word.examples.find((sentence) => occurrences(sentence, word.term) === 1);
  return {
    type: 'multiple_choice',
    prompt: {
      instruction: `¿Qué significa «${word.term.trim()}»?`,
      ...(context ? { context } : {}),
      options,
    },
    solution: { correctOptionId: (options.find((option) => option.text === word.meaning.trim()) ?? options[0])!.id },
    explanation: `«${word.term.trim()}» significa «${word.meaning.trim()}».`,
    difficulty: 1,
  };
}

/** Huecos: un ejemplo guardado donde el término aparece exactamente una vez. */
export function fallbackCloze(word: FallbackWord): ExerciseContent | null {
  for (const sentence of word.examples) {
    const matches = [...sentence.matchAll(termPattern(word.term))];
    if (matches.length !== 1) continue;
    const match = matches[0] as RegExpMatchArray;
    const index = match.index ?? 0;
    const found = match[0];
    const context = sentence.slice(0, index) + CLOZE_GAP + sentence.slice(index + found.length);
    const answers = [word.term.trim()];
    if (normalizeTerm(found, word.learningLanguage) !== normalizeTerm(word.term, word.learningLanguage)) {
      answers.push(found);
    }
    return {
      type: 'cloze',
      prompt: { instruction: 'Completá con la palabra que falta.', context, hint: word.meaning.trim() },
      solution: { acceptedAnswers: answers, caseSensitive: false },
      explanation: `Va «${word.term.trim()}»: ${word.meaning.trim()}.`,
      difficulty: 2,
    };
  }
  return null;
}

/** Recuerdo con autoevaluación: siempre se puede construir. */
export function fallbackRecall(word: FallbackWord): ExerciseContent {
  return {
    type: 'recall',
    prompt: { instruction: '¿Te acordás qué significa?', term: word.term.trim() },
    solution: { expectedMeaning: word.meaning.trim() },
    explanation: `«${word.term.trim()}» significa «${word.meaning.trim()}».`,
    difficulty: 1,
  };
}
