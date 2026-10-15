/**
 * Seeder de TIPI (`pnpm prisma db seed` / `make db-seed`). Idempotente.
 *
 *   pnpm seed                                  referencia (idiomas) + validación de datos demo
 *   pnpm seed --only=reference                 solo idiomas
 *   pnpm seed --demo-user                      además, crea o restablece la cuenta demo local
 *   pnpm seed --set-language-enabled=en:false  habilita o deshabilita un idioma existente
 *
 * Detalle: docs/database/seed-data.md
 */
import { loadDemoData, seedLocalDemoUser } from './seed/demo';
import { createScriptClient } from './seed/client';
import { seedLanguages, setLanguageEnabled } from './seed/reference';

interface SeedOptions {
  onlyReference: boolean;
  demoUser: boolean;
  setLanguageEnabled?: string;
}

function parseArgs(argv: string[]): SeedOptions {
  const options: SeedOptions = { onlyReference: false, demoUser: false };
  for (const argument of argv) {
    if (argument === '--only=reference') {
      options.onlyReference = true;
    } else if (argument === '--demo-user') {
      options.demoUser = true;
    } else if (argument.startsWith('--set-language-enabled=')) {
      options.setLanguageEnabled = argument.slice('--set-language-enabled='.length);
    } else if (argument !== '--') {
      throw new Error(`Argumento desconocido: ${argument}`);
    }
  }
  if (options.demoUser && options.onlyReference) {
    throw new Error('--demo-user y --only=reference no se pueden combinar.');
  }
  return options;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const prisma = createScriptClient();
  try {
    if (options.setLanguageEnabled) {
      await setLanguageEnabled(prisma, options.setLanguageEnabled);
      console.log(`Idioma actualizado: ${options.setLanguageEnabled}`);
      return;
    }

    const languages = await seedLanguages(prisma);
    console.log(`Referencia: ${languages} idiomas sembrados (upsert).`);
    if (options.onlyReference) {
      return;
    }

    const demoData = loadDemoData();
    console.log(
      `Demo: diccionario con ${demoData.dictionary.entries.length} entradas y plantilla con ${demoData.template.items.length} palabras validados.`,
    );

    if (options.demoUser) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('--demo-user no se ejecuta con NODE_ENV=production.');
      }
      const result = await seedLocalDemoUser(prisma);
      console.log(
        `Cuenta demo local lista (id ${result.userId}, ${result.vocabularyItems} palabras, vence ${result.expiresAt.toISOString()}).`,
      );
      console.log('El ingreso como demo llega con POST /api/v1/auth/demo (Fase 2).');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
