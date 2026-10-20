import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { PushTestRoute } from '../../common/http/rate-limit.guard';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import {
  CreatePushSubscriptionDto,
  DeletePushSubscriptionDto,
  PushConfigDto,
  PushSubscriptionDto,
  PushTestResultDto,
} from './dto/push.dto';
import { PushService } from './push.service';

@ApiTags('notifications')
@ApiErrorResponses()
@Authenticated()
@Controller()
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('push/config')
  @ApiOperation({ summary: 'Si las notificaciones están disponibles y la clave pública VAPID' })
  @ApiOkResponse({ type: PushConfigDto })
  config(): PushConfigDto {
    return this.push.configuration();
  }

  @Post('push-subscriptions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registra la suscripción de este navegador (después de que la persona dio permiso)',
    description:
      'Alta o actualización por `endpoint`. Solo hosts de push de navegadores (FCM, Mozilla, Apple, Windows). ' +
      'Sin claves VAPID en el servidor → `503 push_not_configured`. Las notificaciones salen si además ' +
      '`notificationsEnabled` está activado en las preferencias.',
  })
  @ApiOkResponse({ type: PushSubscriptionDto })
  subscribe(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreatePushSubscriptionDto,
    @Req() request: Request,
  ): Promise<PushSubscriptionDto> {
    return this.push.subscribe(auth.user, body, request.get('user-agent'));
  }

  @Delete('push-subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Elimina la suscripción de este navegador (por `endpoint`)' })
  @ApiNoContentResponse()
  async unsubscribe(@CurrentAuth() auth: AuthContext, @Body() body: DeletePushSubscriptionDto): Promise<void> {
    await this.push.unsubscribe(auth.user, body.endpoint);
  }

  @Post('push-subscriptions/test')
  @HttpCode(HttpStatus.OK)
  @PushTestRoute()
  @ApiOperation({ summary: 'Manda una notificación de prueba a tus navegadores (10 por hora)' })
  @ApiOkResponse({ type: PushTestResultDto })
  async test(@CurrentAuth() auth: AuthContext): Promise<PushTestResultDto> {
    return { sent: await this.push.sendTest(auth.user) };
  }
}
