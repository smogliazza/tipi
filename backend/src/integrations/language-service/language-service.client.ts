import { Injectable, Logger } from '@nestjs/common';
import type { ValidateFunction } from 'ajv/dist/2020';
import { Clock } from '../../common/clock';
import { AppConfig } from '../../config/app-config';
import type { ProviderOperation } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { describeErrors, validators } from './contracts';
import { LanguageServiceError } from './language-service.errors';
import type {
  Envelope,
  ExerciseBatchData,
  ExercisesRequest,
  ScenarioData,
  ScenarioRequest,
  TranslationData,
  TranslationRequest,
} from './language-service.types';

export type LanguageServiceStatus =
  { reachable: true; authorized: boolean; mode: 'demo' | 'live' } | { reachable: false };

export interface ProviderInfo {
  mode: 'demo' | 'live';
  /** `usage.provider` de las traducciones: `demo` o la etiqueta del proveedor LLM (`LLM_PROVIDER_LABEL`). */
  translationAdapter: string;
}

/** Quién origina la llamada: va a `provider_usage_logs`, nunca al servicio lingüístico. */
export interface CallContext {
  requestId: string;
  userId: string | null;
}

/** Timeout corto: solo se usa para el chequeo de disponibilidad. */
const HEALTH_TIMEOUT_MS = 2000;
const PROVIDER_INFO_TTL_MS = 30_000;
const RETRY_DELAY_MS = 300;
/** Margen para que Python responda antes de que venza el plazo de NestJS. */
const DEADLINE_MARGIN_MS = 200;

interface CallOptions<T> {
  path: string;
  operation: ProviderOperation;
  body: object;
  validate: ValidateFunction<Envelope<T>>;
  timeoutMs: number;
  context: CallContext;
}

/**
 * Único cliente HTTP hacia el servicio lingüístico (docs/architecture/language-service-contract.md).
 *
 * - Valida toda respuesta con los JSON Schema exportados (Ajv); una respuesta que no
 *   cumple el contrato es `invalid_output`, aunque llegue con HTTP 200.
 * - Reintenta una vez (300 ms) los errores `retryable` si no se consumió la mitad del plazo.
 *   Todas las operaciones son sin efectos del lado de Python, así que es seguro.
 * - Registra cada llamada en `provider_usage_logs`, sin texto del usuario.
 */
@Injectable()
export class LanguageServiceClient {
  private readonly logger = new Logger(LanguageServiceClient.name);
  private providerInfo: { value: ProviderInfo; fetchedAt: number } | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  private get baseUrl(): string {
    return this.config.env.LANGUAGE_SERVICE_URL.replace(/\/$/, '');
  }

