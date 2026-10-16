import type { AuthContext } from '../modules/auth/auth-context';

declare global {
  namespace Express {
    interface Request {
      /** Asignado por requestIdMiddleware. */
      requestId?: string;
      /** Asignado por AuthGuard cuando hay una sesión válida. */
      auth?: AuthContext;
    }
  }
}
