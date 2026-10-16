import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import type { User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PreferencesService } from '../preferences/preferences.service';
import type { MeDto, UpdateMeDto } from './dto/me.dto';
import { toMeDto } from './me.presenter';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: PreferencesService,
    private readonly clock: Clock,
  ) {}

  async me(user: User): Promise<MeDto> {
    return toMeDto(user, await this.preferences.get(user.id));
  }

  async update(user: User, input: UpdateMeDto): Promise<MeDto> {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName.replace(/\s+/g, ' ').trim() } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.onboardingCompleted && !user.onboardingCompletedAt
          ? { onboardingCompletedAt: this.clock.now() }
          : {}),
      },
    });
    return this.me(updated);
  }

  /** Elimina la cuenta: la base borra en cascada todos sus datos (docs/database/schema.md#reglas-de-borrado). */
  async delete(userId: string): Promise<void> {
    await this.prisma.user.delete({ where: { id: userId } });
  }
}
