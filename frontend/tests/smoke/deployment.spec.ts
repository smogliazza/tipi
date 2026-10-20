/**
 * Comprobaciones después de desplegar: HTTPS y cabeceras, la API lista, la página sin errores
 * de CSP, la PWA y (si la demo está habilitada) entrar y salir.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('el despliegue responde con HTTPS, cabeceras de seguridad, API lista y PWA', async ({ page, request }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy|Refused to/.test(message.text())) {
      problems.push(message.text());
    }
  });

  const response = await page.goto('/');
  expect(new URL(page.url()).protocol).toBe('https:');
  const headers = response?.headers() ?? {};
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');

  const ready = await request.get('/api/v1/health/ready');
  expect(ready.status()).toBe(200);
  expect((await ready.json()).checks).toMatchObject({ database: 'ok', languageService: 'ok' });
  expect((await request.get('/api/docs')).status()).toBe(404);

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const providers = (await (await request.get('/api/v1/auth/providers')).json()) as { google: boolean; demo: boolean };
  expect(providers.google || providers.demo).toBe(true);
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.start_url).toBe('/app');
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active !== null);

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);

  if (providers.demo) {
    await page.getByRole('button', { name: 'Probar la demo' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.find((cookie) => cookie.name === 'tipi_session')).toMatchObject({ httpOnly: true, secure: true });
    await page.getByRole('link', { name: 'Más' }).click();
    await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Probar la demo' })).toBeVisible();
  }
  expect(problems).toEqual([]);
});
