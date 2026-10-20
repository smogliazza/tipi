import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../../lib/api/types';
import { mockApi, type MockRequest } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
// "AQAB" en base64url → bytes [1, 0, 1].
const CONFIG = { enabled: true, publicKey: 'AQAB' };

/** Navegador con Web Push simulado. */
function fakeBrowser(
  permission: NotificationPermission = 'granted',
  subscribed = false,
  options: { serverKey?: number[]; subscribeError?: Error } = {},
) {
  let current: {
    endpoint: string;
    options: { applicationServerKey: ArrayBuffer | null };
    toJSON: () => unknown;
    unsubscribe: () => Promise<boolean>;
  } | null = null;
  const unsubscribe = vi.fn(() => {
    current = null;
    return Promise.resolve(true);
  });
  const make = (key: number[] | null = null) => ({
    endpoint: ENDPOINT,
    options: { applicationServerKey: key ? new Uint8Array(key).buffer : null },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'BPub', auth: 'auth1' } }),
    unsubscribe,
  });
  if (subscribed) current = make(options.serverKey ?? null);
  const subscribe = vi.fn(() => {
    if (options.subscribeError) return Promise.reject(options.subscribeError);
    current = make([1, 0, 1]);
    return Promise.resolve(current);
  });
  const registration = {
    pushManager: { getSubscription: () => Promise.resolve(current), subscribe },
  };
  const requestPermission = vi.fn(() => Promise.resolve(permission));
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'default', requestPermission });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () => Promise.resolve(registration),
      register: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
    },
  });
  return { subscribe, unsubscribe, requestPermission };
}

function api(me: Me = makeMe()) {
  return mockApi({
    'GET /me': { body: me },
    'GET /languages': { body: LANGUAGES },
    'GET /auth/sessions': { body: { data: [] } },
    'GET /push/config': { body: CONFIG },
    'POST /push-subscriptions': { body: { id: 'p1', createdAt: '2026-10-20T12:00:00.000Z' } },
    'DELETE /push-subscriptions': { status: 204 },
    'POST /push-subscriptions/test': { body: { sent: 1, failed: 0, removed: 0, problem: null } },
    'PUT /preferences': ({ body }: MockRequest) => ({ body }),
  });
}

