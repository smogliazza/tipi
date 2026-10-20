import type { SubscriptionKeys } from '../../src/modules/notifications/push-crypto';
import { PushSender, type PushPayload, type PushResult } from '../../src/modules/notifications/push-sender';

export interface SentPush {
  endpoint: string;
  keys: SubscriptionKeys;
  payload: PushPayload;
}

/** Emisor de Web Push simulado: registra los envíos y responde según `results` (por defecto `ok`). */
export class FakePushSender extends PushSender {
  readonly sent: SentPush[] = [];
  readonly results = new Map<string, PushResult>();

  send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushResult> {
    this.sent.push({ endpoint, keys, payload });
    return Promise.resolve(this.results.get(endpoint) ?? 'ok');
  }

  reset(): void {
    this.sent.length = 0;
    this.results.clear();
  }
}
