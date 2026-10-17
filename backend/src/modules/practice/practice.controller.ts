import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Errors } from '../../common/errors/app-error';
import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import {
  CreatePracticeSessionDto,
  PracticeSessionDto,
  PracticeSessionEnvelopeDto,
  SessionSummaryDto,
} from './dto/practice.dto';
import { PracticeService } from './practice.service';

const idPipe = new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound('No encontramos esa sesión.') });

@ApiTags('practice')
@ApiErrorResponses()
@Authenticated()
@Controller('practice-sessions')
export class PracticeController {
  constructor(private readonly practice: PracticeService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Arma una sesión con las palabras vencidas (nunca más que sessionSize)',
    description:
      'Abandona la sesión en curso si había una. Sin nada para practicar: `{ session: null, reason: "nothing_due", nextDueAt }`. ' +
      'Los enunciados no incluyen soluciones.',
  })
  @ApiOkResponse({ type: PracticeSessionEnvelopeDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreatePracticeSessionDto,
    @Req() request: Request,
  ): Promise<PracticeSessionEnvelopeDto> {
    return this.practice.create(auth.user, body, request.requestId ?? 'unknown');
  }

  @Get('current')
  @ApiOperation({ summary: 'Sesión en curso, para retomarla (`session: null` si no hay)' })
  @ApiOkResponse({ type: PracticeSessionEnvelopeDto })
  current(@CurrentAuth() auth: AuthContext): Promise<PracticeSessionEnvelopeDto> {
    return this.practice.current(auth.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Sesión con sus ítems; los resultados solo en ítems respondidos' })
  @ApiOkResponse({ type: PracticeSessionDto })
  get(@CurrentAuth() auth: AuthContext, @Param('id', idPipe) id: string): Promise<PracticeSessionDto> {
    return this.practice.get(auth.user, id);
  }

  @Post(':id/finish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Terminar antes (queda `abandoned`, se conserva lo respondido)' })
  @ApiOkResponse({ type: PracticeSessionDto })
  finish(@CurrentAuth() auth: AuthContext, @Param('id', idPipe) id: string): Promise<PracticeSessionDto> {
    return this.practice.finish(auth.user, id);
  }

  @Get(':id/summary')
  @ApiOperation({ summary: 'Resumen: totales y próxima revisión por palabra' })
  @ApiOkResponse({ type: SessionSummaryDto })
  summary(@CurrentAuth() auth: AuthContext, @Param('id', idPipe) id: string): Promise<SessionSummaryDto> {
    return this.practice.summary(auth.user, id);
  }
}
