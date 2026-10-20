import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsObject, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export class PushConfigDto {
  @ApiProperty({
    description: '`false` si el servidor no tiene las claves VAPID: la interfaz no ofrece notificaciones.',
  })
  enabled!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Clave pública VAPID (base64url) para `pushManager.subscribe`.',
  })
  publicKey!: string | null;
}

export class PushKeysDto {
  @ApiProperty({ description: 'Clave pública P-256 del navegador (base64url, 65 bytes).' })
  @IsString()
  @Matches(BASE64URL)
  @MaxLength(128)
  p256dh!: string;

  @ApiProperty({ description: 'Secreto de autenticación (base64url, 16 bytes).' })
  @IsString()
  @Matches(BASE64URL)
  @MaxLength(64)
  auth!: string;
}

export class CreatePushSubscriptionDto {
  @ApiProperty({
    maxLength: 2048,
    description: 'URL del servicio de push del navegador. Solo HTTPS hacia FCM, Mozilla, Apple o Windows.',
  })
  @IsString()
  @MaxLength(2048)
  endpoint!: string;

  @ApiProperty({ type: PushKeysDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}

export class DeletePushSubscriptionDto {
  @ApiProperty({ maxLength: 2048 })
  @IsString()
  @MaxLength(2048)
  endpoint!: string;
}

export class PushSubscriptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class PushTestResultDto {
  @ApiProperty({ description: 'Navegadores a los que se envió la notificación de prueba.' })
  sent!: number;
}
