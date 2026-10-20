import { useSyncExternalStore } from 'react';

function subscribe(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** Estado "sin conexión" visible en toda la aplicación. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) {
    return null;
  }
  return (
    <div role="status" className="bg-warn-bg px-4 py-2 text-center font-medium text-warn">
      Estás sin conexión. Podés mirar tu biblioteca con lo último que se guardó en este dispositivo; para traducir,
      guardar o practicar necesitás conexión.
    </div>
  );
}
