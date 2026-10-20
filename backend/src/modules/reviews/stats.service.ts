import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { addDays, endOfLocalDay, localDate } from '../../common/time/time-zone';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { itemInclude, toItemDto } from '../vocabulary/vocabulary.mapper';
import type {
  DueReviewsDto,
  LanguageCountDto,
  MilestoneDto,
  ProgressDto,
  ReviewSummaryStatsDto,
  StatusCountsDto,
  StreakDto,
} from './dto/reviews.dto';

const ACTIVITY_DAYS = 56;
const DUE_LIST_LIMIT = 50;

/** Filtro de palabras por idioma que se aprende; `undefined` = todos (ADR-0020). */
function byLanguage(language: string | undefined): { learningLanguageCode?: string } {
  return language ? { learningLanguageCode: language } : {};
}

interface DayRow {
  day: string;
  attempts: number;
  correct: number;
}

/** Racha actual (hasta hoy, o hasta ayer si hoy todavía no hubo práctica) y máxima. */
export function streaks(days: readonly string[], today: string): StreakDto {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of [...set].sort()) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}

/**
 * Pendientes, resumen y progreso. Las fechas "del día" se calculan en la zona horaria del
 * usuario (docs/domain/spaced-repetition.md#pendientes-due). Nada castiga atrasos ni rachas
 * perdidas (docs/product/vision.md).
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async due(user: User, language?: string): Promise<DueReviewsDto> {
    const now = this.clock.now();
    const active = { userId: user.id, archivedAt: null, ...byLanguage(language) };
    const [dueCount, items, next] = await Promise.all([
      this.prisma.vocabularyItem.count({
        where: { ...active, reviewState: { isSuspended: false, nextReviewAt: { lte: now } } },
      }),
      this.prisma.vocabularyItem.findMany({
        where: { ...active, reviewState: { isSuspended: false, nextReviewAt: { lte: now } } },
        orderBy: [{ reviewState: { nextReviewAt: 'asc' } }, { id: 'asc' }],
        take: DUE_LIST_LIMIT,
        include: itemInclude,
      }),
      this.prisma.reviewState.findFirst({
        where: {
          userId: user.id,
          isSuspended: false,
          nextReviewAt: { gt: now },
          vocabularyItem: { archivedAt: null, ...byLanguage(language) },
        },
        orderBy: { nextReviewAt: 'asc' },
        select: { nextReviewAt: true },
      }),
    ]);
    return { dueCount, nextDueAt: next?.nextReviewAt.toISOString() ?? null, items: items.map(toItemDto) };
  }

  async summary(user: User, language?: string): Promise<ReviewSummaryStatsDto> {
    const now = this.clock.now();
    const [counts, dueNow, dueToday, days, streaksEnabled, languages] = await Promise.all([
      this.counts(user, language),
      this.dueUntil(user, now, language),
      this.dueUntil(user, endOfLocalDay(now, user.timezone), language),
      this.days(user),
      this.streaksEnabled(user),
      this.languages(user, now),
    ]);
    const today = localDate(now, user.timezone);
    const window = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, -i)));
    const dayList = days.map((row) => row.day);
    return {
      ...counts,
      dueNow,
      dueToday,
      activeDaysLast7: dayList.filter((day) => window.has(day)).length,
      streak: streaksEnabled ? streaks(dayList, today) : null,
      byLanguage: languages,
    };
  }

  /**
   * Con `language`, palabras por estado y actividad son de ese idioma; racha e hitos son
   * siempre de todos (son logros de la persona, no del idioma).
   */
  async progress(user: User, language?: string): Promise<ProgressDto> {
    const now = this.clock.now();
    const [counts, total, days, activityDays, streaksEnabled, mastered, attempts] = await Promise.all([
      this.counts(user, language),
      language ? this.counts(user) : null,
      this.days(user),
      language ? this.days(user, language) : null,
      this.streaksEnabled(user),
      this.prisma.reviewState.count({ where: { userId: user.id, status: 'mastered' } }),
      this.prisma.reviewAttempt.count({ where: { userId: user.id } }),
    ]);
    const today = localDate(now, user.timezone);
    const byDay = new Map((activityDays ?? days).map((row) => [row.day, row]));
    const activity = Array.from({ length: ACTIVITY_DAYS }, (_, i) => {
      const date = addDays(today, i - (ACTIVITY_DAYS - 1));
      const row = byDay.get(date);
      return { date, attempts: row?.attempts ?? 0, correct: row?.correct ?? 0 };
    });
    const streak = streaksEnabled
      ? streaks(
          days.map((row) => row.day),
          today,
        )
      : null;
    const all = total ?? counts;
    const saved = all.totalWords + all.archived;
    const milestones: MilestoneDto[] = [
      { key: 'first_word', title: 'Guardaste tu primera palabra', achieved: saved >= 1 },
      { key: 'words_10', title: '10 palabras guardadas', achieved: saved >= 10 },
      { key: 'words_50', title: '50 palabras guardadas', achieved: saved >= 50 },
      { key: 'first_mastered', title: 'Tu primera palabra dominada', achieved: mastered >= 1 },
      { key: 'mastered_10', title: '10 palabras dominadas', achieved: mastered >= 10 },
      { key: 'reviews_100', title: '100 repasos', achieved: attempts >= 100 },
      ...(streak ? [{ key: 'streak_7', title: '7 días seguidos practicando', achieved: streak.longest >= 7 }] : []),
    ];
    return {
      ...counts,
      activity,
      activeDays: activity.filter((day) => day.attempts > 0).length,
      streak,
      milestones,
    };
  }

  private async counts(
    user: User,
    language?: string,
  ): Promise<{ byStatus: StatusCountsDto; archived: number; totalWords: number }> {
    const byStatus: StatusCountsDto = { new: 0, learning: 0, reviewing: 0, mastered: 0 };
    const statuses = Object.keys(byStatus) as Array<keyof StatusCountsDto>;
    const totals = await Promise.all(
      statuses.map((status) =>
        this.prisma.reviewState.count({
          where: { userId: user.id, status, vocabularyItem: { archivedAt: null, ...byLanguage(language) } },
        }),
      ),
    );
    statuses.forEach((status, index) => {
      byStatus[status] = totals[index] ?? 0;
    });
    const archived = await this.prisma.vocabularyItem.count({
      where: { userId: user.id, archivedAt: { not: null }, ...byLanguage(language) },
    });
    const totalWords = totals.reduce((sum, value) => sum + value, 0);
    return { byStatus, archived, totalWords };
  }

  private dueUntil(user: User, bound: Date, language?: string): Promise<number> {
    return this.prisma.reviewState.count({
      where: {
        userId: user.id,
        isSuspended: false,
        nextReviewAt: { lte: bound },
        vocabularyItem: { archivedAt: null, ...byLanguage(language) },
      },
    });
  }

  /** Palabras y vencidas por idioma (sin archivadas), ordenadas por código. */
  private async languages(user: User, now: Date): Promise<LanguageCountDto[]> {
    const active = { userId: user.id, archivedAt: null };
    const [totals, due] = await Promise.all([
      this.prisma.vocabularyItem.groupBy({ by: ['learningLanguageCode'], where: active, _count: { _all: true } }),
      this.prisma.vocabularyItem.groupBy({
        by: ['learningLanguageCode'],
        where: { ...active, reviewState: { isSuspended: false, nextReviewAt: { lte: now } } },
        _count: { _all: true },
      }),
    ]);
    const dueBy = new Map(due.map((row) => [row.learningLanguageCode, row._count._all]));
    return totals
      .map((row) => ({
        learningLanguage: row.learningLanguageCode,
        totalWords: row._count._all,
        dueNow: dueBy.get(row.learningLanguageCode) ?? 0,
      }))
      .sort((a, b) => a.learningLanguage.localeCompare(b.learningLanguage));
  }

  /** Días locales con respuestas (zona del usuario), de todo el historial; opcionalmente de un idioma. */
  private days(user: User, language?: string): Promise<DayRow[]> {
    const onlyLanguage = language
      ? Prisma.sql`AND vocabulary_item_id IN (
          SELECT id FROM vocabulary_items WHERE user_id = ${user.id}::uuid AND learning_language_code = ${language})`
      : Prisma.empty;
    return this.prisma.$queryRaw<DayRow[]>`
      SELECT to_char(answered_at AT TIME ZONE ${user.timezone}, 'YYYY-MM-DD') AS day,
             count(*)::int AS attempts,
             (count(*) FILTER (WHERE is_correct))::int AS correct
      FROM review_attempts
      WHERE user_id = ${user.id}::uuid ${onlyLanguage}
      GROUP BY 1
      ORDER BY 1`;
  }

  private async streaksEnabled(user: User): Promise<boolean> {
    const preferences = await this.prisma.userPreference.findUnique({
      where: { userId: user.id },
      select: { streaksEnabled: true },
    });
    return preferences?.streaksEnabled ?? true;
  }
}
