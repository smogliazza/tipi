# Datos iniciales (seeders)

> Estado: implementado en la Fase 1: `backend/prisma/seed.ts` (CLI), `backend/prisma/seed/` (lógica) y `backend/prisma/seed-data/` (datos). Idempotencia verificada en `backend/test/db/seed.e2e-spec.ts`.

## Principios

- **Idempotentes**: se pueden ejecutar cualquier cantidad de veces sin duplicar datos (todas las escrituras son *upserts* por clave natural o única).
- **Separados por propósito**: datos de **referencia** (necesarios en todos los entornos) y datos de **demostración** (solo si `DEMO_MODE=true` o en desarrollo/test).
- **Sin cuentas reales ni contraseñas**: no se crean usuarios de producción ni credenciales universales. Las cuentas demo no tienen contraseña ni cuenta de Google y vencen.
- **Datos demo siempre identificados**: `users.is_demo = true` y `origin = 'demo'` en vocabulario, ejemplos, escenarios y ejercicios.

## Comandos

| Objetivo | Comando del componente | `make` |
|----------|------------------------|--------|
| Ejecutar seeders (referencia + validación de datos demo) | `pnpm prisma db seed` | `make db-seed` |
| Solo referencia | `pnpm seed --only=reference` | — |
| Crear o restablecer la cuenta demo local | `pnpm seed --demo-user` | — |
| Habilitar o deshabilitar un idioma existente | `pnpm seed --set-language-enabled=<code>:<true\|false>` | — |
| Reiniciar base local y sembrar | `pnpm prisma migrate reset` (corre el seeder al final) | `make db-reset` |

## Datos de referencia

### `languages`

Archivo: `backend/prisma/seed-data/languages.json`.

| code | name_es | native_name | is_enabled | sort_order |
|------|---------|-------------|------------|------------|
| `es` | español | español | true | 10 |
| `en` | inglés | English | true | 20 |
| `pt` | portugués | português | true | 30 |
| `fr` | francés | français | true | 40 |
| `it` | italiano | italiano | true | 50 |

Habilitar o deshabilitar un idioma es cambiar `is_enabled` en el seeder y volver a ejecutarlo. La calidad real de cada par se evaluará en la Fase 4; si un par no da resultados aceptables con el proveedor elegido, se deshabilita.

> El *upsert* de idiomas define `is_enabled` **solo al crear** el registro; si ya existe, actualiza nombres y orden pero no toca `is_enabled`. Así, volver a ejecutar el seeder nunca reactiva un idioma que se deshabilitó a propósito en un entorno. Para cambiar `is_enabled` en un entorno existente se usa `pnpm seed --set-language-enabled=<code>:<true|false>`.

## Datos de demostración

### Diccionario demo

Un conjunto pequeño y revisado a mano de palabras en inglés con significado en español (por ejemplo: `bark`, `bank`, `run out of`, `cozy`, `deadline`, `borrow`, `lend`, `actually`, `meanwhile`, `overwhelmed`, entre 20 y 30 entradas), cada una con sentidos, 2–3 ejemplos y ejercicios ya escritos.

- **Fuente única**: `services/language-ai/app/providers/demo_data/dictionary.en-es.json` (22 entradas en la Fase 1, formato `demo-dictionary-v1`, en `snake_case` como el contrato interno). El servicio lingüístico lo usa en modo demo (desde la Fase 4, validado con los modelos del contrato) y el seeder del backend lo lee (copia en `backend/prisma/seed-data/demo-dictionary.json`, generada por `make contracts`) para poblar cuentas demo. Un test del backend verifica que ambas copias son idénticas y otro del servicio lingüístico verifica las reglas de forma de cada entrada y ejercicio.
- Al sembrar, los ejercicios se convierten al formato JSONB `exercise-v1` (`correct_option_id` → `correctOptionId`, `accepted_answers` → `acceptedAnswers`).
- Contenido escrito para ser natural y útil; nunca generado en tiempo de ejecución.

### Cuentas demo efímeras

El seeder **no** crea una cuenta demo fija. Las cuentas demo las crea el backend bajo demanda (`POST /api/v1/auth/demo`, implementado en la Fase 2, con la lógica compartida en `backend/src/modules/demo/demo-content.ts`; una tarea programada las borra cada hora al vencer) y les copia un subconjunto del diccionario demo. La *plantilla* (lista de términos y su estado de repaso inicial) vive en `backend/prisma/seed-data/demo-template.json` (formato `demo-template-v1`) para que el poblado sea determinista. No hay tabla para la plantilla: `make db-seed` la valida contra el diccionario (términos existentes, sin repetidos, mismo par de idiomas) y falla si algo no coincide.

Para pruebas manuales en desarrollo existe `pnpm seed --demo-user`, que crea o restablece **una** cuenta demo local con email `NULL`, nombre "Demo local", preferencias `es` → `en` y vencimiento a 24 h. Usa un identificador fijo (`01920000-0000-7000-8000-00000000de30`): restablecer es borrarla en cascada y volver a crearla, así que repetirlo no duplica nada. Se niega a ejecutarse con `NODE_ENV=production`. Las cuentas demo nacen con el onboarding completado (ya traen idiomas y vocabulario). Para entrar como demo desde la aplicación se usa `POST /api/v1/auth/demo`, que crea una cuenta efímera nueva; la cuenta demo local sirve para inspeccionar datos o depurar.

### Estados de repaso de ejemplo

Para que el panel no aparezca vacío, el vocabulario demo se siembra con estados variados:

| Palabras | Escalón | Próxima revisión | Para mostrar |
|----------|---------|------------------|--------------|
| 4 | 0 | ya vencida | Pendientes para practicar de inmediato |
| 3 | 2 | en 1 día | Aprendiendo |
| 2 | 4 | en 5 días | Repasando |
| 1 | 6 | en 120 días | Dominada |

Las fechas se calculan **relativas al momento de la siembra**, no son fijas. La plantilla indica el estado explícitamente (`new`, `learning`, `reviewing`, `mastered`), los contadores de repaso y el desfase de la próxima revisión en minutos; el seeder no aplica lógica del planificador (eso llega en la Fase 5).

| Escalón | Palabras de la plantilla |
|---------|--------------------------|
| 0 (`new`, vencidas hace 5 min) | bark, deadline, borrow, cozy |
| 2 (`learning`) | bank, actually, run out of |
| 4 (`reviewing`) | lend, meanwhile |
| 6 (`mastered`) | nap |

## Datos de test

Los tests de integración no dependen de los seeders demo: cada suite crea sus propios datos y limpia con `TRUNCATE … CASCADE`. La base de test es distinta de la de desarrollo (`DATABASE_URL_TEST`, cuyo nombre debe terminar en `_test`). En la Fase 1 las suites de base de datos insertan filas con SQL directo (para probar restricciones) y la del seeder ejecuta los seeders reales; las factorías de `test/factories/` llegan con los primeros endpoints (Fase 2).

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
