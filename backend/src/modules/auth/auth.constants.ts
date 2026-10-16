export const SESSION_COOKIE = 'tipi_session';
export const CSRF_COOKIE = 'tipi_csrf';
export const OAUTH_COOKIE = 'tipi_oauth';
export const CSRF_HEADER = 'x-csrf-token';

/** La cookie de sesión solo viaja a la API (ADR-0005). */
export const SESSION_COOKIE_PATH = '/api';
export const OAUTH_COOKIE_PATH = '/api/v1/auth/google';
export const OAUTH_COOKIE_TTL_MS = 10 * 60 * 1000;

/** `last_used_at` (y la expiración deslizante) se actualiza como máximo una vez por hora. */
export const SESSION_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export const DAY_MS = 24 * 60 * 60 * 1000;
