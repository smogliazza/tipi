import { Injectable } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { LanguageServiceClient } from '../../integrations/language-service/language-service.client';
import { PrismaService } from '../../prisma/prisma.service';

export type CheckResult = 'ok' | 'error';
export type LanguageServiceCheck = 'ok' | 'unreachable' | 'unauthorized';

export class ReadinessChecksDto {
  @ApiProperty({ enum: ['ok', 'error'] })
  database!: CheckResult;

  @ApiProperty({ enum: ['ok', 'unreachable', 'unauthorized'] })
  languageService!: LanguageServiceCheck;

  @ApiProperty({ enum: ['demo', 'live', 'unknown'] })
  languageProviderMode!: 'demo' | 'live' | 'unknown';
}

export class ReadinessReport {
  /** `ok`: todo responde. `degraded`: la base responde pero el servicio lingüístico no. `error`: la base no responde. */
  @ApiProperty({ enum: ['ok', 'degraded', 'error'] })
  status!: 'ok' | 'degraded' | 'error';

  @ApiProperty({ type: ReadinessChecksDto })
  checks!: ReadinessChecksDto;
}

export class LivenessDto {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly languageService: LanguageServiceClient,
  ) {}

  async readiness(): Promise<ReadinessReport> {
    const [database, language] = await Promise.all([this.checkDatabase(), this.languageService.checkStatus()]);

    let languageService: LanguageServiceCheck = 'unreachable';
    if (language.reachable) {
      languageService = language.authorized ? 'ok' : 'unauthorized';
    }
    const status = database === 'error' ? 'error' : languageService === 'ok' ? 'ok' : 'degraded';

    return {
      status,
      checks: {
        database,
        languageService,
        languageProviderMode: language.reachable ? language.mode : 'unknown',
      },
    };
  }

  private async checkDatabase(): Promise<CheckResult> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'ok';
    } catch {
      return 'error';
    }
  }
}
