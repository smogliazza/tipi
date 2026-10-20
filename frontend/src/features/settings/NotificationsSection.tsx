import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Alert, Badge, Card, ErrorState, LoadingState } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me, PushTestResult } from '../../lib/api/types';
import {
  currentPushSubscription,
  matchesServerKey,
  pushSupported,
  subscribeErrorMessage,
  subscribeThisBrowser,
  unsubscribeThisBrowser,
} from '../../lib/pwa/push';

const DEFAULT_TIME = '19:00';
const browserPushKey = ['push', 'browser'] as const;

type Schedule = { reminderLocalTime: string; quietHoursStart: string; quietHoursEnd: string };

/** Qué decir después de la notificación de prueba (`problem` lo informa el backend). */
export function testResultMessage(result: PushTestResult): { tone: 'ok' | 'warn' | 'error'; text: string } {
  if (result.sent > 0) {
    return {
      tone: 'ok',
      text:
        'Te mandamos una notificación de prueba. Si no aparece, revisá que el sistema operativo permita las ' +
        'notificaciones del navegador (y que no esté en modo «No molestar»).',
    };
  }
  switch (result.problem) {
    case 'credentials':
      return {
        tone: 'error',
        text:
          'El servicio de notificaciones rechazó las claves del servidor. Pasa si se cambiaron después de activarlas: ' +
          'tocá «Desactivar» y volvé a activarlas. Si sigue, revisá las variables VAPID_* del servidor.',
      };
    case 'network':
      return {
        tone: 'error',
        text: 'El servidor no pudo conectarse con el servicio de notificaciones. Probá de nuevo en un rato.',
      };
    case 'rejected':
      return {
        tone: 'error',
        text: 'El servicio de notificaciones rechazó el envío. Tocá «Desactivar» y volvé a activarlas.',
      };
    default:
      return {
        tone: 'warn',
        text:
          result.removed > 0
            ? 'El navegador había anulado la suscripción. Volvé a activar las notificaciones.'
            : 'No hay un navegador con las notificaciones activas. Activalas en este navegador.',
      };
  }
}

function validate(schedule: Schedule): string | undefined {
  if (!schedule.reminderLocalTime) return 'Elegí a qué hora querés el aviso.';
  if (Boolean(schedule.quietHoursStart) !== Boolean(schedule.quietHoursEnd)) {
    return 'Completá el inicio y el fin del horario silencioso, o dejá los dos vacíos.';
  }
  return undefined;
}

/**
 * Notificaciones (P1-02, ADR-0017): un resumen diario con consentimiento explícito.
 * Si el servidor no tiene Web Push o el navegador no lo admite, se explica y no hay controles.
 */
