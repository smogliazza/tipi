import { SESSION_TOUCH_INTERVAL_MS } from './auth.constants';

/** Reglas puras de expiración de sesiones (ADR-0005). Sin acceso a base ni reloj. */

export interface SessionTimes {
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

export interface NewSessionTimes {
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

/**
 * Vencimientos de una sesión nueva: deslizante a `ttlMs`, absoluto a `absoluteTtlMs`.
 * `capAt` (por ejemplo, el vencimiento de una cuenta demo) limita ambos.
 */
export function newSessionTimes(now: Date, ttlMs: number, absoluteTtlMs: number, capAt?: Date): NewSessionTimes {
  let absolute = now.getTime() + absoluteTtlMs;
  if (capAt) {
    absolute = Math.min(absolute, capAt.getTime());
  }
  const sliding = Math.min(now.getTime() + ttlMs, absolute);
  return { expiresAt: new Date(sliding), absoluteExpiresAt: new Date(absolute) };
}

export function isSessionActive(session: SessionTimes, now: Date): boolean {
  return session.revokedAt === null && now < session.expiresAt && now < session.absoluteExpiresAt;
}

/**
 * Si pasó al menos una hora desde el último uso, devuelve los nuevos valores de
 * `lastUsedAt` y `expiresAt` (deslizante, nunca más allá del absoluto). Si no, `null`.
 */
export function slidingRefresh(
  session: SessionTimes,
  now: Date,
  ttlMs: number,
): { lastUsedAt: Date; expiresAt: Date } | null {
  if (now.getTime() - session.lastUsedAt.getTime() < SESSION_TOUCH_INTERVAL_MS) {
    return null;
  }
  const expiresAt = new Date(Math.min(now.getTime() + ttlMs, session.absoluteExpiresAt.getTime()));
  return { lastUsedAt: now, expiresAt };
}
