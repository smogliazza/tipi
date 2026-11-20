import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { Errors, type ErrorDetail } from '../../common/errors/app-error';
import { normalizeTerm } from '../../common/text/normalize-term';
import { AppConfig } from '../../config/app-config';
import { Prisma, type User } from '../../generated/prisma/client';
import type { LookupDirection } from '../../generated/prisma/enums';
import { LanguageServiceClient } from '../../integrations/language-service/language-service.client';
import { LanguageServiceError } from '../../integrations/language-service/language-service.errors';
import type { TranslationData } from '../../integrations/language-service/language-service.types';
import { PrismaService } from '../../prisma/prisma.service';
import type { SaveHintDto, TranslateDto, TranslationResponseDto, TranslationResultDto } from './dto/translation.dto';

export const TRANSLATION_SCHEMA_VERSION = 'translation-v1';
/** Solo se cachean consultas cortas: minimiza la retención de texto (docs/database/schema.md). */
export const CACHE_MAX_QUERY_CHARS = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SENSES = 4;
const MAX_EXAMPLES = 3;

/** Resultado tal como se guarda en `translation_cache.result` (camelCase, translation-v1). */
export function toResult(data: TranslationData): TranslationResultDto {
  return {
    sourceText: data.source_text,
    sourceLanguage: data.source_language,
    targetLanguage: data.target_language,
    primaryTranslation: data.primary_translation,
    ...(data.definition ? { definition: data.definition } : {}),
    partOfSpeech: data.part_of_speech,
    register: data.register,
    senses: data.senses.map((sense) => ({
      meaning: sense.meaning,
      ...(sense.part_of_speech ? { partOfSpeech: sense.part_of_speech } : {}),
      ...(sense.register ? { register: sense.register } : {}),
      ...(sense.note ? { note: sense.note } : {}),
      ...(sense.definition ? { definition: sense.definition } : {}),
    })),
    examples: data.examples.map((example) => ({ sentence: example.sentence, translation: example.translation })),
  };
}

interface Pair {
  direction: LookupDirection | null;
  learning: string;
  native: string;
}

/**
 * Traducciones (`POST /translations`). NestJS decide los parámetros pedagógicos,
 * valida la respuesta del servicio lingüístico (en el cliente, con Ajv), la cachea
 * sin datos del usuario y precalcula cómo se guardaría (ADR-0008).
 */
@Injectable()
export class TranslationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly languageService: LanguageServiceClient,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async translate(user: User, input: TranslateDto, requestId: string): Promise<TranslationResponseDto> {
    const preferences = await this.prisma.userPreference.findUnique({ where: { userId: user.id } });
    const pair = await this.resolvePair(
      input.sourceLanguage,
      input.targetLanguage,
      preferences?.nativeLanguageCode ?? 'es',
      preferences?.learningLanguageCode ?? 'en',
    );
    const text = input.text.normalize('NFC').replace(/\s+/gu, ' ').trim();
    const query = normalizeTerm(text, input.sourceLanguage);
    if (!query) {
      throw Errors.validation([{ field: 'text', issue: 'matches' }]);
    }

    const cacheable = query.length <= CACHE_MAX_QUERY_CHARS;
    const info = await this.languageService.getProviderInfo();
    const now = this.clock.now();
    const key = {
      sourceLanguageCode: input.sourceLanguage,
      targetLanguageCode: input.targetLanguage,
      examplesLanguageCode: pair.learning,
      queryNormalized: query,
      schemaVersion: TRANSLATION_SCHEMA_VERSION,
    };

    if (cacheable && info) {
      const hit = await this.prisma.translationCache.findFirst({
        where: { ...key, provider: info.translationAdapter, expiresAt: { gt: now } },
      });
      if (hit) {
        await this.prisma.translationCache.update({
          where: { id: hit.id },
          data: { hitCount: { increment: 1 }, lastHitAt: now },
        });
        const result = hit.result as unknown as TranslationResultDto;
        return this.respond(
          { ...result, sourceText: text },
          hit.provider === 'demo' ? 'demo' : 'live',
          true,
          user,
          pair,
        );
      }
    }

