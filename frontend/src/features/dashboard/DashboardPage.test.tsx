import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, mockApi, type MockRequest } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeItem, makeMe, page } from '../../test/fixtures';
import { renderApp } from '../../test/render';

function vocabularyHandler(dueTotal: number, recent = [makeItem()]) {
  return ({ url }: MockRequest) =>
    url.searchParams.get('due') === 'overdue' ? { body: page([], dueTotal) } : { body: page(recent) };
}

describe('Panel', () => {
  it('muestra pendientes reales, el traductor y las palabras recientes', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': vocabularyHandler(7),
    });
    renderApp('/app');
    expect(await screen.findByText('Tenés 7 palabras para repasar.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Practicar ahora' })).toHaveAttribute('href', '/app/practica');
    const translator = screen.getByRole('heading', { name: 'Traductor' }).closest('section') as HTMLElement;
    expect(within(translator).getByRole('textbox', { name: /Texto a traducir/ })).toBeInTheDocument();
    expect(within(translator).getByRole('button', { name: 'Traducir' })).toBeInTheDocument();
    expect(screen.queryByText('Próximamente')).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /bark/ })).toHaveAttribute(
      'href',
      `/app/biblioteca/${makeItem().id}`,
    );
    await expectNoA11yViolations();
  });

  it('estado vacío sin palabras', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': vocabularyHandler(0, []),
    });
    renderApp('/app');
    expect(await screen.findByText('No tenés palabras para repasar ahora. ¡Buen trabajo!')).toBeInTheDocument();
    expect(await screen.findByText('Todavía no guardaste palabras')).toBeInTheDocument();
  });

  it('error al consultar pendientes, con reintento', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': apiError(500, 'internal_error', 'Ocurrió un error inesperado.'),
    });
    renderApp('/app');
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Ocurrió un error inesperado.');
    expect(screen.getAllByRole('button', { name: 'Reintentar' }).length).toBeGreaterThan(0);
  });

  it('agregar una palabra: valida, guarda como manual y avisa', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': vocabularyHandler(0, []),
      'POST /vocabulary': ({ body }) => ({ status: 201, body: makeItem({ term: (body as { term: string }).term }) }),
    });
    renderApp('/app');
    const save = await screen.findByRole('button', { name: 'Guardar para practicar' });
    await userEvent.click(save);
    expect(await screen.findByText('Escribí la palabra o expresión.')).toBeInTheDocument();
    expect(screen.getByText('Escribí el significado.')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/vocabulary')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Palabra o expresión (inglés)'), 'cozy');
    await userEvent.type(screen.getByLabelText('Significado (español)'), 'acogedor');
    await userEvent.click(save);
    expect(await screen.findByText('Guardaste «cozy». La vas a repasar en unos minutos.')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/vocabulary')[0]?.body).toEqual({
      term: 'cozy',
      meaning: 'acogedor',
      notes: null,
      learningLanguage: 'en',
      nativeLanguage: 'es',
      lookupDirection: 'to_native',
      origin: 'manual',
    });
    await waitFor(() => expect(screen.getByLabelText('Palabra o expresión (inglés)')).toHaveValue(''));
  });

  it('palabra duplicada: enlaza a la existente', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': vocabularyHandler(0, []),
      'POST /vocabulary': apiError(409, 'vocabulary_already_exists', 'Ya guardaste esta palabra.', [
        { field: 'term', issue: 'already_exists', existingId: 'abc-123' },
      ]),
    });
    renderApp('/app');
    await userEvent.type(await screen.findByLabelText('Palabra o expresión (inglés)'), 'bark');
    await userEvent.type(screen.getByLabelText('Significado (español)'), 'ladrar');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar para practicar' }));
    expect(await screen.findByRole('link', { name: 'Verla en la biblioteca' })).toHaveAttribute(
      'href',
      '/app/biblioteca/abc-123',
    );
  });

  it('cuenta demo: etiqueta y aviso de vencimiento', async () => {
    mockApi({
      'GET /me': { body: makeMe({ isDemo: true, email: null, demoExpiresAt: '2099-01-01T00:00:00.000Z' }) },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': vocabularyHandler(0, [makeItem({ origin: 'demo' })]),
    });
    renderApp('/app');
    expect(await screen.findByText(/Estás usando una cuenta de demostración/)).toBeInTheDocument();
    // Etiqueta en el encabezado y en la palabra de ejemplo.
    await waitFor(() => expect(screen.getAllByText('Modo demo')).toHaveLength(2));
  });
});
