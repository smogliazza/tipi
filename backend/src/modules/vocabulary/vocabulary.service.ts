import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { Errors, type ErrorDetail } from '../../common/errors/app-error';
import { normalizeTerm } from '../../common/text/normalize-term';
import { endOfLocalDay } from '../../common/time/time-zone';
import { AppConfig } from '../../config/app-config';
import { Prisma, type User } from '../../generated/prisma/client';
import type { ContentOrigin } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { TRANSLATION_SCHEMA_VERSION } from '../translations/translations.service';
import type {
  CreateVocabularyDto,
  ExampleInputDto,
  ListVocabularyQueryDto,
  UpdateVocabularyDto,
  VocabularyDetailDto,
  VocabularyItemDto,
  VocabularyListDto,
} from './dto/vocabulary.dto';
import { detailInclude, itemInclude, sensesToJson, toDetailDto, toItemDto } from './vocabulary.mapper';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Violación de una restricción única (la del término es la única posible al crear). */
function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

interface VerifiedOrigin {
  origin: ContentOrigin;
  provider: string | null;
  model: string | null;
  /** Frases de ejemplo que devolvió esa traducción (solo esas heredan el origen). */
  sentences: Set<string>;
  /** Definición del sentido elegido, tomada de la caché (PRD-03): nunca la manda el cliente al crear. */
  definition: string | null;
}

const MANUAL: VerifiedOrigin = {
  origin: 'manual',
  provider: null,
  model: null,
  sentences: new Set(),
  definition: null,
};

function examplesData(
  examples: ExampleInputDto[],
  verified: VerifiedOrigin = MANUAL,
): Prisma.VocabularyExampleCreateManyVocabularyItemInput[] {
  return examples.map((example, position) => {
    const sentence = example.sentence.trim();
    const fromTranslation = verified.origin !== 'manual' && verified.sentences.has(sentence);
    return {
      sentence,
      translation: example.translation?.trim() || null,
      position,
      origin: fromTranslation ? verified.origin : 'manual',
      provider: fromTranslation ? verified.provider : null,
      model: fromTranslation ? verified.model : null,
    };
  });
}

/**
 * Definición al editar (PRD-03): la que manda la persona (vacía = sin definición), o, si cambió el
 * significado y no mandó una, se borra (describía el anterior) y se vuelve a pedir con los ejercicios.
 */
function definitionUpdate(input: UpdateVocabularyDto, meaningChanged: boolean): Prisma.VocabularyItemUpdateInput {
  if (input.definition !== undefined) {
    return { definition: input.definition?.trim() || null };
  }
  return meaningChanged ? { definition: null, definitionRequestedAt: null } : {};
}

/**
 * Vocabulario del usuario (término en el idioma que aprende + significado en el nativo,
 * ADR-0008). Toda consulta filtra por el usuario autenticado: un recurso ajeno es 404.
 */
