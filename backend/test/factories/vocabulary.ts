import type { ReviewStatus } from '../../src/generated/prisma/enums';
import type { User } from '../../src/generated/prisma/client';
import { normalizeTerm } from '../../src/common/text/normalize-term';
import type { TestApp } from '../support/test-app';

export interface WordOptions {
  term: string;
  meaning: string;
  examples?: string[];
  step?: number;
  status?: ReviewStatus;
  nextReviewAt: Date;
  archived?: boolean;
  learningLanguage?: string;
  nativeLanguage?: string;
}

/** Palabra guardada con su estado de repaso, directamente en la base. */
export async function createWord(t: TestApp, user: User, options: WordOptions): Promise<string> {
  const learning = options.learningLanguage ?? 'en';
  const item = await t.prisma.vocabularyItem.create({
    data: {
      userId: user.id,
      learningLanguageCode: learning,
      nativeLanguageCode: options.nativeLanguage ?? 'es',
      term: options.term,
      termNormalized: normalizeTerm(options.term, learning),
      meaning: options.meaning,
      lookupDirection: 'to_native',
      origin: 'manual',
      archivedAt: options.archived ? new Date('2026-10-01T00:00:00Z') : null,
      examples: {
        createMany: {
          data: (options.examples ?? []).map((sentence, position) => ({
            sentence,
            position,
            origin: 'manual' as const,
          })),
        },
      },
    },
  });
  await t.prisma.reviewState.create({
    data: {
      vocabularyItemId: item.id,
      userId: user.id,
      step: options.step ?? 0,
      status: options.status ?? 'new',
      nextReviewAt: options.nextReviewAt,
      isSuspended: options.archived ?? false,
    },
  });
  return item.id;
}
