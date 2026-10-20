import { Injectable } from '@nestjs/common';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { AppConfig } from '../../../config/app-config';
import {
  GoogleAuthError,
  GoogleIdentityProvider,
  type AuthorizationRequest,
  type GoogleIdentityClaims,
} from './google-identity';

const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

/**
 * Con `GOOGLE_OAUTH_TEST_BASE_URL` (solo E2E; el esquema de entorno lo prohíbe en producción) el
 * flujo apunta a un servidor OIDC simulado con las mismas rutas que Google. La verificación del
 * `id_token` es la misma (firma, `iss`, `aud`, `exp`); cambia solo de dónde salen las claves.
 */
function testEndpoints(base: string | undefined) {
  if (!base) return undefined;
  const at = (path: string) => new URL(path, base).toString();
  return {
    authorization: at('/o/oauth2/v2/auth'),
    client: {
      oauth2TokenUrl: at('/token'),
      oauth2FederatedSignonPemCertsUrl: at('/oauth2/v1/certs'),
      oauth2FederatedSignonJwkCertsUrl: at('/oauth2/v3/certs'),
    },
  };
}

function toClaims(payload: TokenPayload | undefined): GoogleIdentityClaims {
  if (!payload?.sub) {
    throw new GoogleAuthError('id_token sin sub');
  }
  return {
    sub: payload.sub,
    email: payload.email?.toLowerCase(),
    emailVerified: payload.email_verified === true,
    name: payload.name,
    picture: payload.picture,
    nonce: payload.nonce,
  };
}

/** Flujo Authorization Code + PKCE con la librería oficial de Google (ADR-0005). */
@Injectable()
export class GoogleOAuthClient extends GoogleIdentityProvider {
  private readonly testOverride: ReturnType<typeof testEndpoints>;

  constructor(private readonly config: AppConfig) {
    super();
    this.testOverride = testEndpoints(config.env.GOOGLE_OAUTH_TEST_BASE_URL);
  }

  isWebConfigured(): boolean {
    return this.config.googleOAuthConfigured;
  }

  isMobileConfigured(): boolean {
    return this.mobileAudiences().length > 0;
  }

  buildAuthorizationUrl({ state, nonce, codeChallenge }: AuthorizationRequest): string {
    const { GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI } = this.config.env;
    const url = new URL(this.testOverride?.authorization ?? AUTHORIZATION_ENDPOINT);
    url.search = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID ?? '',
      redirect_uri: GOOGLE_REDIRECT_URI ?? '',
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  async exchangeCode(code: string, codeVerifier: string): Promise<GoogleIdentityClaims> {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = this.config.env;
    const client = new OAuth2Client({
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      redirectUri: GOOGLE_REDIRECT_URI,
      endpoints: this.testOverride?.client,
    });
    const { tokens } = await client.getToken({ code, codeVerifier });
    if (!tokens.id_token) {
      throw new GoogleAuthError('Google no devolvió id_token');
    }
    // Verifica firma con las claves públicas de Google, `iss`, `aud` y `exp`.
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: GOOGLE_CLIENT_ID });
    return toClaims(ticket.getPayload());
  }

  async verifyMobileIdToken(idToken: string): Promise<GoogleIdentityClaims> {
    const ticket = await new OAuth2Client({ endpoints: this.testOverride?.client }).verifyIdToken({
      idToken,
      audience: this.mobileAudiences(),
    });
    return toClaims(ticket.getPayload());
  }

  private mobileAudiences(): string[] {
    return (this.config.env.GOOGLE_MOBILE_CLIENT_IDS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
  }
}
