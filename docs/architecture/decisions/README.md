# Registro de decisiones de arquitectura (ADR)

Cada decisión técnica relevante se registra en un archivo numerado `ADR-NNNN-titulo-corto.md` con: contexto, opciones consideradas, decisión, consecuencias y fecha. Un ADR aceptado no se edita para cambiar la decisión: se crea uno nuevo que lo **reemplaza** y se actualiza el estado del anterior.

Estados posibles: `Propuesto`, `Aceptado`, `Reemplazado por ADR-NNNN`, `Descartado`.

| ADR | Título | Estado |
|-----|--------|--------|
| [0001](ADR-0001-monorepo.md) | Monorepo con componentes independientes | Aceptado |
| [0002](ADR-0002-nestjs-prisma-dueno-del-esquema.md) | NestJS + Prisma como dueño único del esquema | Aceptado |
| [0003](ADR-0003-servicio-linguistico-python.md) | Servicio lingüístico Python sin estado | Aceptado |
| [0004](ADR-0004-contratos-entre-componentes.md) | Contratos: OpenAPI público y JSON Schema interno | Aceptado |
| [0005](ADR-0005-autenticacion-y-sesiones.md) | Google OAuth y sesiones opacas revocables | Aceptado |
| [0006](ADR-0006-repeticion-espaciada.md) | Repetición espaciada con escalera de intervalos configurable | Aceptado |
| [0007](ADR-0007-stack-frontend.md) | Stack del frontend | Aceptado |
| [0008](ADR-0008-modelo-termino-significado.md) | Vocabulario como término (idioma que se aprende) + significado (idioma nativo) | Aceptado |
| [0009](ADR-0009-modo-demo-y-respaldo.md) | Modo demo honesto y ejercicios de respaldo sin IA | Aceptado |
| [0010](ADR-0010-herramientas-y-gestores.md) | Gestores de paquetes, versiones y convenciones de herramientas | Aceptado |
| [0011](ADR-0011-versiones-iniciales.md) | Versiones iniciales de frameworks y herramientas | Aceptado |
| [0012](ADR-0012-infraestructura-transversal-backend.md) | Infraestructura transversal del backend | Aceptado |
| [0013](ADR-0013-frontend-fase-3.md) | Implementación del frontend (Fase 3) | Aceptado |
| [0014](ADR-0014-proveedor-inicial.md) | Proveedor lingüístico inicial y adaptadores | Aceptado (complementado por 0015) |
| [0015](ADR-0015-portabilidad-proveedor.md) | Independencia del proveedor de IA y evaluación de DeepSeek | Aceptado |
| [0016](ADR-0016-e2e-google-simulado.md) | E2E con la aplicación real y Google simulado | Aceptado |
| [0017](ADR-0017-pwa-y-web-push.md) | PWA con lectura sin conexión y Web Push con resumen diario | Aceptado |
| [0018](ADR-0018-despliegue-un-servidor.md) | Despliegue inicial en un solo servidor con Docker Compose y Caddy | Aceptado |
| [0019](ADR-0019-rediseno-app-de-juego.md) | Rediseño: una app con objetivo claro y aire de juego | Aceptado |
| [0020](ADR-0020-idioma-activo.md) | Idioma activo: cambiarlo desde el inicio y practicar por idioma | Aceptado |
| [0022](ADR-0022-repaso-del-mes.md) | Repaso del mes: una historia con palabras dominadas | Aceptado |


## Plantilla

```markdown
# ADR-NNNN — Título

- Estado: Propuesto
- Fecha: AAAA-MM-DD

## Contexto
Qué problema hay y qué restricciones aplican.

## Opciones consideradas
1. Opción A — ventajas / desventajas.
2. Opción B — ventajas / desventajas.

## Decisión
Qué se eligió y por qué.

## Consecuencias
Qué se gana, qué se pierde, qué hay que vigilar y cuándo revisar la decisión.
```
