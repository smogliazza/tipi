/**
 * El OpenAPI versionado (docs/architecture/openapi.json) coincide con el código y
 * /api/docs se sirve solo si OPENAPI_ENABLED.
 */
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { OPENAPI_PATH, serializeOpenApi } from '../scripts/openapi-export';
import { buildOpenApiDocument } from '../src/openapi';
import { createTestApp } from './support/test-app';

describe('OpenAPI', () => {
  it('docs/architecture/openapi.json está al día (si falla: make contracts)', async () => {
    const t = await createTestApp();
    try {
      expect(serializeOpenApi(buildOpenApiDocument(t.app))).toBe(readFileSync(OPENAPI_PATH, 'utf8'));
    } finally {
      await t.app.close();
    }
  });

  it('ninguna propiedad queda como objeto sin forma (falta `type` en un @ApiProperty anulable)', () => {
    const document = JSON.parse(readFileSync(OPENAPI_PATH, 'utf8')) as {
      components: { schemas: Record<string, { properties?: Record<string, Record<string, unknown>> }> };
    };
    const shapeless = Object.entries(document.components.schemas).flatMap(([schema, definition]) =>
      Object.entries(definition.properties ?? {})
        .filter(
          ([, property]) => property.type === 'object' && !property.properties && !property.$ref && !property.allOf,
        )
        .map(([name]) => `${schema}.${name}`),
    );
    expect(shapeless).toEqual([]);
  });

  it('/api/docs existe con OPENAPI_ENABLED=true', async () => {
    const t = await createTestApp({ OPENAPI_ENABLED: 'true' });
    try {
      const ui = await request(t.server).get('/api/docs').expect(200);
      expect(ui.text).toContain('swagger');
      const json = await request(t.server).get('/api/docs/openapi.json').expect(200);
      expect(json.body.info.title).toBe('TIPI API');
    } finally {
      await t.app.close();
    }
  });

  it('/api/docs no existe con OPENAPI_ENABLED=false', async () => {
    const t = await createTestApp({ OPENAPI_ENABLED: 'false' });
    try {
      await request(t.server).get('/api/docs').expect(404);
    } finally {
      await t.app.close();
    }
  });
});
