import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ExerciseReportReason } from '../../../generated/prisma/enums';

const REASONS = Object.values(ExerciseReportReason);

export class CreateExerciseReportDto {
  @ApiProperty({ format: 'uuid', description: 'Ítem de sesión donde apareció el ejercicio.' })
  @IsUUID()
  sessionItemId!: string;

  @ApiProperty({
    enum: REASONS,
    description:
      '`wrong_answer`: la respuesta correcta está mal. `unclear`: confuso o con más de una respuesta. ' +
      '`wrong_language`: idioma equivocado. `inappropriate`: contenido ofensivo. `other`: otro motivo.',
  })
  @IsIn(REASONS)
  reason!: ExerciseReportReason;

  @ApiProperty({ required: false, maxLength: 300, description: 'Detalle opcional para quien revise el ejercicio.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? undefined : value))
  @IsString()
  @MaxLength(300)
  @Matches(/\S/)
  comment?: string;
}

export class ExerciseReportDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: REASONS })
  reason!: ExerciseReportReason;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ description: '`true` si ya lo habías reportado (se devuelve el reporte original).' })
  alreadyReported!: boolean;
}
