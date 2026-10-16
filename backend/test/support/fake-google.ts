import { createHash } from 'node:crypto';
import {
  GoogleAuthError,
  GoogleIdentityProvider,
  type AuthorizationRequest,
  type GoogleIdentityClaims,
} from '../../src/modules/auth/google/google-identity';

export type FakeIdentity = Partial<GoogleIdentityClaims> & { sub: string };

/**
 * Google simulado: sin red ni credenciales. Registra identidades por `code`, comprueba
 * PKCE (S256) contra el `code_challenge` de la URL de autorización y devuelve el
 * `nonce` de esa misma URL salvo que el test fije otro.
 */
export class FakeGoogleProvider extends GoogleIdentityProvider {
  webConfigured = true;
  mobileConfigured = true;
  private readonly codes = new Map<string, FakeIdentity>();
  private readonly mobileTokens = new Map<string, FakeIdentity>();
  private lastRequest: AuthorizationRequest | undefined;
  exchangeError: Error | undefined;

  isWebConfigured(): boolean {
    return this.webConfigured;
  }

  isMobileConfigured(): boolean {
    return this.mobileConfigured;
  }

  buildAuthorizationUrl(request: AuthorizationRequest): string {
    this.lastRequest = request;
    const url = new URL('https://accounts.google.test/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }

  registerCode(code: string, identity: FakeIdentity): void {
    this.codes.set(code, identity);
  }

  registerMobileToken(idToken: string, identity: FakeIdentity): void {
    this.mobileTokens.set(idToken, identity);
  }

  exchangeCode(code: string, codeVerifier: string): Promise<GoogleIdentityClaims> {
    if (this.exchangeError) {
      return Promise.reject(this.exchangeError);
    }
    const identity = this.codes.get(code);
    const challenge = createHash('sha256').update(codeVerifier).digest('base64url');
    if (!identity || !this.lastRequest || challenge !== this.lastRequest.codeChallenge) {
      return Promise.reject(new GoogleAuthError('invalid_grant'));
    }
    return Promise.resolve(this.toClaims(identity, this.lastRequest.nonce));
  }

  verifyMobileIdToken(idToken: string): Promise<GoogleIdentityClaims> {
    const identity = this.mobileTokens.get(idToken);
    return identity ? Promise.resolve(this.toClaims(identity, undefined)) : Promise.reject(new Error('invalid token'));
  }

  private toClaims(identity: FakeIdentity, nonce: string | undefined): GoogleIdentityClaims {
    return {
      email: `${identity.sub}@example.com`,
      emailVerified: true,
      name: 'Ana Prueba',
      picture: undefined,
      nonce,
      ...identity,
    };
  }
}
