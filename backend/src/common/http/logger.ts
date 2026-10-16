import type { Params } from 'nestjs-pino';
import type { Env } from '../../config/env.schema';

/**
 * Logger estructurado (JSON) con `requestId`. Nunca registra cuerpos, cookies,
 * cabeceras de autorización ni parámetros de consulta (pueden traer el `code` de OAuth).
 */
export function loggerParams(env: Env): Params {
  return {
    pinoHttp: {
      level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
      genReqId: (request) => (request as { requestId?: string }).requestId ?? 'unknown',
      customProps: (request) => ({ requestId: (request as { requestId?: string }).requestId }),
      serializers: {
        req: (request: { id?: string; method?: string; url?: string }) => ({
          method: request.method,
          path: (request.url ?? '').split('?')[0],
        }),
        res: (response: { statusCode?: number }) => ({ statusCode: response.statusCode }),
      },
      autoLogging: {
        ignore: (request) => (request.url ?? '').startsWith('/api/v1/health'),
      },
    },
  };
}
