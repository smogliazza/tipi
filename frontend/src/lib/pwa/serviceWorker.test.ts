import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearOfflineData, OFFLINE_DATA_CACHE, serviceWorkerUrl } from './serviceWorker';

describe('service worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('en desarrollo se registra sin caché (solo notificaciones)', () => {
    expect(serviceWorkerUrl(true)).toBe('/sw.js');
    expect(serviceWorkerUrl(false)).toBe('/sw.js?cache=off');
  });

  it('clearOfflineData borra la copia de datos y tolera navegadores sin Cache Storage', async () => {
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: remove });
    await clearOfflineData();
    expect(remove).toHaveBeenCalledWith(OFFLINE_DATA_CACHE);

    vi.stubGlobal('caches', {
      delete: () => {
        throw new Error('bloqueado');
      },
    });
    await expect(clearOfflineData()).resolves.toBeUndefined();
  });
});
