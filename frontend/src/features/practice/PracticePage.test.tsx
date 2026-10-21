import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptResult, PracticeSession, Progress, SessionItem } from '../../lib/api/types';
import { apiError, LAYOUT_DEFAULTS, mockApi, type MockRequest } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { fakeBrowser, restoreBrowser } from '../../test/fakePush';
import { renderApp } from '../../test/render';

const CHOICE: SessionItem = {
  id: 'item-1',
  position: 0,
  type: 'multiple_choice',
  origin: 'demo',
  isExtraPractice: false,
  vocabulary: { id: 'word-1', term: 'bark', learningLanguage: 'en', nativeLanguage: 'es' },
  prompt: {
    instruction: '¿Qué significa «bark» en esta frase?',
    context: 'The dog started to bark.',
    options: [
      { id: 'a', text: 'ladrar' },
      { id: 'b', text: 'corteza' },
      { id: 'c', text: 'morder' },
    ],
  },
  reveal: null,
  answered: false,
  reported: false,
  result: null,
};

const CLOZE: SessionItem = {
  ...CHOICE,
  id: 'item-2',
  position: 1,
  type: 'cloze',
  origin: 'fallback',
  vocabulary: { id: 'word-2', term: 'cozy', learningLanguage: 'en', nativeLanguage: 'es' },
  prompt: { instruction: 'Completá con la palabra que falta.', context: 'The cabin was ____.', hint: 'acogedor' },
};

const RECALL: SessionItem = {
  ...CHOICE,
  id: 'item-3',
  type: 'recall',
  origin: 'fallback',
  prompt: { instruction: '¿Te acordás qué significa?', term: 'bark' },
  reveal: 'ladrar',
};

function session(items: SessionItem[], overrides: Partial<PracticeSession> = {}): PracticeSession {
  return {
    id: 'session-1',
    status: 'in_progress',
    plannedCount: items.length,
    answeredCount: items.filter((item) => item.answered).length,
    correctCount: 0,
    startedAt: '2026-10-15T12:00:00.000Z',
    completedAt: null,
    items,
    ...overrides,
  };
}

function result(overrides: Partial<AttemptResult> = {}): AttemptResult {
  return {
    attemptId: 'attempt-1',
    isCorrect: true,
    expected: 'ladrar',
    explanation: 'Es lo que hace el perro.',
    feedback: '¡Bien!',
    grade: 'good',
    nextReviewAt: '2026-10-15T20:00:00.000Z',
    canAdjustGrade: true,
    session: { answered: 1, planned: 2, correct: 1, completed: false },
    ...overrides,
  };
}

const SUMMARY_ITEMS = [
  {
    vocabularyId: 'word-1',
    term: 'bark',
    answered: true,
    isCorrect: true,
    grade: 'easy',
    isExtraPractice: false,
    nextReviewAt: '2026-10-18T12:00:00.000Z',
  },
  {
    vocabularyId: 'word-2',
    term: 'cozy',
    answered: true,
    isCorrect: false,
    grade: 'again',
    isExtraPractice: false,
    nextReviewAt: '2026-10-15T12:05:00.000Z',
  },
];

const SUMMARY = {
  id: 'session-1',
  status: 'completed',
  plannedCount: 2,
  answeredCount: 2,
  correctCount: 1,
  items: SUMMARY_ITEMS,
};

