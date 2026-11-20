import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { LanguageRegister, LookupDirection, PartOfSpeech, ReviewStatus } from '../../../generated/prisma/enums';

const PARTS_OF_SPEECH = Object.values(PartOfSpeech);
const REGISTERS = Object.values(LanguageRegister);
const LOOKUP_DIRECTIONS = Object.values(LookupDirection);
const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const NOT_BLANK = /\S/;

export const VOCABULARY_STATUS_FILTERS = [...Object.values(ReviewStatus), 'archived'] as const;
export const VOCABULARY_DUE_FILTERS = ['overdue', 'today', 'week'] as const;
export const VOCABULARY_SORTS = ['recent', 'next_review', 'alphabetical'] as const;

// --- Entradas -----------------------------------------------------------------

export class SenseInputDto {
  @ApiProperty({ maxLength: 120, example: 'corteza (de un árbol)' })
  @IsString()
  @MaxLength(120)
  @Matches(NOT_BLANK)
  meaning!: string;

  @ApiProperty({ enum: PARTS_OF_SPEECH, required: false })
  @IsOptional()
  @IsIn(PARTS_OF_SPEECH)
  partOfSpeech?: PartOfSpeech;

  @ApiProperty({ enum: REGISTERS, required: false })
  @IsOptional()
  @IsIn(REGISTERS)
  register?: LanguageRegister;

