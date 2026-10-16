import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { Errors } from '../../common/errors/app-error';
import { CSRF_COOKIE, CSRF_HEADER } from './auth.constants';
import { safeEqual } from './session-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double submit (ADR-0005): toda escritura autenticada por cookie exige que la cabecera
 * `X-CSRF-Token` coincida con la cookie `tipi_csrf`. Los clientes Bearer no lo necesitan.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method) || request.auth?.via !== 'cookie') {
      return true;
    }
    const cookie = (request.cookies as Record<string, string | undefined>)[CSRF_COOKIE];
    const header = request.header(CSRF_HEADER);
    if (!cookie || !header || !safeEqual(cookie, header)) {
      throw Errors.csrf();
    }
    return true;
  }
}
