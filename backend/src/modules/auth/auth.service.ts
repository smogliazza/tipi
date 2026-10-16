import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { AppConfig } from '../../config/app-config';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DemoContentService } from '../demo/demo-content.service';
import type { GoogleIdentityClaims } from './google/google-identity';
import { safeAvatarUrl, type AuthErrorCode } from './oauth-flow';

/** Falla del flujo de login con un código que el frontend sabe mostrar. */
export class AuthFlowError extends Error {
  constructor(readonly code: AuthErrorCode) {
    super(code);
    this.name = 'AuthFlowError';
  }
}

const DISPLAY_NAME_MAX = 120;

function displayNameFrom(claims: GoogleIdentityClaims): string {
  const candidates = [claims.name, claims.email?.split('@')[0]];
  for (const candidate of candidates) {
    const trimmed = candidate?.replace(/\s+/g, ' ').trim();
    if (trimmed) {
      return trimmed.slice(0, DISPLAY_NAME_MAX);
    }
  }
  return 'Persona usuaria';
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: AppConfig,
    private readonly demoContent: DemoContentService,
  ) {}

  /**
   * Busca o crea el usuario de una identidad de Google ya verificada.
   * `expectedNonce` es obligatorio en el flujo web (null en móvil, donde el SDK no usa nonce propio).
   */
  async loginWithGoogle(claims: GoogleIdentityClaims, expectedNonce: string | null): Promise<User> {
    if (expectedNonce !== null && claims.nonce !== expectedNonce) {
      throw new AuthFlowError('provider_error');
    }
    if (!claims.emailVerified || !claims.email) {
      throw new AuthFlowError('email_not_verified');
    }
    try {
      return await this.findOrCreateGoogleUser(claims, claims.email);
    } catch (error) {
      // Dos primeros logins simultáneos de la misma identidad: el segundo choca con la
      // restricción única y vuelve a buscar.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.findOrCreateGoogleUser(claims, claims.email);
      }
      throw error;
    }
  }

  private async findOrCreateGoogleUser(claims: GoogleIdentityClaims, email: string): Promise<User> {
    const now = this.clock.now();
    const avatarUrl = safeAvatarUrl(claims.picture);

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.oauthAccount.findUnique({
        where: { provider_providerAccountId: { provider: 'google', providerAccountId: claims.sub } },
        include: { user: true },
      });

      if (account) {
        if (account.user.disabledAt) {
          throw new AuthFlowError('account_disabled');
        }
        await tx.oauthAccount.update({ where: { id: account.id }, data: { email, lastUsedAt: now } });
        return tx.user.update({
          where: { id: account.userId },
          data: { lastLoginAt: now, ...(avatarUrl ? { avatarUrl } : {}) },
        });
      }

      // Identidad nueva. Si ya existe una cuenta con ese email verificado y sin cuenta de
      // Google vinculada, se vincula; si tiene otra cuenta de Google, no se mezcla.
      const existing = await tx.user.findUnique({ where: { email }, include: { oauthAccounts: true } });
      if (existing) {
        if (existing.disabledAt) {
          throw new AuthFlowError('account_disabled');
        }
        if (existing.oauthAccounts.some((linked) => linked.provider === 'google')) {
          this.logger.warn({ userId: existing.id }, 'Email ya vinculado a otra identidad de Google');
          throw new AuthFlowError('provider_error');
        }
        await tx.oauthAccount.create({
          data: { userId: existing.id, provider: 'google', providerAccountId: claims.sub, email, lastUsedAt: now },
        });
        return tx.user.update({ where: { id: existing.id }, data: { lastLoginAt: now } });
      }

      return tx.user.create({
        data: {
          email,
          displayName: displayNameFrom(claims),
          avatarUrl,
          lastLoginAt: now,
          oauthAccounts: { create: { provider: 'google', providerAccountId: claims.sub, email, lastUsedAt: now } },
          preferences: { create: {} },
        },
      });
    });
  }

  /** Cuenta demo efímera para un visitante (ADR-0009). */
  async createDemoUser(): Promise<User> {
    const now = this.clock.now();
    const { userId } = await this.demoContent.createAccount(now);
    return this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: now } });
  }

  get demoEnabled(): boolean {
    const { DEMO_MODE, DEMO_MODE_ALLOW_IN_PRODUCTION, NODE_ENV } = this.config.env;
    return DEMO_MODE && (NODE_ENV !== 'production' || DEMO_MODE_ALLOW_IN_PRODUCTION);
  }
}
