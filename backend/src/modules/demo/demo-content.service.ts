import { Injectable, OnModuleInit } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { PrismaService } from '../../prisma/prisma.service';
import { createDemoAccount, loadDemoData, type DemoData } from './demo-content';

/** Crea cuentas demo efímeras con el vocabulario de la plantilla (docs/database/seed-data.md). */
@Injectable()
export class DemoContentService implements OnModuleInit {
  private data: DemoData | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  /** Con DEMO_MODE activo, los datos demo se validan al arrancar: si están mal, no arranca. */
  onModuleInit(): void {
    if (this.config.env.DEMO_MODE) {
      this.data = loadDemoData();
    }
  }

  async createAccount(now: Date): Promise<{ userId: string; expiresAt: Date }> {
    const data = (this.data ??= loadDemoData());
    return this.prisma.$transaction(
      (tx) => createDemoAccount(tx, { displayName: 'Visitante demo', now, data, ladder: this.config.env.SRS_LADDER }),
      { timeout: 15_000 },
    );
  }
}
