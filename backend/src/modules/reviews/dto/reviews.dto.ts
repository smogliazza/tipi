import { ApiProperty } from '@nestjs/swagger';
import { VocabularyItemDto } from '../../vocabulary/dto/vocabulary.dto';

export class DueReviewsDto {
  @ApiProperty({ description: 'Palabras vencidas ahora (sin archivadas).' })
  dueCount!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Próxima revisión futura.' })
  nextDueAt!: string | null;

  @ApiProperty({ type: [VocabularyItemDto], description: 'Hasta 50, las más atrasadas primero.' })
  items!: VocabularyItemDto[];
}

export class StatusCountsDto {
  @ApiProperty()
  new!: number;

  @ApiProperty()
  learning!: number;

  @ApiProperty()
  reviewing!: number;

  @ApiProperty()
  mastered!: number;
}

export class StreakDto {
  @ApiProperty({ description: 'Días seguidos con práctica hasta hoy (o hasta ayer, si hoy todavía no practicaste).' })
  current!: number;

  @ApiProperty()
  longest!: number;
}

export class ReviewSummaryStatsDto {
  @ApiProperty({ type: StatusCountsDto, description: 'Sin contar archivadas.' })
  byStatus!: StatusCountsDto;

  @ApiProperty()
  archived!: number;

  @ApiProperty()
  totalWords!: number;

  @ApiProperty({ description: 'Vencidas ahora.' })
  dueNow!: number;

  @ApiProperty({ description: 'Vencidas hasta el fin del día en la zona del usuario.' })
  dueToday!: number;

  @ApiProperty({ description: 'Días con al menos una respuesta en los últimos 7 días (incluye hoy).' })
  activeDaysLast7!: number;

  @ApiProperty({ type: StreakDto, nullable: true, description: '`null` si la persona desactivó las rachas.' })
  streak!: StreakDto | null;
}

export class ActivityDayDto {
  @ApiProperty({ example: '2026-10-17', description: 'Fecha local del usuario.' })
  date!: string;

  @ApiProperty()
  attempts!: number;

  @ApiProperty()
  correct!: number;
}

export class MilestoneDto {
  @ApiProperty({ example: 'first_mastered' })
  key!: string;

  @ApiProperty({ example: 'Tu primera palabra dominada' })
  title!: string;

  @ApiProperty()
  achieved!: boolean;
}

export class ProgressDto {
  @ApiProperty({ type: StatusCountsDto })
  byStatus!: StatusCountsDto;

  @ApiProperty()
  archived!: number;

  @ApiProperty()
  totalWords!: number;

  @ApiProperty({ type: [ActivityDayDto], description: 'Últimas 8 semanas (56 días), del más antiguo a hoy.' })
  activity!: ActivityDayDto[];

  @ApiProperty({ description: 'Días con práctica dentro de esas 8 semanas.' })
  activeDays!: number;

  @ApiProperty({ type: StreakDto, nullable: true })
  streak!: StreakDto | null;

  @ApiProperty({ type: [MilestoneDto] })
  milestones!: MilestoneDto[];
}
