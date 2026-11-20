import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ContentOrigin, ExerciseType, PracticeSessionStatus, ReviewGrade } from '../../../generated/prisma/enums';

// --- Entradas -----------------------------------------------------------------

export class CreatePracticeSessionDto {
  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: 20,
    description: 'Cantidad de palabras. Nunca supera `sessionSize` de las preferencias.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  size?: number;

  @ApiProperty({
    required: false,
    default: false,
    description: 'Si hay menos de 5 vencidas, completar hasta 5 con las próximas a vencer (práctica extra).',
  })
  @IsOptional()
  @IsBoolean()
  includeExtra?: boolean;

  @ApiProperty({
    required: false,
    example: 'en',
    description: 'Practicar solo las palabras de este idioma (ADR-0020). Sin él, todas.',
  })
  @IsOptional()
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/)
  learningLanguage?: string;
}

export class CreateAttemptDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sessionItemId!: string;

  @ApiProperty({
    maxLength: 500,
    description:
      'Opción múltiple: id de la opción (`a`–`d`). Huecos: lo escrito. Recuerdo: la autoevaluación ' +
      '(`again`, `hard`, `good`, `easy`).',
  })
  @IsString()
  @MaxLength(500)
  answer!: string;

  @ApiProperty({ required: false, minimum: 0, maximum: 3_600_000, description: 'Tiempo de respuesta en ms.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3_600_000)
  responseMs?: number;

  @ApiProperty({ format: 'uuid', description: 'Generada por el cliente; un reintento con la misma clave no duplica.' })
  @IsUUID()
  idempotencyKey!: string;

  @ApiProperty({
    required: false,
    description:
      'Se tocó «Ver en español» en un hueco con definición (PRD-03). Si es correcta, cuenta como `hard` ' +
      'y no se puede cambiar la calificación. En otros ejercicios se ignora.',
  })
  @IsOptional()
  @IsBoolean()
  hintRevealed?: boolean;
}

export const ADJUSTABLE_GRADES = ['hard', 'good', 'easy'] as const;

export class AdjustGradeDto {
  @ApiProperty({ enum: ADJUSTABLE_GRADES })
  @IsIn(ADJUSTABLE_GRADES)
  grade!: (typeof ADJUSTABLE_GRADES)[number];
}

// --- Salidas ------------------------------------------------------------------

export class SessionProgressDto {
  @ApiProperty()
  answered!: number;

  @ApiProperty()
  planned!: number;

  @ApiProperty()
  correct!: number;

  @ApiProperty()
  completed!: boolean;
}

export class AttemptResultDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty()
  isCorrect!: boolean;

  @ApiProperty({ description: 'Respuesta esperada (texto de la opción correcta, palabra del hueco o significado).' })
  expected!: string;

  @ApiProperty()
  explanation!: string;

  @ApiProperty({ example: 'Casi. Era «bark».' })
  feedback!: string;

  @ApiProperty({ enum: Object.values(ReviewGrade) })
  grade!: ReviewGrade;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: '`null` en práctica extra.' })
  nextReviewAt!: string | null;

  @ApiProperty({ description: 'Se puede cambiar a "Me costó" o "Fácil" (correcta y con efecto en el repaso).' })
  canAdjustGrade!: boolean;

  @ApiProperty({ type: SessionProgressDto, nullable: true })
  session!: SessionProgressDto | null;
}

export class OptionDto {
  @ApiProperty({ example: 'a' })
  id!: string;

  @ApiProperty({ example: 'ladrar' })
  text!: string;
}

export class ExercisePromptDto {
  @ApiProperty()
  instruction!: string;

  @ApiProperty({ required: false, description: 'Frase de contexto (en `cloze`, con el hueco `____`).' })
  context?: string;

  @ApiProperty({ type: [OptionDto], required: false, description: 'Opción múltiple y significado en contexto.' })
  options?: OptionDto[];

  @ApiProperty({ required: false, description: 'Pista (huecos).' })
  hint?: string;

  @ApiProperty({
    required: false,
    enum: ['translation', 'definition'],
    description: 'Qué es la pista (PRD-03): la traducción, o la definición en el idioma que se aprende.',
  })
  hintKind?: 'translation' | 'definition';

