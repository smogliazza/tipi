import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { MeDto } from '../../users/dto/me.dto';

export class AuthProvidersDto {
  @ApiProperty({ description: 'Login con Google configurado (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).' })
  google!: boolean;

  @ApiProperty({ description: 'Cuentas demo efímeras habilitadas (DEMO_MODE).' })
  demo!: boolean;

  @ApiProperty({ description: 'Login móvil configurado (GOOGLE_MOBILE_CLIENT_IDS).' })
  mobileGoogle!: boolean;
}

export class SessionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['web', 'mobile'] })
  clientType!: 'web' | 'mobile';

  @ApiProperty({ type: String, nullable: true, description: 'Para reconocer el dispositivo. No se guarda la IP.' })
  userAgent!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time', description: 'Se actualiza como máximo una vez por hora.' })
  lastUsedAt!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({ description: 'Es la sesión de esta petición.' })
  current!: boolean;
}

export class SessionListDto {
  @ApiProperty({ type: [SessionDto] })
  data!: SessionDto[];
}

export class MobileGoogleLoginDto {
  @ApiProperty({ description: 'id_token obtenido con el SDK nativo de Google.' })
  @IsString()
  @Length(20, 4096)
  @Matches(/^[A-Za-z0-9_.-]+$/)
  idToken!: string;
}

export class AccessTokenDto {
  @ApiProperty({ description: 'Token opaco para `Authorization: Bearer`. Solo se muestra esta vez.' })
  accessToken!: string;

  @ApiProperty({ format: 'date-time', description: 'Vencimiento deslizante actual.' })
  expiresAt!: string;
}

export class MobileLoginResponseDto extends AccessTokenDto {
  @ApiProperty({ type: MeDto })
  user!: MeDto;
}
