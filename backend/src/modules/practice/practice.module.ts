import { Module } from '@nestjs/common';
import { LanguageServiceModule } from '../../integrations/language-service/language-service.module';
import { AttemptsService } from './attempts.service';
import { ExerciseSupplyService } from './exercise-supply.service';
import { PracticeController } from './practice.controller';
import { PracticeService } from './practice.service';

@Module({
  imports: [LanguageServiceModule],
  controllers: [PracticeController],
  providers: [PracticeService, ExerciseSupplyService, AttemptsService],
  exports: [AttemptsService, PracticeService],
})
export class PracticeModule {}
