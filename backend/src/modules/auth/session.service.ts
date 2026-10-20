import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { Errors } from '../../common/errors/app-error';
import { AppConfig } from '../../config/app-config';
import type { AuthClientType, AuthSession, User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DAY_MS } from './auth.constants';
import { isSessionActive, newSessionTimes, slidingRefresh } from './session-policy';
import { generateToken, hashToken } from './session-token';

export interface CreatedSession {
  token: string;
  session: AuthSession;
}

const USER_AGENT_MAX = 255;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  private get ttlMs(): number {
    return this.config.env.SESSION_TTL_DAYS * DAY_MS;
  }

  private get absoluteTtlMs(): number {
    return this.config.env.SESSION_ABSOLUTE_TTL_DAYS * DAY_MS;
  }

  /** Crea una sesión y devuelve el token en claro (solo esta vez). */
  async create(user: User, clientType: AuthClientType, userAgent?: string): Promise<CreatedSession> {
    const now = this.clock.now();
    const token = generateToken();
    const times = newSessionTimes(now, this.ttlMs, this.absoluteTtlMs, user.demoExpiresAt ?? undefined);
    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        clientType,
        userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX) : null,
        createdAt: now,
        lastUsedAt: now,
        ...times,
      },
    });
    return { token, session };
  }

  /**
   * Valida un token. Devuelve `null` si no existe, está revocado o venció (también si la
   * cuenta demo venció). Lanza `account_disabled` si la cuenta está deshabilitada.
   */
  async validate(token: string, clientType: AuthClientType): Promise<{ user: User; session: AuthSession } | null> {
    const now = this.clock.now();
    const found = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!found || found.clientType !== clientType || !isSessionActive(found, now)) {
      return null;
    }
    const { user, ...session } = found;
    if (user.isDemo && user.demoExpiresAt && user.demoExpiresAt <= now) {
      return null;
    }
    if (user.disabledAt) {
      throw Errors.accountDisabled();
    }
    const refresh = slidingRefresh(session, now, this.ttlMs);
    if (refresh) {
      await this.prisma.authSession.update({ where: { id: session.id }, data: refresh });
      Object.assign(session, refresh);
    }
    return { user, session };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }

  /**
   * Cierra todas las sesiones y borra las suscripciones Web Push de la cuenta: ningún
   * dispositivo sigue recibiendo avisos de una cuenta de la que se salió.
   */
  async revokeAll(userId: string): Promise<number> {
    const [result] = await this.prisma.$transaction([
      this.prisma.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: this.clock.now() },
      }),
      this.prisma.pushSubscription.deleteMany({ where: { userId } }),
    ]);
    return result.count;
  }

  /** Revoca una sesión del usuario. Una sesión ajena o inexistente responde 404. */
  async revokeOwn(userId: string, sessionId: string): Promise<void> {
    const result = await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
    if (result.count === 0) {
      throw Errors.notFound('No encontramos esa sesión.');
    }
  }

  /** Sesiones activas del usuario, la más reciente primero. */
  async listActive(userId: string): Promise<AuthSession[]> {
    const now = this.clock.now();
    return this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now }, absoluteExpiresAt: { gt: now } },
      orderBy: { lastUsedAt: 'desc' },
    });
  }
}
