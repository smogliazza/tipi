import type { INestApplication } from '@nestjs/common';
import { requestIdMiddleware } from './common/request-id.middleware';

export const API_PREFIX = 'api/v1';

/** Configuración común de la app (la usan main.ts y los tests de integración). */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix(API_PREFIX);
  app.use(requestIdMiddleware);
  app.enableShutdownHooks();
  return app;
}
