import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';
import { CefrLevel } from '../../../generated/prisma/enums';

const CEFR_LEVELS = Object.values(CefrLevel);
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export class PreferencesDto {
  @ApiProperty({ example: 'es', description: 'Idioma nativo (código de /languages).' })
  nativeLanguage!: string;

  @ApiProperty({ example: 'en', description: 'Idioma que aprende; distinto del nativo.' })
  learningLanguage!: string;

  @ApiProperty({
    enum: CEFR_LEVELS,
    nullable: true,
    example: 'B1',
    description: 'Nivel orientativo; null = sin indicar.',
  })
  proficiencyLevel!: CefrLevel | null;

  @ApiProperty({ minimum: 3, maximum: 20, example: 10, description: 'Máximo de ejercicios por sesión.' })
  sessionSize!: number;

  @ApiProperty({ example: true })
  streaksEnabled!: boolean;

  @ApiProperty({ example: false, description: 'Recordatorios (se usan en la Fase 7).' })
  notificationsEnabled!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '19:30',
    description: 'Hora local del resumen diario (HH:MM).',
  })
  reminderLocalTime!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '22:00',
    description: 'Inicio del horario silencioso (HH:MM).',
  })
  quietHoursStart!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '08:00', description: 'Fin del horario silencioso (HH:MM).' })
  quietHoursEnd!: string | null;
}

/** `PUT /preferences` reemplaza todas las preferencias. */
export class UpdatePreferencesDto {
  @ApiProperty({ example: 'es' })
  @IsString()
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/)
  nativeLanguage!: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/)
  learningLanguage!: string;

  @ApiProperty({ enum: CEFR_LEVELS, nullable: true })
  @ValidateIf((_, value) => value !== null)
  @IsIn(CEFR_LEVELS)
  proficiencyLevel!: CefrLevel | null;

  @ApiProperty({ minimum: 3, maximum: 20 })
  @IsInt()
  @Min(3)
  @Max(20)
  sessionSize!: number;

  @ApiProperty()
  @IsBoolean()
  streaksEnabled!: boolean;

  @ApiProperty()
  @IsBoolean()
  notificationsEnabled!: boolean;

  @ApiProperty({ type: String, nullable: true, required: false, example: '19:30' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(TIME_OF_DAY)
  reminderLocalTime?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, example: '22:00' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(TIME_OF_DAY)
  quietHoursStart?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, example: '08:00' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(TIME_OF_DAY)
  quietHoursEnd?: string | null;
}
