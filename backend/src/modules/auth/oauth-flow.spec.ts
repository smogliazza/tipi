import { codeChallengeFor, createOAuthState, parseOAuthState, safeAvatarUrl, sanitizeReturnTo } from './oauth-flow';

describe('sanitizeReturnTo', () => {
  it.each([
    ['/app', '/app'],
    ['/app/practice?session=1#top', '/app/practice?session=1#top'],
    ['/app/../settings', '/settings'],
  ])('acepta la ruta relativa %j', (input, expected) => {
    expect(sanitizeReturnTo(input)).toBe(expected);
  });

  it.each([
    undefined,
    '',
    'app',
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    '/app\nSet-Cookie: x=1',
    ['/app'],
    `/${'a'.repeat(250)}`,
  ])('descarta %j y usa /app', (input) => {
    expect(sanitizeReturnTo(input)).toBe('/app');
  });
});

describe('PKCE', () => {
  it('calcula el code_challenge S256 (vector de prueba de la RFC 7636, apéndice B)', () => {
    expect(codeChallengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('el code_verifier tiene entre 43 y 128 caracteres no reservados', () => {
    const { codeVerifier } = createOAuthState(new Date(), 1000, '/app');
    expect(codeVerifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
  });
});

describe('parseOAuthState', () => {
  const now = new Date('2026-10-15T12:00:00Z');

  it('lee un estado vigente', () => {
    const state = createOAuthState(now, 600_000, '/app/x');
    expect(parseOAuthState(JSON.stringify(state), now)).toEqual(state);
  });

  it.each([
    [undefined],
    [false], // cookie firmada alterada: cookie-parser devuelve false
    ['no-es-json'],
    [JSON.stringify({ state: 'corto' })],
  ])('descarta %j', (raw) => {
    expect(parseOAuthState(raw, now)).toBeNull();
  });

  it('descarta un estado vencido', () => {
    const state = createOAuthState(now, 600_000, '/app');
    expect(parseOAuthState(JSON.stringify(state), new Date(now.getTime() + 600_000))).toBeNull();
  });
});

describe('safeAvatarUrl', () => {
  it('solo acepta https', () => {
    expect(safeAvatarUrl('https://lh3.googleusercontent.com/a')).toBe('https://lh3.googleusercontent.com/a');
    expect(safeAvatarUrl('http://example.com/a')).toBeNull();
    expect(safeAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(safeAvatarUrl(undefined)).toBeNull();
  });
});
