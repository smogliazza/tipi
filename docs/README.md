# Documentación de TIPI

Índice de toda la documentación. Escrita para personas técnicas y no técnicas, y para agentes de IA que necesiten contexto sin depender de conversaciones previas.

> **Regla:** si un cambio modifica comportamiento, contratos o el modelo de datos, la documentación se actualiza **en el mismo PR**.

## Empezar acá

1. [Visión del producto](product/vision.md) — qué es TIPI y qué no.
2. [Arquitectura general](architecture/overview.md) — componentes, límites y flujos.
3. [Plan de implementación](development/implementation-plan.md) — fases y estado actual.
4. [Glosario](glossary.md) — términos del dominio.

## Producto

| Documento | Contenido |
|-----------|-----------|
| [vision.md](product/vision.md) | Propósito, principios, público, métricas |
| [requirements.md](product/requirements.md) | Requisitos P0/P1/fuera de alcance, no funcionales, decisiones abiertas |
| [user-flows.md](product/user-flows.md) | Flujos A–G: primera visita, traducir, practicar, biblioteca, progreso, configuración, demo |

## Dominio

| Documento | Contenido |
|-----------|-----------|
| [spaced-repetition.md](domain/spaced-repetition.md) | Estrategia `ladder-v1`: escalera, calificaciones, ejemplos, contrato de la función |
| [notifications.md](domain/notifications.md) | Resumen diario por Web Push: cuándo se envía, consentimiento y fallas |
| [practice-and-exercises.md](domain/practice-and-exercises.md) | Armado de sesiones, tipos de ejercicio, evaluación, respaldo sin IA |

## Arquitectura

| Documento | Contenido |
|-----------|-----------|
| [overview.md](architecture/overview.md) | Componentes, límites, diagramas de secuencia, despliegue |
| [api-contracts.md](architecture/api-contracts.md) | API pública `/api/v1`: convenciones, errores, endpoints, límites |
| [language-service-contract.md](architecture/language-service-contract.md) | Contrato interno NestJS ↔ Python |
| [ai-providers.md](architecture/ai-providers.md) | Adaptadores de proveedores y criterios de evaluación (preliminar) |
| [decisions/](architecture/decisions/README.md) | ADRs 0001–0013 |

## Base de datos

| Documento | Contenido |
|-----------|-----------|
| [README.md](database/README.md) | Índice y guía de lectura |
| [schema.md](database/schema.md) | Entidades, relaciones, borrado, propiedad, JSONB, enums |
| [entity-relationship.md](database/entity-relationship.md) | Diagrama Mermaid y cardinalidades |
| [data-dictionary.md](database/data-dictionary.md) | Todas las columnas |
| [indexes-and-constraints.md](database/indexes-and-constraints.md) | Claves, únicas, CHECK, índices, concurrencia |
| [migrations.md](database/migrations.md) | Crear, aplicar, revertir; cambios seguros |
| [seed-data.md](database/seed-data.md) | Referencia, demo, idempotencia, reinicio |

## Desarrollo

| Documento | Contenido |
|-----------|-----------|
| [implementation-plan.md](development/implementation-plan.md) | Fases 0–7 con criterios de aceptación |
| [sprints.md](development/sprints.md) | Sprints pendientes por categoría y prioridad (OPS, LAN, IA, PRD, DOC, TEC) |
| [phase-reports.md](development/phase-reports.md) | Informe de cierre de cada fase |
| [local-setup.md](development/local-setup.md) | Levantar el entorno (con y sin Docker) |
| [testing.md](development/testing.md) | Estrategia y comandos de prueba |
| [troubleshooting.md](development/troubleshooting.md) | Problemas reales encontrados y cómo resolverlos |

## Seguridad y operación

| Documento | Contenido |
|-----------|-----------|
| [privacy-and-threat-model.md](security/privacy-and-threat-model.md) | Datos personales, terceros, menores, amenazas y mitigaciones |
| [environment-variables.md](operations/environment-variables.md) | Todas las variables de entorno |
| [deployment.md](operations/deployment.md) | Despliegue en producción, actualización, verificación y operación |
| [backup-restore.md](operations/backup-restore.md) | Backups, prueba de restauración y restauración |
| [costs-and-dependencies.md](operations/costs-and-dependencies.md) | Costes estimados, licencias y mantenimiento de dependencias |
