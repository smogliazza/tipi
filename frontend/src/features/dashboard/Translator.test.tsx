import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Translation } from '../../lib/api/types';
import { apiError, LAYOUT_DEFAULTS, mockApi, type MockRequest } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeDetail, makeItem, makeMe, page } from '../../test/fixtures';
import { renderApp } from '../../test/render';

function translation(overrides: Partial<Translation> = {}): Translation {
  return {
    sourceText: 'bark',
    sourceLanguage: 'en',
    targetLanguage: 'es',
    primaryTranslation: 'ladrar',
    partOfSpeech: 'verb',
    register: 'neutral',
    senses: [
      { meaning: 'corteza (de un árbol)', partOfSpeech: 'noun', definition: 'the hard outer covering of a tree' },
    ],
    examples: [{ sentence: 'Dogs bark at night.', translation: 'Los perros ladran de noche.' }],
    mode: 'demo',
    cached: false,
    saveHint: {
      lookupDirection: 'to_native',
      term: 'bark',
      meaning: 'ladrar',
      learningLanguage: 'en',
      nativeLanguage: 'es',
      alreadySavedId: null,
    },
    ...overrides,
  };
}

const BASE = {
  'GET /me': { body: makeMe() },
  'GET /languages': { body: LANGUAGES },
  'GET /vocabulary': { body: page([]) },
};

/** El traductor es todo el inicio (ADR-0019). */
async function translatorSection() {
  await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' });
  return screen.getByRole('main');
}

