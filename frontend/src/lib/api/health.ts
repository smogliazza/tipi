import { apiGet } from './client';

export interface Liveness {
  status: 'ok';
}

export interface Readiness {
  status: 'ok' | 'degraded' | 'error';
  checks: {
    database: 'ok' | 'error';
    languageService: 'ok' | 'unreachable' | 'unauthorized';
    languageProviderMode: 'demo' | 'live' | 'unknown';
  };
}

export const getLiveness = (): Promise<Liveness> => apiGet<Liveness>('/health');

// /health/ready responde 503 cuando la base no está disponible, con el mismo cuerpo.
export const getReadiness = (): Promise<Readiness> => apiGet<Readiness>('/health/ready', { acceptStatuses: [503] });