  async checkStatus(): Promise<LanguageServiceStatus> {
    try {
      const health = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
      if (!health.ok) {
        return { reachable: false };
      }
      const body = (await health.json()) as { mode?: unknown; translation_adapter?: unknown };
      const mode = body.mode === 'live' ? 'live' : 'demo';
      this.rememberProviderInfo(mode, body.translation_adapter);
      const ping = await fetch(`${this.baseUrl}/internal/v1/ping`, {
        headers: { 'X-Internal-Token': this.config.env.INTERNAL_SERVICE_TOKEN },
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      return { reachable: true, authorized: ping.ok, mode };
    } catch {
      return { reachable: false };
    }
  }

  /** Modo y adaptador de traducción actuales (caché de 30 s); `null` si no responde. */
  async getProviderInfo(): Promise<ProviderInfo | null> {
    const now = Date.now();
    if (this.providerInfo && now - this.providerInfo.fetchedAt < PROVIDER_INFO_TTL_MS) {
      return this.providerInfo.value;
    }
    try {
      const health = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
      if (!health.ok) return null;
      const body = (await health.json()) as { mode?: unknown; translation_adapter?: unknown };
      return this.rememberProviderInfo(body.mode === 'live' ? 'live' : 'demo', body.translation_adapter);
    } catch {
      return null;
    }
  }

  /** Olvida el modo cacheado (lo usan los tests al cambiar el servicio simulado). */
  forgetProviderInfo(): void {
    this.providerInfo = null;
  }

  translate(body: TranslationRequest, context: CallContext): Promise<Envelope<TranslationData>> {
    return this.call({
      path: '/internal/v1/translations',
      operation: 'translate',
      body,
      validate: validators.translation,
      timeoutMs: this.config.env.LANGUAGE_SERVICE_TIMEOUT_MS,
      context,
    });
  }

  generateScenarios(body: ScenarioRequest, context: CallContext): Promise<Envelope<ScenarioData>> {
    return this.call({
      path: '/internal/v1/scenarios',
      operation: 'generate_scenarios',
      body,
      validate: validators.scenarios,
      timeoutMs: this.config.env.LANGUAGE_SERVICE_TIMEOUT_MS,
      context,
    });
  }

  generateExercises(body: ExercisesRequest, context: CallContext): Promise<Envelope<ExerciseBatchData>> {
    return this.call({
      path: '/internal/v1/exercises',
      operation: 'generate_exercises',
      body,
      validate: validators.exercises,
      timeoutMs: this.config.env.LANGUAGE_SERVICE_BATCH_TIMEOUT_MS,
      context,
    });
  }

  private rememberProviderInfo(mode: 'demo' | 'live', adapter: unknown): ProviderInfo {
    const value: ProviderInfo = {
      mode,
      translationAdapter:
        typeof adapter === 'string' && adapter.length > 0 ? adapter : mode === 'demo' ? 'demo' : 'unknown',
    };
    this.providerInfo = { value, fetchedAt: Date.now() };
    return value;
  }

  private async call<T>(options: CallOptions<T>): Promise<Envelope<T>> {
    const started = Date.now();
    const deadline = started + options.timeoutMs;
    let attempt = 0;
    for (;;) {
      attempt += 1;
      const attemptStarted = Date.now();
      try {
        const result = await this.once(options, deadline);
        await this.recordUsage(options, result, Date.now() - attemptStarted, null);
        return result;
      } catch (error) {
        const failure = error instanceof LanguageServiceError ? error : new LanguageServiceError('network_error', true);
        await this.recordUsage(options, null, Date.now() - attemptStarted, failure);
        const elapsed = Date.now() - started;
        if (attempt === 1 && failure.retryable && elapsed < options.timeoutMs / 2) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }
        throw failure;
      }
    }
  }

  private async once<T>(options: CallOptions<T>, deadline: number): Promise<Envelope<T>> {
    const remaining = deadline - Date.now();
    const signal = AbortSignal.timeout(Math.max(1, remaining));
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${options.path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': this.config.env.INTERNAL_SERVICE_TOKEN,
          'X-Request-Id': options.context.requestId,
          'X-Deadline-Ms': String(Math.max(100, remaining - DEADLINE_MARGIN_MS)),
        },
        body: JSON.stringify(options.body),
        signal,
      });
    } catch {
      throw new LanguageServiceError(signal.aborted ? 'client_timeout' : 'network_error', true);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw signal.aborted
        ? new LanguageServiceError('client_timeout', true)
        : new LanguageServiceError('invalid_output', false);
    }

    if (!response.ok) {
      if (!validators.error(payload)) {
        throw new LanguageServiceError(
          response.status >= 500 ? 'provider_error' : 'invalid_output',
          response.status >= 500,
        );
      }
      const { code, retryable, suggestions } = payload.error;
      if (code === 'unauthorized') {
        this.logger.error(
          'El servicio lingüístico rechazó INTERNAL_SERVICE_TOKEN: revisá que coincida en ambos servicios',
        );
      }
      throw new LanguageServiceError(code, retryable, suggestions);
    }

    if (!options.validate(payload)) {
      this.logger.warn({ path: options.path, issues: describeErrors(options.validate) }, 'Respuesta fuera de contrato');
      throw new LanguageServiceError('invalid_output', false);
    }
    return payload;
  }

  private async recordUsage<T>(
    options: CallOptions<T>,
    result: Envelope<T> | null,
    latencyMs: number,
    failure: LanguageServiceError | null,
  ): Promise<void> {
    const usage = result?.usage;
    try {
      await this.prisma.providerUsageLog.create({
        data: {
          requestId: options.context.requestId,
          userId: options.context.userId,
          operation: options.operation,
          provider: usage?.provider ?? this.providerInfo?.value.translationAdapter ?? 'unknown',
          model: usage?.model ?? null,
          promptVersion: usage?.prompt_version ?? null,
          status: failure ? failure.usageStatus : result?.mode === 'demo' ? 'demo' : 'success',
          attempts: usage?.attempts ?? 1,
          latencyMs,
          inputTokens: usage?.input_tokens ?? null,
          outputTokens: usage?.output_tokens ?? null,
          estimatedCostUsd: usage?.estimated_cost_usd ?? null,
          errorCode: failure?.code ?? null,
          createdAt: this.clock.now(),
        },
      });
    } catch (error) {
      // Las métricas no deben romper la operación.
      this.logger.warn({ err: error instanceof Error ? error.message : 'unknown' }, 'No se pudo registrar el uso');
    }
  }
}
