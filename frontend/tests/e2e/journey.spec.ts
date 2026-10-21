/**
 * Recorrido completo (Fase 6) contra la aplicación real: backend, servicio lingüístico en modo
 * demo, PostgreSQL y Google simulado. Cada pantalla pasa una auditoría axe.
 */
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { answerCorrectly, expectAccessible, MEANINGS } from './support/helpers';

const MANUAL = { term: 'serendipity', meaning: 'serendipia' };

async function finishSession(page: Page, meanings: Record<string, string>, onResult?: (term: string) => Promise<void>) {
  for (;;) {
    const term = await answerCorrectly(page, meanings);
    await expect(page.getByText(/^¡Bien!/)).toBeVisible();
    await onResult?.(term);
    const next = page.getByRole('button', { name: /^(Siguiente|Ver el resumen)$/ });
    const last = (await next.innerText()) === 'Ver el resumen';
    await next.click();
    if (last) return;
  }
}

test('Google simulado: entrar, configurar, traducir, guardar, practicar, reportar, exportar y salir', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Continuar con Google' })).toBeVisible();
  await expectAccessible(page);

  // Login: TIPI → Google simulado (PKCE, state, nonce) → callback → /app.
  await page.getByRole('link', { name: 'Continuar con Google' }).click();
  await expect(page.getByRole('heading', { name: 'Google simulado (solo pruebas)' })).toBeVisible();
  await page.getByRole('button', { name: 'Ana Prueba (ana.e2e@example.com)' }).click();

  // Bienvenida: idiomas, repaso y (con Web Push en el servidor) recordatorios.
  await expect(page.getByRole('heading', { name: 'Paso 1 de 3 · Tus idiomas' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Tu idioma nativo').selectOption('es');
  await page.getByLabel('El idioma que estás aprendiendo').selectOption('en');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Tu zona horaria').selectOption('America/Montevideo');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('heading', { name: /^Paso 3 de 3/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Ahora no' }).click();

  // Traducir (demo identificado) y guardar.
  await expect(page.getByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeVisible();
  await page.getByLabel('Texto a traducir (Inglés)').fill('bark');
  await page.getByRole('button', { name: 'Traducir' }).click();
  await expect(page.getByText('Modo demo').first()).toBeVisible();
  await expect(page.getByText('ladrar').first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Guardar para practicar' }).click();
  await expect(page.getByText('¡Guardada!')).toBeVisible();

  // Una palabra a mano (desde "Más") que el demo no conoce: sus ejercicios salen del respaldo sin IA.
  await page.getByRole('link', { name: 'Más' }).click();
  await expectAccessible(page);
  await page.getByRole('link', { name: /Agregar una palabra/ }).click();
  await page.getByLabel('Palabra o expresión (Inglés)').fill(MANUAL.term);
  await page.getByLabel('Significado (Español)').fill(MANUAL.meaning);
  await page.getByRole('button', { name: 'Guardar para practicar' }).click();
  await expect(page.getByText(`Guardaste «${MANUAL.term}»`, { exact: false })).toBeVisible();

  // Biblioteca: las dos, con el primer repaso a los 5 minutos.
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: /Guardadas recientemente/ }).click();
  await expect(page.getByRole('link', { name: /bark/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /serendipity/ })).toBeVisible();
  await expect(page.getByText(/Próximo repaso dentro de 5 minutos/).first()).toBeVisible();
  await expectAccessible(page);

  // Practicar ya, como práctica extra (todavía no vencen): no cambia el calendario.
  await page.getByRole('link', { name: /^Practicar/ }).click();
  await page.getByLabel(/completar con palabras que vencen pronto/).check();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByText('Práctica extra: no cambia tu calendario')).toBeVisible();
  await expectAccessible(page);
  let reported = false;
  await finishSession(page, { ...MEANINGS, [MANUAL.term]: MANUAL.meaning }, async (term) => {
    if (term === MANUAL.term) {
      await expect(page.getByText('Ejercicio simple')).toBeVisible();
    }
    if (!reported) {
      await page.getByRole('button', { name: 'Este ejercicio está mal' }).click();
      await page.getByRole('radio', { name: 'Es confuso o tiene más de una respuesta posible' }).check();
      await page.getByLabel(/Detalle/).fill('Prueba E2E');
      await expectAccessible(page);
      await page.getByRole('button', { name: 'Enviar reporte' }).click();
      await expect(page.getByText(/no te vamos a volver a mostrar este ejercicio/)).toBeVisible();
      reported = true;
    }
  });
  await expect(page.getByRole('heading', { name: '¡Terminaste la sesión!' })).toBeVisible();
  await expectAccessible(page);

  // Exportar: el JSON trae la cuenta, las dos palabras, las respuestas y el reporte.
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: /Configuración/ }).click();
  await expect(page.getByRole('heading', { name: 'Descargar tus datos' })).toBeVisible();
  await expectAccessible(page);
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Descargar todo (JSON)' }).click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toMatch(/^tipi-export-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(await readFile(await jsonDownload.path(), 'utf8')) as {
    account: { email: string };
    vocabulary: Array<{ term: string }>;
    reviewAttempts: unknown[];
    exerciseReports: Array<{ comment: string }>;
  };
  expect(exported.account.email).toBe('ana.e2e@example.com');
  expect(exported.vocabulary.map((word) => word.term).sort()).toEqual(['bark', 'serendipity']);
  expect(exported.reviewAttempts).toHaveLength(2);
  expect(exported.exerciseReports).toEqual([expect.objectContaining({ comment: 'Prueba E2E' })]);
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Descargar vocabulario (CSV)' }).click(),
  ]);
  const csv = await readFile(await csvDownload.path(), 'utf8');
  expect(csv.split('\r\n')[0]).toContain('term,meaning');
  expect(csv).toContain('serendipity,serendipia');

  // Salir: vuelve a la portada y la API ya no reconoce la sesión.
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Continuar con Google' })).toBeVisible();
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});

