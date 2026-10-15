/**
 * Normalización única de términos (docs/database/schema.md#normalización-de-texto).
 * Se usa para `vocabulary_items.term_normalized`, `translation_cache.query_normalized`
 * y, con tolerancia adicional, para evaluar respuestas `cloze`.
 *
 * 1. Unicode NFC. 2. Recortar y colapsar espacios. 3. Minúsculas según el idioma.
 * 4. Quitar puntuación solo al principio y al final. 5. Conservar tildes y diacríticos.
 */
const EDGE_PUNCTUATION = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;

export function normalizeTerm(text: string, languageCode: string): string {
  return text
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase(languageCode)
    .replace(EDGE_PUNCTUATION, '');
}
