# ADR-0012 — Infraestructura transversal del backend

- Estado: Aceptado
- Fecha: 2026-10-16

## Contexto

La Fase 2 agrega lo que todos los módulos del backend comparten: validación, formato de errores, logs, límites de uso, tareas periódicas, documentación de la API y una forma de probar el login con Google sin red. ADR-0005 fija el modelo de sesiones y el flujo OAuth, pero no estas piezas.

## Opciones consideradas y decisión

| Necesidad | Elegido | Alternativas descartadas | Motivo |
|-----------|---------|--------------------------|--------|
| Validación de entradas | `ValidationPipe` global con `class-validator` (`whitelist` + `forbidNonWhitelisted`) | DTOs con Zod | Es lo que pide el plan, y `@nestjs/swagger` genera el OpenAPI a partir de los mismos decoradores. Zod se sigue usando para validar el entorno y los datos demo. |
| Formato de errores | Filtro global `AllExceptionsFilter` + `AppError(code, message, details)` | Formato por defecto de Nest | Contrato común (`api-contracts.md`). Los errores inesperados se registran y el cliente solo ve `internal_error`. |
| Logs | `nestjs-pino` (JSON) con `requestId` | Logger de Nest, Winston | Estructurado y rápido. Por diseño **no** registra cuerpos, cookies, cabeceras de autorización ni query strings (el callback de OAuth trae el `code`). |
| Rate limiting | `@nestjs/throttler` en memoria, dos grupos (login por IP, resto por usuario o IP) | Redis, proxy inverso | Un solo proceso en el MVP. Con varias instancias, mover los contadores a un almacenamiento compartido (nuevo ADR). |
| Tareas periódicas | `@nestjs/schedule` dentro del proceso (cada hora: cuentas demo vencidas y sesiones viejas) | Colas, cron del sistema, serverless | Límite 5 de AGENTS.md: sin colas ni infraestructura extra. Las tareas son idempotentes; con varias instancias corren en todas sin dañar datos. |
| Cabeceras de seguridad | `helmet` con CSP propia (`frame-ancestors 'none'`), `Referrer-Policy: strict-origin-when-cross-origin`, HSTS solo en producción | — | Modelo de amenazas. Swagger UI funciona con esta CSP (verificado en Chromium). |
| OpenAPI | `@nestjs/swagger` → `docs/architecture/openapi.json` (`pnpm openapi:export`) → `openapi-typescript` → `frontend/src/lib/api/schema.d.ts` | Escribir los tipos a mano | ADR-0004. Un test falla si el archivo versionado no coincide con el código. |
| Login con Google en tests | Puerto `GoogleIdentityProvider` con la implementación real (`google-auth-library`) y un proveedor simulado en los tests | Mockear HTTP de Google | Los tests ejercitan `state`, PKCE (verifica `S256`), `nonce`, `email_verified` y la creación de sesión sin red ni credenciales. La verificación criptográfica del `id_token` queda a cargo de la librería oficial. |
| Reloj | Servicio `Clock` inyectable | `Date.now()` directo | Probar vencimientos de sesiones y cuentas demo sin esperar (`docs/development/testing.md`). |
| Vinculación por email | Una identidad de Google nueva se vincula a una cuenta existente con el mismo email **verificado** solo si esa cuenta no tiene ya otra identidad de Google | Rechazar siempre; vincular siempre | Permite recuperar el acceso si cambia el `sub` sin mezclar identidades distintas. |

## Consecuencias

- Toda ruta nueva es privada por defecto (`AuthGuard` global); las públicas se marcan con `@Public()`. Las escrituras autenticadas por cookie pasan por `CsrfGuard`.
- Un endpoint nuevo exige DTOs con decoradores de `class-validator` y `@nestjs/swagger`, y correr `make contracts`.
- Los scripts que construyen la aplicación Nest (como `openapi:export`) usan `ts-node`: `tsx` (esbuild) no emite los metadatos de decoradores que necesita la inyección de dependencias.
