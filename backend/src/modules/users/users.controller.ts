import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthContext } from '../auth/auth-context';
import { AuthCookies } from '../auth/auth-cookies';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { DeleteMeDto, MeDto, UpdateMeDto } from './dto/me.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiErrorResponses()
@Authenticated()
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly cookies: AuthCookies,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Usuario actual, preferencias y banderas (isDemo, onboardingCompleted)' })
  @ApiOkResponse({ type: MeDto })
  me(@CurrentAuth() auth: AuthContext): Promise<MeDto> {
    return this.users.me(auth.user);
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
