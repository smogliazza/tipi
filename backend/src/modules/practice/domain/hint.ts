import type { HintKind } from '../../../generated/prisma/enums';

/** Lo que importa del historial de una palabra para elegir la pista de un `cloze`. */
export interface HintHistory {
  hasDefinition: boolean;
  /** Último `cloze` respondido bien que contó para el calendario. */
  lastCorrectClozeAt: Date | null;
  /** Última respuesta incorrecta que contó para el calendario (de cualquier tipo). */
  lastFailureAt: Date | null;
}

/**
 * Pista de un ejercicio de completar (PRD-03, decisiones E1 a y E2 a):
 * - el primer `cloze` lleva la traducción;
 * - después de acertar un `cloze`, la definición en el idioma que se aprende;
 * - si después falló (la palabra bajó en la escalera), vuelve la traducción hasta acertar otra vez.
 * Sin definición guardada, siempre la traducción.
 */
export function hintKindFor(history: HintHistory): HintKind {
  const { hasDefinition, lastCorrectClozeAt, lastFailureAt } = history;
  if (!hasDefinition || lastCorrectClozeAt === null) return 'translation';
  if (lastFailureAt !== null && lastFailureAt >= lastCorrectClozeAt) return 'translation';
  return 'definition';
}
