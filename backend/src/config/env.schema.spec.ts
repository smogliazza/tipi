import { InvalidEnvironmentError, parseLadder, validateEnv } from './env.schema';

const BASE = {
  NODE_ENV: 'development',
  APP_URL: 'http://localhost:5173',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://tipi:tipi_local_only@localhost:5432/tipi',
  SESSION_COOKIE_SECRET: 'x'.repeat(32),
  LANGUAGE_SERVICE_URL: 'http://localhost:8000',
  INTERNAL_SERVICE_TOKEN: 'y'.repeat(32),
};

function issuesOf(env: Record<string, string>): string[] {
  try {
    validateEnv(env);
  } catch (error) {
    if (error instanceof InvalidEnvironmentError) {
      return error.issues;
    }
    throw error;
  }
  return [];
}

describe('validateEnv', () => {
  it('aplica valores por defecto', () => {
    const env = validateEnv(BASE);
    expect(env.PORT).toBe(3000);
    expect(env.DEMO_MODE).toBe(false);
    expect(env.SRS_LADDER).toEqual([
      300_000, 28_800_000, 86_400_000, 259_200_000, 604_800_000, 2_592_000_000, 15_552_000_000,
    ]);
    expect(env.PRACTICE_DEFAULT_SESSION_SIZE).toBe(10);
    expect(env.OPENAPI_ENABLED).toBe(true);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('trata las variables vacías como ausentes', () => {
    const env = validateEnv({ ...BASE, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', PORT: '', DEMO_MODE: '' });
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.PORT).toBe(3000);
  });

  it.each([
    'NODE_ENV',
    'APP_URL',
    'FRONTEND_URL',
    'DATABASE_URL',
    'SESSION_COOKIE_SECRET',
    'LANGUAGE_SERVICE_URL',
    'INTERNAL_SERVICE_TOKEN',
  ])('exige %s', (name) => {
    const env: Record<string, string> = { ...BASE };
    delete env[name];
    expect(issuesOf(env).some((issue) => issue.startsWith(`${name}:`))).toBe(true);
  });

  it('exige secretos de al menos 32 caracteres y nunca muestra su valor', () => {
    const issues = issuesOf({ ...BASE, INTERNAL_SERVICE_TOKEN: 'short-secret' });
    expect(issues).toEqual(['INTERNAL_SERVICE_TOKEN: debe tener al menos 32 caracteres']);
    expect(issues.join()).not.toContain('short-secret');
  });

  it('rechaza una DATABASE_URL que no es de PostgreSQL', () => {
    expect(issuesOf({ ...BASE, DATABASE_URL: 'mysql://localhost/tipi' })).toHaveLength(1);
  });

  it('Google OAuth se configura completo o no se configura', () => {
    expect(issuesOf({ ...BASE, GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com' }).join()).toContain(
      'GOOGLE_CLIENT_SECRET',
    );
    expect(issuesOf({ ...BASE, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }).join()).toContain(
      'GOOGLE_REDIRECT_URI',
    );
  });

  it('DEMO_MODE en producción requiere permiso explícito', () => {
    expect(issuesOf({ ...BASE, NODE_ENV: 'production', DEMO_MODE: 'true' }).join()).toContain('DEMO_MODE');
    expect(
      issuesOf({ ...BASE, NODE_ENV: 'production', DEMO_MODE: 'true', DEMO_MODE_ALLOW_IN_PRODUCTION: 'true' }),
    ).toEqual([]);
  });

  it('el Google simulado del E2E nunca se acepta en producción', () => {
    const fake = { GOOGLE_OAUTH_TEST_BASE_URL: 'http://localhost:4011' };
    expect(issuesOf({ ...BASE, ...fake })).toEqual([]);
    expect(issuesOf({ ...BASE, ...fake, NODE_ENV: 'production' }).join()).toContain('GOOGLE_OAUTH_TEST_BASE_URL');
  });

  it('Web Push: las cuatro variables juntas, sujeto válido y clave de 32 bytes', () => {
    const push = {
      VAPID_PUBLIC_KEY: 'BPub',
      VAPID_PRIVATE_KEY: 'priv',
      VAPID_SUBJECT: 'mailto:hola@example.com',
      PUSH_SUBSCRIPTION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    };
    expect(issuesOf({ ...BASE, ...push })).toEqual([]);
    expect(issuesOf({ ...BASE, VAPID_PUBLIC_KEY: 'BPub' }).join()).toContain('se configuran juntas');
    expect(issuesOf({ ...BASE, ...push, VAPID_SUBJECT: 'hola@example.com' }).join()).toContain('mailto:');
    // El valor de ejemplo que imprimía `pnpm push:keys` no es un sujeto válido.
    expect(issuesOf({ ...BASE, ...push, VAPID_SUBJECT: 'mailto:<un email de contacto>' }).join()).toContain('mailto:');
    expect(issuesOf({ ...BASE, ...push, VAPID_SUBJECT: 'https://tipi.example.com' })).toEqual([]);
    const short = issuesOf({ ...BASE, ...push, PUSH_SUBSCRIPTION_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') });
    expect(short.join()).toContain('32 bytes');
    // El valor de la clave nunca aparece en el mensaje.
    expect(short.join()).not.toContain(Buffer.alloc(16).toString('base64'));
  });

  it('OpenAPI desactivado por defecto en producción', () => {
    expect(validateEnv({ ...BASE, NODE_ENV: 'production' }).OPENAPI_ENABLED).toBe(false);
  });

  it('rechaza un booleano mal escrito', () => {
    expect(issuesOf({ ...BASE, DEMO_MODE: 'yes' }).join()).toContain('DEMO_MODE');
  });

  it('rechaza un tamaño de sesión fuera de 3–20', () => {
    expect(issuesOf({ ...BASE, PRACTICE_DEFAULT_SESSION_SIZE: '25' }).join()).toContain(
      'PRACTICE_DEFAULT_SESSION_SIZE',
    );
  });
});

describe('parseLadder', () => {
  it('convierte unidades m, h y d', () => {
    expect(parseLadder('5m, 2h,1d')).toEqual([300_000, 7_200_000, 86_400_000]);
  });

  it.each([
    ['5m', 'entre 2 y 20'],
    [Array.from({ length: 21 }, (_, index) => `${index + 1}d`).join(','), 'entre 2 y 20'],
    ['5m,5m', 'estrictamente crecientes'],
    ['8h,5m', 'estrictamente crecientes'],
    ['5x,8h', 'escalón inválido'],
    ['0m,8h', 'mayor que cero'],
  ])('rechaza %j', (raw, message) => {
    expect(() => parseLadder(raw)).toThrow(message);
  });

  it('SRS_LADDER inválida impide arrancar', () => {
    expect(issuesOf({ ...BASE, SRS_LADDER: '8h,5m' }).join()).toContain('SRS_LADDER');
  });
});
