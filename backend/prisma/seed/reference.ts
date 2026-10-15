import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { PrismaClient } from '../../src/generated/prisma/client';

const languagesFileSchema = z.object({
  languages: z
    .array(
      z.object({
        code: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/),
        nameEs: z.string().min(1).max(60),
        nativeName: z.string().min(1).max(60),
        isEnabled: z.boolean(),
        sortOrder: z.number().int(),
      }),
    )
    .min(1),
});

export type LanguageSeed = z.infer<typeof languagesFileSchema>['languages'][number];

export function loadLanguages(path = join(__dirname, '../seed-data/languages.json')): LanguageSeed[] {
  return languagesFileSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).languages;
}

/**
 * Upsert de idiomas por código. `is_enabled` se define solo al crear: volver a
 * sembrar nunca reactiva un idioma deshabilitado a propósito (docs/database/seed-data.md).
 */
export async function seedLanguages(prisma: PrismaClient, languages = loadLanguages()): Promise<number> {
  for (const language of languages) {
    await prisma.language.upsert({
      where: { code: language.code },
      create: language,
      update: { nameEs: language.nameEs, nativeName: language.nativeName, sortOrder: language.sortOrder },
    });
  }
  return languages.length;
}

/** `--set-language-enabled=<code>:<true|false>`: único camino para cambiar `is_enabled` en un entorno existente. */
export async function setLanguageEnabled(prisma: PrismaClient, argument: string): Promise<void> {
  const match = /^([a-z]{2,3}(?:-[A-Z]{2})?):(true|false)$/.exec(argument);
  if (!match) {
    throw new Error(`Valor inválido "${argument}". Formato: <código>:<true|false>, por ejemplo en:false`);
  }
  const [, code, enabled] = match as unknown as [string, string, string];
  const updated = await prisma.language.updateMany({ where: { code }, data: { isEnabled: enabled === 'true' } });
  if (updated.count === 0) {
    throw new Error(`No existe el idioma "${code}". Ejecutá primero el seeder de referencia.`);
  }
}
