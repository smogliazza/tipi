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

/** ¿La suscripción se creó con esta clave del servidor? Si se regeneraron las claves VAPID, no sirve más. */
export function matchesServerKey(subscription: PushSubscription, publicKey: string): boolean {
  const used = subscription.options?.applicationServerKey;
  if (!used) return true; // el navegador no lo informa: se asume que sí
  const expected = base64UrlToBytes(publicKey);
  const actual = new Uint8Array(used);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await serviceWorkerRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** El service worker ya activo (registrándolo si hacía falta): suscribirse antes falla. */
async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  if (!(await serviceWorkerRegistration())) return registerNow();
  return navigator.serviceWorker.ready;
}

/** Suscribe este navegador y lo registra en el servidor. Reemplaza una suscripción con claves viejas. */
export async function subscribeThisBrowser(publicKey: string): Promise<void> {
  const registration = await activeRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing && !matchesServerKey(existing, publicKey)) await existing.unsubscribe();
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

/** Mensaje para la persona cuando el navegador no pudo suscribirse (DOMException de `pushManager.subscribe`). */
export function subscribeErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (name === 'NotAllowedError') {
    return 'El navegador no dio permiso para mostrar notificaciones de TIPI.';
  }
  if (/push service/i.test(message)) {
    return (
      'Este navegador no tiene un servicio de notificaciones disponible. En Brave, activá «Usar los servicios de ' +
      'Google para la mensajería push» en brave://settings/privacy; los Chromium sin servicios de Google no lo traen.'
    );
  }
  return `El navegador no pudo activar las notificaciones${name ? ` (${name}${message ? `: ${message}` : ''})` : ''}.`;
}
