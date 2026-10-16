import { Clock } from '../../src/common/clock';

/** Reloj controlable para tests: avanza solo cuando el test lo pide. */
export class FakeClock extends Clock {
  private current: Date;

  constructor(start = new Date('2026-10-15T12:00:00.000Z')) {
    super();
    this.current = start;
  }

  override now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  set(date: Date): void {
    this.current = new Date(date);
  }
}
