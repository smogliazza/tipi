import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ToastProvider } from '../components/Toasts';
import { ApiError } from '../lib/api/client';
import { queryKeys } from '../lib/api/endpoints';

/** No se reintentan errores del cliente (4xx): solo fallas de red o del servidor. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // Si la sesión venció mientras se usaba la app, se vuelve a consultar /me y
      // RequireAuth redirige a la landing.
      onError: (error, query) => {
        if (error instanceof ApiError && error.status === 401 && query.queryKey[0] !== queryKeys.me[0]) {
          client.setQueryData(queryKeys.me, null);
        }
      },
    }),
    defaultOptions: {
      // offlineFirst: sin conexión igual se intenta una vez, así el service worker puede
      // responder con la última copia guardada (ADR-0017). Las escrituras fallan enseguida
      // con un error de red en lugar de quedar en pausa.
      queries: { retry: shouldRetry, staleTime: 15_000, refetchOnWindowFocus: false, networkMode: 'offlineFirst' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  return client;
}

export function AppProviders({ children, client }: { children: ReactNode; client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? createQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
