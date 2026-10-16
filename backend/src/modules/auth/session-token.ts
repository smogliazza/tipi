import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Token opaco de 32 bytes en base64url. Solo existe en claro en la cookie o el dispositivo. */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 en hexadecimal: lo único que se guarda en `auth_sessions.token_hash`. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Comparación en tiempo constante (longitudes distintas → false sin filtrar tiempos útiles). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}
