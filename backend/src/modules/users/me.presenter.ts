import type { User, UserPreference } from '../../generated/prisma/client';
import { toPreferencesDto } from '../preferences/preferences.mapper';
import type { MeDto } from './dto/me.dto';

/** Representación pública del usuario actual (`GET /me`, respuestas de login). */
export function toMeDto(user: User, preferences: UserPreference): MeDto {
  return {
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    isDemo: user.isDemo,
    demoExpiresAt: user.demoExpiresAt?.toISOString() ?? null,
    onboardingCompleted: user.onboardingCompletedAt !== null,
    preferences: toPreferencesDto(preferences),
  };
}
