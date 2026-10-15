import { Module } from '@nestjs/common';
import { LanguageServiceModule } from '../../integrations/language-service/language-service.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [LanguageServiceModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
