/**
 * Cliente fino de la API pública. El frontend solo habla con /api/v1 (mismo origen;
 * en desarrollo, a través del proxy de Vite). Los tipos generados desde OpenAPI
 * llegan en la Fase 2 (src/lib/api/schema.d.ts).
 */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiGet<T>(path: string, options: { acceptStatuses?: number[] } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError(0, 'network_error', 'No pudimos conectarnos con el servidor.');
  }
  const accepted = response.ok || (options.acceptStatuses ?? []).includes(response.status);
  if (!accepted) {
    throw new ApiError(response.status, 'http_error', `El servidor respondió ${response.status}.`);
  }
  return (await response.json()) as T;
}
