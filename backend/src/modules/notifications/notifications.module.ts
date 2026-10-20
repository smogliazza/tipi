import { Module } from '@nestjs/common';
import { PushController } from './push.controller';
import { PushSender, WebPushSender } from './push-sender';
import { PushService } from './push.service';

@Module({
  controllers: [PushController],
  providers: [PushService, { provide: PushSender, useClass: WebPushSender }],
})
export class NotificationsModule {}
