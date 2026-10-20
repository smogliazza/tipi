import { Module } from '@nestjs/common';
import { LanguageServiceModule } from '../../integrations/language-service/language-service.module';
import { AttemptsService } from './attempts.service';
import { ExerciseReportsController } from './exercise-reports.controller';
import { ExerciseReportsService } from './exercise-reports.service';
import { ExerciseSupplyService } from './exercise-supply.service';
import { PracticeController } from './practice.controller';
import { PracticeService } from './practice.service';

@Module({
  imports: [LanguageServiceModule],
  controllers: [PracticeController, ExerciseReportsController],
  providers: [PracticeService, ExerciseSupplyService, AttemptsService, ExerciseReportsService],
  exports: [AttemptsService, PracticeService],
})
export class PracticeModule {}
