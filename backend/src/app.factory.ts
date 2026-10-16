import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { createValidationPipe } from './common/errors/validation';
import { requestIdMiddleware } from './common/request-id.middleware';
import { AppConfig } from './config/app-config';
import { setupOpenApi } from './openapi';

export const API_PREFIX = 'api/v1';

/** Configuración común de la app (la usan main.ts, los tests de integración y el export de OpenAPI). */
export function configureApp(app: INestApplication): INestApplication {
  const config = app.get(AppConfig);
  const express = app as NestExpressApplication;

  app.useLogger(app.get(Logger));
  express.disable('x-powered-by');
  // Detrás de un proxy local (Vite en desarrollo, proxy inverso en producción): IP real del cliente.
  express.set('trust proxy', 'loopback, linklocal, uniquelocal');
  express.useBodyParser('json', { limit: '64kb' });

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
      strictTransportSecurity: config.isProduction,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(cookieParser(config.env.SESSION_COOKIE_SECRET));

  const corsOrigins = (config.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins, credentials: true });
  }

  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  if (config.env.OPENAPI_ENABLED) {
    setupOpenApi(app);
  }
  app.enableShutdownHooks();
  return app;
}
