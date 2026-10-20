import { randomBytes } from 'node:crypto';
import { decryptKeys, encryptKeys } from './push-crypto';
import { isAllowedPushEndpoint } from './push-endpoint';
import { inQuietHours, localMinutes, shouldSendReminder, type ReminderInput } from './reminder-policy';

describe('cifrado de claves de suscripción', () => {
  const key = randomBytes(32);
  const keys = {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  };

  it('ida y vuelta, con IV distinto cada vez', () => {
    const a = encryptKeys(keys, key);
    const b = encryptKeys(keys, key);
    expect(a).not.toBe(b);
    expect(a).not.toContain(keys.auth);
    expect(decryptKeys(a, key)).toEqual(keys);
  });

  it('otra clave o un texto alterado fallan', () => {
    const value = encryptKeys(keys, key);
    expect(() => decryptKeys(value, randomBytes(32))).toThrow();
    const parts = value.split('.');
    parts[3] = Buffer.from('x').toString('base64url') + (parts[3] ?? '').slice(2);
    expect(() => decryptKeys(parts.join('.'), key)).toThrow();
    expect(() => decryptKeys('v0.a.b.c', key)).toThrow('desconocido');
  });
});

describe('isAllowedPushEndpoint (anti-SSRF)', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:123',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
    'https://web.push.apple.com/QGuQyavXut',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ])('acepta %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://user:pass@fcm.googleapis.com/x',
    'https://localhost/push',
    'https://169.254.169.254/latest/meta-data',
    'https://fcm.googleapis.com.evil.example/x',
    'https://evilpush.apple.com.example/x',
    'no es una url',
  ])('rechaza %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});

describe('resumen diario', () => {
  const base: ReminderInput = {
    now: new Date('2026-10-20T22:05:00Z'), // 19:05 en Montevideo (UTC−3)
    timeZone: 'America/Montevideo',
    reminderMinutes: 19 * 60,
    quietStartMinutes: null,
    quietEndMinutes: null,
    lastReminderOn: null,
  };

  it('hora local y horario silencioso que cruza la medianoche', () => {
    expect(localMinutes(base.now, 'America/Montevideo')).toBe(19 * 60 + 5);
    expect(localMinutes(base.now, 'Asia/Tokyo')).toBe(7 * 60 + 5);
    expect(inQuietHours(23 * 60, 22 * 60, 8 * 60)).toBe(true);
    expect(inQuietHours(7 * 60 + 59, 22 * 60, 8 * 60)).toBe(true);
    expect(inQuietHours(8 * 60, 22 * 60, 8 * 60)).toBe(false);
    expect(inQuietHours(13 * 60, 12 * 60, 14 * 60)).toBe(true);
    expect(inQuietHours(13 * 60, null, null)).toBe(false);
  });

  it('se manda a partir de la hora elegida, una vez por día local', () => {
    expect(shouldSendReminder(base)).toEqual({ send: true, localDate: '2026-10-20' });
    expect(shouldSendReminder({ ...base, lastReminderOn: '2026-10-20' }).send).toBe(false);
    expect(shouldSendReminder({ ...base, lastReminderOn: '2026-10-19' }).send).toBe(true);
  });

  it('antes de la hora o pasado el margen de 3 h, no', () => {
    expect(shouldSendReminder({ ...base, now: new Date('2026-10-20T21:59:00Z') }).send).toBe(false);
    expect(shouldSendReminder({ ...base, now: new Date('2026-10-21T00:59:00Z') }).send).toBe(true);
    expect(shouldSendReminder({ ...base, now: new Date('2026-10-21T01:00:00Z') }).send).toBe(false);
  });

  it('sin hora elegida usa las 19:00; en horario silencioso no se manda', () => {
    expect(shouldSendReminder({ ...base, reminderMinutes: null }).send).toBe(true);
    expect(shouldSendReminder({ ...base, quietStartMinutes: 19 * 60, quietEndMinutes: 20 * 60 }).send).toBe(false);
    // Termina el horario silencioso dentro del margen: se manda.
    const later = {
      ...base,
      now: new Date('2026-10-20T23:00:00Z'),
      quietStartMinutes: 19 * 60,
      quietEndMinutes: 20 * 60,
    };
    expect(shouldSendReminder(later).send).toBe(true);
  });
});