describe('Traductor', () => {
  it('traduce, muestra sentidos, ejemplos y Modo demo, y guarda con el origen de la traducción', async () => {
    const mock = mockApi({
      ...BASE,
      'POST /translations': { body: translation() },
      'POST /vocabulary': { status: 201, body: makeItem({ origin: 'demo' }) },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), ' bark ');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));

    expect(await within(section).findByRole('radio', { name: /^ladrar/ })).toBeChecked();
    expect(within(section).getByText('verbo')).toBeInTheDocument();
    expect(within(section).getByText('Modo demo')).toBeInTheDocument();
    expect(within(section).getByText('corteza (de un árbol)')).toBeInTheDocument();
    expect(within(section).getByText('Dogs bark at night.')).toHaveAttribute('lang', 'en');
    expect(mock.callsTo('POST', '/translations')[0]?.body).toEqual({
      text: 'bark',
      sourceLanguage: 'en',
      targetLanguage: 'es',
    });
    await expectNoA11yViolations();

    await userEvent.click(within(section).getByRole('button', { name: 'Guardar para practicar' }));
    expect(await within(section).findByText('¡Guardada!')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Ir a practicar' })).toHaveAttribute('href', '/app/practica');
    expect(mock.callsTo('POST', '/vocabulary')[0]?.body).toMatchObject({
      term: 'bark',
      meaning: 'ladrar',
      lookupDirection: 'to_native',
      origin: 'demo',
      senses: [{ meaning: 'corteza (de un árbol)', partOfSpeech: 'noun' }],
    });
    // La definición la toma el backend de la caché: no se manda en los sentidos (la API la rechazaría).
    const sent = mock.callsTo('POST', '/vocabulary')[0]?.body as { senses: object[] };
    expect(sent.senses[0]).not.toHaveProperty('definition');
  });

  it('invertir traduce del idioma nativo al que se aprende y no guarda sentidos', async () => {
    const reverse = translation({
      sourceText: 'ladrar',
      sourceLanguage: 'es',
      targetLanguage: 'en',
      primaryTranslation: 'bark',
      senses: [{ meaning: 'howl' }],
      mode: 'live',
      saveHint: { ...translation().saveHint!, lookupDirection: 'to_learning' },
    });
    const mock = mockApi({
      ...BASE,
      'POST /translations': { body: reverse },
      'POST /vocabulary': { status: 201, body: makeItem() },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.click(within(section).getByRole('button', { name: /^Invertir/ }));
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'ladrar');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByText('bark')).toBeInTheDocument();
    expect(within(section).queryByText('Modo demo')).not.toBeInTheDocument();
    expect(mock.callsTo('POST', '/translations')[0]?.body).toMatchObject({
      sourceLanguage: 'es',
      targetLanguage: 'en',
    });
    await userEvent.click(within(section).getByRole('button', { name: 'Guardar para practicar' }));
    await waitFor(() => expect(mock.callsTo('POST', '/vocabulary')).toHaveLength(1));
    expect(mock.callsTo('POST', '/vocabulary')[0]?.body).toMatchObject({
      lookupDirection: 'to_learning',
      origin: 'provider',
      senses: [],
    });
  });

  it('si ya está guardada, enlaza a la biblioteca en vez de ofrecer guardar', async () => {
    mockApi({
      ...BASE,
      'GET /vocabulary/abc': { body: makeDetail({ id: 'abc', meaning: 'ladrar' }) },
      'POST /translations': {
        body: translation({ saveHint: { ...translation().saveHint!, alreadySavedId: 'abc' } }),
      },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'bark');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByRole('link', { name: 'Verla' })).toHaveAttribute('href', '/app/biblioteca/abc');
    expect(within(section).queryByRole('button', { name: 'Guardar para practicar' })).not.toBeInTheDocument();
  });

  it('demo: palabra fuera del diccionario ofrece sugerencias que traducen de verdad', async () => {
    let call = 0;
    const mock = mockApi({
      ...BASE,
      'POST /translations': () =>
        call++ === 0
          ? apiError(422, 'demo_term_not_available', 'No está en la demo.', [
              { field: 'text', issue: 'demo_term_not_available', suggestions: ['bark', 'bank'] },
            ])
          : { body: translation() },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'serendipity');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByText('Esa palabra no está en el diccionario de la demo')).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'bark' }));
    expect(await within(section).findByRole('radio', { name: /^ladrar/ })).toBeChecked();
    expect(mock.callsTo('POST', '/translations')[1]?.body).toMatchObject({ text: 'bark' });
  });

  it('valida el texto y muestra errores del servicio', async () => {
    const mock = mockApi({
      ...BASE,
      'POST /translations': apiError(
        503,
        'language_service_unavailable',
        'El servicio de traducción no está disponible ahora.',
      ),
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(within(section).getByText('Escribí una palabra o expresión.')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/translations')).toHaveLength(0);
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'bark');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByRole('alert')).toHaveTextContent('no está disponible');
  });

  it('cambia el idioma que se aprende desde el inicio, sin perder palabras (ADR-0020)', async () => {
    const summary = (LAYOUT_DEFAULTS['GET /reviews/summary'] as { body: Record<string, unknown> }).body;
    const me = makeMe();
    const mock = mockApi({
      ...BASE,
      'GET /reviews/summary': {
        body: { ...summary, byLanguage: [{ learningLanguage: 'en', totalWords: 3, dueNow: 1 }] },
      },
      'PUT /preferences': ({ body }: MockRequest) => ({ body }),
    });
    renderApp('/app');
    const section = await translatorSection();
    const pill = await within(section).findByRole('button', { name: 'Idioma que aprendés: inglés. Cambiar' });
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(pill);

    const picker = within(section).getByRole('group', { name: 'Idioma que aprendés' });
    // El nativo no se ofrece; cada idioma muestra sus palabras guardadas.
    expect(within(picker).queryByRole('button', { name: /español/ })).not.toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: /inglés.*3 palabras/ })).toHaveAttribute('aria-pressed', 'true');
    await expectNoA11yViolations(document.body);

    await userEvent.click(within(picker).getByRole('button', { name: /portugués.*Sin palabras/ }));
    expect(await screen.findByText('Ahora aprendés portugués.')).toBeInTheDocument();
    expect(mock.callsTo('PUT', '/preferences')[0]?.body).toEqual({ ...me.preferences, learningLanguage: 'pt' });
    expect(within(section).queryByRole('group', { name: 'Idioma que aprendés' })).not.toBeInTheDocument();
    expect(within(section).getByRole('textbox', { name: 'Texto a traducir (portugués)' })).toBeInTheDocument();
  });

  it('en la demo, otro idioma lo dice claro en vez de fingir', async () => {
    mockApi({
      ...BASE,
      'GET /me': { body: makeMe({ preferences: { ...makeMe().preferences, learningLanguage: 'pt' } }) },
      'POST /translations': apiError(422, 'demo_term_not_available', 'No está en la demo.', [
        { field: 'text', issue: 'demo_term_not_available', suggestions: [] },
      ]),
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'cachorro');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByText('La demo solo traduce entre inglés y español')).toBeInTheDocument();
  });

  it('elegir otro significado: se guarda y se practica con ese, sin los ejemplos de la principal', async () => {
    const mock = mockApi({
      ...BASE,
      'POST /translations': { body: translation() },
      'POST /vocabulary': { status: 201, body: makeItem({ meaning: 'corteza (de un árbol)' }) },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'bark');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    const group = await within(section).findByRole('group', { name: '¿Con qué significado la querés practicar?' });
    await userEvent.click(within(group).getByRole('radio', { name: /corteza/ }));
    await expectNoA11yViolations();
    await userEvent.click(within(section).getByRole('button', { name: 'Guardar como «corteza (de un árbol)»' }));
    expect(await within(section).findByText('¡Guardada!')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/vocabulary')[0]?.body).toMatchObject({
      meaning: 'corteza (de un árbol)',
      partOfSpeech: 'noun',
      senses: [{ meaning: 'ladrar', partOfSpeech: 'verb' }],
      examples: [],
    });
  });

  it('ya guardada con otro significado: ofrece cambiarlo y conserva la palabra', async () => {
    const mock = mockApi({
      ...BASE,
      'POST /translations': {
        body: translation({ saveHint: { ...translation().saveHint!, alreadySavedId: 'abc' } }),
      },
      'GET /vocabulary/abc': { body: makeDetail({ id: 'abc', meaning: 'ladrar' }) },
      'PATCH /vocabulary/abc': {
        body: makeDetail({ id: 'abc', meaning: 'corteza (de un árbol)' }),
      },
    });
    renderApp('/app');
    const section = await translatorSection();
    await userEvent.type(within(section).getByRole('textbox', { name: /Texto a traducir/ }), 'bark');
    await userEvent.click(within(section).getByRole('button', { name: 'Traducir' }));
    expect(await within(section).findByText(/La practicás como/)).toHaveTextContent('«ladrar»');
    expect(within(section).queryByRole('button', { name: /^Cambiar a/ })).not.toBeInTheDocument();

    await userEvent.click(within(section).getByRole('radio', { name: /corteza/ }));
    await userEvent.click(within(section).getByRole('button', { name: 'Cambiar a «corteza (de un árbol)»' }));
    await waitFor(() => expect(mock.callsTo('PATCH', '/vocabulary/abc')).toHaveLength(1));
    expect(mock.callsTo('PATCH', '/vocabulary/abc')[0]?.body).toMatchObject({
      meaning: 'corteza (de un árbol)',
      examples: [],
    });
    expect(await within(section).findByText(/La practicás como/)).toHaveTextContent('«corteza (de un árbol)»');
  });
});
