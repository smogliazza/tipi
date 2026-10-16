import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Auditoría automática de accesibilidad (axe-core). En jsdom no hay estilos ni layout:
 * el contraste de colores se revisa en un navegador real (ver phase-reports.md).
 */
export async function expectNoA11yViolations(container: Element = document.body): Promise<void> {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  const summary = result.violations.map((violation) => `${violation.id}: ${violation.nodes.length} nodo(s)`);
  expect(summary).toEqual([]);
}
