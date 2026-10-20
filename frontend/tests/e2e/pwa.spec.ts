/**
 * PWA (Fase 7, ADR-0017) contra el build de producción: instalable, lectura sin conexión de lo
 * ya visto y borrado de la copia al cerrar sesión.
 */
import { expect, test } from '@playwright/test';
import { expectAccessible } from './support/helpers';

test('instalable, biblioteca sin conexión y copia borrada al salir', async ({ page, context }) => {
  await page.goto('/');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ short_name: 'TIPI', start_url: '/app', display: 'standalone' });
  for (const icon of manifest.icons as Array<{ src: string }>) {
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  }

  await page.getByRole('button', { name: 'Probar la demo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeVisible();
  // El service worker toma el control y guarda lo que se ve.
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated');
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: /Guardadas recientemente/ }).click();
  await expect(page.getByRole('link', { name: /bark/ })).toBeVisible();

  // Las pantallas principales ya quedaron guardadas, aunque todavía no se hayan abierto.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const shell = (await caches.keys()).find((name) => name.startsWith('tipi-shell-'));
        const urls = shell ? (await (await caches.open(shell)).keys()).map((request) => request.url) : [];
        return ['PracticePage', 'ProgressPage', 'SettingsPage'].filter(
          (screen) => !urls.some((url) => url.includes(`/assets/${screen}-`)),
        );
      }),
    )
    .toEqual([]);

  // Sin conexión: la página se abre igual, con la biblioteca guardada y el aviso.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Estás sin conexión/)).toBeVisible();
  await expect(page.getByRole('link', { name: /bark/ })).toBeVisible();
  await expectAccessible(page);

  // Practicar sin conexión: no deja empezar y explica por qué.
  await page.getByRole('link', { name: /^Practicar/ }).click();
  await expect(page.getByText('Para practicar necesitás conexión')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeDisabled();

  // Al volver la conexión, cerrar sesión borra la copia de datos (no la de la interfaz).
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Probar la demo' })).toBeVisible();
  const cacheNames = await page.evaluate(() => caches.keys());
  expect(cacheNames).not.toContain('tipi-data');
  expect(cacheNames.some((name) => name.startsWith('tipi-shell-'))).toBe(true);
});
