import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiCookieAuth, ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthContext } from './auth-context';

export const IS_PUBLIC = 'tipi:isPublic';
export const IS_LOGIN_ROUTE = 'tipi:isLoginRoute';

/** Ruta accesible sin sesión. Si hay una sesión válida, igual se asigna `request.auth`. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/** Ruta de inicio de sesión: aplica el límite de login (RATE_LIMIT_LOGIN_PER_MINUTE) por IP. */
export const LoginRoute = (): MethodDecorator & ClassDecorator => SetMetadata(IS_LOGIN_ROUTE, true);

/** Documenta en OpenAPI que la ruta acepta cookie o Bearer. */
export const Authenticated = (): MethodDecorator & ClassDecorator =>
  applyDecorators(ApiCookieAuth('session'), ApiBearerAuth('bearer'));

/** Contexto de la sesión actual. Solo en rutas protegidas (AuthGuard garantiza que existe). */
export const CurrentAuth = createParamDecorator((_: unknown, context: ExecutionContext): AuthContext => {
  const request = context.switchToHttp().getRequest<Request>();
  return request.auth as AuthContext;
});
