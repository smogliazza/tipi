/**
 * Poda node_modules de la imagen de producción (docker/backend/Dockerfile, etapa prod-deps).
 *
 * 1. Borra los paquetes de node_modules/.pnpm que no se alcanzan desde las dependencias de
 *    producción sin pasar por las *peer* opcionales que el servidor no usa: `prisma` (la CLI,
 *    con Studio, PGlite, Effect, React…) y `typescript`. `@prisma/client` las declara opcionales
 *    y en tiempo de ejecución no las carga; el lockfile las resuelve igual y pnpm las instala.
 * 2. Borra los compiladores de consultas de otros motores (TIPI usa solo PostgreSQL) y los
 *    source maps.
 *
 *   node scripts/prune-prod-deps.mjs [carpeta con package.json y node_modules]
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const store = join(root, 'node_modules', '.pnpm');
const SKIP = new Set(['prisma', 'typescript']);
const OTHER_ENGINES = /^query_compiler_.*\.(mysql|sqlite|sqlserver|cockroachdb)\./;

/** Paquetes vecinos: pnpm pone las dependencias de un paquete como hermanas en su node_modules. */
function siblings(packageDir) {
  const modules = packageDir.slice(0, packageDir.lastIndexOf(`${sep}node_modules${sep}`) + `${sep}node_modules`.length);
  const names = [];
  for (const entry of readdirSync(modules)) {
    if (entry === '.bin' || entry === '.pnpm') continue;
    if (entry.startsWith('@'))
      for (const scoped of readdirSync(join(modules, entry)))
        names.push([`${entry}/${scoped}`, join(modules, entry, scoped)]);
    else names.push([entry, join(modules, entry)]);
  }
  return names;
}

const { dependencies = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const queue = Object.keys(dependencies).map((name) => realpathSync(join(root, 'node_modules', name)));
const reached = new Set();
while (queue.length > 0) {
  const dir = queue.pop();
  if (reached.has(dir)) continue;
  reached.add(dir);
  for (const [name, path] of siblings(dir)) {
    if (SKIP.has(name) || !existsSync(path)) continue;
    queue.push(realpathSync(path));
  }
}

const keep = new Set([...reached].map((dir) => dir.slice(store.length + 1).split(sep)[0]));
let removed = 0;
for (const entry of readdirSync(store)) {
  if (entry === 'node_modules' || entry.startsWith('.') || keep.has(entry)) continue;
  rmSync(join(store, entry), { recursive: true, force: true });
  removed += 1;
}
// Enlaces raíz que quedaron colgando (por ejemplo, node_modules/.pnpm/node_modules/prisma).
const hoisted = join(store, 'node_modules');
if (existsSync(hoisted)) {
  for (const [, path] of siblings(join(hoisted, 'x'))) {
    if (lstatSync(path).isSymbolicLink() && !existsSync(path)) rmSync(path, { force: true });
  }
}

function sweep(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sweep(path);
    else if (
      entry.isFile() &&
      (entry.name.endsWith('.map') || (OTHER_ENGINES.test(entry.name) && dir.includes(`@prisma${sep}client`)))
    ) {
      rmSync(path, { force: true });
    }
  }
}
sweep(store);
console.log(`Poda: ${removed} paquetes fuera (quedan ${keep.size}); sin source maps ni motores que no son PostgreSQL.`);