    let envelope;
    try {
      envelope = await this.languageService.translate(
        {
          request_id: requestId,
          text,
          source_language: input.sourceLanguage,
          target_language: input.targetLanguage,
          max_senses: MAX_SENSES,
          max_examples: MAX_EXAMPLES,
          examples_language: pair.learning,
          learner_level: preferences?.proficiencyLevel ?? null,
        },
        { requestId, userId: user.id },
      );
    } catch (error) {
      throw error instanceof LanguageServiceError ? error.toPublicError() : error;
    }

    const result = toResult(envelope.data);
    if (cacheable) {
      await this.store(key, envelope.usage.provider, envelope.usage.model, result, now);
    }
    return this.respond(result, envelope.mode, false, user, pair);
  }

  private async store(
    key: {
      sourceLanguageCode: string;
      targetLanguageCode: string;
      examplesLanguageCode: string;
      queryNormalized: string;
      schemaVersion: string;
    },
    provider: string,
    model: string | null,
    result: TranslationResultDto,
    now: Date,
  ): Promise<void> {
    const expiresAt = new Date(now.getTime() + this.config.env.TRANSLATION_CACHE_TTL_DAYS * DAY_MS);
    const json = result as unknown as Prisma.InputJsonValue;
    try {
      await this.prisma.translationCache.upsert({
        where: {
          sourceLanguageCode_targetLanguageCode_examplesLanguageCode_queryNormalized_provider_schemaVersion: {
            ...key,
            provider,
          },
        },
        create: { ...key, provider, model, result: json, expiresAt },
        update: { model, result: json, expiresAt, createdAt: now, hitCount: 0, lastHitAt: null },
      });
    } catch (error) {
      // Dos traducciones simultáneas de lo mismo: gana la primera, el resultado es equivalente.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    }
  }

  private async respond(
    result: TranslationResultDto,
    mode: 'live' | 'demo',
    cached: boolean,
    user: User,
    pair: Pair,
  ): Promise<TranslationResponseDto> {
    return { ...result, mode, cached, saveHint: await this.saveHint(result, user, pair) };
  }

  /** Término en el idioma que se aprende y significado en el nativo (ADR-0008). */
  private async saveHint(result: TranslationResultDto, user: User, pair: Pair): Promise<SaveHintDto | null> {
    if (!pair.direction) return null;
    const term = pair.direction === 'to_native' ? result.sourceText : result.primaryTranslation;
    const meaning = pair.direction === 'to_native' ? result.primaryTranslation : result.sourceText;
    const existing = await this.prisma.vocabularyItem.findFirst({
      where: {
        userId: user.id,
        learningLanguageCode: pair.learning,
        nativeLanguageCode: pair.native,
        termNormalized: normalizeTerm(term, pair.learning),
      },
      select: { id: true },
    });
    return {
      lookupDirection: pair.direction,
      term,
      meaning,
      learningLanguage: pair.learning,
      nativeLanguage: pair.native,
      alreadySavedId: existing?.id ?? null,
    };
  }

  private async resolvePair(source: string, target: string, native: string, learning: string): Promise<Pair> {
    const details: ErrorDetail[] = [];
    if (source === target) {
      details.push({ field: 'targetLanguage', issue: 'same_as_source_language' });
    }
    const enabled = await this.prisma.language.findMany({
      where: { code: { in: [source, target] }, isEnabled: true },
      select: { code: true },
    });
    const codes = new Set(enabled.map((language) => language.code));
    if (!codes.has(source)) details.push({ field: 'sourceLanguage', issue: 'language_not_available' });
    if (!codes.has(target)) details.push({ field: 'targetLanguage', issue: 'language_not_available' });
    if (details.length === 0 && ![native, learning].some((code) => code === source || code === target)) {
      details.push({ field: 'targetLanguage', issue: 'not_user_language' });
    }
    if (details.length > 0) {
      throw Errors.validation(details, 'Elegí idiomas disponibles: uno tiene que ser tu idioma o el que aprendés.');
    }
    if (target === native) return { direction: 'to_native', learning: source, native };
    if (source === native) return { direction: 'to_learning', learning: target, native };
    // Ninguno es el nativo: se traduce, pero no hay significado en el idioma nativo para guardar.
    return { direction: null, learning: source === learning ? source : target, native };
  }
}
