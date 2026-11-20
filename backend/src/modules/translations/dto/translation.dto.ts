import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
import { LanguageRegister, LookupDirection, PartOfSpeech } from '../../../generated/prisma/enums';

const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const NOT_BLANK = /\S/;

export class TranslateDto {
  @ApiProperty({ minLength: 1, maxLength: 200, example: 'bark' })
  @IsString()
  @MaxLength(200)
  @Matches(NOT_BLANK)
  text!: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @Matches(LANGUAGE_CODE)
  sourceLanguage!: string;

  @ApiProperty({ example: 'es' })
  @IsString()
  @Matches(LANGUAGE_CODE)
  targetLanguage!: string;
}

export class TranslationSenseDto {
  @ApiProperty({ example: 'corteza (de un árbol)' })
  meaning!: string;

  @ApiProperty({ enum: Object.values(PartOfSpeech), required: false })
  partOfSpeech?: PartOfSpeech;

  @ApiProperty({ enum: Object.values(LanguageRegister), required: false })
  register?: LanguageRegister;

  @ApiProperty({ required: false })
  note?: string;

  @ApiProperty({
    required: false,
    example: 'the hard outer covering of a tree',
    description: 'Definición de este sentido en el idioma que se aprende (PRD-03).',
  })
  definition?: string;
}

export class TranslationExampleDto {
  @ApiProperty({ example: 'Dogs bark when strangers come near.', description: 'En el idioma que se aprende.' })
  sentence!: string;

  @ApiProperty({ example: 'Los perros ladran cuando se acercan desconocidos.' })
  translation!: string;
}

export class SaveHintDto {
  @ApiProperty({ enum: Object.values(LookupDirection) })
  lookupDirection!: LookupDirection;

  @ApiProperty({ description: 'En el idioma que se aprende.', example: 'bark' })
  term!: string;

  @ApiProperty({ description: 'En el idioma nativo.', example: 'ladrar' })
  meaning!: string;

  @ApiProperty({ example: 'en' })
  learningLanguage!: string;

  @ApiProperty({ example: 'es' })
  nativeLanguage!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Si ya está guardada, su id.' })
  alreadySavedId!: string | null;
}

export class TranslationResultDto {
  @ApiProperty()
  sourceText!: string;

  @ApiProperty()
  sourceLanguage!: string;

  @ApiProperty()
  targetLanguage!: string;

  @ApiProperty({ example: 'ladrar' })
  primaryTranslation!: string;

  @ApiProperty({
    required: false,
    example: 'to make the short, loud sound that a dog makes',
    description:
      'Definición breve en el idioma que se aprende, de la palabra en ese idioma (PRD-03). Falta en ' +
      'traducciones guardadas antes de esa versión o si no pasó las reglas de calidad.',
  })
  definition?: string;

  @ApiProperty({ enum: Object.values(PartOfSpeech), nullable: true })
  partOfSpeech!: PartOfSpeech | null;

  @ApiProperty({ enum: Object.values(LanguageRegister), nullable: true })
  register!: LanguageRegister | null;

  @ApiProperty({ type: [TranslationSenseDto] })
  senses!: TranslationSenseDto[];

  @ApiProperty({ type: [TranslationExampleDto] })
  examples!: TranslationExampleDto[];
}

export class TranslationResponseDto extends TranslationResultDto {
  @ApiProperty({ enum: ['live', 'demo'], description: 'La interfaz muestra "Modo demo" si es demo.' })
  mode!: 'live' | 'demo';

  @ApiProperty({ description: 'Resultado servido desde la caché de traducciones.' })
  cached!: boolean;

  @ApiProperty({
    type: SaveHintDto,
    nullable: true,
    description:
      'Cómo se guardaría (ADR-0008). `null` si ninguno de los dos idiomas es el nativo del usuario ' +
      '(por ejemplo, en → fr con nativo es): no hay un significado en el idioma nativo para guardar.',
  })
  saveHint!: SaveHintDto | null;
}
