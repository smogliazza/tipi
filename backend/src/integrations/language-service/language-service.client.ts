import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';

export type LanguageServiceStatus =
  { reachable: true; authorized: boolean; mode: 'demo' | 'live' } | { reachable: false };

/** Timeout corto: solo se usa para el chequeo de disponibilidad. */
const HEALTH_TIMEOUT_MS = 2000;

/**
 * Único cliente HTTP hacia el servicio lingüístico (docs/architecture/language-service-contract.md).
 * En la Fase 1 solo expone el chequeo de salud; las operaciones lingüísticas llegan en la Fase 4.
 */
@Injectable()
export class LanguageServiceClient {
  constructor(private readonly config: AppConfig) {}

  async checkStatus(): Promise<LanguageServiceStatus> {
    const baseUrl = this.config.env.LANGUAGE_SERVICE_URL.replace(/\/$/, '');
    try {
      const health = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
      if (!health.ok) {
        return { reachable: false };
      }
      const body = (await health.json()) as { mode?: unknown };
      const mode = body.mode === 'live' ? 'live' : 'demo';
      const ping = await fetch(`${baseUrl}/internal/v1/ping`, {
        headers: { 'X-Internal-Token': this.config.env.INTERNAL_SERVICE_TOKEN },
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      return { reachable: true, authorized: ping.ok, mode };
    } catch {
      return { reachable: false };
    }
  }
}
