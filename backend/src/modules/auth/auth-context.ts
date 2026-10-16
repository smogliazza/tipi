import type { AuthSession, User } from '../../generated/prisma/client';

/** Contexto de autenticación de una petición (lo asigna AuthGuard en `request.auth`). */
export interface AuthContext {
  user: User;
  session: AuthSession;
  /** `cookie` (web, exige CSRF en escrituras) o `bearer` (apps móviles, sin CSRF). */
  via: 'cookie' | 'bearer';
}
