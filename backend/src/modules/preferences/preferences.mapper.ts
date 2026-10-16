import type { UserPreference } from '../../generated/prisma/client';
import type { PreferencesDto } from './dto/preferences.dto';

/** `time` de PostgreSQL ↔ `HH:MM`. Prisma representa `time` como Date del 1970-01-01 en UTC. */
export function timeToString(value: Date | null): string | null {
  return value ? value.toISOString().slice(11, 16) : null;
}

export function stringToTime(value: string | null | undefined): Date | null {
  return value ? new Date(`1970-01-01T${value}:00.000Z`) : null;
}

export function toPreferencesDto(preferences: UserPreference): PreferencesDto {
  return {
    nativeLanguage: preferences.nativeLanguageCode,
    learningLanguage: preferences.learningLanguageCode,
    proficiencyLevel: preferences.proficiencyLevel,
    sessionSize: preferences.sessionSize,
    streaksEnabled: preferences.streaksEnabled,
    notificationsEnabled: preferences.notificationsEnabled,
    reminderLocalTime: timeToString(preferences.reminderLocalTime),
    quietHoursStart: timeToString(preferences.quietHoursStart),
    quietHoursEnd: timeToString(preferences.quietHoursEnd),
  };
}
