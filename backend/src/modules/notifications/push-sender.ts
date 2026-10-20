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

/** Resultado de un envío. En las fallas, el código y la respuesta del servicio de push (para diagnosticar). */
export interface PushOutcome {
  result: PushResult;
  /** Código HTTP del servicio de push; ausente si no se pudo conectar. */
  statusCode?: number;
  /** Respuesta del servicio de push o error de red, recortada. Nunca incluye la URL de la suscripción. */
  reason?: string;
}

/** Adaptador de envío (docs/architecture/overview.md): en tests se reemplaza por uno simulado. */
export abstract class PushSender {
  abstract send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushOutcome>;
}

const REASON_MAX = 200;

/** Envío real con el protocolo Web Push (RFC 8030/8291) y VAPID (RFC 8292), vía `web-push`. */
@Injectable()
export class WebPushSender extends PushSender {
  constructor(private readonly config: AppConfig) {
    super();
  }

  async send(endpoint: string, keys: SubscriptionKeys, payload: PushPayload): Promise<PushOutcome> {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = this.config.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT)
      return { result: 'failed', reason: 'sin claves VAPID' };
    try {
      await webpush.sendNotification({ endpoint, keys }, JSON.stringify(payload), {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY },
        TTL: 12 * 60 * 60,
        urgency: 'normal',
        topic: payload.tag,
        timeout: 10_000,
      });
      return { result: 'ok' };
    } catch (error) {
      if (error instanceof WebPushError) {
        const reason = String(error.body ?? '')
          .replaceAll(endpoint, '<endpoint>')
          .slice(0, REASON_MAX);
        const gone = error.statusCode === 404 || error.statusCode === 410;
        return { result: gone ? 'gone' : 'failed', statusCode: error.statusCode, reason };
      }
      // Errores de red o de validación de web-push (por ejemplo, un VAPID_SUBJECT inválido).
      const message = error instanceof Error ? error.message : 'error desconocido';
      return { result: 'failed', reason: message.replaceAll(endpoint, '<endpoint>').slice(0, REASON_MAX) };
    }
  }
}
