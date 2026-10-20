import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { ExportRoute } from '../../common/http/rate-limit.guard';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Query, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthContext } from '../auth/auth-context';
import { AuthCookies } from '../auth/auth-cookies';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { ExportQueryDto } from './dto/export.dto';
import { DeleteMeDto, MeDto, UpdateMeDto } from './dto/me.dto';
import { ExportService } from './export/export.service';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiErrorResponses()
@Authenticated()
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly cookies: AuthCookies,
    private readonly exporter: ExportService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Usuario actual, preferencias y banderas (isDemo, onboardingCompleted)' })
  @ApiOkResponse({ type: MeDto })
  me(@CurrentAuth() auth: AuthContext): Promise<MeDto> {
    return this.users.me(auth.user);
  }

  @Get('export')
  @ExportRoute()
  @ApiOperation({
    summary: 'Descarga tus datos (portabilidad): JSON completo o CSV del vocabulario',
    description:
      'Se descarga como archivo (`Content-Disposition: attachment`). El JSON (`schemaVersion: tipi-export-v1`) ' +
      'incluye cuenta, preferencias, vocabulario con ejemplos y estado de repaso, respuestas, sesiones, reportes ' +
      'y dispositivos. Hasta 10 exportaciones por hora. Formato en docs/architecture/api-contracts.md.',
  })
  @ApiProduces('application/json', 'text/csv')
  @ApiOkResponse({
    description: 'Archivo de exportación.',
    content: {
      'application/json': { schema: { type: 'object', additionalProperties: true } },
      'text/csv': { schema: { type: 'string' } },
    },
  })
  async export(
    @CurrentAuth() auth: AuthContext,
    @Query() query: ExportQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const format = query.format ?? 'json';
    const day = new Date().toISOString().slice(0, 10);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Disposition', `attachment; filename="tipi-export-${day}.${format}"`);
    if (format === 'csv') {
      response.type('text/csv; charset=utf-8');
      return this.exporter.csv(auth.user);
    }
    response.type('application/json; charset=utf-8');
    return JSON.stringify(await this.exporter.json(auth.user), null, 2);
  }

  @Patch()
  @ApiOperation({ summary: 'Actualiza displayName, timezone u onboardingCompleted' })
  @ApiOkResponse({ type: MeDto })
  update(@CurrentAuth() auth: AuthContext, @Body() body: UpdateMeDto): Promise<MeDto> {
    return this.users.update(auth.user, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Elimina la cuenta y todos sus datos',
    description: 'Requiere { "confirmation": "ELIMINAR" }.',
  })
  @ApiNoContentResponse()
  async delete(
    @CurrentAuth() auth: AuthContext,
    @Body() _body: DeleteMeDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.users.delete(auth.user.id);
    this.cookies.clear(response);
  }
}
