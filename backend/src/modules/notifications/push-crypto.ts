import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Claves que el navegador entrega al suscribirse (RFC 8291). */
export interface SubscriptionKeys {
  p256dh: string;
  auth: string;
}

const VERSION = 'v1';

/**
 * Cifrado en reposo de las claves de una suscripción (AES-256-GCM, IV aleatorio de 12 bytes).
 * Formato: `v1.<iv>.<tag>.<texto cifrado>` en base64url. Quien lea la base sin la clave de
 * aplicación no puede mandar notificaciones a nombre de TIPI.
 */
export function encryptKeys(keys: SubscriptionKeys, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(keys), 'utf8'), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

export function decryptKeys(value: string, key: Buffer): SubscriptionKeys {
  const [version, iv, tag, data] = value.split('.');
  if (version !== VERSION || !iv || !tag || !data) throw new Error('Formato de claves cifradas desconocido');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(plain) as SubscriptionKeys;
  return { p256dh: parsed.p256dh, auth: parsed.auth };
}
