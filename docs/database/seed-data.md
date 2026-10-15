# Datos iniciales (seeders)

> Estado: diseño aprobado (Fase 0); implementación en `backend/prisma/seed.ts` en la Fase 1.

## Principios

- **Idempotentes**: se pueden ejecutar cualquier cantidad de veces sin duplicar datos (todas las escrituras son *upserts* por clave natural o única).
- **Separados por propósito**: datos de **referencia** (necesarios en todos los entornos) y datos de **demostración** (solo si `DEMO_MODE=true` o en desarrollo/test).
- **Sin cuentas reales ni contraseñas**: no se crean usuarios de producción ni credenciales universales. Las cuentas demo no tienen contraseña ni cuenta de Google y vencen.
- **Datos demo siempre identificados**: `users.is_demo = true` y `origin = 'demo'` en vocabulario, ejemplos, escenarios y ejercicios.

## Comandos

| Objetivo | Comando del componente | `make` |
|----------|------------------------|--------|
| Ejecutar seeders | `pnpm prisma db seed` | `make db-seed` |
| Solo referencia | `pnpm seed --only=reference` | — |
| Reiniciar base local y sembrar | `pnpm prisma migrate reset` (corre el seeder al final) | `make db-reset` |

## Datos de referencia

### `languages`

| code | name_es | native_name | is_enabled | sort_order |
|------|---------|-------------|------------|------------|
| `es` | español | español | true | 10 |
| `en` | inglés | English | true | 20 |
| `pt` | portugués | português | true | 30 |
| `fr` | francés | français | true | 40 |
| `it` | italiano | italiano | true | 50 |
| `de` | alemán | Deutsch | true | 60 |

Habilitar o deshabilitar un idioma es cambiar `is_enabled` en el seeder y volver a ejecutarlo. La calidad real de cada par se evaluará en la Fase 4; si un par no da resultados aceptables con el proveedor elegido, se deshabilita.

> El *upsert* de idiomas define `is_enabled` **solo al crear** el registro; si ya existe, actualiza nombres y orden pero no toca `is_enabled`. Así, volver a ejecutar el seeder nunca reactiva un idioma que se deshabilitó a propósito en un entorno. Para cambiar `is_enabled` en un entorno existente se usa `pnpm seed --set-language-enabled=<code>:<true|false>`.

## Datos de demostración

### Diccionario demo

Un conjunto pequeño y revisado a mano de palabras en inglés con significado en español (por ejemplo: `bark`, `bank`, `run out of`, `cozy`, `deadline`, `borrow`, `lend`, `actually`, `meanwhile`, `overwhelmed`, entre 20 y 30 entradas), cada una con sentidos, 2–3 ejemplos y ejercicios ya escritos.

- **Fuente única**: `services/language-ai/app/providers/demo_data/dictionary.en-es.json`. El servicio lingüístico lo usa en modo demo y el seeder del backend lo lee (copia validada en `backend/prisma/seed-data/demo-dictionary.json`, generada por `make contracts`) para poblar cuentas demo. Un test verifica que ambas copias coinciden.
- Contenido escrito para ser natural y útil; nunca generado en tiempo de ejecución.

### Cuentas demo efímeras

El seeder **no** crea una cuenta demo fija. Las cuentas demo las crea el backend bajo demanda (`POST /api/v1/auth/demo`) y les copia un subconjunto del diccionario demo. El seeder sí deja disponible la *plantilla* (lista de términos y su estado de repaso inicial) para que el poblado sea determinista.

Para pruebas manuales en desarrollo existe `pnpm seed --demo-user`, que crea o restablece **una** cuenta demo local con email `NULL`, nombre "Demo local" y vencimiento a 24 h, e imprime cómo entrar. Se niega a ejecutarse con `NODE_ENV=production`.

### Estados de repaso de ejemplo

Para que el panel no aparezca vacío, el vocabulario demo se siembra con estados variados:

| Palabras | Escalón | Próxima revisión | Para mostrar |
|----------|---------|------------------|--------------|
| 4 | 0 | ya vencida | Pendientes para practicar de inmediato |
| 3 | 2 | en 1 día | Aprendiendo |
| 2 | 4 | en 5 días | Repasando |
| 1 | 6 | en 120 días | Dominada |

Las fechas se calculan **relativas al momento de la siembra**, no son fijas.

## Datos de test

Los tests de integración no dependen de los seeders demo: cada suite crea sus propios usuarios con factorías (`test/factories/`) y limpia con `TRUNCATE … CASCADE` entre suites. Solo se reutiliza el seeder de **referencia** (idiomas). La base de test es distinta de la de desarrollo (`DATABASE_URL_TEST`).

## Reiniciar el entorno local

```bash
make db-reset      # borra la base local, aplica migraciones y siembra referencia + demo
make db-seed       # vuelve a sembrar sin borrar (idempotente)
```

Con Docker Compose, borrar también el volumen de datos de PostgreSQL:

```bash
docker compose down -v   # elimina el volumen tipi_pgdata
docker compose up -d postgres
make db-migrate db-seed
```
