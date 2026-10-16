import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../auth/decorators';

export class LanguageDto {
  @ApiProperty({ example: 'en' })
  code!: string;

  @ApiProperty({ example: 'inglés', description: 'Nombre en español (idioma de la interfaz).' })
  name!: string;

  @ApiProperty({ example: 'English' })
  nativeName!: string;
}

export class LanguageListDto {
  @ApiProperty({ type: [LanguageDto] })
  data!: LanguageDto[];
}

@ApiTags('languages')
@ApiErrorResponses()
@Controller('languages')
export class LanguagesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiOperation({ summary: 'Idiomas habilitados (público, cacheable)' })
  @ApiOkResponse({ type: LanguageListDto })
  async list(): Promise<LanguageListDto> {
    const languages = await this.prisma.language.findMany({
      where: { isEnabled: true },
      orderBy: { sortOrder: 'asc' },
    });
    return { data: languages.map(({ code, nameEs, nativeName }) => ({ code, name: nameEs, nativeName })) };
  }
}