@Injectable()
export class VocabularyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async create(user: User, input: CreateVocabularyDto): Promise<VocabularyItemDto> {
    await this.assertLanguages(input.learningLanguage, input.nativeLanguage);
    const now = this.clock.now();
    const termNormalized = normalizeTerm(input.term, input.learningLanguage);
    const verified = input.origin === 'manual' ? MANUAL : await this.verifyOrigin(input, now);
    const firstInterval = this.config.env.SRS_LADDER[0] ?? 0;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const item = await tx.vocabularyItem.create({
          data: {
            userId: user.id,
            learningLanguageCode: input.learningLanguage,
            nativeLanguageCode: input.nativeLanguage,
            term: input.term.trim(),
            termNormalized,
            meaning: input.meaning.trim(),
            partOfSpeech: input.partOfSpeech ?? null,
            register: input.register ?? null,
            senses: sensesToJson(input.senses ?? []),
            definition: verified.definition,
            notes: input.notes?.trim() || null,
            lookupDirection: input.lookupDirection,
            origin: verified.origin,
            provider: verified.provider,
            model: verified.model,
            examples: { createMany: { data: examplesData(input.examples ?? [], verified) } },
          },
        });
        // Al guardar: escalón 0, estado `new`, primera revisión tras el primer intervalo
        // de la escalera (docs/domain/spaced-repetition.md#al-guardar-una-palabra).
        await tx.reviewState.create({
          data: {
            vocabularyItemId: item.id,
            userId: user.id,
            status: 'new',
            step: 0,
            nextReviewAt: new Date(now.getTime() + firstInterval),
          },
        });
        return tx.vocabularyItem.findUniqueOrThrow({ where: { id: item.id }, include: itemInclude });
      });
      return toItemDto(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.prisma.vocabularyItem.findFirst({
          where: {
            userId: user.id,
            learningLanguageCode: input.learningLanguage,
            nativeLanguageCode: input.nativeLanguage,
            termNormalized,
          },
          select: { id: true },
        });
        if (existing) {
          throw Errors.vocabularyAlreadyExists(existing.id);
        }
      }
      throw error;
    }
  }

  async list(user: User, query: ListVocabularyQueryDto): Promise<VocabularyListDto> {
    const now = this.clock.now();
    const where: Prisma.VocabularyItemWhereInput = { userId: user.id };
    const and: Prisma.VocabularyItemWhereInput[] = [];

    if (query.learningLanguage) where.learningLanguageCode = query.learningLanguage;
    if (query.nativeLanguage) where.nativeLanguageCode = query.nativeLanguage;
    // Prisma no escapa los comodines de LIKE: se escapan para buscar el texto literal.
    const search = query.q?.trim().replace(/[\\%_]/g, '\\$&');
    if (search) {
      and.push({
        OR: [
          { term: { contains: search, mode: 'insensitive' } },
          { meaning: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.status === 'archived') {
      and.push({ archivedAt: { not: null } });
    } else if (query.status) {
      and.push({ archivedAt: null, reviewState: { status: query.status } });
    }
    if (query.due) {
      const bound =
        query.due === 'overdue'
          ? now
          : query.due === 'today'
            ? endOfLocalDay(now, user.timezone)
            : new Date(now.getTime() + WEEK_MS);
      and.push({ archivedAt: null, reviewState: { nextReviewAt: { lte: bound } } });
    }
    if (and.length > 0) where.AND = and;

    const orderBy: Prisma.VocabularyItemOrderByWithRelationInput[] =
      query.sort === 'alphabetical'
        ? [{ termNormalized: 'asc' }, { id: 'asc' }]
        : query.sort === 'next_review'
          ? [{ reviewState: { nextReviewAt: 'asc' } }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.vocabularyItem.findMany({
        where,
        orderBy,
        include: itemInclude,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.vocabularyItem.count({ where }),
    ]);
    return { data: rows.map(toItemDto), meta: { page: query.page, pageSize: query.pageSize, total } };
  }

  async get(user: User, id: string): Promise<VocabularyDetailDto> {
    const row = await this.prisma.vocabularyItem.findFirst({ where: { id, userId: user.id }, include: detailInclude });
    if (!row) {
      throw Errors.notFound('No encontramos esa palabra.');
    }
    return toDetailDto(row);
  }

  async update(user: User, id: string, input: UpdateVocabularyDto): Promise<VocabularyDetailDto> {
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.vocabularyItem.findFirst({
        where: { id, userId: user.id },
        select: { id: true, meaning: true, nativeLanguageCode: true },
      });
      if (!existing) {
        throw Errors.notFound('No encontramos esa palabra.');
      }
      const meaningChanged =
        input.meaning !== undefined &&
        normalizeTerm(input.meaning, existing.nativeLanguageCode) !==
          normalizeTerm(existing.meaning, existing.nativeLanguageCode);
      await tx.vocabularyItem.update({
        where: { id },
        data: {
          ...(input.meaning !== undefined ? { meaning: input.meaning.trim() } : {}),
          ...definitionUpdate(input, meaningChanged),
          ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
          ...(input.senses !== undefined ? { senses: sensesToJson(input.senses) } : {}),
          ...(input.archived !== undefined ? { archivedAt: input.archived ? now : null } : {}),
        },
      });
      if (meaningChanged) {
        // Los ejercicios guardados practican el significado anterior: se retiran (no se borran,
        // las respuestas pasadas los siguen referenciando) y la próxima práctica genera nuevos.
        await tx.exercise.updateMany({ where: { vocabularyItemId: id, retiredAt: null }, data: { retiredAt: now } });
      }
      if (input.examples !== undefined) {
        await tx.vocabularyExample.deleteMany({ where: { vocabularyItemId: id } });
        await tx.vocabularyExample.createMany({
          data: examplesData(input.examples).map((example) => ({ ...example, vocabularyItemId: id })),
        });
      }
      if (input.archived !== undefined) {
        // `is_suspended` excluye la palabra del índice parcial de pendientes.
        await tx.reviewState.updateMany({ where: { vocabularyItemId: id }, data: { isSuspended: input.archived } });
      }
    });
    return this.get(user, id);
  }

  async remove(user: User, id: string): Promise<void> {
    const result = await this.prisma.vocabularyItem.deleteMany({ where: { id, userId: user.id } });
    if (result.count === 0) {
      throw Errors.notFound('No encontramos esa palabra.');
    }
  }

  /**
   * Origen real de una palabra que dice venir de una traducción: busca en la caché la
   * traducción que la produjo (misma dirección y término; el significado es la traducción
   * principal o uno de sus otros sentidos). Sin coincidencia (consulta larga no cacheada,
   * entrada vencida o contenido editado), es `manual`. Los ejemplos de la traducción ilustran
   * la traducción principal: si se eligió otro sentido, no heredan el origen.
   */
  private async verifyOrigin(input: CreateVocabularyDto, now: Date): Promise<VerifiedOrigin> {
    const toNative = input.lookupDirection === 'to_native';
    const [source, target] = toNative
      ? [input.learningLanguage, input.nativeLanguage]
      : [input.nativeLanguage, input.learningLanguage];
    const [queried, translated] = toNative ? [input.term, input.meaning] : [input.meaning, input.term];
    const entries = await this.prisma.translationCache.findMany({
      where: {
        sourceLanguageCode: source,
        targetLanguageCode: target,
        examplesLanguageCode: input.learningLanguage,
        queryNormalized: normalizeTerm(queried, source),
        schemaVersion: TRANSLATION_SCHEMA_VERSION,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    const expected = normalizeTerm(translated, target);
    for (const entry of entries) {
      const result = entry.result as {
        primaryTranslation?: unknown;
        definition?: unknown;
        senses?: Array<{ meaning?: unknown; definition?: unknown }>;
        examples?: Array<{ sentence?: unknown }>;
      };
      const matches = (value: unknown) => typeof value === 'string' && normalizeTerm(value, target) === expected;
      const primary = matches(result.primaryTranslation);
      // Elegir otro sentido solo vale yendo hacia el idioma nativo: ahí los sentidos son significados.
      const sense = !primary && toNative ? (result.senses ?? []).find((s) => matches(s.meaning)) : undefined;
      if (!primary && !sense) {
        continue;
      }
      const definition = primary ? result.definition : sense?.definition;
      const sentences = new Set(
        primary
          ? (result.examples ?? [])
              .map((example) => example.sentence)
              .filter((sentence): sentence is string => typeof sentence === 'string')
          : [],
      );
      return {
        origin: entry.provider === 'demo' ? 'demo' : 'provider',
        provider: entry.provider,
        model: entry.model,
        sentences,
        definition: typeof definition === 'string' && definition.trim() ? definition.trim().slice(0, 300) : null,
      };
    }
    return MANUAL;
  }

  private async assertLanguages(learning: string, native: string): Promise<void> {
    const details: ErrorDetail[] = [];
    if (learning === native) {
      details.push({ field: 'nativeLanguage', issue: 'same_as_learning_language' });
    }
    const enabled = await this.prisma.language.findMany({
      where: { code: { in: [learning, native] }, isEnabled: true },
      select: { code: true },
    });
    const codes = new Set(enabled.map((language) => language.code));
    if (!codes.has(learning)) details.push({ field: 'learningLanguage', issue: 'language_not_available' });
    if (!codes.has(native)) details.push({ field: 'nativeLanguage', issue: 'language_not_available' });
    if (details.length > 0) {
      throw Errors.validation(details);
    }
  }
}
