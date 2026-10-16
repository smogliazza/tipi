import { createHash } from 'node:crypto';
import { z } from 'zod';
import { generateToken } from './session-token';

/** Reglas puras del flujo OAuth web. */

export const DEFAULT_RETURN_TO = '/app';
const RETURN_TO_MAX = 200;

/**
 * `returnTo` solo admite rutas relativas del frontend: empieza con una sola `/`, sin
 * barras invertidas, esquemas ni caracteres de control. Cualquier otra cosa → `/app`.
 */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > RETURN_TO_MAX) {
    return DEFAULT_RETURN_TO;
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || hasControlCharacters(value)) {
    return DEFAULT_RETURN_TO;
  }
  try {
    const parsed = new URL(value, 'https://tipi.invalid');
    if (parsed.origin !== 'https://tipi.invalid') {
      return DEFAULT_RETURN_TO;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_RETURN_TO;
  }
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/** Datos efímeros del flujo, guardados en la cookie firmada `tipi_oauth` (10 minutos). */
export const oauthStateSchema = z.object({
  state: z.string().min(16),
  nonce: z.string().min(16),
  codeVerifier: z.string().min(43).max(128),
  returnTo: z.string(),
  expiresAt: z.number().int(),
});
export type OAuthState = z.infer<typeof oauthStateSchema>;

export function createOAuthState(now: Date, ttlMs: number, returnTo: unknown): OAuthState {
  return {
    state: generateToken(),
    nonce: generateToken(),
    // RFC 7636: 43–128 caracteres; 32 bytes en base64url son 43.
    codeVerifier: generateToken(48),
    returnTo: sanitizeReturnTo(returnTo),
    expiresAt: now.getTime() + ttlMs,
  };
}

export function codeChallengeFor(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url');
}

export function parseOAuthState(raw: unknown, now: Date): OAuthState | null {
  if (typeof raw !== 'string') {
    return null;
  }
  try {
    const parsed = oauthStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.expiresAt <= now.getTime()) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** Códigos de error que el frontend muestra tras el callback (`/?authError=<code>`). */
export type AuthErrorCode =
  'cancelled' | 'state_mismatch' | 'email_not_verified' | 'account_disabled' | 'provider_error';

/** Solo acepta avatares https (data dictionary). */
export function safeAvatarUrl(picture: string | undefined): string | null {
  if (!picture || picture.length > 2048) {
    return null;
  }
  try {
    return new URL(picture).protocol === 'https:' ? picture : null;
  } catch {
    return null;
  }
}
