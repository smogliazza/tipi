import { contentIssues, expectedAnswer, fromGenerated, type ChoicePrompt, type ClozePrompt } from './exercise-content';
import { editDistance, evaluate, InvalidAnswerError } from './evaluation';
import { hintKindFor } from './hint';
import { fallbackChoice, fallbackCloze, fallbackRecall, seededRandom, shuffle, type FallbackWord } from './fallback';

const BARK: FallbackWord = {
  term: 'bark',
  meaning: 'ladrar',
  learningLanguage: 'en',
  nativeLanguage: 'es',
  examples: ['The bark of this tree is rough, and it has a bark.', 'Dogs Bark at night.'],
};

describe('distancia de edición', () => {
  it.each([
    ['overwhelmed', 'overwhelmed', 0],
    ['overwhelmed', 'overwhelmd', 1],
    ['overwhelmed', 'ovrewhelmed', 1], // transposición
    ['acogedor', 'acogédor', 1], // las tildes cuentan
    ['bark', 'dark', 1],
    ['bark', 'brick', 3],
  ])('%s ↔ %s = %i', (a, b, distance) => {
    expect(editDistance(a, b)).toBe(distance);
  });
});

describe('evaluación', () => {
  it('opción múltiple: compara el id', () => {
    expect(evaluate('multiple_choice', { correctOptionId: 'a' }, 'a', 'en')).toEqual({
      isCorrect: true,
      method: 'option_match',
      grade: 'good',
    });
    expect(evaluate('meaning_in_context', { correctOptionId: 'a' }, 'b', 'en').grade).toBe('again');
  });

  it('huecos: normaliza (mayúsculas, espacios, puntuación de los bordes)', () => {
    const solution = { acceptedAnswers: ['run out of'], caseSensitive: false as const };
    expect(evaluate('cloze', solution, '  Run  OUT of. ', 'en')).toMatchObject({ isCorrect: true, grade: 'good' });
    expect(evaluate('cloze', solution, '', 'en')).toMatchObject({ isCorrect: false, grade: 'again' });
  });

  it('huecos: tolera un error de tipeo en palabras de 6+ letras, con calificación hard', () => {
    const long = { acceptedAnswers: ['overwhelmed'], caseSensitive: false as const };
    expect(evaluate('cloze', long, 'overwhelmd', 'en')).toEqual({
      isCorrect: true,
      method: 'normalized_match',
      grade: 'hard',
      typoOf: 'overwhelmed',
    });
    expect(evaluate('cloze', long, 'overwhlmd', 'en').isCorrect).toBe(false); // distancia 2
    const short = { acceptedAnswers: ['bark'], caseSensitive: false as const };
    expect(evaluate('cloze', short, 'dark', 'en').isCorrect).toBe(false); // < 6 letras
  });

  it('recuerdo: la calificación es la autoevaluación', () => {
    expect(evaluate('recall', { expectedMeaning: 'ladrar' }, 'again', 'en')).toEqual({
      isCorrect: false,
      method: 'self_assessed',
      grade: 'again',
    });
    expect(evaluate('recall', { expectedMeaning: 'ladrar' }, 'easy', 'en')).toMatchObject({
      isCorrect: true,
      grade: 'easy',
    });
    expect(() => evaluate('recall', { expectedMeaning: 'ladrar' }, 'ladrar', 'en')).toThrow(InvalidAnswerError);
  });
});

