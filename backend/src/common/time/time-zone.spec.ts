import { endOfLocalDay } from './time-zone';

describe('endOfLocalDay', () => {
  it('UTC', () => {
    expect(endOfLocalDay(new Date('2026-10-15T12:34:56Z'), 'UTC').toISOString()).toBe('2026-10-15T23:59:59.999Z');
  });

  it('Montevideo (UTC-3): a las 22:00 locales el día termina 1 h 59 min después', () => {
    // 2026-10-16T01:00Z = 2026-10-15 22:00 en Montevideo.
    expect(endOfLocalDay(new Date('2026-10-16T01:00:00Z'), 'America/Montevideo').toISOString()).toBe(
      '2026-10-16T02:59:59.999Z',
    );
  });

  it('Madrid (UTC+2 en octubre): el día local ya cambió aunque en UTC no', () => {
    // 2026-10-15T23:30Z = 2026-10-16 01:30 en Madrid.
    expect(endOfLocalDay(new Date('2026-10-15T23:30:00Z'), 'Europe/Madrid').toISOString()).toBe(
      '2026-10-16T21:59:59.999Z',
    );
  });
});
