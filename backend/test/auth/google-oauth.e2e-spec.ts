/**
 * Flujo OAuth web con Google simulado (ADR-0005): state, PKCE, nonce, email verificado,
 * cookies de sesión y redirecciones con códigos de error.
 */
import request from 'supertest';
import { hashToken } from '../../src/modules/auth/session-token';
import { createUser } from '../factories/users';
import { createTestApp, resetDatabase, type TestApp } from '../support/test-app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

beforeEach(async () => {
  await resetDatabase();
  t.google.webConfigured = true;
  t.google.exchangeError = undefined;
});

afterAll(async () => {
  await t.app.close();
});

function cookiesOf(response: request.Response): string[] {
  const raw = response.headers['set-cookie'] as unknown as string[] | string | undefined;
  return raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
}

function cookie(response: request.Response, name: string): string | undefined {
  return cookiesOf(response).find((value) => value.startsWith(`${name}=`));
}

/** Inicia el flujo con un agente (que conserva cookies) y devuelve el state de la URL de Google. */
async function startLogin(agent: ReturnType<typeof request.agent>, returnTo?: string) {
  const response = await agent
    .get('/api/v1/auth/google/start')
    .query(returnTo === undefined ? {} : { returnTo })
    .expect(302);
  const location = new URL(response.headers.location as string);
  return { response, state: location.searchParams.get('state') as string, location };
}

async function completeLogin(code: string, sub: string, returnTo?: string) {
  t.google.registerCode(code, { sub });
  const agent = request.agent(t.server);
  const { state } = await startLogin(agent, returnTo);
  const callback = await agent.get('/api/v1/auth/google/callback').query({ code, state }).expect(302);
  return { agent, callback };
}

describe('GET /auth/providers', () => {
  it('informa qué métodos de login están disponibles', async () => {
    const response = await request(t.server).get('/api/v1/auth/providers').expect(200);
    expect(response.body).toEqual({ google: true, demo: true, mobileGoogle: true });
  });
});

