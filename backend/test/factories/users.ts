import { randomUUID } from 'node:crypto';
import type { User } from '../../src/generated/prisma/client';
import { SessionService } from '../../src/modules/auth/session.service';
import type { TestApp } from '../support/test-app';

/** Usuario real (con email) y sus preferencias por defecto. */
export async function createUser(t: TestApp, overrides: Partial<User> = {}): Promise<User> {
  const suffix = randomUUID().slice(0, 8);
  return t.prisma.user.create({
    data: {
      email: `user-${suffix}@example.com`,
      displayName: `Usuario ${suffix}`,
      ...overrides,
      preferences: { create: {} },
    },
  });
}

export interface WebSession {
  token: string;
  csrf: string;
  sessionId: string;
  /** Cabeceras listas para Supertest: cookies + X-CSRF-Token. */
  headers: { Cookie: string; 'X-CSRF-Token': string };
}

/** Sesión web real creada por SessionService (como tras el login). */
export async function webSessionFor(t: TestApp, user: User): Promise<WebSession> {
  const { token, session } = await t.app.get(SessionService).create(user, 'web', 'jest');
  const csrf = `csrf-${randomUUID()}`;
  return {
    token,
    csrf,
    sessionId: session.id,
    headers: { Cookie: `tipi_session=${token}; tipi_csrf=${csrf}`, 'X-CSRF-Token': csrf },
  };
}

export async function mobileTokenFor(t: TestApp, user: User): Promise<{ token: string; sessionId: string }> {
  const { token, session } = await t.app.get(SessionService).create(user, 'mobile', 'jest-mobile');
  return { token, sessionId: session.id };
}