describe('Notificaciones', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('navegador sin soporte: explica cómo usarlas en iPhone, sin controles', async () => {
    api();
    renderApp('/app/configuracion');
    expect(await screen.findByText(/Este navegador no admite notificaciones/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activar notificaciones' })).not.toBeInTheDocument();
  });

  it('activar: explica primero, pide permiso al tocar, suscribe y guarda el horario', async () => {
    const browser = fakeBrowser();
    const mock = api();
    renderApp('/app/configuracion');
    expect(await screen.findByText(/Un aviso por día, a la hora que elijas/)).toBeInTheDocument();
    expect(browser.requestPermission).not.toHaveBeenCalled();
    await expectNoA11yViolations();

    // Horario silencioso a medias → error y nada se pide.
    await userEvent.type(screen.getByLabelText('Silencio desde (opcional)'), '22:00');
    await userEvent.click(screen.getByRole('button', { name: 'Activar notificaciones' }));
    expect(screen.getByText(/Completá el inicio y el fin del horario silencioso/)).toBeInTheDocument();
    expect(browser.requestPermission).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Silencio hasta (opcional)'), '08:00');
    await userEvent.click(screen.getByRole('button', { name: 'Activar notificaciones' }));
    expect(await screen.findByText('Activadas en este navegador')).toBeInTheDocument();
    expect(browser.requestPermission).toHaveBeenCalledTimes(1);
    expect(browser.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 0, 1]),
    });
    expect(mock.callsTo('POST', '/push-subscriptions')[0]?.body).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: 'BPub', auth: 'auth1' },
    });
    expect(mock.callsTo('PUT', '/preferences')[0]?.body).toMatchObject({
      notificationsEnabled: true,
      reminderLocalTime: '19:00',
      quietHoursStart: '22:00',
      quietHoursEnd: '08:00',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Enviar una de prueba' }));
    await waitFor(() => expect(mock.callsTo('POST', '/push-subscriptions/test')).toHaveLength(1));
    expect(await screen.findByText(/Te mandamos una notificación de prueba/)).toBeInTheDocument();
  });

  it('suscripción con claves viejas: cuenta como no activada y al activar se reemplaza', async () => {
    const browser = fakeBrowser('granted', true, { serverKey: [9, 9, 9] });
    const me = makeMe();
    const mock = api({ ...me, preferences: { ...me.preferences, notificationsEnabled: true } });
    renderApp('/app/configuracion');
    expect(await screen.findByText('Activadas en otro dispositivo')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Activar también en este navegador' }));
    expect(await screen.findByText('Activadas en este navegador')).toBeInTheDocument();
    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
    expect(mock.callsTo('POST', '/push-subscriptions')).toHaveLength(1);
  });

  it('la prueba explica por qué no llegó (claves rechazadas)', async () => {
    fakeBrowser('granted', true, { serverKey: [1, 0, 1] });
    const me = makeMe();
    mockApi({
      'GET /me': { body: { ...me, preferences: { ...me.preferences, notificationsEnabled: true } } },
      'GET /languages': { body: LANGUAGES },
      'GET /auth/sessions': { body: { data: [] } },
      'GET /push/config': { body: CONFIG },
      'POST /push-subscriptions/test': { body: { sent: 0, failed: 1, removed: 0, problem: 'credentials' } },
    });
    renderApp('/app/configuracion');
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar una de prueba' }));
    expect(await screen.findByText(/rechazó las claves del servidor/)).toBeInTheDocument();
  });

  it('navegador sin servicio de push (Brave, Chromium): lo explica', async () => {
    const error = new Error('Registration failed - push service error');
    error.name = 'AbortError';
    fakeBrowser('granted', false, { subscribeError: error });
    const mock = api();
    renderApp('/app/configuracion');
    await userEvent.click(await screen.findByRole('button', { name: 'Activar notificaciones' }));
    expect(await screen.findByText(/no tiene un servicio de notificaciones disponible/)).toBeInTheDocument();
    expect(mock.callsTo('POST', '/push-subscriptions')).toHaveLength(0);
  });

  it('desactivar quita la suscripción del navegador y del servidor', async () => {
    const browser = fakeBrowser('granted', true);
    const me = makeMe();
    const mock = api({
      ...me,
      preferences: { ...me.preferences, notificationsEnabled: true, reminderLocalTime: '20:30' },
    });
    renderApp('/app/configuracion');
    expect(await screen.findByText('Activadas en este navegador')).toBeInTheDocument();
    expect(screen.getByLabelText('Hora del aviso')).toHaveValue('20:30');
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(mock.callsTo('PUT', '/preferences')).toHaveLength(1));
    expect(mock.callsTo('DELETE', '/push-subscriptions')[0]?.body).toEqual({ endpoint: ENDPOINT });
    expect(browser.unsubscribe).toHaveBeenCalled();
    expect(mock.callsTo('PUT', '/preferences')[0]?.body).toMatchObject({ notificationsEnabled: false });
  });

  it('permiso denegado: explica cómo habilitarlo y no suscribe', async () => {
    const browser = fakeBrowser('denied');
    const mock = api();
    renderApp('/app/configuracion');
    await userEvent.click(await screen.findByRole('button', { name: 'Activar notificaciones' }));
    expect(await screen.findByText('El navegador tiene bloqueadas las notificaciones de TIPI')).toBeInTheDocument();
    expect(browser.subscribe).not.toHaveBeenCalled();
    expect(mock.callsTo('POST', '/push-subscriptions')).toHaveLength(0);
  });
});
