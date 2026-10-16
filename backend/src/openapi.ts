import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { SESSION_COOKIE } from './modules/auth/auth.constants';

/** Documento OpenAPI de la API pública (fuente de verdad desde la Fase 2, ADR-0004). */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('TIPI API')
    .setDescription(
      'API pública /api/v1 de TIPI. Errores con el formato común { error: { code, message, details?, requestId } }. ' +
        'Las escrituras autenticadas por cookie exigen X-CSRF-Token igual a la cookie tipi_csrf.',
    )
    .setVersion('1')
    .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE }, 'session')
    .addBearerAuth({ type: 'http', scheme: 'bearer', description: 'Token opaco de apps móviles' }, 'bearer')
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** `/api/docs` (solo si OPENAPI_ENABLED; por defecto, fuera de producción). */
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, () => buildOpenApiDocument(app), { jsonDocumentUrl: 'api/docs/openapi.json' });
}
