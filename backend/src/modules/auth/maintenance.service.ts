import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { DAY_MS } from './auth.constants';

/** Retención de sesiones vencidas o revocadas (docs/security/privacy-and-threat-model.md). */
export const SESSION_RETENTION_MS = 30 * DAY_MS;

/**
 * Tareas programadas de limpieza (en el mismo proceso; sin colas, ADR-0001/overview):
 * cuentas demo vencidas (cascada) y sesiones vencidas o revocadas hace más de 30 días.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { name: 'auth-maintenance' })
  async runScheduled(): Promise<void> {
    try {
      const result = await this.purge();
      if (result.demoUsers > 0 || result.sessions > 0) {
        this.logger.log(result, 'Limpieza programada');
      }
    } catch (error) {
      this.logger.error({ err: error instanceof Error ? error.message : 'unknown' }, 'Falló la limpieza programada');
    }
  }

  async purge(): Promise<{ demoUsers: number; sessions: number }> {
    const now = this.clock.now();
    const cutoff = new Date(now.getTime() - SESSION_RETENTION_MS);
    const demoUsers = await this.prisma.user.deleteMany({ where: { isDemo: true, demoExpiresAt: { lte: now } } });
    const sessions = await this.prisma.authSession.deleteMany({
      where: {
        OR: [{ revokedAt: { lte: cutoff } }, { expiresAt: { lte: cutoff } }, { absoluteExpiresAt: { lte: cutoff } }],
      },
    });
    return { demoUsers: demoUsers.count, sessions: sessions.count };
  }
}
