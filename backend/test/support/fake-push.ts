import type { SubscriptionKeys } from '../../src/modules/notifications/push-crypto';
import {
  PushSender,
  type PushOutcome,
  type PushPayload,
  type PushResult,
} from '../../src/modules/notifications/push-sender';

export interface SentPush {
  endpoint: string;
  keys: SubscriptionKeys;
  payload: PushPayload;
}

/** Emisor de Web Push simulado: registra los envíos y responde según `results` (por defecto `ok`). */
export class FakePushSender extends PushSender {
  readonly sent: SentPush[] = [];
  readonly results = new Map<string, PushResult | PushOutcome>();

  send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushOutcome> {
    this.sent.push({ endpoint, keys, payload });
    const scripted = this.results.get(endpoint) ?? 'ok';
    return Promise.resolve(typeof scripted === 'string' ? { result: scripted } : scripted);
  }

  reset(): void {
    this.sent.length = 0;
    this.results.clear();
  }
}
