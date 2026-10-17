/**
 * Fin del día local (23:59:59.999) en una zona IANA, devuelto como instante UTC.
 * Sin dependencias: usa Intl para conocer el desfase de la zona en ese momento.
 */
export function endOfLocalDay(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  // Hora local actual expresada como si fuera UTC; la diferencia con `now` es el desfase.
  const localAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  const offsetMs = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  const localEndOfDayAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), 23, 59, 59, 999);
  return new Date(localEndOfDayAsUtc - offsetMs);
}

/** Fecha local `AAAA-MM-DD` de un instante en una zona IANA. */
export function localDate(instant: Date, timeZone: string): string {
  // en-CA formatea como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    instant,
  );
}

/** Suma días a una fecha `AAAA-MM-DD` (calendario, sin zona). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
