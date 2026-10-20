import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import { CreateExerciseReportDto, ExerciseReportDto } from './dto/exercise-report.dto';
import { ExerciseReportsService } from './exercise-reports.service';

@ApiTags('practice')
@ApiErrorResponses()
@Authenticated()
@Controller('exercise-reports')
export class ExerciseReportsController {
  constructor(private readonly reports: ExerciseReportsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reporta un ejercicio ("Este ejercicio está mal"); se retira y no se vuelve a servir',
    description:
      'Se identifica por el ítem de sesión donde apareció. Una vez por ejercicio: repetir devuelve el reporte ' +
      'original con `alreadyReported: true`. No cambia la respuesta registrada ni la próxima revisión.',
  })
  @ApiOkResponse({ type: ExerciseReportDto })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateExerciseReportDto): Promise<ExerciseReportDto> {
    return this.reports.report(auth.user, body);
  }
}
