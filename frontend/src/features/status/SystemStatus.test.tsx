import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SystemStatus } from './SystemStatus';

function renderStatus() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockApi(ready: { body: unknown; status?: number }) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url === '/api/v1/health') return Promise.resolve(jsonResponse({ status: 'ok' }));
    if (url === '/api/v1/health/ready') return Promise.resolve(jsonResponse(ready.body, ready.status));
    return Promise.reject(new Error(`URL inesperada: ${url}`));
  });
}

describe('SystemStatus', () => {
  it('consulta /api/v1/health y /api/v1/health/ready y muestra el modo demo', async () => {
    const fetchMock = mockApi({
      body: { status: 'ok', checks: { database: 'ok', languageService: 'ok', languageProviderMode: 'demo' } },
    });
    renderStatus();

    expect(screen.getByText('Consultando…')).toBeInTheDocument();
    expect(await screen.findByText('Funcionando')).toBeInTheDocument();
    expect(await screen.findByText('Modo demo')).toBeInTheDocument();
    expect(screen.getByText('Conectada')).toBeInTheDocument();
    expect(screen.getByText('Conectado')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/health', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/health/ready', expect.anything());
  });

  it('muestra el estado degradado sin ocultarlo', async () => {
    mockApi({
      body: {
        status: 'degraded',
        checks: { database: 'ok', languageService: 'unreachable', languageProviderMode: 'unknown' },
      },
    });
    renderStatus();
    const row = (await screen.findByText('Servicio lingüístico')).closest('div') as HTMLElement;
    expect(within(row).getByText('Sin respuesta')).toBeInTheDocument();
  });

  it('interpreta el 503 de /health/ready como base sin conexión', async () => {
    mockApi({
      status: 503,
      body: { status: 'error', checks: { database: 'error', languageService: 'ok', languageProviderMode: 'demo' } },
    });
    renderStatus();
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument();
  });

  it('avisa si la API no responde y permite volver a comprobar', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderStatus();

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectarnos con la API');
    const callsBefore = fetchMock.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Volver a comprobar' }));
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore);
  });
});
