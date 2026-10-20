/**
 * Registro del service worker (`public/sw.js`, ADR-0017) y limpieza de la copia offline.
 *
 * En producción guarda la interfaz y algunas lecturas para verlas sin conexión. En desarrollo
 * se registra con `?cache=off`: no intercepta nada (Vite recarga solo) y sirve para probar las
 * notificaciones.
 */

/** Mismo nombre que `DATA_CACHE` en `public/sw.js`. */
export const OFFLINE_DATA_CACHE = 'tipi-data';

export function serviceWorkerUrl(production: boolean): string {
  return production ? '/sw.js' : '/sw.js?cache=off';
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(serviceWorkerUrl(import.meta.env.PROD), { scope: '/' }).catch(() => {
      // Sin service worker la app funciona igual (solo online).
    });
  });
}

/** Registro activo, o `null` si el navegador no tiene service worker. */
export async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration('/')) ?? null;
}

/** Borra los datos guardados para ver sin conexión (al salir, al eliminar la cuenta). */
export async function clearOfflineData(): Promise<void> {
  try {
    if ('caches' in window) await caches.delete(OFFLINE_DATA_CACHE);
  } catch {
    // Sin Cache Storage no hay nada que borrar.
  }
}
