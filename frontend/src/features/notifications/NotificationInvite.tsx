import { useState } from 'react';
import { Card } from '../../components/Feedback';
import type { Me } from '../../lib/api/types';
import { NotificationOffer } from './NotificationOffer';
import { useOfferState, wasOffered } from './notificationOffer';

/**
 * Invitación única para quien ya pasó la bienvenida (backlog 1): aparece al terminar una práctica,
 * una sola vez por dispositivo, y solo si de verdad se pueden activar aquí.
 */
export function NotificationInvite({ me }: { me: Me }) {
  const state = useOfferState(me);
  const [hidden, setHidden] = useState(wasOffered);
  if (hidden || (state !== 'offer' && state !== 'install-ios')) return null;
  return (
    <Card>
      <NotificationOffer me={me} state={state} title="¿Te recordamos cuándo repasar?" onDone={() => setHidden(true)} />
    </Card>
  );
}
