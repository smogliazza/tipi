import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const SESSIONS = {
  data: [
    {
      id: 's1',
      clientType: 'web',
      userAgent: 'Firefox',
      createdAt: '2026-10-15T12:00:00.000Z',
      lastUsedAt: '2026-10-15T12:00:00.000Z',
      expiresAt: '2026-11-15T12:00:00.000Z',
      current: true,
    },
    {
      id: 's2',
      clientType: 'mobile',
      userAgent: 'TIPI Android',
      createdAt: '2026-10-14T12:00:00.000Z',
      lastUsedAt: '2026-10-14T12:00:00.000Z',
      expiresAt: '2026-11-14T12:00:00.000Z',
      current: false,
    },
  ],
};

const base = {
  'GET /me': { body: makeMe() },
  'GET /languages': { body: LANGUAGES },
  'GET /auth/sessions': { body: SESSIONS },
  'GET /push/config': { body: { enabled: false, publicKey: null } },
};

describe('Configuración', () => {
  it('sonidos: se apagan en este dispositivo sin llamar al servidor', async () => {
    const mock = mockApi(base);
    renderApp('/app/configuracion');
    const toggle = await screen.findByRole('checkbox', { name: 'Sonidos al guardar y al practicar' });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem('tipi.sounds')).toBe('off');
    expect(mock.callsTo('PUT', '/preferences')).toHaveLength(0);
    localStorage.clear();
  });

  it('guarda preferencias y valida idiomas distintos', async () => {
    const mock = mockApi({ ...base, 'PUT /preferences': ({ body }) => ({ body }) });
    renderApp('/app/configuracion');
    await userEvent.selectOptions(await screen.findByLabelText('Idioma que aprendés'), 'es');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }));
    expect(await screen.findByText('Elegí un idioma distinto de tu idioma nativo.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Idioma que aprendés'), 'pt');
    const size = screen.getByLabelText('Ejercicios por sesión');
    await userEvent.clear(size);
    await userEvent.type(size, '8');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }));
    expect(await screen.findByText('Preferencias guardadas.')).toBeInTheDocument();
    expect(mock.callsTo('PUT', '/preferences')[0]?.body).toMatchObject({
      nativeLanguage: 'es',
      learningLanguage: 'pt',
      sessionSize: 8,
      proficiencyLevel: null,
      notificationsEnabled: false,
    });
  });

  it('sin Web Push en el servidor lo dice, y las sesiones se pueden cerrar', async () => {
    const mock = mockApi({ ...base, 'DELETE /auth/sessions/s2': { status: 204 } });
    renderApp('/app/configuracion');
    expect(await screen.findByText('Este dispositivo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(await screen.findByText('Las notificaciones no están disponibles en este servidor.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar esta sesión' }));
    await waitFor(() => expect(mock.callsTo('DELETE', '/auth/sessions/s2')).toHaveLength(1));
    await expectNoA11yViolations();
  });

  it('descargar tus datos: enlaces directos a la exportación JSON y CSV', async () => {
    mockApi(base);
    renderApp('/app/configuracion');
    expect(await screen.findByRole('heading', { name: 'Descargar tus datos' })).toBeInTheDocument();
    const json = screen.getByRole('link', { name: 'Descargar todo (JSON)' });
    expect(json).toHaveAttribute('href', '/api/v1/me/export?format=json');
    expect(json).toHaveAttribute('download');
    expect(screen.getByRole('link', { name: 'Descargar vocabulario (CSV)' })).toHaveAttribute(
      'href',
      '/api/v1/me/export?format=csv',
    );
  });

  it('eliminar la cuenta exige escribir ELIMINAR', async () => {
    const mock = mockApi({
      ...base,
      'DELETE /me': { status: 204 },
      'GET /auth/providers': { body: { google: true, demo: false, mobileGoogle: false } },
    });
    renderApp('/app/configuracion');
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }));
    const confirm = await screen.findByRole('button', { name: 'Eliminar definitivamente' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Para confirmar, escribí ELIMINAR'), 'eliminar');
    expect(confirm).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Para confirmar, escribí ELIMINAR'));
    await userEvent.type(screen.getByLabelText('Para confirmar, escribí ELIMINAR'), 'ELIMINAR');
    await userEvent.click(confirm);
    expect(await screen.findByRole('heading', { level: 1, name: /Traducí algo hoy/ })).toBeInTheDocument();
    expect(mock.callsTo('DELETE', '/me')[0]?.body).toEqual({ confirmation: 'ELIMINAR' });
  });
});
