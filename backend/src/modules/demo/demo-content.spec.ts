import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDemoData, toExerciseV1 } from './demo-content';

const SOURCE = join(__dirname, '../../../../services/language-ai/app/providers/demo_data/dictionary.en-es.json');
const COPY = join(__dirname, '../../../prisma/seed-data/demo-dictionary.json');

describe('datos demo', () => {
  it('la copia del diccionario coincide con la fuente única del servicio lingüístico', () => {
    // Si falla: `make contracts` (copia services/language-ai/.../dictionary.en-es.json).
    expect(readFileSync(COPY, 'utf8')).toBe(readFileSync(SOURCE, 'utf8'));
  });

  it('diccionario y plantilla son válidos y coherentes', () => {
    const { dictionary, template } = loadDemoData();
    expect(dictionary.entries.length).toBeGreaterThanOrEqual(20);
    const steps = template.items.map((item) => item.step);
    expect(steps.filter((step) => step === 0)).toHaveLength(4);
    expect(steps.filter((step) => step === 2)).toHaveLength(3);
    expect(steps.filter((step) => step === 4)).toHaveLength(2);
    expect(steps.filter((step) => step === 6)).toHaveLength(1);
  });

  it('convierte ejercicios al formato exercise-v1 (camelCase)', () => {
    expect(
      toExerciseV1({
        type: 'cloze',
        prompt: { instruction: 'Completá.', context: 'Dogs ____ .', hint: 'ladrar' },
        solution: { accepted_answers: ['bark'], case_sensitive: false },
        explanation: 'x',
        difficulty: 1,
      }),
    ).toEqual({
      prompt: { instruction: 'Completá.', context: 'Dogs ____ .', hint: 'ladrar' },
      solution: { acceptedAnswers: ['bark'], caseSensitive: false },
    });
  });
});
