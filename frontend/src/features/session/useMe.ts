import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ApiError } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me } from '../../lib/api/types';
import { unsubscribeThisBrowser } from '../../lib/pwa/push';
import { clearOfflineData } from '../../lib/pwa/serviceWorker';

/**
 * Usuario actual. Sin sesión, `data` es `null` (no es un error): la landing lo usa para
 * decidir qué mostrar y las rutas privadas para redirigir.
 */
export function useMe(): UseQueryResult<Me | null> {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await endpoints.me();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

/** Cierra la sesión en el servidor y limpia todo lo cacheado. */
export function useLogout(): { logout: () => void; isPending: boolean } {
  const client = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: async () => {
      // Este navegador deja de recibir avisos de la cuenta (con la sesión todavía abierta).
      await unsubscribeThisBrowser().catch(() => undefined);
      await endpoints.logout();
    },
    onSettled: () => {
      void clearOfflineData();
      client.clear();
      client.setQueryData(queryKeys.me, null);
      void navigate('/', { replace: true });
    },
  });
  return { logout: () => mutation.mutate(), isPending: mutation.isPending };
}
