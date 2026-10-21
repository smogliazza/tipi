import { BellRing, Share } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Alert } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import type { Me } from '../../lib/api/types';
import { subscribeErrorMessage } from '../../lib/pwa/push';
import { playSound } from '../../lib/sound/sounds';
import { DEFAULT_REMINDER_TIME, markOffered, useEnableNotifications, type OfferState } from './notificationOffer';

interface NotificationOfferProps {
  me: Me;
  state: Exclude<OfferState, 'loading' | 'none'>;
  /** Título visible (h2): en la bienvenida lleva el número de paso. */
  title: string;
  /** Se llama al terminar, se haya activado o no. */
  onDone: () => void;
}

/**
 * Ofrecer el recordatorio diario (backlog 1, ADR-0017): un toque activa todo; "Ahora no" no insiste.
 * En iPhone sin la app instalada explica cómo instalarla en vez de mostrar un botón que no funcionaría.
 */
export function NotificationOffer({ me, state, title, onDone }: NotificationOfferProps) {
  const { notify } = useToast();
  const { enable, denied } = useEnableNotifications(me);
  const [time, setTime] = useState(me.preferences.reminderLocalTime ?? DEFAULT_REMINDER_TIME);
  const finish = () => {
    markOffered();
    onDone();
  };

  const header = (
    <div className="flex flex-col items-center gap-3 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-sun-soft text-orange-text">
        <BellRing className="size-8" aria-hidden />
      </span>
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <p className="text-muted">
        Un aviso por día, a tu hora, solo si tenés palabras para repasar. No muestra tus palabras.
      </p>
    </div>
  );

  if (state === 'install-ios') {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Alert tone="info" title="En iPhone, primero instalá TIPI">
          <ol className="mt-1 list-decimal pl-5">
            <li>
              Tocá <Share className="inline size-4 align-text-bottom" aria-label="Compartir" /> en Safari.
            </li>
            <li>Elegí «Agregar a inicio».</li>
            <li>Abrí TIPI desde ese ícono y activá los avisos en Más → Configuración.</li>
          </ol>
        </Alert>
        <Button onClick={finish} className="w-full">
          Entendido
        </Button>
      </div>
    );
  }

  const blocked = denied || (enable.error instanceof Error && enable.error.message === 'permission');
  const subscribeFailed = enable.error !== null && !blocked && !(enable.error instanceof ApiError);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        enable.mutate(time || DEFAULT_REMINDER_TIME, {
          onSuccess: () => {
            playSound('save');
            notify('¡Listo! Te vamos a avisar.');
            finish();
          },
        });
      }}
    >
      {header}
      <TextField
        label="Hora del aviso"
        type="time"
        value={time}
        hint={`Horario de tu zona (${me.timezone}).`}
        onChange={(event) => setTime(event.target.value)}
      />
      {blocked && (
        <Alert tone="warn" title="Las notificaciones quedaron bloqueadas">
          Podés habilitarlas desde el candado junto a la dirección y activarlas en Más → Configuración.
        </Alert>
      )}
      {subscribeFailed && <Alert tone="error">{subscribeErrorMessage(enable.error)}</Alert>}
      {enable.error instanceof ApiError && <Alert tone="error">{errorMessage(enable.error)}</Alert>}
      {blocked ? (
        <Button onClick={finish} className="w-full">
          Seguir
        </Button>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="submit" busy={enable.isPending} className="flex-1">
            Sí, avisame
          </Button>
          <Button variant="secondary" onClick={finish} disabled={enable.isPending} className="flex-1">
            Ahora no
          </Button>
        </div>
      )}
    </form>
  );
}
