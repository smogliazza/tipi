import type { ReviewStatus } from './api/types';

/** Textos de interfaz para valores de la API. */
export const STATUS_LABELS: Record<ReviewStatus | 'archived', string> = {
  new: 'Nueva',
  learning: 'Aprendiendo',
  reviewing: 'Repasando',
  mastered: 'Dominada',
  archived: 'Archivada',
};

export const LEVEL_LABELS: Record<string, string> = {
  A1: 'A1 · Inicial',
  A2: 'A2 · Básico',
  B1: 'B1 · Intermedio',
  B2: 'B2 · Intermedio alto',
  C1: 'C1 · Avanzado',
  C2: 'C2 · Dominio',
};

export const AUTH_ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Cancelaste el inicio de sesión.',
  state_mismatch: 'No pudimos verificar el inicio de sesión. Probá de nuevo.',
  email_not_verified: 'Tu email de Google no está verificado. Verificalo y volvé a intentar.',
  account_disabled: 'Esta cuenta está deshabilitada.',
  provider_error: 'Google no respondió como esperábamos. Probá de nuevo en un rato.',
};
