import { apiGet } from './client';
import type { components } from './schema';

// Tipos generados desde docs/architecture/openapi.json (`pnpm api:types`).
export type Liveness = components['schemas']['LivenessDto'];
export type Readiness = components['schemas']['ReadinessReport'];

export const getLiveness = (): Promise<Liveness> => apiGet<Liveness>('/health');

// /health/ready responde 503 cuando la base no está disponible, con el mismo cuerpo.
export const getReadiness = (): Promise<Readiness> => apiGet<Readiness>('/health/ready', { acceptStatuses: [503] });
