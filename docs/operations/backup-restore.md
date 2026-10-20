# Backups y restauración

> Estado: **implementado y probado en la Fase 7** (`scripts/backup.sh`, `scripts/restore.sh`). Prueba real en el entorno del agente: backup de la base de producción local, restauración de prueba en una base aparte y restauración real después de borrar todo el vocabulario. Volvieron las 10 palabras y la API quedó lista.

## Qué se respalda

**La base PostgreSQL completa**, con todos los datos de las personas: cuentas, vocabulario, historial, suscripciones y reportes. Es lo único con estado: las imágenes se reconstruyen desde el repositorio. El volumen de Caddy (`caddy_data`) guarda los certificados y se regenera solo si se pierde.

**Los secretos de `.env.prod` se respaldan aparte**, en un gestor de contraseñas. Sin `PUSH_SUBSCRIPTION_ENCRYPTION_KEY`, las suscripciones de un backup no se pueden usar (las personas vuelven a activar las notificaciones). Sin `SESSION_COOKIE_SECRET`, se pierden las sesiones abiertas (vuelven a iniciar sesión). Los datos en sí no dependen de ningún secreto.

## Backup

```bash
make prod-backup     # = scripts/backup.sh
```

- `pg_dump --format custom` comprimido, a `BACKUP_DIR` (por defecto `./backups`, permisos 700; archivos 600).
- Se escribe a un `.partial` y se renombra al terminar. Después, `pg_restore --list` comprueba que el archivo se pueda leer.
- Borra los backups locales con más de `BACKUP_RETENTION_DAYS` días (14 por defecto).

**Programarlo** (cron del servidor, a las 03:15 UTC):

```cron
15 3 * * * cd /opt/tipi && scripts/backup.sh >> /var/log/tipi-backup.log 2>&1
```

**Copia fuera del servidor (obligatoria):** un backup en el mismo disco no protege de perder el servidor. Opción simple: un *bucket* S3 compatible (Backblaze B2, Cloudflare R2, Wasabi) con `rclone`, con el bucket configurado con **versionado o bloqueo de objetos**, para que un servidor comprometido no pueda borrar los backups:

```cron
45 3 * * * rclone copy /opt/tipi/backups remoto:tipi-backups --max-age 25h
```

Objetivos del MVP: **RPO 24 h** (como mucho, se pierde un día) y **RTO 1 h** (restaurar en un servidor nuevo).

## Probar un backup (sin tocar producción)

```bash
make prod-restore-check FILE=backups/tipi-20261020T031500Z.dump
```

Restaura en una base aparte (`<db>_restore_check`), muestra cuántas migraciones, usuarios, palabras y respuestas tiene, y la borra. **Hacerlo una vez por mes** y después de cada cambio de esquema.

## Restaurar

```bash
scripts/restore.sh backups/tipi-20261020T031500Z.dump    # pide escribir RESTAURAR
```

Detiene `web` y `backend`, reemplaza la base **completa** por el backup y los vuelve a levantar. Se pierde todo lo escrito después del backup. Antes de hacerlo, conviene sacar un backup del estado actual (`make prod-backup`), por si hay que volver.

### En un servidor nuevo

1. Preparar el servidor y `.env.prod` como en [deployment.md](deployment.md), con los mismos secretos.
2. `make prod-up` (crea la base vacía y aplica las migraciones).
3. Copiar el backup y `scripts/restore.sh <archivo>`.
4. Apuntar el DNS y `make smoke URL=https://…`.

Si el backup es de una versión anterior del código, después de restaurar `make prod-up` vuelve a correr `migrate` y aplica las migraciones que falten.