describe('ejercicios de respaldo', () => {
  it('el azar con semilla es determinista', () => {
    expect(shuffle([1, 2, 3, 4, 5], seededRandom('s1'))).toEqual(shuffle([1, 2, 3, 4, 5], seededRandom('s1')));
    expect(shuffle([1, 2, 3, 4, 5], seededRandom('s1'))).not.toEqual(shuffle([1, 2, 3, 4, 5], seededRandom('s2')));
  });

  it('opción múltiple con 3 distractores distintos y una sola correcta', () => {
    const exercise = fallbackChoice(BARK, ['banco', 'Ladrar', 'prestar', 'banco', 'acogedor'], seededRandom('x'));
    expect(exercise).not.toBeNull();
    const prompt = exercise!.prompt as ChoicePrompt;
    expect(prompt.options).toHaveLength(4);
    expect(new Set(prompt.options.map((o) => o.text.toLowerCase())).size).toBe(4);
    expect(expectedAnswer(exercise!)).toBe('ladrar');
    expect(prompt.context).toBe('Dogs Bark at night.'); // el primer ejemplo tiene el término dos veces
    expect(contentIssues(exercise!)).toEqual([]);
  });

  it('opción múltiple: sin 3 distractores no se arma', () => {
    expect(fallbackChoice(BARK, ['banco', 'ladrar', 'banco'], seededRandom('x'))).toBeNull();
  });

  it('huecos: solo con un ejemplo donde el término aparece una vez; acepta la forma encontrada', () => {
    const exercise = fallbackCloze(BARK);
    expect((exercise!.prompt as ClozePrompt).context).toBe('Dogs ____ at night.');
    expect(exercise!.solution).toEqual({ acceptedAnswers: ['bark'], caseSensitive: false });
    expect(contentIssues(exercise!)).toEqual([]);
    expect(fallbackCloze({ ...BARK, examples: ['Barking dogs never bite.'] })).toBeNull(); // no es la palabra completa
  });

  it('recuerdo siempre disponible', () => {
    expect(fallbackRecall(BARK)).toMatchObject({ type: 'recall', solution: { expectedMeaning: 'ladrar' } });
  });
});

describe('contenido generado', () => {
  it('convierte snake_case y valida reglas de negocio', () => {
    const content = fromGenerated({
      type: 'cloze',
      prompt: { instruction: 'Completá.', context: 'Dogs ____ at night.', hint: 'ladrar' },
      solution: { accepted_answers: ['bark'], case_sensitive: false },
      explanation: 'x',
      difficulty: 2,
    });
    expect(content.solution).toEqual({ acceptedAnswers: ['bark'], caseSensitive: false });
    expect(contentIssues(content)).toEqual([]);
    expect(contentIssues({ ...content, prompt: { instruction: 'x', context: 'no gap' } })).toContain('cloze_gap');
    const choice = fromGenerated({
      type: 'multiple_choice',
      prompt: {
        instruction: '?',
        context: null,
        options: [
          { id: 'a', text: 'x' },
          { id: 'a', text: 'y' },
          { id: 'c', text: 'x' },
        ],
      },
      solution: { correct_option_id: 'd' },
      explanation: 'x',
      difficulty: 1,
    });
    expect(contentIssues(choice)).toEqual([
      'option_ids_not_unique',
      'option_texts_not_unique',
      'correct_option_missing',
    ]);
    expect((choice.prompt as ChoicePrompt).context).toBeUndefined();
  });
});

describe('pista de completar (PRD-03)', () => {
  const at = (minutes: number) => new Date(Date.UTC(2026, 10, 20, 12, minutes));

  it.each([
    [
      'primer completar: traducción',
      { hasDefinition: true, lastCorrectClozeAt: null, lastFailureAt: null },
      'translation',
    ],
    [
      'ya acertó uno: definición',
      { hasDefinition: true, lastCorrectClozeAt: at(10), lastFailureAt: null },
      'definition',
    ],
    [
      'falló antes de acertar: definición',
      { hasDefinition: true, lastCorrectClozeAt: at(10), lastFailureAt: at(5) },
      'definition',
    ],
    [
      'falló después de acertar: traducción',
      { hasDefinition: true, lastCorrectClozeAt: at(10), lastFailureAt: at(20) },
      'translation',
    ],
    [
      'sin definición guardada: traducción',
      { hasDefinition: false, lastCorrectClozeAt: at(10), lastFailureAt: null },
      'translation',
    ],
  ] as const)('%s', (_name, history, expected) => {
    expect(hintKindFor(history)).toBe(expected);
  });
});
