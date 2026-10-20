import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Errors } from '../../common/errors/app-error';
import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { AttemptsService } from '../practice/attempts.service';
import { AdjustGradeDto, AttemptResultDto, CreateAttemptDto } from '../practice/dto/practice.dto';
import { DueReviewsDto, LanguageFilterQueryDto, ProgressDto, ReviewSummaryStatsDto } from './dto/reviews.dto';
import { StatsService } from './stats.service';

const idPipe = new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound('No encontramos esa respuesta.') });

@ApiTags('reviews')
@ApiErrorResponses()
@Authenticated()
@Controller()
export class ReviewsController {
  constructor(
    private readonly attempts: AttemptsService,
    private readonly stats: StatsService,
  ) {}

  @Get('reviews/due')
  @ApiOperation({ summary: 'Palabras vencidas (hasta 50) y la próxima revisión futura' })
  @ApiOkResponse({ type: DueReviewsDto })
  due(@CurrentAuth() auth: AuthContext, @Query() query: LanguageFilterQueryDto): Promise<DueReviewsDto> {
    return this.stats.due(auth.user, query.learningLanguage);
  }

  @Get('reviews/summary')
  @ApiOperation({
    summary: 'Conteos por estado, pendientes de hoy, días activos, racha (zona del usuario) y desglose por idioma',
  })
  @ApiOkResponse({ type: ReviewSummaryStatsDto })
  summary(@CurrentAuth() auth: AuthContext, @Query() query: LanguageFilterQueryDto): Promise<ReviewSummaryStatsDto> {
    return this.stats.summary(auth.user, query.learningLanguage);
  }

  @Post('reviews/attempts')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registra una respuesta y reprograma la palabra',
    description:
      'Idempotente por `idempotencyKey`: un reintento devuelve el mismo resultado sin duplicar. Errores: ' +
      '409 session_item_already_answered, 409 practice_session_not_active, 409 idempotency_key_reused.',
  })
  @ApiOkResponse({ type: AttemptResultDto })
  answer(@CurrentAuth() auth: AuthContext, @Body() body: CreateAttemptDto): Promise<AttemptResultDto> {
    return this.attempts.answer(auth.user, body);
  }

  @Patch('reviews/attempts/:id')
  @ApiOperation({
    summary: '"Me costó" o "Fácil" después de una respuesta correcta',
    description:
      'Solo la última respuesta con efecto para esa palabra, dentro de 10 minutos. Si no: 409 grade_adjustment_not_allowed.',
  })
  @ApiOkResponse({ type: AttemptResultDto })
  adjust(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idPipe) id: string,
    @Body() body: AdjustGradeDto,
  ): Promise<AttemptResultDto> {
    return this.attempts.adjust(auth.user, id, body);
  }

  @Get('progress')
  @ApiOperation({ summary: 'Progreso: palabras por estado, actividad de 8 semanas, rachas e hitos' })
  @ApiOkResponse({ type: ProgressDto })
  progress(@CurrentAuth() auth: AuthContext, @Query() query: LanguageFilterQueryDto): Promise<ProgressDto> {
    return this.stats.progress(auth.user, query.learningLanguage);
  }
}
