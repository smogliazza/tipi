import { applyDecorators } from '@nestjs/common';
import { ApiDefaultResponse, ApiProperty } from '@nestjs/swagger';

export class ErrorDetailDto {
  @ApiProperty({ example: 'sessionSize' })
  field!: string;

  @ApiProperty({ example: 'max' })
  issue!: string;
}

export class ErrorBodyDto {
  @ApiProperty({ example: 'validation_failed', description: 'Código estable en snake_case.' })
  code!: string;

  @ApiProperty({ example: 'Revisá los datos enviados.', description: 'Texto en español apto para mostrar.' })
  message!: string;

  @ApiProperty({ type: [ErrorDetailDto], required: false })
  details?: ErrorDetailDto[];

  @ApiProperty({ example: 'req_7d1c…', description: 'Igual a la cabecera X-Request-Id.' })
  requestId!: string;
}

export class ErrorResponseDto {
  @ApiProperty({ type: ErrorBodyDto })
  error!: ErrorBodyDto;
}

/** Documenta el formato común de errores en todas las rutas de un controlador. */
export const ApiErrorResponses = (): ClassDecorator & MethodDecorator =>
  applyDecorators(
    ApiDefaultResponse({
      type: ErrorResponseDto,
      description: 'Error con el formato común (docs/architecture/api-contracts.md#formato-de-errores).',
    }),
  );
