import type { Env } from './env.schema';

/** Configuración validada, inyectable en cualquier servicio (token: AppConfig). */
export class AppConfig {
  constructor(readonly env: Env) {}

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get googleOAuthConfigured(): boolean {
    return Boolean(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
  }

  /** Web Push configurado (las cuatro variables; el esquema exige todas o ninguna). */
  get pushConfigured(): boolean {
    return Boolean(this.env.VAPID_PUBLIC_KEY && this.env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY);
  }
}
