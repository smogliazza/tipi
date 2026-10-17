import type { ReviewGrade, ReviewStatus } from '../../../generated/prisma/enums';
import { parseLadder } from '../../../config/env.schema';
import { nextStep, schedule, statusForStep } from './ladder';

const LADDER = parseLadder('5m,8h,24h,3d,7d,30d,180d');
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('ladder-v1: escalón siguiente (escalera por defecto, 7 escalones)', () => {
  // [escalón, again, hard, good, easy]
  const table: Array<[number, number, number, number, number]> = [
    [0, 0, 0, 1, 2],
    [1, 0, 1, 2, 3],
    [2, 0, 2, 3, 4],
    [3, 1, 3, 4, 5],
    [4, 2, 4, 5, 6],
    [5, 3, 5, 6, 6],
    [6, 4, 6, 6, 6],
  ];
  it.each(table)('escalón %i → again %i, hard %i, good %i, easy %i', (step, again, hard, good, easy) => {
    const grades: ReviewGrade[] = ['again', 'hard', 'good', 'easy'];
    expect(grades.map((grade) => nextStep(step, grade, 7))).toEqual([again, hard, good, easy]);
  });

  it('un escalón fuera de la escalera (escalera acortada) se trata como el último', () => {
    expect(nextStep(12, 'good', 7)).toBe(6);
    expect(nextStep(12, 'again', 7)).toBe(4);
  });
});

describe('ladder-v1: estado por escalón', () => {
  it.each([
    [0, 'learning'],
    [1, 'learning'],
    [2, 'learning'],
    [3, 'reviewing'],
    [4, 'reviewing'],
    [5, 'reviewing'],
    [6, 'mastered'],
  ])('escalón %i → %s', (step, status) => {
    expect(statusForStep(step, 7)).toBe(status);
  });

  it('con otra escalera: primeros ⌈n/3⌉ learning, último mastered', () => {
    expect([0, 1, 2, 3].map((step) => statusForStep(step, 4))).toEqual([
      'learning',
      'learning',
      'reviewing',
      'mastered',
    ]);
    expect([0, 1].map((step) => statusForStep(step, 2))).toEqual(['learning', 'mastered']);
  });
});

describe('ladder-v1: ejemplos del documento de dominio', () => {
  it('reproduce la tabla de ejemplos (lunes 10:00 UTC)', () => {
    const at = (iso: string) => new Date(iso);
    let state = { step: 0, status: 'new' as ReviewStatus };
    const run = (grade: ReviewGrade, answeredAt: string) => {
      const out = schedule({ ...state, grade, answeredAt: at(answeredAt), ladder: LADDER });
      state = { step: out.step, status: out.status };
      return out;
    };
    expect(run('good', '2026-10-12T10:07:00Z')).toMatchObject({ step: 1, nextReviewAt: at('2026-10-12T18:07:00Z') });
    expect(run('easy', '2026-10-12T21:30:00Z')).toMatchObject({ step: 3, nextReviewAt: at('2026-10-15T21:30:00Z') });
    expect(run('again', '2026-10-18T09:00:00Z')).toMatchObject({
      step: 1,
      nextReviewAt: at('2026-10-18T17:00:00Z'),
      isLapse: true,
    });
    expect(run('hard', '2026-10-18T18:00:00Z')).toMatchObject({ step: 1, nextReviewAt: at('2026-10-19T02:00:00Z') });
    expect(run('good', '2026-10-19T08:00:00Z')).toMatchObject({
      step: 2,
      status: 'learning',
      nextReviewAt: at('2026-10-20T08:00:00Z'),
    });
  });

  it('usa el momento de la respuesta, no el vencimiento (sin castigo ni bonificación por atraso)', () => {
    const answeredAt = new Date('2026-10-30T00:00:00Z');
    const out = schedule({ step: 3, status: 'reviewing', grade: 'good', answeredAt, ladder: LADDER });
    expect(out.nextReviewAt.getTime() - answeredAt.getTime()).toBe(7 * DAY);
  });
});

describe('ladder-v1: lapsos', () => {
  it.each<[ReviewStatus, boolean]>([
    ['new', false],
    ['learning', false],
    ['reviewing', true],
    ['mastered', true],
  ])('again desde %s → lapso %s', (status, isLapse) => {
    expect(schedule({ step: 3, status, grade: 'again', answeredAt: new Date(0), ladder: LADDER }).isLapse).toBe(
      isLapse,
    );
  });

  it('solo again cuenta como lapso', () => {
    for (const grade of ['hard', 'good', 'easy'] as const) {
      expect(schedule({ step: 5, status: 'reviewing', grade, answeredAt: new Date(0), ladder: LADDER }).isLapse).toBe(
        false,
      );
    }
  });
});

it('rechaza escaleras inválidas', () => {
  expect(() => schedule({ step: 0, status: 'new', grade: 'good', answeredAt: new Date(0), ladder: [MIN] })).toThrow();
});
