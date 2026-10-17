import { Module } from '@nestjs/common';
import { LanguageServiceModule } from '../../integrations/language-service/language-service.module';
import { TranslationsController } from './translations.controller';
import { TranslationsService } from './translations.service';

@Module({
  imports: [LanguageServiceModule],
  controllers: [TranslationsController],
  providers: [TranslationsService],
  exports: [TranslationsService],
})
export class TranslationsModule {}
