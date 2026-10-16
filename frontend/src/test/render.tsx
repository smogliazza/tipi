import { render, type RenderResult } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AppRoutes } from '../app/App';
import { AppProviders, createQueryClient } from '../app/providers';

/** Renderiza la aplicación completa en una URL, con un cliente de consultas nuevo. */
export function renderApp(path: string): RenderResult {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  return render(
    <AppProviders client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
}

export function setCookie(value: string): void {
  document.cookie = value;
}
