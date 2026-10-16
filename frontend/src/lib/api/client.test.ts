import { describe, expect, it } from 'vitest';
import { apiError, mockApi } from '../../test/api-mock';
import { api, ApiError } from './client';

describe('cliente de la API', () => {
  it('envía X-CSRF-Token (copiado de la cookie) solo en escrituras', async () => {
    document.cookie = 'tipi_csrf=token-123; path=/';
    const mock = mockApi({ 'GET /me': { body: {} }, 'PATCH /me': { body: {} } });
    await api.get('/me');
    await api.patch('/me', { displayName: 'Ana' });
    expect(mock.calls[0]?.headers.get('X-CSRF-Token')).toBeNull();
    expect(mock.calls[1]?.headers.get('X-CSRF-Token')).toBe('token-123');
    expect(mock.calls[1]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('convierte el formato común de errores en ApiError', async () => {
    mockApi({ 'GET /me': apiError(401, 'unauthenticated', 'Tenés que iniciar sesión.') });
    const error = await api.get('/me').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: 'unauthenticated', message: 'Tenés que iniciar sesión.' });
  });

  it('una falla de red es un error con status 0 y mensaje en español', async () => {
    const mock = mockApi({});
    mock.spy.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = (await api.get('/me').catch((caught: unknown) => caught)) as ApiError;
    expect(error.isNetworkError).toBe(true);
    expect(error.message).toMatch(/conexión/);
  });

  it('204 devuelve undefined y la query se arma sin vacíos', async () => {
    const mock = mockApi({ 'DELETE /vocabulary/x': { status: 204 }, 'GET /vocabulary': { body: {} } });
    expect(await api.delete('/vocabulary/x')).toBeUndefined();
    await api.get('/vocabulary', { query: { q: 'bark', status: '', page: 2, due: undefined } });
    expect(mock.calls[1]?.url.search).toBe('?q=bark&page=2');
  });
});
