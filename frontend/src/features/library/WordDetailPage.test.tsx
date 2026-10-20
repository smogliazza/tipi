import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeDetail, makeMe, page } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const ID = makeDetail().id;
const base = { 'GET /me': { body: makeMe() }, 'GET /languages': { body: LANGUAGES } };

describe('Detalle de palabra', () => {
  it('muestra término, significado, ejemplos y repaso en la zona del usuario', async () => {
    mockApi({
      ...base,
      ['GET /vocabulary/' + ID]: {
        body: makeDetail({ review: { ...makeDetail().review!, nextReviewAt: '2026-10-16T01:00:00.000Z' } }),
      },
    });
    renderApp(`/app/biblioteca/${ID}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'bark' })).toBeInTheDocument();
    expect(screen.getByText('Dogs bark at night.')).toBeInTheDocument();
    // 2026-10-16T01:00Z en Montevideo es el 15 de octubre a las 22:00.
    expect(screen.getByText(/15 oct 2026, 22:00/)).toBeInTheDocument();
    expect(screen.getByText('Todavía no practicaste esta palabra.')).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('edita significado y nota', async () => {
    const mock = mockApi({
      ...base,
      ['GET /vocabulary/' + ID]: { body: makeDetail() },
      ['PATCH /vocabulary/' + ID]: ({ body }) => ({ body: { ...makeDetail(), ...(body as object) } }),
      'GET /vocabulary': { body: page([]) },
    });
    renderApp(`/app/biblioteca/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar significado o nota' }));
    const meaning = screen.getByLabelText('Significado');
    await userEvent.clear(meaning);
    await userEvent.type(meaning, 'ladrar (perro)');
    await userEvent.type(screen.getByLabelText('Nota'), 'de una serie');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(mock.callsTo('PATCH', `/vocabulary/${ID}`)[0]?.body).toEqual({
      meaning: 'ladrar (perro)',
      notes: 'de una serie',
    });
  });

  it('archivar', async () => {
    const mock = mockApi({
      ...base,
      ['GET /vocabulary/' + ID]: { body: makeDetail() },
      ['PATCH /vocabulary/' + ID]: { body: makeDetail({ archived: true }) },
      'GET /vocabulary': { body: page([]) },
    });
    renderApp(`/app/biblioteca/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Archivar' }));
    expect(await screen.findByRole('button', { name: 'Reactivar repasos' })).toBeInTheDocument();
    expect(mock.callsTo('PATCH', `/vocabulary/${ID}`)[0]?.body).toEqual({ archived: true });
  });

  it('eliminar pide confirmación en un diálogo accesible', async () => {
    const mock = mockApi({
      ...base,
      ['GET /vocabulary/' + ID]: { body: makeDetail() },
      ['DELETE /vocabulary/' + ID]: { status: 204 },
      'GET /vocabulary': { body: page([]) },
    });
    renderApp(`/app/biblioteca/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Eliminar «bark»?' });
    expect(mock.callsTo('DELETE', `/vocabulary/${ID}`)).toHaveLength(0);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar definitivamente' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis palabras' })).toBeInTheDocument();
    expect(mock.callsTo('DELETE', `/vocabulary/${ID}`)).toHaveLength(1);
  });

  it('palabra inexistente o ajena → aviso claro', async () => {
    mockApi({ ...base, ['GET /vocabulary/' + ID]: apiError(404, 'not_found', 'No encontramos esa palabra.') });
    renderApp(`/app/biblioteca/${ID}`);
    expect(await screen.findByText('No encontramos esa palabra')).toBeInTheDocument();
  });
});
