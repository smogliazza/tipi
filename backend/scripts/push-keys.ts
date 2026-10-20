/**
 * Genera las claves de Web Push para el .env (Fase 7). No se guardan en ningún lado:
 * copialas al gestor de secretos o al .env del servidor.
 *
 *   pnpm push:keys
 */
import { randomBytes } from 'node:crypto';
import webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:cambiame@example.com   # reemplazalo por un email de contacto real');
console.log(`PUSH_SUBSCRIPTION_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
