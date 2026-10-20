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

export const PUSH_PROBLEMS = ['credentials', 'network', 'rejected'] as const;
export type PushProblem = (typeof PUSH_PROBLEMS)[number];

export class PushTestResultDto {
  @ApiProperty({ description: 'Navegadores que aceptaron la notificación de prueba.' })
  sent!: number;

  @ApiProperty({ description: 'Envíos que fallaron (la suscripción se conserva).' })
  failed!: number;

  @ApiProperty({ description: 'Suscripciones anuladas por el navegador, que se borraron.' })
  removed!: number;

  @ApiProperty({
    enum: PUSH_PROBLEMS,
    nullable: true,
    description:
      'Si algún envío falló: `credentials` (el servicio de push rechazó las claves VAPID; suele pasar si se ' +
      'regeneraron después de suscribirse), `network` (el servidor no pudo conectarse) o `rejected` (otro rechazo).',
  })
  problem!: PushProblem | null;
}
