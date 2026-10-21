import { vi } from 'vitest';

export const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

/** Navegador con Web Push simulado. */
export function fakeBrowser(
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

/** Deshace `fakeBrowser` (globals y service worker). */
export function restoreBrowser(): void {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
}
