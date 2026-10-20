# Requisitos funcionales y no funcionales

> Estado: aprobado (Fase 0). Cada requisito tiene un identificador para poder referenciarlo desde tests, PRs y ADRs.
> La columna **Fase** indica en qué fase del [plan de implementación](../development/implementation-plan.md) se construye.

## Prioridades

- **P0** — imprescindible para una versión usable.
- **P1** — se construye después de consolidar P0, si es viable.
- **Fuera del MVP** — explícitamente excluido por ahora.

## P0 — Imprescindibles

| ID | Requisito | Criterio de aceptación | Fase |
|----|-----------|------------------------|------|
| P0-01 | Landing clara y aplicación responsive | La landing explica traducir → practicar y lleva al login. Todas las pantallas funcionan desde 360 px de ancho hasta escritorio. | 3 |
| P0-02 | Inicio de sesión con Google y cierre de sesión | Con credenciales configuradas, el login completa el flujo OAuth y crea la sesión. Errores (cancelación, estado inválido, cuenta deshabilitada) se muestran con un mensaje útil. Cerrar sesión revoca la sesión en el servidor. | 2 |
| P0-03 | Gestión segura de sesión | Cookie `httpOnly`, `Secure` en producción, `SameSite=Lax`, protección CSRF en operaciones de escritura. Sesiones revocables desde la base de datos. | 2 |
| P0-04 | Preferencias de idiomas y zona horaria | El usuario elige idioma nativo, idioma que aprende y zona horaria; se persisten y se aplican al traductor y a los horarios mostrados. | 2–3 |
| P0-05 | Traducción mediante proveedor configurable | `POST /api/v1/translations` devuelve traducción principal, sentidos alternativos, categoría gramatical y registro cuando existan. El proveedor se cambia por configuración, sin tocar código de dominio. | 4 |
| P0-06 | Ejemplos contextualizados | Cada traducción muestra entre 1 y 3 ejemplos naturales cuando el proveedor puede generarlos. | 4 |
| P0-07 | Guardar y consultar vocabulario propio | Guardar crea un elemento de vocabulario con su contexto y agenda la primera práctica. Persiste al recargar. No se duplican palabras idénticas para el mismo par de idiomas. | 2–5 |
| P0-08 | Biblioteca: filtros, detalle, edición y eliminación | Búsqueda por texto; filtros por idioma, estado y próxima práctica; paginación. Detalle con ejemplos e historial. Editar notas/traducción y eliminar. | 3–5 |
| P0-09 | Ejercicios generados por el servicio lingüístico | El servicio Python genera ejercicios estructurados (opción múltiple y recuperación activa en contexto); NestJS los valida antes de guardarlos o mostrarlos. | 4 |
| P0-10 | Sesiones de práctica de 5–10 ejercicios | Una sesión nunca supera el límite configurado (10 por defecto). Al terminar se muestra un resumen: practicadas, aciertos, próxima revisión. | 5 |
| P0-11 | Planificador de repetición espaciada en NestJS | Calcula y persiste la próxima revisión según la [estrategia documentada](../domain/spaced-repetition.md). Tests cubren respuestas incorrectas, difíciles, correctas y fáciles. | 5 |
| P0-12 | Panel de pendientes y progreso básico | Dashboard con repasos pendientes, botón de practicar, palabras por estado y días activos. | 5 |
| P0-13 | Migraciones y seeders reproducibles | Se aplican desde una base vacía; los seeders se pueden repetir sin duplicar datos. | 1 |
| P0-14 | API documentada | OpenAPI generado por NestJS en `/api/docs` (solo fuera de producción) y exportado a `docs/architecture/openapi.json`. | 2 |
| P0-15 | Aislamiento de datos por usuario | Ningún usuario puede leer ni modificar recursos de otro. Tests de acceso cruzado en cada recurso privado. | 2–5 |
| P0-16 | Modo demo honesto | Sin credenciales externas, el sistema funciona con datos de demostración marcados visualmente como "Modo demo" y nunca simula una consulta real a un proveedor. | 1–4 |
| P0-17 | Manejo uniforme de errores | Todas las respuestas de error siguen el [formato común](../architecture/api-contracts.md#formato-de-errores). | 2 |
| P0-18 | Estados de interfaz completos | Cada pantalla contempla carga, vacío, error, éxito y falta de conexión. | 3 |
| P0-19 | Sin controles falsos | No hay botones decorativos que parezcan funcionar. Lo no implementado se oculta o se marca como "Próximamente". | 3–6 |

## P1 — Después de consolidar P0

| ID | Requisito | Notas | Fase |
|----|-----------|-------|------|
| P1-01 | PWA instalable y revisión offline limitada | Solo lectura de vocabulario ya sincronizado. **Hecho (Fase 7, ADR-0017).** | 7 |
| P1-02 | Web Push con consentimiento | Pedir permiso solo después de explicar el valor; horario silencioso; resumen diario agrupado; opción de desactivar. **Hecho (Fase 7, ADR-0017).** | 7 |
| P1-03 | Pronunciación de audio | Usar la Web Speech API del navegador si está disponible; si no, no mostrar el control. | 5–7 |
| P1-04 | Importación/exportación CSV | Exportación también cubre el derecho a portabilidad de datos. **Exportación hecha (Fase 6); importación pendiente.** | 6–7 |
| P1-05 | Tema claro/oscuro | Tokens de diseño preparados desde la Fase 3. | 3 |
| P1-06 | Estadísticas más completas | Evolución semanal, palabras recordadas tras demora. | 6+ |
| P1-07 | Exportar y eliminar cuenta | Eliminación de cuenta con borrado en cascada. Ver [privacidad](../security/privacy-and-threat-model.md). **Hecho.** | 2 (eliminar) / 6 (exportar) |

## Fuera del MVP

- Apps nativas Android/iOS (la API sí se diseña para reutilizarse).
- Integración institucional o con sistemas de Plan Ceibal; cuentas infantiles; paneles escolares; analítica educativa identificable.
- Chat abierto con IA, rankings públicos, red social, marketplace.
- Infraestructura serverless o microservicios adicionales sin necesidad demostrada. Colas de mensajes.
- Logo y mascota definitivos.
- Publicidad, analítica invasiva o monetización compleja.

## Requisitos no funcionales

| ID | Área | Requisito |
|----|------|-----------|
| NF-01 | Rendimiento | Traducción con caché: < 300 ms en el servidor. Sin caché: depende del proveedor; timeout duro de 15 s con mensaje claro. |
| NF-02 | Rendimiento | Listados de biblioteca y pendientes: < 200 ms con 5.000 palabras por usuario (índices documentados en [base de datos](../database/indexes-and-constraints.md)). |
| NF-03 | Seguridad | Rate limiting en login, traducción, generación y evaluación. Secretos solo en variables de entorno. |
| NF-04 | Privacidad | Logs sin textos completos de usuario ni datos personales innecesarios. Sin claves ni prompts completos en la base. |
| NF-05 | Accesibilidad | WCAG 2.2 nivel AA como objetivo: teclado, foco visible, contraste, etiquetas y anuncios para lectores de pantalla. Respeta `prefers-reduced-motion`. |
| NF-06 | Fechas | Todas las fechas se guardan en UTC (`timestamptz`) y se muestran en la zona horaria del usuario. |
| NF-07 | Mantenibilidad | Monolito modular en NestJS + un servicio lingüístico interno. Sin microservicios adicionales. |
| NF-08 | Portabilidad | API pública reutilizable por clientes móviles con tokens revocables, sin depender de cookies. |
| NF-09 | Reproducibilidad | El sistema se levanta desde una máquina limpia siguiendo solo el README y `docs/development/local-setup.md`. |
| NF-10 | Idioma | Interfaz en español rioplatense natural; código e identificadores en inglés. |

## Decisiones abiertas (deben seguir configurables)

- Proveedor de traducción y proveedor/modelo LLM → se evalúan en la Fase 4 ([proveedores de IA](../architecture/ai-providers.md)).
- Idiomas iniciales: **definidos para la primera etapa — español, inglés, portugués, francés e italiano** (alemán y otros, más adelante). Niveles pedagógicos: pendiente. Ambos se configuran en la tabla `languages` por seeder.
- Algoritmo e intervalos finales de repetición → configurables ([estrategia](../domain/spaced-repetition.md)).
- Política de notificaciones y Web Push → Fase 7.
- Alojamiento, despliegue y costes → Fase 7.
- Identidad visual, mascota y nombre definitivo.
- Evaluación pedagógica, privacidad y requisitos antes de un piloto con Plan Ceibal.
