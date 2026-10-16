import { Injectable } from '@nestjs/common';

/** Reloj inyectable: los tests lo reemplazan para controlar el tiempo sin esperar. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
