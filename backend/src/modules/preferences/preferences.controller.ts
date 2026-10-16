import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { PreferencesDto, UpdatePreferencesDto } from './dto/preferences.dto';
import { toPreferencesDto } from './preferences.mapper';
import { PreferencesService } from './preferences.service';

@ApiTags('preferences')
@ApiErrorResponses()
@Authenticated()
@Controller('preferences')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get()
  @ApiOperation({ summary: 'Preferencias del usuario actual' })
  @ApiOkResponse({ type: PreferencesDto })
  async get(@CurrentAuth() auth: AuthContext): Promise<PreferencesDto> {
    return toPreferencesDto(await this.preferences.get(auth.user.id));
  }

  @Put()
  @ApiOperation({
    summary: 'Reemplaza las preferencias',
    description: 'Idiomas habilitados y distintos; sessionSize 3–20; horario silencioso completo o vacío.',
  })
  @ApiOkResponse({ type: PreferencesDto })
  async replace(@CurrentAuth() auth: AuthContext, @Body() body: UpdatePreferencesDto): Promise<PreferencesDto> {
    return toPreferencesDto(await this.preferences.replace(auth.user.id, body));
  }
}
