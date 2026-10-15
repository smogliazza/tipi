# Glosario

Términos que aparecen en el código, la base de datos y la documentación. Pensado para personas técnicas y no técnicas.

| Término | En el código | Significado |
|---------|--------------|-------------|
| Idioma nativo | `nativeLanguage` / `native_language_code` | Idioma en el que la persona entiende las explicaciones. |
| Idioma que aprende | `learningLanguage` / `learning_language_code` | Idioma del vocabulario que se quiere recordar. |
| Término | `term` | La palabra o expresión en el idioma que se aprende (por ejemplo, `bark`). |
| Significado | `meaning` | Traducción principal del término al idioma nativo (por ejemplo, "ladrar"). |
| Sentido | `sense` | Cada uno de los significados posibles de un término (*bank*: banco / orilla). |
| Elemento de vocabulario | `VocabularyItem` | Una palabra guardada por un usuario, con su significado, sentidos, ejemplos y notas. |
| Ejemplo | `VocabularyExample` | Frase natural en el idioma que se aprende que usa el término, con su traducción. |
| Escenario | `Scenario` | Situación comunicativa breve (una compra, una entrevista…) generada para practicar el término en contexto. |
| Ejercicio | `Exercise` | Pregunta estructurada con respuesta esperada y explicación. |
| Estado de repaso | `ReviewState` | Dónde está una palabra en el planificador: escalón, próxima revisión, contadores. |
| Escalón | `step` | Posición en la escalera de intervalos (0 = 5 minutos … 6 = 6 meses). |
| Calificación | `grade` | Resultado de un repaso: `again` (incorrecta), `hard` (me costó), `good` (bien), `easy` (fácil). |
| Intento | `ReviewAttempt` | Registro de una respuesta a un ejercicio, con su evaluación y el efecto en la programación. |
| Sesión de práctica | `PracticeSession` | Grupo de 5–10 ejercicios que la persona hace de una vez. |
| Práctica extra | `affectsSchedule = false` | Ejercicios fuera de lo vencido; se registran pero no adelantan la programación. |
| Vencida / pendiente | `due` | Palabra cuya `next_review_at` ya pasó. |
| Lapso | `lapse` | Una respuesta incorrecta en una palabra que ya estaba en repaso. |
| Proveedor de traducción | `TranslationProvider` | Adaptador que resuelve equivalencias (por ejemplo, un LLM o un servicio de traducción dedicado). |
| Proveedor de contenido lingüístico | `LanguageContentProvider` | Adaptador que genera ejemplos, escenarios y ejercicios con un LLM. |
| Modo demo | `mode: "demo"` | Funcionamiento sin credenciales externas, con datos de ejemplo identificados. Nunca simula una llamada real. |
| Ejercicio de respaldo | `origin: "fallback"` | Ejercicio construido de forma determinista por NestJS, sin IA, cuando el servicio lingüístico no está disponible. |
| Servicio lingüístico | `language-ai` | Servicio interno Python/FastAPI que genera y evalúa contenido. No tiene base de datos. |
| Clave de idempotencia | `idempotencyKey` | Identificador que manda el cliente para que reintentar una petición no la duplique. |
| ADR | `docs/architecture/decisions` | *Architecture Decision Record*: registro breve de una decisión técnica, sus alternativas y consecuencias. |
| Seeder | `prisma/seed.ts` | Script que carga datos de referencia y de demostración; se puede repetir sin duplicar. |
| Migración | `prisma/migrations` | Cambio versionado del esquema de la base de datos. |
