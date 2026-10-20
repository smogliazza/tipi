import { AppConfig } from '../../../config/app-config';
import { validateEnv } from '../../../config/env.schema';
import { GoogleOAuthClient } from './google-oauth.client';

const BASE = {
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:5173',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/tipi_test',
  SESSION_COOKIE_SECRET: 'x'.repeat(32),
  LANGUAGE_SERVICE_URL: 'http://localhost:8000',
  INTERNAL_SERVICE_TOKEN: 'y'.repeat(32),
};

function client(env: Record<string, string> = {}): GoogleOAuthClient {
  return new GoogleOAuthClient(new AppConfig(validateEnv({ ...BASE, ...env })));
}

describe('GoogleOAuthClient', () => {
  it('sin credenciales informa que no está configurado', () => {
    expect(client().isWebConfigured()).toBe(false);
    expect(client().isMobileConfigured()).toBe(false);
  });

  it('arma la URL de autorización con PKCE S256, state, nonce y scopes mínimos', () => {
    const google = client({
      GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:5173/api/v1/auth/google/callback',
      GOOGLE_MOBILE_CLIENT_IDS: 'a.apps, b.apps',
    });
    expect(google.isWebConfigured()).toBe(true);
    expect(google.isMobileConfigured()).toBe(true);

    const url = new URL(google.buildAuthorizationUrl({ state: 'st', nonce: 'no', codeChallenge: 'ch' }));
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id.apps.googleusercontent.com',
      redirect_uri: 'http://localhost:5173/api/v1/auth/google/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state: 'st',
      nonce: 'no',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    // El secreto nunca va en la URL.
    expect(url.toString()).not.toContain('secret');
  });

  it('con GOOGLE_OAUTH_TEST_BASE_URL (solo E2E) la autorización va al servidor simulado', () => {
    const google = client({
      GOOGLE_CLIENT_ID: 'e2e-client',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:5181/api/v1/auth/google/callback',
      GOOGLE_OAUTH_TEST_BASE_URL: 'http://localhost:4011',
    });
    const url = new URL(google.buildAuthorizationUrl({ state: 'st', nonce: 'no', codeChallenge: 'ch' }));
    expect(`${url.origin}${url.pathname}`).toBe('http://localhost:4011/o/oauth2/v2/auth');
  });
});
