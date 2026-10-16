import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Rate limiting (docs/architecture/api-contracts.md#límites-de-uso-rate-limiting):
 * por usuario autenticado o, sin sesión, por IP.
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override getTracker(request: Record<string, unknown>): Promise<string> {
    const req = request as unknown as Request;
    return Promise.resolve(req.auth ? `user:${req.auth.user.id}` : `ip:${req.ip ?? 'unknown'}`);
  }
}
