import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { ProviderCallStatus } from '../../generated/prisma/enums';

/**
 * Falla de una llamada al servicio lingüístico. `code` es el código del contrato
 * interno (o uno propio de NestJS: `network_error`, `client_timeout`, `invalid_output`).
 * Se traduce a un error público con `toPublicError()` (tabla en
 * docs/architecture/language-service-contract.md#errores-tipados).
 */
export class LanguageServiceError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
    readonly suggestions: string[] | null = null,
  ) {
    super(`language service: ${code}`);
    this.name = 'LanguageServiceError';
  }

  /** Estado para `provider_usage_logs.status`. */
  get usageStatus(): ProviderCallStatus {
    switch (this.code) {
      case 'provider_timeout':
      case 'client_timeout':
        return 'timeout';
      case 'provider_rate_limited':
        return 'rate_limited';
      case 'generation_failed_validation':
      case 'invalid_output':
        return 'invalid_output';
      case 'demo_term_not_available':
        return 'demo';
      default:
        return 'provider_error';
    }
  }

  toPublicError(): AppError {
    switch (this.code) {
      case 'demo_term_not_available':
        return new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'demo_term_not_available',
          'Esa palabra no está en el diccionario de la demo. Probá con una de las sugeridas.',
          [{ field: 'text', issue: 'demo_term_not_available', suggestions: this.suggestions ?? [] }],
        );
      case 'generation_failed_validation':
      case 'invalid_output':
        return new AppError(
          HttpStatus.BAD_GATEWAY,
          'language_service_invalid_output',
          'No pudimos generar un resultado confiable. Probá de nuevo en un momento.',
        );
      case 'provider_rate_limited':
        return new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'rate_limited',
          'El servicio de traducción está saturado. Probá de nuevo en un momento.',
        );
      case 'provider_timeout':
      case 'client_timeout':
        return new AppError(
          HttpStatus.GATEWAY_TIMEOUT,
          'language_service_timeout',
          'La traducción tardó demasiado. Probá de nuevo.',
        );
      case 'invalid_request':
      case 'not_found':
        // Error de NestJS al armar la petición: no es culpa de la persona usuaria.
        return new AppError(HttpStatus.INTERNAL_SERVER_ERROR, 'internal_error', 'Ocurrió un error inesperado.');
      default:
        // provider_error, unauthorized, network_error
        return new AppError(
          HttpStatus.SERVICE_UNAVAILABLE,
          'language_service_unavailable',
          'El servicio de traducción no está disponible ahora. Probá de nuevo más tarde.',
        );
    }
  }
}
