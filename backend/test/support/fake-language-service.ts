import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

const FIXTURES = join(__dirname, '../../../services/language-ai/contracts/fixtures');

/** Fixture del contrato interno (`valid/…` o `invalid/…`, sin `.json`). */
export function fixture<T = Record<string, unknown>>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as T;
}

export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown> | null;
}

/** Respuesta guionada: estado + cuerpo (objeto o texto crudo), con demora opcional. */
export interface Scripted {
  status?: number;
  body: unknown;
  delayMs?: number;
}

/**
 * Servidor HTTP que imita al servicio lingüístico (cero tokens). Cada ruta POST responde
 * con la siguiente respuesta de su guion; sin guion, con `fallback`. `GET /health` usa `health`.
 */
export class FakeLanguageService {
  readonly requests: RecordedRequest[] = [];
  health: Record<string, unknown> = {
    status: 'ok',
    mode: 'demo',
    translation_provider: 'demo',
    content_provider: 'demo',
    translation_adapter: 'demo',
    version: 'test',
  };
  private readonly scripts = new Map<string, Scripted[]>();
  private readonly fallbacks = new Map<string, Scripted>();
  private readonly handlers = new Map<string, (body: Record<string, unknown>) => Scripted>();
  private server: Server | null = null;

  async start(): Promise<string> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    // Primero dejar de aceptar conexiones y después cortar las abiertas (keep-alive del
    // fetch de Node); en el otro orden, una conexión nueva puede dejar el servidor vivo.
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }

  /** Respuesta por defecto de una ruta. */
  on(path: string, response: Scripted): this {
    this.fallbacks.set(path, response);
    return this;
  }

  /** Respuesta calculada a partir del cuerpo de la petición (tiene prioridad sobre `on`). */
  respondWith(path: string, handler: (body: Record<string, unknown>) => Scripted): this {
    this.handlers.set(path, handler);
    return this;
  }

  /** Próximas respuestas de una ruta, en orden (luego vuelve a `on`). */
  queue(path: string, ...responses: Scripted[]): this {
    this.scripts.set(path, [...(this.scripts.get(path) ?? []), ...responses]);
    return this;
  }

  reset(): void {
    this.requests.length = 0;
    this.scripts.clear();
    this.fallbacks.clear();
    this.handlers.clear();
    this.health = { ...this.health, mode: 'demo', translation_adapter: 'demo' };
  }

  calls(path: string): RecordedRequest[] {
    return this.requests.filter((request) => request.path === path);
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    this.requests.push({
      method: req.method ?? 'GET',
      path,
      headers: req.headers,
      body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
    });
    if (req.method === 'GET' && path === '/health') {
      return this.send(res, { status: 200, body: this.health });
    }
    const handler = this.handlers.get(path);
    const next =
      this.scripts.get(path)?.shift() ??
      (handler ? handler(this.requests[this.requests.length - 1]?.body ?? {}) : undefined) ??
      this.fallbacks.get(path);
    if (!next) {
      return this.send(res, {
        status: 404,
        body: { error: { code: 'not_found', message: 'Not Found', retryable: false, suggestions: null } },
      });
    }
    if (next.delayMs) await new Promise((resolve) => setTimeout(resolve, next.delayMs).unref());
    this.send(res, next);
  }

  private send(res: ServerResponse, response: Scripted): void {
    if (res.destroyed) return;
    const body = typeof response.body === 'string' ? response.body : JSON.stringify(response.body);
    res.writeHead(response.status ?? 200, { 'Content-Type': 'application/json' });
    res.end(body);
  }
}

export function languageError(code: string, retryable: boolean, suggestions: string[] | null = null): unknown {
  return { error: { code, message: 'x', retryable, suggestions } };
}
