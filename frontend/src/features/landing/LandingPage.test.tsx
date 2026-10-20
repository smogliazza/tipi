import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { apiError, mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const anonymous = { 'GET /me': apiError(401, 'unauthenticated') };

describe('Landing', () => {
  it('muestra Google y demo cuando ambos están configurados', async () => {
    mockApi({ ...anonymous, 'GET /auth/providers': { body: { google: true, demo: true, mobileGoogle: false } } });
    renderApp('/');
    const google = await screen.findByRole('link', { name: 'Continuar con Google' });
    expect(google).toHaveAttribute('href', '/api/v1/auth/google/start?returnTo=/app');
    expect(screen.getByRole('button', { name: 'Probar la demo' })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('sin Google configurado no hay botón falso: se explica', async () => {
    mockApi({ ...anonymous, 'GET /auth/providers': { body: { google: false, demo: true, mobileGoogle: false } } });
    renderApp('/');
    expect(await screen.findByText(/no está configurado en este servidor/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continuar con Google' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Probar la demo' })).toBeInTheDocument();
  });

  it('sin ningún método disponible no muestra botones de ingreso', async () => {
    mockApi({ ...anonymous, 'GET /auth/providers': { body: { google: false, demo: false, mobileGoogle: false } } });
    renderApp('/');
    expect(await screen.findByText(/Pedile a quien administra el servidor/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Probar la demo' })).not.toBeInTheDocument();
  });

  it.each([
    ['cancelled', 'Cancelaste el inicio de sesión.'],
    ['state_mismatch', 'No pudimos verificar el inicio de sesión. Probá de nuevo.'],
    ['account_disabled', 'Esta cuenta está deshabilitada.'],
  ])('authError=%s muestra un mensaje útil', async (code, message) => {
    mockApi({ ...anonymous, 'GET /auth/providers': { body: { google: true, demo: false, mobileGoogle: false } } });
    renderApp(`/?authError=${code}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('“Probar la demo” crea la cuenta y lleva al panel con la etiqueta Modo demo', async () => {
    const demo = makeMe({
      displayName: 'Visitante demo',
      email: null,
      isDemo: true,
      demoExpiresAt: '2099-01-01T00:00:00.000Z',
    });
    const mock = mockApi({
      ...anonymous,
      'GET /auth/providers': { body: { google: false, demo: true, mobileGoogle: false } },
      'POST /auth/demo': { status: 201, body: { ...demo, timezone: 'Pacific/Kiritimati' } },
      'PATCH /me': ({ body }) => ({ body: { ...demo, ...(body as object) } }),
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': { body: { data: [], meta: { page: 1, pageSize: 1, total: 0 } } },
    });
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Probar la demo' }));
    expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
    expect(screen.getAllByText('Modo demo').length).toBeGreaterThan(0);
    expect(mock.callsTo('POST', '/auth/demo')[0]?.body).toEqual({});
    expect(mock.callsTo('PATCH', '/me')[0]?.body).toEqual({
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('con sesión iniciada ofrece ir al panel', async () => {
    mockApi({ 'GET /me': { body: makeMe() } });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Abrir TIPI' })).toHaveAttribute('href', '/app');
  });
});

describe('rutas privadas', () => {
  it('sin sesión redirigen a la landing', async () => {
    mockApi({ ...anonymous, 'GET /auth/providers': { body: { google: true, demo: false, mobileGoogle: false } } });
    renderApp('/app/biblioteca');
    expect(await screen.findByRole('link', { name: 'Continuar con Google' })).toBeInTheDocument();
  });

  it('sin onboarding llevan a la bienvenida', async () => {
    mockApi({ 'GET /me': { body: makeMe({ onboardingCompleted: false }) }, 'GET /languages': { body: LANGUAGES } });
    renderApp('/app');
    expect(await screen.findByText('Paso 1 de 2 · Tus idiomas')).toBeInTheDocument();
  });

  it('un error del servidor al cargar la cuenta se muestra con reintento', async () => {
    mockApi({ 'GET /me': apiError(500, 'internal_error', 'Ocurrió un error inesperado.') });
    renderApp('/app');
    expect(await screen.findByRole('alert')).toHaveTextContent('Ocurrió un error inesperado.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('cerrar sesión llama al backend, borra la copia offline y vuelve a la landing', async () => {
    const removeCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: removeCache });
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /vocabulary': { body: { data: [], meta: { page: 1, pageSize: 5, total: 0 } } },
      'POST /auth/logout': { status: 204 },
      'GET /auth/providers': { body: { google: true, demo: false, mobileGoogle: false } },
    });
    // "Cerrar sesión" está en "Más" (ADR-0019).
    renderApp('/app/mas');
    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    await waitFor(() => expect(mock.callsTo('POST', '/auth/logout')).toHaveLength(1));
    expect(await screen.findByRole('heading', { level: 1, name: /Traducí algo hoy/ })).toBeInTheDocument();
    expect(removeCache).toHaveBeenCalledWith('tipi-data');
    vi.unstubAllGlobals();
  });
});
