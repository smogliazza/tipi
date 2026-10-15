import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

/**
 * Carga el `.env` de la raíz del monorepo (desarrollo sin Docker). Los scripts
 * de pnpm se ejecutan con `backend/` como directorio actual.
 * Las variables ya presentes en el entorno (Docker Compose, CI) tienen prioridad.
 */
export function loadEnvFile(path = resolve(process.cwd(), '../.env')): void {
  if (existsSync(path)) {
    config({ path, override: false, quiet: true });
  }
}