  @ApiProperty({ maxLength: 200, required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ExampleInputDto {
  @ApiProperty({ maxLength: 400, example: 'Dogs bark at night.' })
  @IsString()
  @MaxLength(400)
  @Matches(NOT_BLANK)
  sentence!: string;

  @ApiProperty({
    type: String,
    maxLength: 400,
    required: false,
    nullable: true,
    example: 'Los perros ladran de noche.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(400)
  translation?: string | null;
}

export class CreateVocabularyDto {
  @ApiProperty({ maxLength: 200, example: 'bark', description: 'En el idioma que se aprende.' })
  @IsString()
  @MaxLength(200)
  @Matches(NOT_BLANK)
  term!: string;

  @ApiProperty({ maxLength: 300, example: 'ladrar', description: 'Traducción principal, en el idioma nativo.' })
  @IsString()
  @MaxLength(300)
  @Matches(NOT_BLANK)
  meaning!: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @Matches(LANGUAGE_CODE)
  learningLanguage!: string;

  @ApiProperty({ example: 'es' })
  @IsString()
  @Matches(LANGUAGE_CODE)
  nativeLanguage!: string;

  @ApiProperty({ enum: LOOKUP_DIRECTIONS, example: 'to_native' })
  @IsIn(LOOKUP_DIRECTIONS)
  lookupDirection!: LookupDirection;

  @ApiProperty({ enum: PARTS_OF_SPEECH, required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(PARTS_OF_SPEECH)
  partOfSpeech?: PartOfSpeech | null;

  @ApiProperty({ enum: REGISTERS, required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(REGISTERS)
  register?: LanguageRegister | null;

  @ApiProperty({ type: [SenseInputDto], required: false, maxItems: 8 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => SenseInputDto)
  senses?: SenseInputDto[];

  @ApiProperty({ type: [ExampleInputDto], required: false, maxItems: 3 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ExampleInputDto)
  examples?: ExampleInputDto[];

  @ApiProperty({ type: String, maxLength: 1000, required: false, nullable: true, example: 'Lo escuché en un podcast' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({
    enum: ['manual', 'provider', 'demo'],
    description:
      '`manual`: escrita a mano. `provider` o `demo`: viene de una traducción. El backend **no** confía en este ' +
      'valor: lo verifica contra la caché de traducciones (mismo término y significado) y toma de ahí el origen, ' +
      'el proveedor y el modelo; si no puede verificarlo, la guarda como `manual`.',
  })
  @IsIn(['manual', 'provider', 'demo'])
  origin!: 'manual' | 'provider' | 'demo';
}

export class UpdateVocabularyDto {
  @ApiProperty({ maxLength: 300, required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(NOT_BLANK)
  meaning?: string;

  @ApiProperty({ type: String, maxLength: 1000, required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [SenseInputDto], required: false, maxItems: 8, description: 'Reemplaza todos los sentidos.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => SenseInputDto)
  senses?: SenseInputDto[];

  @ApiProperty({
    type: String,
    maxLength: 300,
    required: false,
    nullable: true,
    description:
      'Definición en el idioma que se aprende, usada como pista (PRD-03). `null` o vacía la borra. Si cambia ' +
      '`meaning` y no se manda, se borra y se vuelve a pedir con los próximos ejercicios.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(300)
  definition?: string | null;

  @ApiProperty({
    type: [ExampleInputDto],
    required: false,
    maxItems: 10,
    description: 'Reemplaza todos los ejemplos (quedan con origen `manual`).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ExampleInputDto)
  examples?: ExampleInputDto[];

  @ApiProperty({ required: false, description: 'Archivar pausa los repasos sin borrar la palabra.' })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class ListVocabularyQueryDto {
  @ApiProperty({ required: false, minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;

  @ApiProperty({ required: false, maxLength: 200, description: 'Busca en el término y en el significado.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiProperty({ required: false, example: 'en' })
  @IsOptional()
  @Matches(LANGUAGE_CODE)
  learningLanguage?: string;

  @ApiProperty({ required: false, example: 'es' })
  @IsOptional()
  @Matches(LANGUAGE_CODE)
  nativeLanguage?: string;

  @ApiProperty({ required: false, enum: VOCABULARY_STATUS_FILTERS })
  @IsOptional()
  @IsIn(VOCABULARY_STATUS_FILTERS)
  status?: (typeof VOCABULARY_STATUS_FILTERS)[number];

  @ApiProperty({
    required: false,
    enum: VOCABULARY_DUE_FILTERS,
    description: 'overdue: vencidas; today: hasta el fin del día en la zona del usuario; week: próximos 7 días.',
  })
  @IsOptional()
  @IsIn(VOCABULARY_DUE_FILTERS)
  due?: (typeof VOCABULARY_DUE_FILTERS)[number];

  @ApiProperty({ required: false, enum: VOCABULARY_SORTS, default: 'recent' })
  @IsOptional()
  @IsIn(VOCABULARY_SORTS)
  sort: (typeof VOCABULARY_SORTS)[number] = 'recent';
}

// --- Salidas ------------------------------------------------------------------

export class SenseDto {
  @ApiProperty()
  meaning!: string;

  @ApiProperty({ enum: PARTS_OF_SPEECH, required: false })
  partOfSpeech?: PartOfSpeech;

  @ApiProperty({ enum: REGISTERS, required: false })
  register?: LanguageRegister;

  @ApiProperty({ required: false })
  note?: string;
}

export class ReviewSummaryDto {
  @ApiProperty({ enum: Object.values(ReviewStatus) })
  status!: ReviewStatus;

  @ApiProperty()
  step!: number;

  @ApiProperty({ format: 'date-time' })
  nextReviewAt!: string;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  lastReviewedAt!: string | null;

  @ApiProperty()
  reviewCount!: number;

  @ApiProperty()
  correctCount!: number;
}

export class VocabularyItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  term!: string;

  @ApiProperty()
  meaning!: string;

  @ApiProperty()
  learningLanguage!: string;

  @ApiProperty()
  nativeLanguage!: string;

  @ApiProperty({ enum: PARTS_OF_SPEECH, nullable: true })
  partOfSpeech!: PartOfSpeech | null;

  @ApiProperty({ enum: REGISTERS, nullable: true })
  register!: LanguageRegister | null;

  @ApiProperty({ type: [SenseDto] })
  senses!: SenseDto[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Definición en el idioma que se aprende (PRD-03): pista de los huecos más avanzados.',
  })
  definition!: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes!: string | null;

  @ApiProperty({ enum: LOOKUP_DIRECTIONS })
  lookupDirection!: LookupDirection;

  @ApiProperty({ enum: ['provider', 'demo', 'manual'], description: 'La interfaz muestra "Modo demo" si es demo.' })
  origin!: 'provider' | 'demo' | 'manual';

  @ApiProperty()
  archived!: boolean;

  @ApiProperty({ type: ReviewSummaryDto, nullable: true })
  review!: ReviewSummaryDto | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class ExampleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  sentence!: string;

  @ApiProperty({ nullable: true, type: String })
  translation!: string | null;

  @ApiProperty()
  position!: number;

  @ApiProperty({ enum: ['provider', 'demo', 'manual'] })
  origin!: 'provider' | 'demo' | 'manual';
}

export class AttemptSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  answeredAt!: string;

  @ApiProperty()
  isCorrect!: boolean;

  @ApiProperty({ enum: ['again', 'hard', 'good', 'easy'] })
  grade!: string;

  @ApiProperty({ enum: ['multiple_choice', 'cloze', 'meaning_in_context', 'recall'] })
  exerciseType!: string;
}

export class VocabularyDetailDto extends VocabularyItemDto {
  @ApiProperty({ type: [ExampleDto] })
  examples!: ExampleDto[];

  @ApiProperty({ type: [AttemptSummaryDto], description: 'Últimos 20 intentos, el más reciente primero.' })
  recentAttempts!: AttemptSummaryDto[];
}

export class PageMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  total!: number;
}

export class VocabularyListDto {
  @ApiProperty({ type: [VocabularyItemDto] })
  data!: VocabularyItemDto[];

  @ApiProperty({ type: PageMetaDto })
  meta!: PageMetaDto;
}
