import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Clock } from '../../common/clock';
import { Errors } from '../../common/errors/app-error';
import type { User } from '../../generated/prisma/client';
import { AppConfig } from '../../config/app-config';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  CreatePushSubscriptionDto,
  PushConfigDto,
  PushProblem,
  PushSubscriptionDto,
  PushTestResultDto,
} from './dto/push.dto';
import { decryptKeys, encryptKeys } from './push-crypto';
import { isAllowedPushEndpoint } from './push-endpoint';
import { PushSender, type PushOutcome, type PushPayload } from './push-sender';
import { shouldSendReminder } from './reminder-policy';

/** Tras tantos envíos fallidos seguidos, la suscripción se desactiva. */
export const MAX_PUSH_FAILURES = 5;
const USER_AGENT_MAX = 255;

/** Columna `time` de PostgreSQL (fecha 1970-01-01 en UTC) → minutos desde la medianoche. */
const minutesOf = (time: Date | null): number | null => (time ? time.getUTCHours() * 60 + time.getUTCMinutes() : null);

interface DeliveryReport {
  sent: number;
  failed: number;
  removed: number;
  problem: PushProblem | null;
}

function problemOf(outcome: PushOutcome): PushProblem {
  if (outcome.statusCode === undefined) return 'network';
  return outcome.statusCode === 401 || outcome.statusCode === 403 ? 'credentials' : 'rejected';
}

export function digestPayload(due: number): PushPayload {
  return {
    title: 'TIPI',
    body: due === 1 ? 'Tenés 1 palabra para repasar.' : `Tenés ${due} palabras para repasar.`,
    url: '/app/practica',
    tag: 'tipi-daily',
  };
}

