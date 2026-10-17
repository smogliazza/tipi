import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { TranslationRoute } from '../../common/http/rate-limit.guard';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { TranslateDto, TranslationResponseDto } from './dto/translation.dto';
import { TranslationsService } from './translations.service';

@ApiTags('translations')
@ApiErrorResponses()
@Authenticated()
@Controller('translations')
export class TranslationsController {
  constructor(private readonly translations: TranslationsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @TranslationRoute()
  @ApiOperation({
    summary: 'Traduce una palabra o expresión con sentidos y ejemplos',
    description:
      'Límites: RATE_LIMIT_TRANSLATIONS_PER_MINUTE y _PER_DAY por usuario. Errores propios: ' +
      '422 demo_term_not_available (details[0].suggestions), 429 rate_limited, 502 language_service_invalid_output, ' +
      '503 language_service_unavailable, 504 language_service_timeout.',
  })
  @ApiOkResponse({ type: TranslationResponseDto })
  translate(
    @CurrentAuth() auth: AuthContext,
    @Body() body: TranslateDto,
    @Req() request: Request,
  ): Promise<TranslationResponseDto> {
    return this.translations.translate(auth.user, body, request.requestId ?? 'unknown');
  }
}
