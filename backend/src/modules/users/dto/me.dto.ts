import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsOptional, IsString, IsTimeZone, Matches, MaxLength } from 'class-validator';
import { PreferencesDto } from '../../preferences/dto/preferences.dto';

export class MeDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ana' })
  displayName!: string;

  @ApiProperty({ type: String, nullable: true, example: 'ana@example.com', description: 'null en cuentas demo.' })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  avatarUrl!: string | null;

  @ApiProperty({ example: 'America/Montevideo', description: 'Zona IANA para mostrar fechas.' })
  timezone!: string;

  @ApiProperty({ description: 'Cuenta demo efímera: la interfaz muestra "Modo demo".' })
  isDemo!: boolean;

  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: 'Vencimiento de la cuenta demo.' })
  demoExpiresAt!: string | null;

  @ApiProperty()
  onboardingCompleted!: boolean;

  @ApiProperty({ type: PreferencesDto })
  preferences!: PreferencesDto;
}

export class UpdateMeDto {
  @ApiProperty({ required: false, maxLength: 120, example: 'Ana' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/\S/, { message: 'blank' })
  displayName?: string;

  @ApiProperty({ required: false, example: 'America/Montevideo' })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiProperty({ required: false, enum: [true], description: 'Solo se puede marcar como completado.' })
  @IsOptional()
  @Equals(true)
  onboardingCompleted?: true;
}

export class DeleteMeDto {
  @ApiProperty({ enum: ['ELIMINAR'], description: 'Confirmación explícita.' })
  @Equals('ELIMINAR')
  confirmation!: 'ELIMINAR';
}
