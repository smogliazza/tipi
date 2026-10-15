# ADR-0002 — NestJS + Prisma como dueño único del esquema

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

La especificación v2 aprueba NestJS como backend de producto y PostgreSQL como base. Hay dos servicios de servidor (NestJS y Python) y existe el riesgo de que ambos terminen escribiendo en la base, con migraciones divergentes.

## Opciones consideradas

1. **Prisma** — esquema declarativo legible (`schema.prisma`), migraciones SQL generadas y versionadas, cliente tipado, buen soporte de PostgreSQL (JSONB, enums, índices parciales vía SQL en migraciones), comunidad grande. Contras: algunas características avanzadas (índices parciales, `CHECK`) requieren editar el SQL de la migración.
2. **TypeORM** — integración histórica con NestJS, pero tipado más débil y migraciones menos predecibles.
3. **Drizzle / Kysely** — muy buenos, más cercanos a SQL; menos convención para un equipo pequeño asistido por IA.
4. **Migraciones en ambos servicios** — descartado: dos fuentes de verdad.

## Decisión

- **Prisma** es el ORM inicial, el sistema de migraciones y el mecanismo de seeders.
- **NestJS es el único servicio con credenciales de escritura** sobre PostgreSQL. El servicio Python no recibe `DATABASE_URL`.
- Las restricciones que Prisma no expresa (`CHECK`, índices parciales, índices de texto) se agregan **a mano en el SQL de la migración** y se documentan en [indexes-and-constraints.md](../../database/indexes-and-constraints.md).
- Identificadores: UUID generados por la aplicación (UUIDv7, ordenables por tiempo) salvo tablas de referencia con clave natural (`languages.code`).
- Nombres en la base en `snake_case` y plural (`vocabulary_items`), mapeados con `@@map`/`@map` a modelos `PascalCase` y campos `camelCase` en Prisma.

## Consecuencias

- Un único lugar para entender el modelo: `backend/prisma/schema.prisma` + `docs/database/`.
- Cada PR que modifique `schema.prisma` o una migración **debe** actualizar `docs/database/` en el mismo cambio.
- Si Prisma limita algo importante en el futuro (por ejemplo, consultas analíticas complejas), se pueden usar consultas SQL tipadas (`$queryRaw` con `Prisma.sql`) sin cambiar de ORM.
