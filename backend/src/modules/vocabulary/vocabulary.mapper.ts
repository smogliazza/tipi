import type { Prisma } from '../../generated/prisma/client';
import type {
  ReviewSummaryDto,
  SenseDto,
  SenseInputDto,
  VocabularyDetailDto,
  VocabularyItemDto,
} from './dto/vocabulary.dto';

export const itemInclude = { reviewState: true } satisfies Prisma.VocabularyItemInclude;
export const detailInclude = {
  reviewState: true,
  examples: { orderBy: { position: 'asc' } },
  reviewAttempts: { orderBy: { answeredAt: 'desc' }, take: 20 },
} satisfies Prisma.VocabularyItemInclude;

type ItemRow = Prisma.VocabularyItemGetPayload<{ include: typeof itemInclude }>;
type DetailRow = Prisma.VocabularyItemGetPayload<{ include: typeof detailInclude }>;

/** `senses` es JSONB validado al escribir; al leer se toma solo lo conocido. */
function toSenses(value: Prisma.JsonValue): SenseDto[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((raw) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || typeof raw.meaning !== 'string') {
      return [];
    }
    const sense: SenseDto = { meaning: raw.meaning };
    if (typeof raw.partOfSpeech === 'string') sense.partOfSpeech = raw.partOfSpeech as SenseDto['partOfSpeech'];
    if (typeof raw.register === 'string') sense.register = raw.register as SenseDto['register'];
    if (typeof raw.note === 'string') sense.note = raw.note;
    return [sense];
  });
}

export function sensesToJson(senses: SenseInputDto[]): Prisma.InputJsonArray {
  return senses.map((sense) => ({
    meaning: sense.meaning.trim(),
    ...(sense.partOfSpeech ? { partOfSpeech: sense.partOfSpeech } : {}),
    ...(sense.register ? { register: sense.register } : {}),
    ...(sense.note ? { note: sense.note.trim() } : {}),
  }));
}

function toReview(row: ItemRow): ReviewSummaryDto | null {
  const state = row.reviewState;
  if (!state) {
    return null;
  }
  return {
    status: state.status,
    step: state.step,
    nextReviewAt: state.nextReviewAt.toISOString(),
    lastReviewedAt: state.lastReviewedAt?.toISOString() ?? null,
    reviewCount: state.reviewCount,
    correctCount: state.correctCount,
  };
}

export function toItemDto(row: ItemRow): VocabularyItemDto {
  return {
    id: row.id,
    term: row.term,
    meaning: row.meaning,
    learningLanguage: row.learningLanguageCode,
    nativeLanguage: row.nativeLanguageCode,
    partOfSpeech: row.partOfSpeech,
    register: row.register,
    senses: toSenses(row.senses),
    definition: row.definition,
    notes: row.notes,
    lookupDirection: row.lookupDirection,
    origin: row.origin as VocabularyItemDto['origin'],
    archived: row.archivedAt !== null,
    review: toReview(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toDetailDto(row: DetailRow): VocabularyDetailDto {
  return {
    ...toItemDto(row),
    examples: row.examples.map((example) => ({
      id: example.id,
      sentence: example.sentence,
      translation: example.translation,
      position: example.position,
      origin: example.origin as 'provider' | 'demo' | 'manual',
    })),
    recentAttempts: row.reviewAttempts.map((attempt) => ({
      id: attempt.id,
      answeredAt: attempt.answeredAt.toISOString(),
      isCorrect: attempt.isCorrect,
      grade: attempt.grade,
      exerciseType: attempt.exerciseType,
    })),
  };
}
