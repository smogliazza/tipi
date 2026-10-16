import { Injectable } from '@nestjs/common';
import { Errors, type ErrorDetail } from '../../common/errors/app-error';
import type { UserPreference } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { UpdatePreferencesDto } from './dto/preferences.dto';
import { stringToTime } from './preferences.mapper';

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Las preferencias se crean con el usuario; si faltaran, se crean con los valores por defecto. */
  async get(userId: string): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async replace(userId: string, input: UpdatePreferencesDto): Promise<UserPreference> {
    const details: ErrorDetail[] = [];
    if (input.nativeLanguage === input.learningLanguage) {
      details.push({ field: 'learningLanguage', issue: 'same_as_native_language' });
    }
    const enabled = await this.prisma.language.findMany({
      where: { code: { in: [input.nativeLanguage, input.learningLanguage] }, isEnabled: true },
      select: { code: true },
    });
    const enabledCodes = new Set(enabled.map((language) => language.code));
    for (const field of ['nativeLanguage', 'learningLanguage'] as const) {
      if (!enabledCodes.has(input[field])) {
        details.push({ field, issue: 'language_not_available' });
      }
    }
    if (((input.quietHoursStart ?? null) === null) !== ((input.quietHoursEnd ?? null) === null)) {
      details.push({ field: 'quietHoursEnd', issue: 'quiet_hours_incomplete' });
    }
    if (details.length > 0) {
      throw Errors.validation(details);
    }

    const data = {
      nativeLanguageCode: input.nativeLanguage,
      learningLanguageCode: input.learningLanguage,
      proficiencyLevel: input.proficiencyLevel,
      sessionSize: input.sessionSize,
      streaksEnabled: input.streaksEnabled,
      notificationsEnabled: input.notificationsEnabled,
      reminderLocalTime: stringToTime(input.reminderLocalTime),
      quietHoursStart: stringToTime(input.quietHoursStart),
      quietHoursEnd: stringToTime(input.quietHoursEnd),
    };
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }
}
