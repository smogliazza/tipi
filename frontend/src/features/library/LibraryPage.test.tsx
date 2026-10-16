import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeItem, makeMe, page } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const base = { 'GET /me': { body: makeMe() }, 'GET /languages': { body: LANGUAGES } };

describe('Biblioteca', () => {
  it('lista las palabras con su estado', async () => {
    mockApi({
      ...base,
      'GET /vocabulary': {
        body: page([
          makeItem(),
          makeItem({
            id: 'id-2',
            term: 'cozy',
            meaning: 'acogedor',
            review: { ...makeItem().review!, status: 'mastered' },
          }),
        ]),
      },
    });
    renderApp('/app/biblioteca');
    expect(await screen.findByText('2 palabras')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Palabras' });
    expect(within(list).getByText('acogedor')).toBeInTheDocument();
    expect(within(list).getByText('Dominada')).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('filtros y búsqueda viajan a la API', async () => {
    const mock = mockApi({ ...base, 'GET /vocabulary': { body: page([makeItem()]) } });
    renderApp('/app/biblioteca');
    await screen.findByText('1 palabra');
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'learning');
    await userEvent.selectOptions(screen.getByLabelText('Próxima práctica'), 'today');
    await userEvent.type(screen.getByLabelText('Buscar'), 'bar');
    await waitFor(() => {
      const last = mock.callsTo('GET', '/vocabulary').at(-1);
      expect(Object.fromEntries(last?.url.searchParams ?? [])).toEqual({
        page: '1',
        pageSize: '20',
        q: 'bar',
        status: 'learning',
        due: 'today',
      });
    });
  });

  it('respeta los filtros de la URL (enlace desde el panel)', async () => {
    const mock = mockApi({ ...base, 'GET /vocabulary': { body: page([makeItem()]) } });
    renderApp('/app/biblioteca?due=overdue');
    await screen.findByText('1 palabra');
    expect(screen.getByLabelText('Próxima práctica')).toHaveValue('overdue');
    expect(mock.callsTo('GET', '/vocabulary')[0]?.url.searchParams.get('due')).toBe('overdue');
  });

  it('vacía sin filtros invita a agregar; con filtros permite quitarlos', async () => {
    mockApi({ ...base, 'GET /vocabulary': { body: page([]) } });
    renderApp('/app/biblioteca');
    expect(await screen.findByText('Tu biblioteca está vacía')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'archived');
    expect(await screen.findByText('No hay palabras con estos filtros')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('Tu biblioteca está vacía')).toBeInTheDocument();
  });

  it('paginación', async () => {
    const mock = mockApi({
      ...base,
      'GET /vocabulary': ({ url }) => ({ body: page([makeItem()], 45, Number(url.searchParams.get('page'))) }),
    });
    renderApp('/app/biblioteca');
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Página 2 de 3')).toBeInTheDocument();
    expect(mock.callsTo('GET', '/vocabulary').at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('error con reintento', async () => {
    mockApi({ ...base, 'GET /vocabulary': apiError(503, 'unavailable', 'El servicio no está disponible.') });
    renderApp('/app/biblioteca');
    expect(await screen.findByRole('alert')).toHaveTextContent('El servicio no está disponible.');
  });
});