describe('Práctica', () => {
  it('recorrido: empezar, opción múltiple, "Fácil", huecos con reintento sin duplicar y resumen', async () => {
    let attempts = 0;
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: null } },
      'POST /practice-sessions': { body: { session: session([CHOICE, CLOZE]) } },
      'POST /reviews/attempts': ({ body }: MockRequest) => {
        attempts += 1;
        const { sessionItemId } = body as { sessionItemId: string };
        if (sessionItemId === 'item-1') return { body: result() };
        // El primer envío del hueco falla; el reintento usa la misma clave.
        if (attempts === 2) return apiError(503, 'language_service_unavailable', 'No disponible por un momento.');
        return {
          body: result({
            attemptId: 'attempt-2',
            isCorrect: false,
            expected: 'cozy',
            feedback: 'Casi. Era «cozy».',
            grade: 'again',
            canAdjustGrade: false,
            session: { answered: 2, planned: 2, correct: 1, completed: true },
          }),
        };
      },
      'PATCH /reviews/attempts/attempt-1': {
        body: result({ grade: 'easy', nextReviewAt: '2026-10-18T12:00:00.000Z' }),
      },
      'GET /practice-sessions/session-1/summary': { body: SUMMARY },
    });
    renderApp('/app/practica');
    await userEvent.click(await screen.findByRole('button', { name: 'Empezar' }));

    expect(await screen.findByText('Ejercicio 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Modo demo')).toBeInTheDocument();
    expect(screen.getByText('The dog started to bark.')).toHaveAttribute('lang', 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(screen.getByText('Elegí una opción.')).toBeInTheDocument();
    await expectNoA11yViolations();

    await userEvent.click(screen.getByRole('radio', { name: 'ladrar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(await screen.findByText('¡Bien!')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Fácil' })).toHaveAttribute('aria-pressed', 'true'));
    expect(mock.callsTo('PATCH', '/reviews/attempts/attempt-1')[0]?.body).toEqual({ grade: 'easy' });
    await expectNoA11yViolations();

    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Ejercicio 2 de 2')).toBeInTheDocument();
    expect(screen.getByText('Ejercicio simple')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Palabra que falta' }), 'cosy');
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(await screen.findByText('No disponible por un momento.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(await screen.findByText('Casi. Era «cozy».')).toBeInTheDocument();
    const clozeCalls = mock.callsTo('POST', '/reviews/attempts').slice(1);
    expect(clozeCalls).toHaveLength(2);
    const keys = clozeCalls.map((call) => (call.body as { idempotencyKey: string }).idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(screen.queryByRole('button', { name: 'Fácil' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ver el resumen' }));
    expect(await screen.findByRole('heading', { name: '¡Terminaste la sesión!' })).toBeInTheDocument();
    expect(screen.getByText('Respondiste 2 de 2', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'cozy' })).toHaveAttribute('href', '/app/biblioteca/word-2');
    await expectNoA11yViolations();
  });

  it('sin conexión no deja empezar y explica por qué', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: null } },
    });
    renderApp('/app/practica');
    expect(await screen.findByText('Para practicar necesitás conexión')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeDisabled();
  });

  it('sin conexión no espera la sesión en curso (su consulta no vuelve)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mockApi({
      'GET /me': { body: makeMe() },
      // Sin red y sin copia guardada: la consulta queda colgada con sus reintentos en pausa.
      'GET /practice-sessions/current': () => new Promise(() => {}),
    });
    renderApp('/app/practica');
    expect(await screen.findByText('Para practicar necesitás conexión')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeDisabled();
  });

  it('sin nada para repasar avisa cuándo vence la próxima', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: null } },
      'POST /practice-sessions': {
        body: { session: null, reason: 'nothing_due', nextDueAt: '2030-01-01T12:00:00.000Z' },
      },
    });
    renderApp('/app/practica');
    await userEvent.click(await screen.findByRole('checkbox', { name: /completar con palabras que vencen pronto/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));
    expect(await screen.findByText('No tenés palabras para repasar ahora')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/practice-sessions')[0]?.body).toEqual({ includeExtra: true });
  });

  it('con palabras en varios idiomas, elige cuál practicar (ADR-0020)', async () => {
    const base = (LAYOUT_DEFAULTS['GET /reviews/summary'] as { body: Record<string, unknown> }).body;
    const byLanguage = [
      { learningLanguage: 'en', totalWords: 4, dueNow: 2 },
      { learningLanguage: 'pt', totalWords: 3, dueNow: 3 },
    ];
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /practice-sessions/current': { body: { session: null } },
      'GET /reviews/summary': ({ url }: MockRequest) => {
        const language = url.searchParams.get('learningLanguage');
        const row = byLanguage.find((entry) => entry.learningLanguage === language);
        return { body: { ...base, byLanguage, dueNow: row ? row.dueNow : 5 } };
      },
      'POST /practice-sessions': {
        body: { session: null, reason: 'nothing_due', nextDueAt: null },
      },
    });
    renderApp('/app/practica');
    const group = await screen.findByRole('group', { name: 'Idioma a practicar' });
    // Por defecto, el idioma que se aprende.
    expect(await within(group).findByRole('button', { name: /inglés/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('heading', { name: 'Tenés 2 palabras para practicar' })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);

    await userEvent.click(within(group).getByRole('button', { name: /portugués/ }));
    expect(await screen.findByRole('heading', { name: 'Tenés 3 palabras para practicar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));
    await waitFor(() => expect(mock.callsTo('POST', '/practice-sessions')).toHaveLength(1));
    expect(mock.callsTo('POST', '/practice-sessions')[0]?.body).toEqual({
      includeExtra: false,
      learningLanguage: 'pt',
    });

    await userEvent.click(within(group).getByRole('button', { name: /Todos/ }));
    expect(await screen.findByRole('heading', { name: 'Tenés 5 palabras para practicar' })).toBeInTheDocument();
  });

  it('retoma la sesión en curso en el primer ítem sin responder y permite terminar antes', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': {
        body: { session: session([{ ...CHOICE, answered: true }, CLOZE]) },
      },
      'POST /practice-sessions/session-1/finish': { body: session([CHOICE, CLOZE], { status: 'abandoned' }) },
      'GET /practice-sessions/session-1/summary': {
        body: {
          ...SUMMARY,
          status: 'abandoned',
          answeredCount: 1,
          items: [SUMMARY_ITEMS[0], { ...SUMMARY_ITEMS[1], answered: false, isCorrect: null, grade: null }],
        },
      },
    });
    renderApp('/app/practica');
    expect(await screen.findByText('Ejercicio 2 de 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Terminar ahora' }));
    expect(await screen.findByRole('heading', { name: 'Terminaste antes' })).toBeInTheDocument();
    expect(screen.getByText('Sin responder', { exact: false })).toBeInTheDocument();
    expect(mock.callsTo('POST', '/practice-sessions/session-1/finish')).toHaveLength(1);
  });

  it('al terminar, invita una sola vez a activar los recordatorios (backlog 1)', async () => {
    const browser = fakeBrowser();
    const finished = {
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': {
        body: {
          session: session([
            { ...CHOICE, answered: true },
            { ...CLOZE, answered: true },
          ]),
        },
      },
      'GET /practice-sessions/session-1/summary': { body: SUMMARY },
      'GET /push/config': { body: { enabled: true, publicKey: 'AQAB' } },
    };
    mockApi(finished);
    const first = renderApp('/app/practica');
    expect(await screen.findByRole('heading', { name: '¿Te recordamos cuándo repasar?' })).toBeInTheDocument();
    await expectNoA11yViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
    expect(screen.queryByRole('heading', { name: '¿Te recordamos cuándo repasar?' })).not.toBeInTheDocument();
    expect(browser.requestPermission).not.toHaveBeenCalled();
    first.unmount();

    // En la próxima práctica ya no se ofrece.
    renderApp('/app/practica');
    expect(await screen.findByRole('heading', { name: '¡Terminaste la sesión!' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '¿Te recordamos cuándo repasar?' })).not.toBeInTheDocument();
    restoreBrowser();
    localStorage.clear();
  });

  it('recuerdo: muestra el significado y la persona se autoevalúa', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: session([RECALL]) } },
      'POST /reviews/attempts': {
        body: result({ grade: 'hard', session: { answered: 1, planned: 1, correct: 1, completed: true } }),
      },
    });
    renderApp('/app/practica');
    expect(await screen.findByText('bark')).toBeInTheDocument();
    expect(screen.queryByText('ladrar')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver el significado' }));
    expect(screen.getByText('ladrar').closest('p')).toHaveFocus();
    await expectNoA11yViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Me costó' }));
    await screen.findByText('¡Bien!');
    expect(mock.callsTo('POST', '/reviews/attempts')[0]?.body).toMatchObject({
      sessionItemId: 'item-3',
      answer: 'hard',
    });
    // En recuerdo la calificación ya la eligió la persona: no se ofrece ajustarla.
    expect(screen.queryByRole('button', { name: 'Fácil' })).not.toBeInTheDocument();
  });

  it('"Este ejercicio está mal": pide un motivo, envía el reporte y agradece', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: session([CHOICE, CLOZE]) } },
      'POST /reviews/attempts': { body: result() },
      'POST /exercise-reports': {
        body: { id: 'report-1', reason: 'wrong_answer', createdAt: '2026-10-15T12:01:00.000Z', alreadyReported: false },
      },
    });
    renderApp('/app/practica');
    await userEvent.click(await screen.findByRole('radio', { name: 'ladrar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Este ejercicio está mal' }));
    expect(screen.getByRole('radio', { name: 'La respuesta correcta está mal' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(screen.getByText('Elegí un motivo.')).toBeInTheDocument();
    await expectNoA11yViolations();
    await userEvent.click(screen.getByRole('radio', { name: 'Es confuso o tiene más de una respuesta posible' }));
    await userEvent.type(screen.getByLabelText('Detalle (opcional)', { exact: false }), '  b y c sirven ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(await screen.findByText(/no te vamos a volver a mostrar este ejercicio/)).toHaveFocus();
    expect(mock.callsTo('POST', '/exercise-reports')[0]?.body).toEqual({
      sessionItemId: 'item-1',
      reason: 'unclear',
      comment: 'b y c sirven',
    });
    // El siguiente ejercicio empieza sin el reporte abierto.
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Ejercicio 2 de 2')).toBeInTheDocument();
    expect(screen.queryByText(/no te vamos a volver a mostrar/)).not.toBeInTheDocument();
  });

  it('un ejercicio ya reportado muestra el agradecimiento en vez del botón', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /practice-sessions/current': { body: { session: session([{ ...CHOICE, reported: true }]) } },
      'POST /reviews/attempts': {
        body: result({ session: { answered: 1, planned: 1, correct: 1, completed: true } }),
      },
    });
    renderApp('/app/practica');
    await userEvent.click(await screen.findByRole('radio', { name: 'ladrar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(await screen.findByText(/no te vamos a volver a mostrar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Este ejercicio está mal' })).not.toBeInTheDocument();
  });
});

