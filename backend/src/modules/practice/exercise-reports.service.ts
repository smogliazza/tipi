import { Injectable } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { Errors } from '../../common/errors/app-error';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateExerciseReportDto, ExerciseReportDto } from './dto/exercise-report.dto';

type ReportRow = { id: string; reason: ExerciseReportDto['reason']; createdAt: Date };

function toDto(report: ReportRow, alreadyReported: boolean): ExerciseReportDto {
  return { id: report.id, reason: report.reason, createdAt: report.createdAt.toISOString(), alreadyReported };
}

/**
 * "Este ejercicio está mal" (docs/domain/practice-and-exercises.md): el ejercicio se retira
 * (no se vuelve a servir) y el reporte queda para revisión. Una vez por persona y ejercicio.
 * No cambia el intento ya registrado ni la programación de la palabra.
 */
@Injectable()
export class ExerciseReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async report(user: User, input: CreateExerciseReportDto): Promise<ExerciseReportDto> {
    const item = await this.prisma.practiceSessionItem.findFirst({
      where: { id: input.sessionItemId, session: { userId: user.id } },
      select: { exerciseId: true },
    });
    if (!item) throw Errors.notFound('No encontramos ese ejercicio.');

    const existing = await this.find(user.id, item.exerciseId);
    if (existing) return toDto(existing, true);

    const now = this.clock.now();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const report = await tx.exerciseReport.create({
          data: {
            userId: user.id,
            exerciseId: item.exerciseId,
            reason: input.reason,
            comment: input.comment?.trim() ?? null,
            createdAt: now,
          },
        });
        await tx.exercise.updateMany({
          where: { id: item.exerciseId, retiredAt: null },
          data: { retiredAt: now },
        });
        return report;
      });
      return toDto(created, false);
    } catch (error) {
      // Dos reportes simultáneos: el índice único deja pasar uno; el otro devuelve ese.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const again = await this.find(user.id, item.exerciseId);
        if (again) return toDto(again, true);
      }
      throw error;
    }
  }

  private find(userId: string, exerciseId: string): Promise<ReportRow | null> {
    return this.prisma.exerciseReport.findUnique({
      where: { userId_exerciseId: { userId, exerciseId } },
      select: { id: true, reason: true, createdAt: true },
    });
  }
}
