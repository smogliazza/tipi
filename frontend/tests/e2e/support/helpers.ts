import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

interface DemoEntry {
  term: string;
  primary_translation: string;
}

/** Significados del diccionario demo (la misma fuente que usa el servicio lingüístico). */
const DEMO = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, '../../../../services/language-ai/app/providers/demo_data/dictionary.en-es.json'),
    'utf8',
  ),
) as { entries: DemoEntry[] };

export const MEANINGS: Record<string, string> = Object.fromEntries(
  DEMO.entries.map((entry) => [entry.term, entry.primary_translation]),
);

/** Auditoría axe (WCAG 2.1 AA) de la página actual; falla con la lista de problemas. */
export async function expectAccessible(page: Page): Promise<void> {
  // Las entradas animadas (ADR-0019) arrancan transparentes: auditar el estado final, no un cuadro intermedio.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))),
  );
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(
    results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(' | ')}`),
  ).toEqual([]);
}

/**
 * Responde el ejercicio visible correctamente según su tipo: opción con el significado,
 * hueco con el término o autoevaluación "Bien". Devuelve el término del ejercicio.
 */
export async function answerCorrectly(page: Page, meanings: Record<string, string>): Promise<string> {
  const counter = page.getByText(/^Ejercicio \d+ de \d+$/);
  await expect(counter).toBeVisible();
  const reveal = page.getByRole('button', { name: 'Ver el significado' });
  const gap = page.getByLabel('Palabra que falta');
  const radios = page.getByRole('radio');
  await expect(reveal.or(gap).or(radios.first())).toBeVisible();

  if (await reveal.isVisible()) {
    const term = (await page.getByTestId('recall-term').innerText()).trim();
    await reveal.click();
    await page.getByRole('button', { name: 'Bien', exact: true }).click();
    return term;
  }
  if (await gap.isVisible()) {
    // Huecos: la pista es el significado; el término es el que tiene ese significado.
    const hint = (await page.getByText(/^Pista: /).innerText()).replace(/^Pista: /, '').trim();
    const term = Object.keys(meanings).find((key) => meanings[key] === hint);
    if (!term) throw new Error(`No hay un término conocido con el significado «${hint}».`);
    await gap.fill(term);
    await page.getByRole('button', { name: 'Responder' }).click();
    return term;
  }
  // Opción múltiple: el enunciado nombra el término entre comillas angulares.
  const legend = await page.locator('legend').first().innerText();
  const term = /«(.+?)»/.exec(legend)?.[1];
  if (!term || !meanings[term]) throw new Error(`No se reconoce el término en «${legend}».`);
  // Las opciones son fichas: el radio está oculto visualmente y se elige tocando la ficha.
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: meanings[term], exact: true }) })
    .click();
  await page.getByRole('button', { name: 'Responder' }).click();
  return term;
}