  @ApiProperty({ required: false, example: 'en', description: 'Idioma de la pista, para `lang`.' })
  hintLanguage?: string;

  @ApiProperty({
    required: false,
    description:
      'Solo con `hintKind: "definition"`: la traducción para «Ver en español». Si se usa, mandar ' +
      '`hintRevealed: true` al responder (una correcta cuenta como `hard`).',
  })
  translationHint?: string;

  @ApiProperty({ required: false, description: 'Término a recordar (recuerdo).' })
  term?: string;
}

export class SessionVocabularyDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  term!: string;

  @ApiProperty()
  learningLanguage!: string;

  @ApiProperty()
  nativeLanguage!: string;
}

export class ItemResultDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty()
  isCorrect!: boolean;

  @ApiProperty({ type: String, nullable: true })
  userAnswer!: string | null;

  @ApiProperty()
  expected!: string;

  @ApiProperty()
  explanation!: string;

  @ApiProperty({ enum: Object.values(ReviewGrade) })
  grade!: ReviewGrade;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  nextReviewAt!: string | null;
}

export class SessionItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  position!: number;

  @ApiProperty({ enum: Object.values(ExerciseType) })
  type!: ExerciseType;

  @ApiProperty({
    enum: Object.values(ContentOrigin),
    description: '`fallback`: "Ejercicio simple" (sin IA). `demo`: "Modo demo".',
  })
  origin!: ContentOrigin;

  @ApiProperty({ description: 'Práctica extra: no cambia la programación de la palabra.' })
  isExtraPractice!: boolean;

  @ApiProperty({ type: SessionVocabularyDto })
  vocabulary!: SessionVocabularyDto;

  @ApiProperty({ type: ExercisePromptDto })
  prompt!: ExercisePromptDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Solo en `recall`: el significado, que se muestra antes de autoevaluarse (la evaluación es de la persona).',
  })
  reveal!: string | null;

  @ApiProperty()
  answered!: boolean;

  @ApiProperty({ description: 'Ya reportaste este ejercicio ("Este ejercicio está mal").' })
  reported!: boolean;

  @ApiProperty({ type: ItemResultDto, nullable: true, description: 'Solo en ítems ya respondidos.' })
  result!: ItemResultDto | null;
}

export class PracticeSessionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Object.values(PracticeSessionStatus) })
  status!: PracticeSessionStatus;

  @ApiProperty()
  plannedCount!: number;

  @ApiProperty()
  answeredCount!: number;

  @ApiProperty()
  correctCount!: number;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiProperty({ type: [SessionItemDto] })
  items!: SessionItemDto[];
}

export class PracticeSessionEnvelopeDto {
  @ApiProperty({ type: PracticeSessionDto, nullable: true })
  session!: PracticeSessionDto | null;

  @ApiProperty({
    enum: ['nothing_due'],
    required: false,
    description: 'Presente cuando no se creó una sesión porque no hay nada para practicar.',
  })
  reason?: 'nothing_due';

  @ApiProperty({ type: String, format: 'date-time', nullable: true, required: false })
  nextDueAt?: string | null;
}

export class SummaryItemDto {
  @ApiProperty({ format: 'uuid' })
  vocabularyId!: string;

  @ApiProperty()
  term!: string;

  @ApiProperty()
  answered!: boolean;

  @ApiProperty({ type: Boolean, nullable: true })
  isCorrect!: boolean | null;

  @ApiProperty({ enum: Object.values(ReviewGrade), nullable: true })
  grade!: ReviewGrade | null;

  @ApiProperty()
  isExtraPractice!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Próxima revisión actual.' })
  nextReviewAt!: string | null;
}

export class SessionSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Object.values(PracticeSessionStatus) })
  status!: PracticeSessionStatus;

  @ApiProperty()
  plannedCount!: number;

  @ApiProperty()
  answeredCount!: number;

  @ApiProperty()
  correctCount!: number;

  @ApiProperty({ type: [SummaryItemDto] })
  items!: SummaryItemDto[];
}
