import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { Clock } from '../../common/clock';
import { AppConfig } from '../../config/app-config';
import type { AuthSession } from '../../generated/prisma/client';
import { CSRF_COOKIE, SESSION_COOKIE, SESSION_COOKIE_PATH } from './auth.constants';
import { generateToken } from './session-token';

/**
 * Cookies de la sesión web (ADR-0005):
 * - `tipi_session`: token opaco, `httpOnly`, `SameSite=Lax`, `Secure` en producción, `Path=/api`.
 * - `tipi_csrf`: token legible por el frontend, que lo copia en `X-CSRF-Token` (double submit).
 */
@Injectable()
export class AuthCookies {
  constructor(
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  private base(): CookieOptions {
    return { sameSite: 'lax', secure: this.config.isProduction };
  }

  setSession(response: Response, token: string, session: AuthSession): void {
    const maxAge = this.maxAgeFor(session);
    response.cookie(SESSION_COOKIE, token, { ...this.base(), httpOnly: true, path: SESSION_COOKIE_PATH, maxAge });
    this.setCsrf(response, maxAge);
  }

  /** La cookie dura hasta el vencimiento absoluto; el servidor aplica además el deslizante. */
  maxAgeFor(session: AuthSession): number {
    return Math.max(0, session.absoluteExpiresAt.getTime() - this.clock.now().getTime());
  }

  setCsrf(response: Response, maxAge?: number): void {
    response.cookie(CSRF_COOKIE, generateToken(), {
      ...this.base(),
      httpOnly: false,
      path: '/',
      ...(maxAge !== undefined ? { maxAge } : {}),
    });
  }

  clear(response: Response): void {
    response.clearCookie(SESSION_COOKIE, { ...this.base(), httpOnly: true, path: SESSION_COOKIE_PATH });
    response.clearCookie(CSRF_COOKIE, { ...this.base(), path: '/' });
  }
}