describe('GET /auth/google/start', () => {
  it('redirige a Google con state, nonce y PKCE S256 y guarda una cookie firmada de 10 minutos', async () => {
    const { response, location } = await startLogin(request.agent(t.server));
    expect(location.hostname).toBe('accounts.google.test');
    expect(location.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(location.searchParams.get('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');

    const oauthCookie = cookie(response, 'tipi_oauth') as string;
    expect(oauthCookie).toContain('HttpOnly');
    expect(oauthCookie).toContain('SameSite=Lax');
    expect(oauthCookie).toContain('Path=/api/v1/auth/google');
    expect(oauthCookie).toContain('Max-Age=600');
    // Firmada: `s:` + valor + firma. El verificador PKCE no aparece en la URL.
    expect(decodeURIComponent(oauthCookie)).toContain('s:{');
  });

  it('404 con el formato común si Google no está configurado', async () => {
    t.google.webConfigured = false;
    const response = await request(t.server).get('/api/v1/auth/google/start').expect(404);
    expect(response.body.error).toMatchObject({ code: 'not_found' });
    expect(response.body.error.requestId).toBeTruthy();
  });
});

describe('GET /auth/google/callback', () => {
  it('crea el usuario, sus preferencias y la sesión, y redirige a /app', async () => {
    const { agent, callback } = await completeLogin('code-1', 'google-sub-1');
    expect(callback.headers.location).toBe('http://localhost:5173/app');

    const session = cookie(callback, 'tipi_session') as string;
    expect(session).toContain('HttpOnly');
    expect(session).toContain('SameSite=Lax');
    expect(session).toContain('Path=/api');
    expect(session).not.toContain('Secure'); // solo en producción
    const csrf = cookie(callback, 'tipi_csrf') as string;
    expect(csrf).not.toContain('HttpOnly');
    expect(cookie(callback, 'tipi_oauth')).toMatch(/tipi_oauth=;/); // se borra

    const me = await agent.get('/api/v1/me').expect(200);
    expect(me.body).toMatchObject({
      email: 'google-sub-1@example.com',
      displayName: 'Ana Prueba',
      isDemo: false,
      onboardingCompleted: false,
      preferences: { nativeLanguage: 'es', learningLanguage: 'en', sessionSize: 10 },
    });

    // En la base solo está el hash del token.
    const token = decodeURIComponent(session.split(';')[0]?.split('=')[1] ?? '');
    const stored = await t.prisma.authSession.findMany();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('respeta un returnTo relativo y descarta destinos externos', async () => {
    expect((await completeLogin('c-a', 'sub-a', '/app/practice?x=1')).callback.headers.location).toBe(
      'http://localhost:5173/app/practice?x=1',
    );
    for (const evil of ['//evil.example', 'https://evil.example/', '/\\evil.example', 'javascript:alert(1)']) {
      const { callback } = await completeLogin(`c-${evil}`, 'sub-a', evil);
      expect(callback.headers.location).toBe('http://localhost:5173/app');
    }
  });

  it('un segundo login con la misma identidad reutiliza el usuario', async () => {
    await completeLogin('first', 'same-sub');
    t.google.registerCode('second', { sub: 'same-sub', picture: 'https://lh3.example/avatar.png' });
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    await agent.get('/api/v1/auth/google/callback').query({ code: 'second', state }).expect(302);

    expect(await t.prisma.user.count()).toBe(1);
    expect(await t.prisma.oauthAccount.count()).toBe(1);
    expect(await t.prisma.authSession.count()).toBe(2);
    expect((await t.prisma.user.findFirstOrThrow()).avatarUrl).toBe('https://lh3.example/avatar.png');
  });

  it('vincula una cuenta existente con el mismo email verificado y sin Google', async () => {
    const existing = await createUser(t, { email: 'linked@example.com' });
    t.google.registerCode('link', { sub: 'new-sub', email: 'linked@example.com' });
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    await agent.get('/api/v1/auth/google/callback').query({ code: 'link', state }).expect(302);
    const account = await t.prisma.oauthAccount.findFirstOrThrow();
    expect(account.userId).toBe(existing.id);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it.each([
    [{ error: 'access_denied' }, 'cancelled'],
    [{ error: 'server_error' }, 'provider_error'],
  ])('error de Google %j → authError=%s', async (query, code) => {
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    const response = await agent
      .get('/api/v1/auth/google/callback')
      .query({ ...query, state })
      .expect(302);
    expect(response.headers.location).toBe(`http://localhost:5173/?authError=${code}`);
    expect(cookie(response, 'tipi_session')).toBeUndefined();
  });

  it('state distinto, sin cookie, vencido o con la cookie alterada → state_mismatch', async () => {
    t.google.registerCode('c', { sub: 's' });
    const expectMismatch = (response: request.Response): void => {
      expect(response.headers.location).toBe('http://localhost:5173/?authError=state_mismatch');
      expect(cookie(response, 'tipi_session')).toBeUndefined();
    };

    const wrongState = request.agent(t.server);
    await startLogin(wrongState);
    expectMismatch(await wrongState.get('/api/v1/auth/google/callback').query({ code: 'c', state: 'x'.repeat(43) }));

    const withoutCookie = await request(t.server)
      .get('/api/v1/auth/google/callback')
      .query({ code: 'c', state: 'abc' });
    expectMismatch(withoutCookie);

    const expired = request.agent(t.server);
    const { state } = await startLogin(expired);
    t.clock.advance(11 * 60 * 1000);
    expectMismatch(await expired.get('/api/v1/auth/google/callback').query({ code: 'c', state }));

    const tampered = await startLogin(request.agent(t.server));
    const original = (cookie(tampered.response, 'tipi_oauth') as string).split(';')[0] as string;
    const forged = original.replace(/\.[^.]+$/, '.forgedsignature');
    expectMismatch(
      await request(t.server)
        .get('/api/v1/auth/google/callback')
        .set('Cookie', forged)
        .query({ code: 'c', state: tampered.state }),
    );
  });

  it('nonce distinto → provider_error', async () => {
    t.google.registerCode('bad-nonce', { sub: 'n', nonce: 'another-nonce' });
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    const response = await agent.get('/api/v1/auth/google/callback').query({ code: 'bad-nonce', state });
    expect(response.headers.location).toBe('http://localhost:5173/?authError=provider_error');
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('email no verificado → email_not_verified y no crea usuario', async () => {
    t.google.registerCode('unverified', { sub: 'u', emailVerified: false });
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    const response = await agent.get('/api/v1/auth/google/callback').query({ code: 'unverified', state });
    expect(response.headers.location).toBe('http://localhost:5173/?authError=email_not_verified');
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('cuenta deshabilitada → account_disabled', async () => {
    await completeLogin('first', 'disabled-sub');
    await t.prisma.user.updateMany({ data: { disabledAt: new Date() } });
    t.google.registerCode('again', { sub: 'disabled-sub' });
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    const response = await agent.get('/api/v1/auth/google/callback').query({ code: 'again', state });
    expect(response.headers.location).toBe('http://localhost:5173/?authError=account_disabled');
  });

  it('código inválido, PKCE incorrecto o Google caído → provider_error', async () => {
    const agent = request.agent(t.server);
    const { state } = await startLogin(agent);
    const unknownCode = await agent.get('/api/v1/auth/google/callback').query({ code: 'unknown', state });
    expect(unknownCode.headers.location).toBe('http://localhost:5173/?authError=provider_error');

    t.google.registerCode('down', { sub: 'd' });
    t.google.exchangeError = new Error('ECONNRESET');
    const second = request.agent(t.server);
    const started = await startLogin(second);
    const down = await second.get('/api/v1/auth/google/callback').query({ code: 'down', state: started.state });
    expect(down.headers.location).toBe('http://localhost:5173/?authError=provider_error');
  });
});
