import { ValidationPipe, type ValidationError } from '@nestjs/common';
import { Errors, type ErrorDetail } from './app-error';

/** `maxLength` → `max_length`. */
function toSnakeCase(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** Convierte errores de class-validator en `details` sin repetir los valores enviados. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): ErrorDetail[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.keys(error.constraints ?? {}).map((constraint) => ({
      field,
      issue: constraint === 'whitelistValidation' ? 'unknown_field' : toSnakeCase(constraint),
    }));
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/** ValidationPipe global: DTOs estrictos (campos desconocidos rechazados) y formato de error común. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: false,
    exceptionFactory: (errors) => Errors.validation(flattenValidationErrors(errors)),
  });
}
