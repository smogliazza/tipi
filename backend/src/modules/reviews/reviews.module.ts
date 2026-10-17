import { Module } from '@nestjs/common';
import { PracticeModule } from '../practice/practice.module';
import { ReviewsController } from './reviews.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [PracticeModule],
  controllers: [ReviewsController],
  providers: [StatsService],
})
export class ReviewsModule {}
