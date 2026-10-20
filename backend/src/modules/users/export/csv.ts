/**
 * CSV (RFC 4180) para planillas. Las celdas que empiezan con `=`, `+`, `-`, `@`, tabulación o
 * retorno de carro se anteponen con `'` para que Excel o LibreOffice no las ejecuten como fórmula
 * (inyección de fórmulas, OWASP "CSV Injection").
 */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(
  header: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<Parameters<typeof csvCell>[0]>>,
): string {
  // BOM: Excel abre el archivo como UTF-8 (tildes y ñ).
  return '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
