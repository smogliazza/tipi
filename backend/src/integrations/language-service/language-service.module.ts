import { Module } from '@nestjs/common';
import { LanguageServiceClient } from './language-service.client';

@Module({
  providers: [LanguageServiceClient],
  exports: [LanguageServiceClient],
})
export class LanguageServiceModule {}
