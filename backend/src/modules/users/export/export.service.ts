import { Injectable } from '@nestjs/common';
import { Clock } from '../../../common/clock';
import type { User } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { toCsv } from './csv';

export const EXPORT_SCHEMA_VERSION = 'tipi-export-v1';

const iso = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;
/** Columnas `time` de PostgreSQL (llegan como fecha del 1970-01-01 en UTC). */
const hhmm = (date: Date | null): string | null => date?.toISOString().slice(11, 16) ?? null;

/**
 * Exportación de los datos de la persona (P1-04, P1-07; docs/security/privacy-and-threat-model.md).
 * Incluye lo que la persona aportó o generó al usar TIPI. No incluye identificadores internos de
 * otras tablas, hashes de sesión, metadatos de proveedores ni la caché de traducciones (no es suya).
 */
@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async json(user: User): Promise<Record<string, unknown>> {
    const userId = user.id;
    const [account, vocabulary, attempts, sessions, reports, devices, pushSubscriptions] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: { preferences: true, oauthAccounts: { select: { provider: true, email: true, createdAt: true } } },
      }),
      this.vocabulary(userId),
      this.prisma.reviewAttempt.findMany({
        where: { userId },
        orderBy: [{ answeredAt: 'asc' }, { id: 'asc' }],
        include: { vocabularyItem: { select: { id: true } } },
      }),
      this.prisma.practiceSession.findMany({ where: { userId }, orderBy: [{ startedAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.exerciseReport.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { exercise: { select: { type: true, vocabularyItemId: true } } },
      }),
      this.prisma.authSession.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { clientType: true, userAgent: true, createdAt: true, lastUsedAt: true, revokedAt: true },
      }),
      this.prisma.pushSubscription.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { endpoint: true, userAgent: true, createdAt: true, lastSuccessAt: true, disabledAt: true },
      }),
    ]);
    const prefs = account.preferences;
    return {
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: this.clock.now().toISOString(),
      account: {
        email: account.email,
        displayName: account.displayName,
        avatarUrl: account.avatarUrl,
        timezone: account.timezone,
        uiLocale: account.uiLocale,
        isDemo: account.isDemo,
        createdAt: iso(account.createdAt),
        lastLoginAt: iso(account.lastLoginAt),
        linkedAccounts: account.oauthAccounts.map((linked) => ({
          provider: linked.provider,
          email: linked.email,
          linkedAt: iso(linked.createdAt),
        })),
      },
      preferences: prefs
        ? {
            nativeLanguage: prefs.nativeLanguageCode,
            learningLanguage: prefs.learningLanguageCode,
            proficiencyLevel: prefs.proficiencyLevel,
            sessionSize: prefs.sessionSize,
            streaksEnabled: prefs.streaksEnabled,
            notificationsEnabled: prefs.notificationsEnabled,
            reminderLocalTime: hhmm(prefs.reminderLocalTime),
            quietHoursStart: hhmm(prefs.quietHoursStart),
            quietHoursEnd: hhmm(prefs.quietHoursEnd),
          }
        : null,
      // `id` solo para relacionar palabras con respuestas y reportes dentro de este archivo.
      vocabulary: vocabulary.map((item) => ({
        id: item.id,
        term: item.term,
        meaning: item.meaning,
        learningLanguage: item.learningLanguageCode,
        nativeLanguage: item.nativeLanguageCode,
        partOfSpeech: item.partOfSpeech,
        register: item.register,
        senses: item.senses,
        definition: item.definition,
        notes: item.notes,
        origin: item.origin,
        examples: item.examples.map((example) => ({ sentence: example.sentence, translation: example.translation })),
        createdAt: iso(item.createdAt),
        updatedAt: iso(item.updatedAt),
        archivedAt: iso(item.archivedAt),
        review: item.reviewState
          ? {
              status: item.reviewState.status,
              step: item.reviewState.step,
              nextReviewAt: iso(item.reviewState.nextReviewAt),
              lastReviewedAt: iso(item.reviewState.lastReviewedAt),
              reviewCount: item.reviewState.reviewCount,
              correctCount: item.reviewState.correctCount,
              lapseCount: item.reviewState.lapseCount,
              isSuspended: item.reviewState.isSuspended,
            }
          : null,
      })),
      reviewAttempts: attempts.map((attempt) => ({
        vocabularyId: attempt.vocabularyItem.id,
        exerciseType: attempt.exerciseType,
        answer: attempt.userAnswer,
        isCorrect: attempt.isCorrect,
        evaluationMethod: attempt.evaluationMethod,
        grade: attempt.grade,
        responseMs: attempt.responseMs,
        affectedSchedule: attempt.affectsSchedule,
        nextReviewAtAfter: iso(attempt.nextReviewAtAfter),
        answeredAt: iso(attempt.answeredAt),
        gradeAdjustedAt: iso(attempt.gradeAdjustedAt),
        hintRevealed: attempt.hintRevealed,
      })),
      practiceSessions: sessions.map((session) => ({
        status: session.status,
        plannedCount: session.plannedCount,
        answeredCount: session.answeredCount,
        correctCount: session.correctCount,
        startedAt: iso(session.startedAt),
        completedAt: iso(session.completedAt),
      })),
      exerciseReports: reports.map((report) => ({
        vocabularyId: report.exercise.vocabularyItemId,
        exerciseType: report.exercise.type,
        reason: report.reason,
        comment: report.comment,
        createdAt: iso(report.createdAt),
      })),
      devices: devices.map((device) => ({
        clientType: device.clientType,
        userAgent: device.userAgent,
        createdAt: iso(device.createdAt),
        lastUsedAt: iso(device.lastUsedAt),
        revokedAt: iso(device.revokedAt),
      })),
      // Solo el servicio de push: la URL completa y las claves funcionan como credencial.
      pushSubscriptions: pushSubscriptions.map((subscription) => ({
        service: new URL(subscription.endpoint).hostname,
        userAgent: subscription.userAgent,
        createdAt: iso(subscription.createdAt),
        lastSuccessAt: iso(subscription.lastSuccessAt),
        disabledAt: iso(subscription.disabledAt),
      })),
    };
  }

  /** Una fila por palabra (también las archivadas), para abrir en una planilla. */
  async csv(user: User): Promise<string> {
    const vocabulary = await this.vocabulary(user.id);
    return toCsv(
      [
        'term',
        'meaning',
        'learning_language',
        'native_language',
        'part_of_speech',
        'definition',
        'notes',
        'examples',
        'status',
        'next_review_at',
        'review_count',
        'correct_count',
        'created_at',
        'archived_at',
      ],
      vocabulary.map((item) => [
        item.term,
        item.meaning,
        item.learningLanguageCode,
        item.nativeLanguageCode,
        item.partOfSpeech,
        item.definition,
        item.notes,
        item.examples.map((example) => example.sentence).join(' | '),
        item.reviewState?.status,
        iso(item.reviewState?.nextReviewAt),
        item.reviewState?.reviewCount,
        item.reviewState?.correctCount,
        iso(item.createdAt),
        iso(item.archivedAt),
      ]),
    );
  }

  private vocabulary(userId: string) {
    return this.prisma.vocabularyItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { examples: { orderBy: { position: 'asc' } }, reviewState: true },
    });
  }
}
