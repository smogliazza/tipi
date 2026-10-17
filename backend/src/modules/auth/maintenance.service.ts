import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { DAY_MS } from './auth.constants';

/** Retención de sesiones vencidas o revocadas (docs/security/privacy-and-threat-model.md). */
export const SESSION_RETENTION_MS = 30 * DAY_MS;
/** Retención de `provider_usage_logs` (docs/database/schema.md). */
export const USAGE_LOG_RETENTION_MS = 90 * DAY_MS;

/**
 * Tareas programadas de limpieza (en el mismo proceso; sin colas, ADR-0001/overview):
 * cuentas demo vencidas (cascada), sesiones vencidas o revocadas hace más de 30 días,
 * entradas vencidas de la caché de traducciones y métricas de proveedores de más de 90 días.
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
      if (Object.values(result).some((count) => count > 0)) {
        this.logger.log(result, 'Limpieza programada');
      }
    } catch (error) {
      this.logger.error({ err: error instanceof Error ? error.message : 'unknown' }, 'Falló la limpieza programada');
    }
  }

  async purge(): Promise<{ demoUsers: number; sessions: number; translationCache: number; usageLogs: number }> {
    const now = this.clock.now();
    const cutoff = new Date(now.getTime() - SESSION_RETENTION_MS);
    const demoUsers = await this.prisma.user.deleteMany({ where: { isDemo: true, demoExpiresAt: { lte: now } } });
    const sessions = await this.prisma.authSession.deleteMany({
      where: {
        OR: [{ revokedAt: { lte: cutoff } }, { expiresAt: { lte: cutoff } }, { absoluteExpiresAt: { lte: cutoff } }],
      },
    });
    const translationCache = await this.prisma.translationCache.deleteMany({ where: { expiresAt: { lte: now } } });
    const usageLogs = await this.prisma.providerUsageLog.deleteMany({
      where: { createdAt: { lte: new Date(now.getTime() - USAGE_LOG_RETENTION_MS) } },
    });
    return {
      demoUsers: demoUsers.count,
      sessions: sessions.count,
      translationCache: translationCache.count,
      usageLogs: usageLogs.count,
    };
  }
}
