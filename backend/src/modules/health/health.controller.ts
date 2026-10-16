import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { HealthService, LivenessDto, ReadinessReport } from './health.service';

@Public()
@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Proceso vivo. No toca dependencias. */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Proceso vivo (no consulta dependencias)' })
  @ApiOkResponse({ type: LivenessDto })
  liveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Base de datos y servicio lingüístico. `503` solo si la base no responde. */
  @Get('ready')
  @ApiOperation({ summary: 'Base de datos y servicio lingüístico' })
  @ApiOkResponse({ type: ReadinessReport, description: 'ok o degraded' })
  @ApiServiceUnavailableResponse({ type: ReadinessReport, description: 'La base no responde' })
  async readiness(@Res({ passthrough: true }) response: Response): Promise<ReadinessReport> {
    const report = await this.health.readiness();
    response.status(report.status === 'error' ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.OK);
    return report;
  }
}
