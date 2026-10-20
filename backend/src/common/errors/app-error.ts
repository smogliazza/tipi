import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Error de la API con el formato común (docs/architecture/api-contracts.md#formato-de-errores).
 * `code` es estable (snake_case) y `message` está en español, apto para mostrar.
 * `details` nunca incluye trazas, SQL ni mensajes internos.
 */
export type ErrorDetail = Record<string, string | number | boolean | null | string[]>;

export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  validation: (details: ErrorDetail[], message = 'Revisá los datos enviados.'): AppError =>
    new AppError(HttpStatus.BAD_REQUEST, 'validation_failed', message, details),
  unauthenticated: (): AppError =>
    new AppError(HttpStatus.UNAUTHORIZED, 'unauthenticated', 'Tenés que iniciar sesión para continuar.'),
  csrf: (): AppError =>
    new AppError(HttpStatus.FORBIDDEN, 'csrf_token_invalid', 'No pudimos verificar la solicitud. Recargá la página.'),
  accountDisabled: (): AppError =>
    new AppError(HttpStatus.FORBIDDEN, 'account_disabled', 'Esta cuenta está deshabilitada.'),
  notFound: (message = 'No encontramos lo que buscás.'): AppError =>
    new AppError(HttpStatus.NOT_FOUND, 'not_found', message),
  bearerRequired: (): AppError =>
    new AppError(
      HttpStatus.BAD_REQUEST,
      'bearer_token_required',
      'Esta operación solo está disponible para aplicaciones con token.',
    ),
  invalidIdToken: (): AppError =>
    new AppError(HttpStatus.UNAUTHORIZED, 'unauthenticated', 'No pudimos verificar la identidad con Google.'),
  jsonRequired: (): AppError =>
    new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'unsupported_media_type', 'Formato no soportado: enviá JSON.'),
  vocabularyAlreadyExists: (existingId: string): AppError =>
    new AppError(
      HttpStatus.CONFLICT,
      'vocabulary_already_exists',
      'Ya guardaste esta palabra para este par de idiomas.',
      [{ field: 'term', issue: 'already_exists', existingId }],
    ),
  practiceSessionNotActive: (): AppError =>
    new AppError(HttpStatus.CONFLICT, 'practice_session_not_active', 'Esta sesión de práctica ya terminó.'),
  sessionItemAlreadyAnswered: (): AppError =>
    new AppError(HttpStatus.CONFLICT, 'session_item_already_answered', 'Ya respondiste este ejercicio.'),
  idempotencyKeyReused: (): AppError =>
    new AppError(
      HttpStatus.CONFLICT,
      'idempotency_key_reused',
      'Esa clave de reintento ya se usó para otra respuesta.',
    ),
  gradeAdjustmentNotAllowed: (): AppError =>
    new AppError(
      HttpStatus.CONFLICT,
      'grade_adjustment_not_allowed',
      'Ya no se puede cambiar la calificación de esta respuesta.',
    ),
  practiceSessionConflict: (): AppError =>
    new AppError(
      HttpStatus.CONFLICT,
      'practice_session_conflict',
      'Se está creando otra sesión de práctica. Probá de nuevo.',
    ),
  pushNotConfigured: (): AppError =>
    new AppError(
      HttpStatus.SERVICE_UNAVAILABLE,
      'push_not_configured',
      'Las notificaciones no están configuradas en este servidor.',
    ),
  emailNotVerified: (): AppError =>
    new AppError(HttpStatus.FORBIDDEN, 'email_not_verified', 'Tu email de Google no está verificado.'),
};
