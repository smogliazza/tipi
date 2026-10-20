import { z } from 'zod';

/**
 * Esquema de variables de entorno del backend.
 * Fuente: docs/operations/environment-variables.md. Si una variable obligatoria
 * falta o es inválida, el backend no arranca y explica qué corregir.
 */

const MIN_SECRET_LENGTH = 32;

/** Los `.env` suelen dejar variables vacías (`GOOGLE_CLIENT_ID=`): se tratan como ausentes. */
const optionalString = z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());

const booleanFlag = (defaultValue: boolean) =>
  z
    .preprocess(
      (value) => (value === '' || value === undefined ? undefined : value),
      z.enum(['true', 'false']).optional(),
    )
    .transform((value) => (value === undefined ? defaultValue : value === 'true'));

const positiveInt = (defaultValue: number) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.coerce.number().int().positive().default(defaultValue));

const postgresUrl = z
  .string()
  .url()
  .refine((value) => /^postgres(ql)?:\/\//.test(value), 'debe empezar con postgresql://');

const LADDER_UNITS_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/**
 * Convierte `5m,8h,24h,…` en milisegundos. Entre 2 y 20 escalones estrictamente
 * crecientes (docs/domain/spaced-repetition.md).
 */
export function parseLadder(raw: string): number[] {
  const steps = raw.split(',').map((part) => part.trim());
  const values = steps.map((step) => {
    const match = /^(\d+)([mhd])$/.exec(step);
    if (!match) {
      throw new Error(`escalón inválido "${step}" (usar números con m, h o d)`);
    }
    const [, amount, unit] = match as unknown as [string, string, keyof typeof LADDER_UNITS_MS];
    const ms = Number(amount) * LADDER_UNITS_MS[unit];
    if (ms <= 0) {
      throw new Error(`escalón inválido "${step}" (debe ser mayor que cero)`);
    }
    return ms;
  });
  if (values.length < 2 || values.length > 20) {
    throw new Error(`debe tener entre 2 y 20 escalones (tiene ${values.length})`);
  }
  values.forEach((value, index) => {
    const previous = values[index - 1];
    if (previous !== undefined && value <= previous) {
      throw new Error('los escalones deben ser estrictamente crecientes');
    }
  });
  return values;
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: positiveInt(3000),
    APP_URL: z.string().url(),
    FRONTEND_URL: z.string().url(),
    DATABASE_URL: postgresUrl,
    DATABASE_URL_TEST: z.preprocess((value) => (value === '' ? undefined : value), postgresUrl.optional()),
    SESSION_COOKIE_SECRET: z.string().min(MIN_SECRET_LENGTH, `debe tener al menos ${MIN_SECRET_LENGTH} caracteres`),
    SESSION_TTL_DAYS: positiveInt(30),
    SESSION_ABSOLUTE_TTL_DAYS: positiveInt(90),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    GOOGLE_REDIRECT_URI: z.preprocess((value) => (value === '' ? undefined : value), z.string().url().optional()),
    GOOGLE_MOBILE_CLIENT_IDS: optionalString,
    /** Solo E2E: servidor OIDC simulado en lugar de Google. Prohibido en producción. */
    GOOGLE_OAUTH_TEST_BASE_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().url().optional(),
    ),
    DEMO_MODE: booleanFlag(false),
    DEMO_MODE_ALLOW_IN_PRODUCTION: booleanFlag(false),
    LANGUAGE_SERVICE_URL: z.string().url(),
    INTERNAL_SERVICE_TOKEN: z.string().min(MIN_SECRET_LENGTH, `debe tener al menos ${MIN_SECRET_LENGTH} caracteres`),
    LANGUAGE_SERVICE_TIMEOUT_MS: positiveInt(15000),
    LANGUAGE_SERVICE_BATCH_TIMEOUT_MS: positiveInt(8000),
    SRS_LADDER: z
      .preprocess((value) => (value === '' ? undefined : value), z.string().default('5m,8h,24h,3d,7d,30d,180d'))
      .transform((value, context) => {
        try {
          return parseLadder(value);
        } catch (error) {
          context.addIssue({ code: 'custom', message: (error as Error).message });
          return z.NEVER;
        }
      }),
    PRACTICE_DEFAULT_SESSION_SIZE: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().int().min(3).max(20).default(10),
    ),
    TRANSLATION_CACHE_TTL_DAYS: positiveInt(30),
    RATE_LIMIT_TRANSLATIONS_PER_MINUTE: positiveInt(30),
    RATE_LIMIT_TRANSLATIONS_PER_DAY: positiveInt(500),
    RATE_LIMIT_LOGIN_PER_MINUTE: positiveInt(10),
    RATE_LIMIT_DEFAULT_PER_MINUTE: positiveInt(300),
    CORS_ALLOWED_ORIGINS: optionalString,
    LOG_LEVEL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    ),
    /** Web Push (Fase 7). Las cuatro juntas o ninguna; sin ellas, las notificaciones quedan apagadas. */
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        // Los servicios de push (sobre todo Apple) rechazan un sujeto mal formado.
        .regex(
          /^(mailto:[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+|https:\/\/[^\s<>]+)$/,
          'debe ser mailto:<email válido> o una URL https://',
        )
        .optional(),
    ),
    PUSH_SUBSCRIPTION_ENCRYPTION_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        .refine(
          (value) => Buffer.from(value, 'base64').length === 32,
          'debe ser una clave de 32 bytes en base64 (pnpm push:keys)',
        )
        .optional(),
    ),
    OPENAPI_ENABLED: z.preprocess((value) => (value === '' ? undefined : value), z.enum(['true', 'false']).optional()),
  })
  .superRefine((env, context) => {
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_SECRET'],
        message: 'GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET se configuran juntas (o ninguna)',
      });
    }
    if (env.GOOGLE_CLIENT_ID && !env.GOOGLE_REDIRECT_URI) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_REDIRECT_URI'],
        message: 'obligatoria cuando Google OAuth está configurado',
      });
    }
    if (env.NODE_ENV === 'production' && env.DEMO_MODE && !env.DEMO_MODE_ALLOW_IN_PRODUCTION) {
      context.addIssue({
        code: 'custom',
        path: ['DEMO_MODE'],
        message: 'DEMO_MODE=true en producción requiere DEMO_MODE_ALLOW_IN_PRODUCTION=true',
      });
    }
    if (env.NODE_ENV === 'production' && env.GOOGLE_OAUTH_TEST_BASE_URL) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_OAUTH_TEST_BASE_URL'],
        message: 'solo para pruebas E2E: no se permite en producción',
      });
    }
    const push = [env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT, env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY];
    if (push.some(Boolean) && !push.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['VAPID_PUBLIC_KEY'],
        message:
          'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT y PUSH_SUBSCRIPTION_ENCRYPTION_KEY se configuran juntas (o ninguna)',
      });
    }
    if (env.SESSION_ABSOLUTE_TTL_DAYS < env.SESSION_TTL_DAYS) {
      context.addIssue({
        code: 'custom',
        path: ['SESSION_ABSOLUTE_TTL_DAYS'],
        message: 'no puede ser menor que SESSION_TTL_DAYS',
      });
    }
  })
  .transform((env) => ({
    ...env,
    OPENAPI_ENABLED: env.OPENAPI_ENABLED === undefined ? env.NODE_ENV !== 'production' : env.OPENAPI_ENABLED === 'true',
  }));

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvironmentError extends Error {
  constructor(readonly issues: string[]) {
    super(
      `Configuración inválida. Revisá las variables de entorno:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'InvalidEnvironmentError';
  }
}

/** Valida el entorno. Nunca incluye valores en el mensaje de error (pueden ser secretos). */
export function validateEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const name = issue.path.join('.') || '(general)';
      return `${name}: ${issue.message}`;
    });
    throw new InvalidEnvironmentError(issues);
  }
  return result.data;
}
