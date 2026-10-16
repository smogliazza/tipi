import { parseLadder } from '../../src/config/env.schema';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { createDemoAccount, loadDemoData } from '../../src/modules/demo/demo-content';

export { loadDemoData, toExerciseV1 } from '../../src/modules/demo/demo-content';

/** Identificador fijo de la cuenta demo local, para poder restablecerla sin duplicar. */
export const LOCAL_DEMO_USER_ID = '01920000-0000-7000-8000-00000000de30';

export interface LocalDemoUserResult {
  userId: string;
  vocabularyItems: number;
  expiresAt: Date;
}

/**
 * Crea o restablece la cuenta demo local (`pnpm seed --demo-user`): borra la anterior
 * (en cascada) y la vuelve a crear con el vocabulario de la plantilla. Idempotente.
 */
export async function seedLocalDemoUser(
  prisma: PrismaClient,
  {
    now = new Date(),
    data = loadDemoData(),
    ladder = parseLadder(process.env.SRS_LADDER || '5m,8h,24h,3d,7d,30d,180d'),
  } = {},
): Promise<LocalDemoUserResult> {
  return prisma.$transaction(async (tx) => {
    await tx.user.deleteMany({ where: { id: LOCAL_DEMO_USER_ID } });
    return createDemoAccount(tx, { userId: LOCAL_DEMO_USER_ID, displayName: 'Demo local', now, data, ladder });
  });
}
