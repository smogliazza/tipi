import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

type Reply = { status?: number; body?: unknown };
type Handler = Reply | ((request: MockRequest) => Reply | Promise<Reply>);

/** Lo que pide el layout de la app en todas las pantallas (contador de Practicar y racha). */
export const LAYOUT_DEFAULTS: Record<string, Handler> = {
  'GET /reviews/summary': {
    body: {
      byStatus: { new: 0, learning: 0, reviewing: 0, mastered: 0 },
      archived: 0,
      totalWords: 0,
      dueNow: 0,
      dueToday: 0,
      activeDaysLast7: 0,
      streak: { current: 0, longest: 0 },
      byLanguage: [],
    },
  },
};

/**
 * Simula la API: claves "MÉTODO /ruta" (sin /api/v1 ni query). Una petición sin
 * handler falla el test, para no ocultar llamadas inesperadas (salvo LAYOUT_DEFAULTS).
 */
export function mockApi(given: Record<string, Handler>) {
  const routes = { ...LAYOUT_DEFAULTS, ...given };
  const calls: MockRequest[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const request: MockRequest = {
      method,
      url,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(request);
    const handler = routes[`${method} ${path}`];
    if (!handler) {
      throw new Error(`Petición sin mock: ${method} ${path}`);
    }
    const reply = typeof handler === 'function' ? await handler(request) : handler;
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return {
    spy,
    calls,
    callsTo: (method: string, path: string) =>
      calls.filter((call) => call.method === method && call.url.pathname === `/api/v1${path}`),
  };
}

export function apiError(status: number, code: string, message = 'Error', details: unknown[] = []): Reply {
  return { status, body: { error: { code, message, details, requestId: 'req_test' } } };
}
