/**
 * Web Push en el navegador (ADR-0017). El permiso se pide solo cuando la persona toca
 * "Activar notificaciones", nunca al cargar la página.
 */
import { endpoints } from '../api/endpoints';
import { registerNow, serviceWorkerRegistration } from './serviceWorker';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  );
}

/** Clave VAPID en base64url → bytes, como pide `pushManager.subscribe`. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await serviceWorkerRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Suscribe este navegador y lo registra en el servidor. */
export async function subscribeThisBrowser(publicKey: string): Promise<void> {
  const registration = (await serviceWorkerRegistration()) ?? (await registerNow());
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64UrlToBytes(publicKey),
  });
  const json = subscription.toJSON();
  await endpoints.subscribePush({
    endpoint: subscription.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  });
}

/** Quita la suscripción de este navegador, en el servidor y en el navegador. */
export async function unsubscribeThisBrowser(): Promise<void> {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  try {
    await endpoints.unsubscribePush(subscription.endpoint);
  } finally {
    await subscription.unsubscribe();
  }
}
