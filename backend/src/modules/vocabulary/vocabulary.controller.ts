import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponses, ErrorResponseDto } from '../../common/errors/error-response.dto';
import { Errors } from '../../common/errors/app-error';
import type { AuthContext } from '../auth/auth-context';
import { Authenticated, CurrentAuth } from '../auth/decorators';
import {
  CreateVocabularyDto,
  ListVocabularyQueryDto,
  UpdateVocabularyDto,
  VocabularyDetailDto,
  VocabularyItemDto,
  VocabularyListDto,
} from './dto/vocabulary.dto';
import { VocabularyService } from './vocabulary.service';

const idPipe = new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound('No encontramos esa palabra.') });

@ApiTags('vocabulary')
@ApiErrorResponses()
@Authenticated()
@Controller('vocabulary')
export class VocabularyController {
  constructor(private readonly vocabulary: VocabularyService) {}

  @Post()
  @ApiOperation({ summary: 'Guarda una palabra y agenda su primera práctica (+5 min con la escalera por defecto)' })
  @ApiCreatedResponse({ type: VocabularyItemDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'vocabulary_already_exists (details[0].existingId)' })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateVocabularyDto): Promise<VocabularyItemDto> {
    return this.vocabulary.create(auth.user, body);
  }

  @Get()
  @ApiOperation({ summary: 'Biblioteca paginada con búsqueda, filtros y orden' })
  @ApiOkResponse({ type: VocabularyListDto })
  list(@CurrentAuth() auth: AuthContext, @Query() query: ListVocabularyQueryDto): Promise<VocabularyListDto> {
    return this.vocabulary.list(auth.user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle con ejemplos, estado de repaso y últimos 20 intentos' })
  @ApiOkResponse({ type: VocabularyDetailDto })
  get(@CurrentAuth() auth: AuthContext, @Param('id', idPipe) id: string): Promise<VocabularyDetailDto> {
    return this.vocabulary.get(auth.user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita significado, notas, sentidos, ejemplos o archiva' })
  @ApiOkResponse({ type: VocabularyDetailDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', idPipe) id: string,
    @Body() body: UpdateVocabularyDto,
  ): Promise<VocabularyDetailDto> {
    return this.vocabulary.update(auth.user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Borrado definitivo (con ejemplos, ejercicios, estado e intentos)' })
  @ApiNoContentResponse()
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', idPipe) id: string): Promise<void> {
    await this.vocabulary.remove(auth.user, id);
  }
}