test('cuenta demo: repasar las vencidas, ver la próxima revisión y el progreso', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Probar la demo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeVisible();
  await expect(page.getByText('Modo demo').first()).toBeVisible();

  // Una palabra fuera del diccionario demo: aviso honesto y sugerencias, no una traducción inventada.
  await page.getByLabel('Texto a traducir (Inglés)').fill('serendipity');
  await page.getByRole('button', { name: 'Traducir' }).click();
  await expect(page.getByText('Esa palabra no está en el diccionario de la demo')).toBeVisible();
  await expectAccessible(page);

  // Las 4 vencidas de la demo, respondidas bien: cada una pasa al escalón de 8 horas.
  await page.getByRole('link', { name: /^Practicar/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByText('Ejercicio 1 de 4')).toBeVisible();
  await finishSession(page, MEANINGS, async (term) => {
    await expect(page.getByText(`Próximo repaso de «${term}»: dentro de 8 horas`, { exact: false })).toBeVisible();
  });
  await expect(page.getByRole('heading', { name: '¡Terminaste la sesión!' })).toBeVisible();

  // Sin pendientes: lo dice y avisa cuándo vence la próxima.
  await page.getByRole('button', { name: 'Practicar otra vez' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByText('No tenés palabras para repasar ahora')).toBeVisible();

  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: /Progreso/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tu progreso' })).toBeVisible();
  await expectAccessible(page);
});

/** Avanza con Tab hasta el control con ese nombre accesible (falla si no llega). */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return '';
      const labelled =
        (element.id ? document.querySelector(`label[for="${element.id}"]`) : null) ?? element.closest('label');
      return (element.getAttribute('aria-label') ?? labelled?.textContent ?? element.innerText ?? '').trim();
    });
    if (typeof name === 'string' ? label === name : name.test(label)) return;
  }
  throw new Error(`Con Tab no se llega a «${String(name)}».`);
}

test('solo con teclado: entrar a la demo, traducir y responder un ejercicio', async ({ page }) => {
  await page.goto('/');
  await tabTo(page, 'Probar la demo');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeVisible();

  await tabTo(page, /^Texto a traducir/);
  await page.keyboard.type('borrow');
  await page.keyboard.press('Enter');
  await expect(page.getByText('pedir prestado').first()).toBeVisible();

  await tabTo(page, /^Practicar/);
  await page.keyboard.press('Enter');
  await tabTo(page, 'Empezar');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Ejercicio 1 de \d+$/)).toBeVisible();

  // Opción múltiple (patrón estándar de radios): Tab entra al grupo, las flechas cambian la opción.
  const legend = await page.locator('legend').first().innerText();
  const term = /«(.+?)»/.exec(legend)?.[1] ?? '';
  const meaning = MEANINGS[term] ?? '';
  const options = await page.getByRole('radio').count();
  await tabTo(page, ((await page.getByRole('radio').first().locator('xpath=..').textContent()) ?? '').trim());
  await page.keyboard.press('Space');
  for (let i = 0; i < options && !(await page.getByRole('radio', { name: meaning, exact: true }).isChecked()); i += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.getByRole('radio', { name: meaning, exact: true })).toBeChecked();
  await tabTo(page, 'Responder');
  await page.keyboard.press('Enter');
  await expect(page.locator(':focus')).toHaveText('¡Bien!');
});

test('cambiar el idioma que se aprende desde el inicio no pierde palabras (ADR-0020)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Probar la demo' }).click();
  await page.getByRole('link', { name: /^Practicar/ }).click();
  const heading = page.getByRole('heading', { level: 2, name: /para practicar|Todo al día/ });
  const before = await heading.innerText();

  await page.getByRole('link', { name: 'Traducir', exact: true }).click();
  await page.getByRole('button', { name: /^Idioma que aprendés: inglés/ }).click();
  await expectAccessible(page);
  await page
    .getByRole('group', { name: 'Idioma que aprendés' })
    .getByRole('button', { name: /francés/ })
    .click();
  await expect(page.getByText('Ahora aprendés francés.')).toBeVisible();
  await expect(page.getByLabel('Texto a traducir (francés)')).toBeVisible();

  // La demo no traduce francés: lo dice, sin simular una traducción.
  await page.getByLabel('Texto a traducir (francés)').fill('chien');
  await page.getByRole('button', { name: 'Traducir', exact: true }).click();
  await expect(page.getByText('La demo solo traduce entre inglés y español')).toBeVisible();

  // Las palabras en inglés siguen ahí, con su calendario.
  await page.getByRole('link', { name: /^Practicar/ }).click();
  await expect(heading).toHaveText(before);

  await page.getByRole('link', { name: 'Traducir', exact: true }).click();
  await page.getByRole('button', { name: /^Idioma que aprendés: francés/ }).click();
  await page
    .getByRole('group', { name: 'Idioma que aprendés' })
    .getByRole('button', { name: /inglés/ })
    .click();
  await expect(page.getByLabel('Texto a traducir (inglés)')).toBeVisible();
});