export function NotificationsSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const prefs = me.preferences;
  const config = useQuery({ queryKey: queryKeys.pushConfig, queryFn: endpoints.pushConfig, staleTime: Infinity });
  const supported = pushSupported();
  const browser = useQuery({
    queryKey: browserPushKey,
    // Una suscripción creada con otras claves VAPID ya no sirve: cuenta como no activada.
    queryFn: async () => {
      const subscription = await currentPushSubscription();
      return Boolean(subscription && matchesServerKey(subscription, config.data?.publicKey ?? ''));
    },
    enabled: supported && Boolean(config.data?.enabled),
  });
  const [schedule, setSchedule] = useState<Schedule>({
    reminderLocalTime: prefs.reminderLocalTime ?? DEFAULT_TIME,
    quietHoursStart: prefs.quietHoursStart ?? '',
    quietHoursEnd: prefs.quietHoursEnd ?? '',
  });
  const [error, setError] = useState<string | undefined>();
  const [denied, setDenied] = useState(supported && Notification.permission === 'denied');

  const savePreferences = async (notificationsEnabled: boolean) => {
    const preferences = await endpoints.updatePreferences({
      ...prefs,
      notificationsEnabled,
      reminderLocalTime: schedule.reminderLocalTime,
      quietHoursStart: schedule.quietHoursStart || null,
      quietHoursEnd: schedule.quietHoursEnd || null,
    });
    client.setQueryData<Me | null>(queryKeys.me, (current) => (current ? { ...current, preferences } : current));
  };

  const enable = useMutation({
    mutationFn: async () => {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setDenied(permission === 'denied');
        throw new Error('permission');
      }
      await subscribeThisBrowser(config.data?.publicKey ?? '');
      await savePreferences(true);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: browserPushKey });
      notify('Notificaciones activadas.');
    },
  });
  const saveSchedule = useMutation({
    mutationFn: () => savePreferences(prefs.notificationsEnabled),
    onSuccess: () => notify('Horario guardado.'),
  });
  const disable = useMutation({
    mutationFn: async () => {
      await unsubscribeThisBrowser();
      await savePreferences(false);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: browserPushKey });
      notify('Notificaciones desactivadas.');
    },
  });
  const test = useMutation({
    mutationFn: endpoints.testPush,
    onSuccess: () => void client.invalidateQueries({ queryKey: browserPushKey }),
  });
  const testOutcome = test.data ? testResultMessage(test.data) : null;

  const submit = (event: FormEvent, action: () => void) => {
    event.preventDefault();
    const problem = validate(schedule);
    setError(problem);
    if (!problem) action();
  };

  const heading = <h2 className="mb-2 text-xl font-semibold">Notificaciones</h2>;
  if (config.isPending) {
    return (
      <Card>
        {heading}
        <LoadingState label="Consultando notificaciones…" />
      </Card>
    );
  }
  if (config.isError) {
    return (
      <Card>
        {heading}
        <ErrorState message={errorMessage(config.error)} onRetry={() => void config.refetch()} />
      </Card>
    );
  }
  if (!config.data.enabled) {
    return (
      <Card>
        {heading}
        <p className="text-muted">Las notificaciones no están disponibles en este servidor.</p>
      </Card>
    );
  }
  if (!supported) {
    return (
      <Card>
        {heading}
        <p className="text-muted">
          Este navegador no admite notificaciones. En iPhone o iPad, primero agregá TIPI a la pantalla de inicio
          (Compartir → Agregar a inicio) y abrila desde ese ícono.
        </p>
      </Card>
    );
  }

  const thisBrowser = browser.data === true;
  const active = prefs.notificationsEnabled;
  // Errores del navegador al suscribirse (no de la API ni del permiso): mensaje con la causa.
  const subscribeFailed =
    enable.error !== null &&
    !(enable.error instanceof ApiError) &&
    !(enable.error instanceof Error && enable.error.message === 'permission');
  const errorFrom = (subscribeFailed ? null : enable.error) ?? saveSchedule.error ?? disable.error ?? test.error;
  return (
    <Card>
      {heading}
      <p className="text-muted">
        Un aviso por día, a la hora que elijas y solo si tenés palabras para repasar. Nunca en tu horario silencioso. El
        aviso no muestra tus palabras.
      </p>
      {active && (
        <p className="mt-3">
          <Badge tone="ok">{thisBrowser ? 'Activadas en este navegador' : 'Activadas en otro dispositivo'}</Badge>
        </p>
      )}
      <form
        className="mt-4 flex flex-col gap-4"
        noValidate
        onSubmit={(event) => submit(event, () => (active && thisBrowser ? saveSchedule.mutate() : enable.mutate()))}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Hora del aviso"
            type="time"
            value={schedule.reminderLocalTime}
            onChange={(event) => setSchedule({ ...schedule, reminderLocalTime: event.target.value })}
          />
          <TextField
            label="Silencio desde (opcional)"
            type="time"
            value={schedule.quietHoursStart}
            onChange={(event) => setSchedule({ ...schedule, quietHoursStart: event.target.value })}
          />
          <TextField
            label="Silencio hasta (opcional)"
            type="time"
            value={schedule.quietHoursEnd}
            onChange={(event) => setSchedule({ ...schedule, quietHoursEnd: event.target.value })}
          />
        </div>
        <p className="text-sm text-muted">Horario de tu zona ({me.timezone}).</p>
        {error && <Alert tone="error">{error}</Alert>}
        {denied && (
          <Alert tone="warn" title="El navegador tiene bloqueadas las notificaciones de TIPI">
            Habilitalas desde la configuración del sitio en tu navegador (el candado junto a la dirección) y volvé a
            intentar.
          </Alert>
        )}
        {subscribeFailed && <Alert tone="error">{subscribeErrorMessage(enable.error)}</Alert>}
        {errorFrom && !(errorFrom instanceof Error && errorFrom.message === 'permission') && (
          <Alert tone="error">{errorMessage(errorFrom)}</Alert>
        )}
        {testOutcome && <Alert tone={testOutcome.tone}>{testOutcome.text}</Alert>}
        <div className="flex flex-wrap gap-2">
          {active && thisBrowser ? (
            <>
              <Button type="submit" busy={saveSchedule.isPending}>
                Guardar horario
              </Button>
              <Button variant="secondary" busy={test.isPending} onClick={() => test.mutate()}>
                Enviar una de prueba
              </Button>
            </>
          ) : (
            <Button type="submit" busy={enable.isPending}>
              {active ? 'Activar también en este navegador' : 'Activar notificaciones'}
            </Button>
          )}
          {active && (
            <Button variant="secondary" busy={disable.isPending} onClick={() => disable.mutate()}>
              Desactivar
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
