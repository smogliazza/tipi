import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Errors } from '../../common/errors/app-error';
import { AuthCookies } from './auth-cookies';
import { CSRF_COOKIE, SESSION_COOKIE } from './auth.constants';
import { IS_PUBLIC } from './decorators';
import { SessionService } from './session.service';

const BEARER = /^Bearer ([A-Za-z0-9_-]{20,200})$/;

/**
 * Guard global: autentica por cookie `tipi_session` (web) o `Authorization: Bearer` (móvil).
 * Las rutas `@Public()` funcionan sin sesión; el resto responde `401 unauthenticated`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly cookies: AuthCookies,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    const authorization = request.header('authorization');
    const cookieToken = (request.cookies as Record<string, string | undefined>)[SESSION_COOKIE];

    if (authorization) {
      const match = BEARER.exec(authorization);
      const result = match?.[1] ? await this.sessions.validate(match[1], 'mobile') : null;
      if (result) {
        request.auth = { ...result, via: 'bearer' };
      } else if (!isPublic) {
        throw Errors.unauthenticated();
      }
      return true;
    }

    if (cookieToken) {
      const result = await this.sessions.validate(cookieToken, 'web');
      if (result) {
        request.auth = { ...result, via: 'cookie' };
        // Si el navegador perdió la cookie CSRF, se vuelve a emitir (solo la lee el mismo sitio).
        if (!(request.cookies as Record<string, string | undefined>)[CSRF_COOKIE]) {
          this.cookies.setCsrf(response, this.cookies.maxAgeFor(result.session));
        }
        return true;
      }
    }

    if (!isPublic) {
      throw Errors.unauthenticated();
    }
    return true;
  }
}
