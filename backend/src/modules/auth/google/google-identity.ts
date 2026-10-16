/**
 * Identidad de Google ya verificada (firma, `iss`, `aud` y `exp` del `id_token`).
 * `nonce` y `email_verified` los comprueba AuthService, que no confía en nada que
 * envíe el frontend.
 */
export interface GoogleIdentityClaims {
  sub: string;
  email: string | undefined;
  emailVerified: boolean;
  name: string | undefined;
  picture: string | undefined;
  nonce: string | undefined;
}

export interface AuthorizationRequest {
  state: string;
  nonce: string;
  codeChallenge: string;
}

/**
 * Puerto hacia Google. Implementación real: GoogleOAuthClient (google-auth-library).
 * Los tests de integración lo reemplazan por un proveedor simulado (sin red).
 */
export abstract class GoogleIdentityProvider {
  abstract isWebConfigured(): boolean;
  abstract isMobileConfigured(): boolean;
  abstract buildAuthorizationUrl(request: AuthorizationRequest): string;
  /** Intercambia el `code` (con PKCE) y verifica el `id_token` devuelto. */
  abstract exchangeCode(code: string, codeVerifier: string): Promise<GoogleIdentityClaims>;
  /** Verifica un `id_token` emitido para una app móvil (audiencias GOOGLE_MOBILE_CLIENT_IDS). */
  abstract verifyMobileIdToken(idToken: string): Promise<GoogleIdentityClaims>;
}

export class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}
