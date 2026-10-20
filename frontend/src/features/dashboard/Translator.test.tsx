import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Translation } from '../../lib/api/types';
import { apiError, mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeItem, makeMe, page } from '../../test/fixtures';
import { renderApp } from '../../test/render';

function translation(overrides: Partial<Translation> = {}): Translation {
  return {
    sourceText: 'bark',
    sourceLanguage: 'en',
    targetLanguage: 'es',
    primaryTranslation: 'ladrar',
    partOfSpeech: 'verb',
    register: 'neutral',
    senses: [{ meaning: 'corteza (de un árbol)', partOfSpeech: 'noun' }],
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

    expect(await within(section).findByText('ladrar')).toBeInTheDocument();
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
    expect(await within(section).findByText('ladrar')).toBeInTheDocument();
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
});