const PROGRESS: Progress = {
  byStatus: { new: 2, learning: 3, reviewing: 1, mastered: 1 },
  archived: 1,
  totalWords: 7,
  activity: Array.from({ length: 56 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 7, 21 + i)).toISOString().slice(0, 10),
    attempts: i === 55 ? 4 : 0,
    correct: i === 55 ? 3 : 0,
  })),
  activeDays: 1,
  streak: { current: 1, longest: 4 },
  milestones: [
    { key: 'first_word', title: 'Guardaste tu primera palabra', achieved: true },
    { key: 'mastered_10', title: '10 palabras dominadas', achieved: false },
  ],
};

describe('Progreso', () => {
  it('muestra palabras por estado, racha, actividad accesible e hitos', async () => {
    mockApi({ 'GET /me': { body: makeMe() }, 'GET /progress': { body: PROGRESS } });
    renderApp('/app/progreso');
    expect(await screen.findByText('1 día seguido practicando.')).toBeInTheDocument();
    expect(screen.getByText('Practicaste 1 día en las últimas 8 semanas.')).toBeInTheDocument();
    expect(screen.getByText(/4 repasos, 3 bien/)).toBeInTheDocument();
    expect(screen.getByText('Guardaste tu primera palabra')).toBeInTheDocument();
    expect(screen.getByText('(pendiente)', { exact: false })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('sin rachas activadas no se muestran', async () => {
    mockApi({ 'GET /me': { body: makeMe() }, 'GET /progress': { body: { ...PROGRESS, streak: null } } });
    renderApp('/app/progreso');
    await screen.findByText('Tus palabras');
    expect(screen.queryByRole('heading', { name: 'Racha' })).not.toBeInTheDocument();
  });
});