/**
 * Web Push (Fase 7, ADR-0017): suscripciones por navegador y un resumen diario agrupado.
 * Sin las claves VAPID todo queda apagado y `/push/config` lo informa.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: AppConfig,
    private readonly sender: PushSender,
  ) {}

  configuration(): PushConfigDto {
    return { enabled: this.config.pushConfigured, publicKey: this.config.env.VAPID_PUBLIC_KEY ?? null };
  }

  private encryptionKey(): Buffer {
    const key = this.config.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY;
    if (!this.config.pushConfigured || !key) throw Errors.pushNotConfigured();
    return Buffer.from(key, 'base64');
  }

  /** Alta o actualización por `endpoint` (un navegador tiene una sola suscripción). */
  async subscribe(user: User, input: CreatePushSubscriptionDto, userAgent?: string): Promise<PushSubscriptionDto> {
    const key = this.encryptionKey();
    if (!isAllowedPushEndpoint(input.endpoint)) {
      throw Errors.validation([{ field: 'endpoint', issue: 'host de push no permitido' }]);
    }
    const data = {
      userId: user.id,
      keysEncrypted: encryptKeys({ p256dh: input.keys.p256dh, auth: input.keys.auth }, key),
      userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX) : null,
      failureCount: 0,
      disabledAt: null,
    };
    // Si el navegador cambió de cuenta, la suscripción pasa a la cuenta actual.
    const saved = await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { ...data, endpoint: input.endpoint, createdAt: this.clock.now() },
      update: data,
    });
    return { id: saved.id, createdAt: saved.createdAt.toISOString() };
  }

  async unsubscribe(user: User, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  }

  /** Notificación de prueba a los navegadores activos de la persona. */
  async sendTest(user: User): Promise<PushTestResultDto> {
    this.encryptionKey();
    return this.deliver(user.id, {
      title: 'TIPI',
      body: 'Así se van a ver tus recordatorios.',
      url: '/app/configuracion',
      tag: 'tipi-test',
    });
  }

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'push-daily-digest' })
  async sendDailyDigestsScheduled(): Promise<void> {
    if (!this.config.pushConfigured) return;
    try {
      const sent = await this.sendDailyDigests();
      if (sent > 0) this.logger.log({ sent }, 'Resúmenes diarios enviados');
    } catch (error) {
      this.logger.error({ err: error instanceof Error ? error.message : 'unknown' }, 'Falló el envío de resúmenes');
    }
  }

  /** Revisa a quién le toca el resumen ahora y lo envía. Devuelve a cuántas personas. */
  async sendDailyDigests(): Promise<number> {
    if (!this.config.pushConfigured) return 0;
    const now = this.clock.now();
    const candidates = await this.prisma.userPreference.findMany({
      where: {
        notificationsEnabled: true,
        user: { disabledAt: null, pushSubscriptions: { some: { disabledAt: null } } },
      },
      select: {
        userId: true,
        reminderLocalTime: true,
        quietHoursStart: true,
        quietHoursEnd: true,
        lastReminderOn: true,
        user: { select: { timezone: true } },
      },
    });

    let sent = 0;
    for (const candidate of candidates) {
      const decision = shouldSendReminder({
        now,
        timeZone: candidate.user.timezone,
        reminderMinutes: minutesOf(candidate.reminderLocalTime),
        quietStartMinutes: minutesOf(candidate.quietHoursStart),
        quietEndMinutes: minutesOf(candidate.quietHoursEnd),
        lastReminderOn: candidate.lastReminderOn?.toISOString().slice(0, 10) ?? null,
      });
      if (!decision.send) continue;
      const due = await this.prisma.reviewState.count({
        where: {
          userId: candidate.userId,
          isSuspended: false,
          nextReviewAt: { lte: now },
          vocabularyItem: { archivedAt: null },
        },
      });
      if (due === 0) continue; // nada que repasar: no se molesta
      // Marcar antes de enviar: si dos ejecuciones se cruzan, solo una gana.
      const today = new Date(`${decision.localDate}T00:00:00.000Z`);
      const claimed = await this.prisma.userPreference.updateMany({
        where: {
          userId: candidate.userId,
          OR: [{ lastReminderOn: null }, { lastReminderOn: { not: today } }],
        },
        data: { lastReminderOn: today },
      });
      if (claimed.count === 0) continue;
      if ((await this.deliver(candidate.userId, digestPayload(due))).sent > 0) sent += 1;
    }
    return sent;
  }

  /** Envía a cada suscripción activa; borra las anuladas y desactiva las que fallan seguido. */
  private async deliver(userId: string, payload: PushPayload): Promise<DeliveryReport> {
    const key = this.encryptionKey();
    const subscriptions = await this.prisma.pushSubscription.findMany({ where: { userId, disabledAt: null } });
    const report: DeliveryReport = { sent: 0, failed: 0, removed: 0, problem: null };
    for (const subscription of subscriptions) {
      let outcome: PushOutcome;
      try {
        outcome = await this.sender.send(subscription.endpoint, decryptKeys(subscription.keysEncrypted, key), payload);
      } catch (error) {
        outcome = {
          result: 'failed',
          reason: error instanceof Error ? error.message.slice(0, 200) : 'error desconocido',
        };
      }
      const now = this.clock.now();
      // Solo el host del servicio de push: la URL completa funciona como credencial.
      const service = new URL(subscription.endpoint).hostname;
      if (outcome.result === 'ok') {
        report.sent += 1;
        await this.prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { lastSuccessAt: now, failureCount: 0 },
        });
      } else if (outcome.result === 'gone') {
        report.removed += 1;
        this.logger.log({ service, statusCode: outcome.statusCode }, 'Suscripción anulada por el navegador: se borra');
        await this.prisma.pushSubscription.delete({ where: { id: subscription.id } });
      } else {
        report.failed += 1;
        report.problem ??= problemOf(outcome);
        this.logger.warn(
          { service, statusCode: outcome.statusCode ?? null, reason: outcome.reason ?? null },
          'El servicio de push rechazó el envío',
        );
        const failures = subscription.failureCount + 1;
        await this.prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { failureCount: failures, disabledAt: failures >= MAX_PUSH_FAILURES ? now : null },
        });
      }
    }
    return report;
  }
}
