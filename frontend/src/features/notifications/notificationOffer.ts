import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me } from '../../lib/api/types';
import { pushSupported, subscribeThisBrowser } from '../../lib/pwa/push';

export const DEFAULT_REMINDER_TIME = '19:00';
const ASKED_KEY = 'tipi.notify-asked';

/**
 * Qué se le puede ofrecer a esta persona en este dispositivo:
 * - `offer`: botón para activar (el permiso se pide al tocarlo);
 * - `install-ios`: iPhone/iPad sin la app instalada (Safari no admite push en una pestaña);
 * - `none`: no hay nada útil que ofrecer (servidor sin push, navegador sin soporte, bloqueadas o ya activas).
 */
export type OfferState = 'loading' | 'offer' | 'install-ios' | 'none';

/** iPhone o iPad en el navegador, no como app instalada. */
export function isIosBrowserTab(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

/** Ya se ofreció en este dispositivo (se aceptó o se dijo "Ahora no"): no se insiste. */
export function wasOffered(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) !== null;
  } catch {
    return false;
  }
}

export function markOffered(): void {
  try {
    localStorage.setItem(ASKED_KEY, new Date().toISOString());
  } catch {
    // Sin almacenamiento: a lo sumo se vuelve a ofrecer una vez.
  }
}

export function useOfferState(me: Me): OfferState {
  const iosTab = isIosBrowserTab();
  const supported = pushSupported();
  const config = useQuery({
    queryKey: queryKeys.pushConfig,
    queryFn: endpoints.pushConfig,
    staleTime: Infinity,
    enabled: supported || iosTab,
  });
  if (me.preferences.notificationsEnabled) return 'none';
  if (!supported && !iosTab) return 'none';
  if (config.isPending) return 'loading';
  if (!config.data?.enabled) return 'none';
  if (iosTab) return 'install-ios';
  if (Notification.permission === 'denied') return 'none';
  return 'offer';
}

/** Activa las notificaciones en un toque: permiso, suscripción de este navegador y hora del aviso. */
export function useEnableNotifications(me: Me) {
  const client = useQueryClient();
  const [denied, setDenied] = useState(false);
  const enable = useMutation({
    mutationFn: async (reminderLocalTime: string) => {
      const config = await client.fetchQuery({
        queryKey: queryKeys.pushConfig,
        queryFn: endpoints.pushConfig,
        staleTime: Infinity,
      });
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setDenied(true);
        throw new Error('permission');
      }
      await subscribeThisBrowser(config.publicKey ?? '');
      return endpoints.updatePreferences({ ...me.preferences, notificationsEnabled: true, reminderLocalTime });
    },
    onSuccess: (preferences) => {
      client.setQueryData<Me | null>(queryKeys.me, (current) => (current ? { ...current, preferences } : current));
    },
  });
  return { enable, denied };
}
