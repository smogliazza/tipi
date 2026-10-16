import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError, type ErrorDetail } from './app-error';

interface ErrorBody {
  error: { code: string; message: string; details?: ErrorDetail[]; requestId: string };
}

const DEFAULT_CODES: Partial<Record<number, [string, string]>> = {
  400: ['validation_failed', 'Revisá los datos enviados.'],
  401: ['unauthenticated', 'Tenés que iniciar sesión para continuar.'],
  403: ['forbidden', 'No tenés permiso para hacer esto.'],
  404: ['not_found', 'No encontramos lo que buscás.'],
  405: ['method_not_allowed', 'Método no permitido.'],
  413: ['payload_too_large', 'La solicitud es demasiado grande.'],
  415: ['unsupported_media_type', 'Formato no soportado: enviá JSON.'],
  429: ['rate_limited', 'Hiciste demasiadas solicitudes. Probá de nuevo en un rato.'],
};

/**
 * Toda respuesta de error usa el formato común `{ error: { code, message, details?, requestId } }`.
 * Los errores inesperados se registran con su traza y el cliente solo ve `internal_error`.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = request.requestId ?? 'unknown';
    const [status, body] = this.toBody(exception, requestId);

    if (status >= 500) {
      this.logger.error(
        { requestId, err: exception instanceof Error ? exception : String(exception) },
        'Error inesperado',
      );
    }
    if (response.headersSent) {
      return;
    }
    if (status === Number(HttpStatus.TOO_MANY_REQUESTS)) {
      normalizeRetryAfter(response);
    }
    response.status(status).json(body);
  }

  private toBody(exception: unknown, requestId: string): [number, ErrorBody] {
    if (exception instanceof AppError) {
      return [
        exception.getStatus(),
        {
          error: {
            code: exception.code,
            message: exception.message,
            ...(exception.details ? { details: exception.details } : {}),
            requestId,
          },
        },
      ];
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const [code, message] =
        DEFAULT_CODES[status] ??
        (status >= 500 ? ['internal_error', 'Ocurrió un error inesperado.'] : ['http_error', 'No se pudo completar.']);
      return [status, { error: { code, message, requestId } }];
    }
    // Errores de parseo de JSON de body-parser llegan con status 400.
    if (isBodyParserError(exception)) {
      const status = exception.status;
      const [code, message] = DEFAULT_CODES[status] ?? ['validation_failed', 'Revisá los datos enviados.'];
      return [status, { error: { code, message, requestId } }];
    }
    return [
      HttpStatus.INTERNAL_SERVER_ERROR,
      { error: { code: 'internal_error', message: 'Ocurrió un error inesperado.', requestId } },
    ];
  }
}

function isBodyParserError(error: unknown): error is { status: number; type: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number' &&
    (error as { status: number }).status < 500
  );
}

/**
 * El throttler nombra la cabecera según el límite (`Retry-After-login`). El contrato
 * promete `Retry-After` (segundos): se toma el mayor de los informados.
 */
function normalizeRetryAfter(response: Response): void {
  const values = Object.entries(response.getHeaders())
    .filter(([name]) => name.toLowerCase().startsWith('retry-after'))
    .map(([, value]) => Number(value))
    .filter((value) => Number.isFinite(value));
  if (values.length > 0) {
    response.setHeader('Retry-After', String(Math.max(...values)));
  }
}
