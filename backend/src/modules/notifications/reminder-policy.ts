import { localDate } from '../../common/time/time-zone';

/** Hora del resumen si la persona activó las notificaciones sin elegir una. */
export const DEFAULT_REMINDER_MINUTES = 19 * 60;
/** Después de la hora elegida, el resumen se puede mandar durante este margen (servidor caído, horario silencioso). */
export const REMINDER_WINDOW_MINUTES = 3 * 60;

export interface ReminderInput {
  now: Date;
  timeZone: string;
  /** Minutos desde la medianoche local (`null`: 19:00). */
  reminderMinutes: number | null;
  quietStartMinutes: number | null;
  quietEndMinutes: number | null;
  /** Fecha local `AAAA-MM-DD` del último resumen enviado. */
  lastReminderOn: string | null;
}

export interface ReminderDecision {
  send: boolean;
  localDate: string;
}

/** Minutos desde la medianoche local de un instante en una zona IANA. */
export function localMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  return get('hour') * 60 + get('minute');
}

/** ¿Está `minutes` dentro del horario silencioso? Admite rangos que cruzan la medianoche. */
export function inQuietHours(minutes: number, start: number | null, end: number | null): boolean {
  if (start === null || end === null || start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/**
 * Resumen diario (docs/domain/notifications.md): uno por día local, a partir de la hora
 * elegida y dentro de un margen de 3 h, nunca en horario silencioso. Función pura; si hay
 * algo para repasar lo decide quien la llama.
 */
export function shouldSendReminder(input: ReminderInput): ReminderDecision {
  const today = localDate(input.now, input.timeZone);
  const minutes = localMinutes(input.now, input.timeZone);
  const target = input.reminderMinutes ?? DEFAULT_REMINDER_MINUTES;
  const send =
    input.lastReminderOn !== today &&
    minutes >= target &&
    minutes < target + REMINDER_WINDOW_MINUTES &&
    !inQuietHours(minutes, input.quietStartMinutes, input.quietEndMinutes);
  return { send, localDate: today };
}
