import { isSessionActive, newSessionTimes, slidingRefresh, type SessionTimes } from './session-policy';
import { generateToken, hashToken, safeEqual } from './session-token';

const DAY = 86_400_000;
const now = new Date('2026-10-15T12:00:00Z');
const at = (ms: number): Date => new Date(now.getTime() + ms);

describe('newSessionTimes', () => {
  it('30 días deslizante y 90 absoluto', () => {
    expect(newSessionTimes(now, 30 * DAY, 90 * DAY)).toEqual({
      expiresAt: at(30 * DAY),
      absoluteExpiresAt: at(90 * DAY),
    });
  });

  it('una cuenta demo limita ambos vencimientos', () => {
    expect(newSessionTimes(now, 30 * DAY, 90 * DAY, at(DAY))).toEqual({
      expiresAt: at(DAY),
      absoluteExpiresAt: at(DAY),
    });
  });
});

describe('isSessionActive', () => {
  const base: SessionTimes = {
    createdAt: now,
    lastUsedAt: now,
    expiresAt: at(30 * DAY),
    absoluteExpiresAt: at(90 * DAY),
    revokedAt: null,
  };

  it.each([
    [base, at(DAY), true],
    [base, at(30 * DAY), false],
    [{ ...base, expiresAt: at(100 * DAY) }, at(90 * DAY), false],
    [{ ...base, revokedAt: now }, at(1), false],
  ])('%#', (session, when, expected) => {
    expect(isSessionActive(session, when)).toBe(expected);
  });
});

describe('slidingRefresh', () => {
  const session: SessionTimes = {
    createdAt: now,
    lastUsedAt: now,
    expiresAt: at(30 * DAY),
    absoluteExpiresAt: at(90 * DAY),
    revokedAt: null,
  };

  it('no escribe si pasó menos de una hora', () => {
    expect(slidingRefresh(session, at(59 * 60_000), 30 * DAY)).toBeNull();
  });

  it('desliza el vencimiento sin superar el absoluto', () => {
    expect(slidingRefresh(session, at(DAY), 30 * DAY)).toEqual({ lastUsedAt: at(DAY), expiresAt: at(31 * DAY) });
    expect(slidingRefresh(session, at(80 * DAY), 30 * DAY)).toEqual({
      lastUsedAt: at(80 * DAY),
      expiresAt: at(90 * DAY),
    });
  });
});

describe('tokens', () => {
  it('genera tokens de 32 bytes en base64url, distintos entre sí', () => {
    const token = generateToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(token);
  });

  it('guarda solo el SHA-256 en hexadecimal', () => {
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('compara en tiempo constante', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
