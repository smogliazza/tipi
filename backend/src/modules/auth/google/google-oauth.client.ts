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
  constructor(private readonly config: AppConfig) {
    super();
  }

  isWebConfigured(): boolean {
    return this.config.googleOAuthConfigured;
  }

  isMobileConfigured(): boolean {
    return this.mobileAudiences().length > 0;
  }

  buildAuthorizationUrl({ state, nonce, codeChallenge }: AuthorizationRequest): string {
    const { GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI } = this.config.env;
    const url = new URL(AUTHORIZATION_ENDPOINT);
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
    const ticket = await new OAuth2Client().verifyIdToken({ idToken, audience: this.mobileAudiences() });
    return toClaims(ticket.getPayload());
  }

  private mobileAudiences(): string[] {
    return (this.config.env.GOOGLE_MOBILE_CLIENT_IDS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
  }
}
