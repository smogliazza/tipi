import { Injectable } from '@nestjs/common';
import webpush, { WebPushError } from 'web-push';
import { AppConfig } from '../../config/app-config';
import type { SubscriptionKeys } from './push-crypto';

/** Lo que viaja en la notificación: sin palabras ni datos personales (se ve en la pantalla bloqueada). */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** `gone`: el navegador anuló la suscripción (404/410) y hay que borrarla. */
export type PushResult = 'ok' | 'gone' | 'failed';

/** Adaptador de envío (docs/architecture/overview.md): en tests se reemplaza por uno simulado. */
export abstract class PushSender {
  abstract send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushResult>;
}

/** Envío real con el protocolo Web Push (RFC 8030/8291) y VAPID (RFC 8292), vía `web-push`. */
@Injectable()
export class WebPushSender extends PushSender {
  constructor(private readonly config: AppConfig) {
    super();
  }

  async send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushResult> {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = this.config.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return 'failed';
    try {
      await webpush.sendNotification({ endpoint, keys }, JSON.stringify(payload), {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY },
        TTL: 12 * 60 * 60,
        urgency: 'normal',
        topic: payload.tag,
        timeout: 10_000,
      });
      return 'ok';
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone';
      return 'failed';
    }
  }
}
