# ADR-0022 — Repaso del mes: una historia con palabras dominadas

- Estado: Aceptado (diseño de PRD-02a; se implementa en PRD-02b–e)
- Fecha: 2026-11-20
- Relacionado: [ADR-0006](ADR-0006-repeticion-espaciada.md) (escalera `ladder-v1`), [ADR-0009](ADR-0009-modo-demo-y-respaldo.md) (demo y respaldo), [ADR-0008](ADR-0008-modelo-termino-significado.md) (definición de la palabra, PRD-03), [sprints PRD-02](../../development/sprints.md#prd-02--repaso-del-mes-historia-con-palabras-dominadas)

## Contexto

Una palabra dominada (`mastered`, último escalón) solo vuelve a la práctica a los 180 días. En ese tiempo se usa poco,
y los ejercicios de una sola palabra ya no exigen. Se quiere un repaso que **una varias palabras dominadas en un
párrafo con sentido**, una vez por mes, cuatro veces.

Decisiones del dueño del producto (2026-11-20): escribir cada palabra (D1 b); fallar es un lapso (D2 b); lo que no se
hace queda pendiente (D3 a); las palabras ya dominadas entran también (D4 a).

## Decisión

### 1. Quién entra y cuándo

- **Elegibles:** palabras con `review_states.status = 'mastered'`, no archivadas ni suspendidas.
- **Calendario propio**, en `review_states`, lo calcula **NestJS** (AGENTS.md: la repetición espaciada vive ahí):
  - `consolidation_count` (`smallint`, 0–4) cuenta los repasos del mes hechos;
  - `next_consolidation_at` (`timestamptz`, nulo) es cuándo toca el próximo; nulo significa que está fuera del circuito.
- **Al dominarse** (el planificador lleva la palabra a `mastered`): `consolidation_count = 0` y
  `next_consolidation_at = dominada + 30 días`.
- **Cada repaso del mes acertado:** `consolidation_count + 1`. Si llega a 4, `next_consolidation_at = NULL` (terminó el
  circuito). Si no, el próximo queda a **+30 días desde que se respondió**.
- **Al desplegar (D4 a):** las palabras que ya están dominadas entran con `consolidation_count = 0` y su primer repaso
  **escalonado en los próximos 30 días** de forma determinista (un número derivado del id de la palabra), para no
  juntar todo el primer día.

### 2. Relación con la escalera (D2 b)

El repaso del mes **no reemplaza** a la escalera: la palabra sigue con su `next_review_at` de 180 días.

| Resultado del hueco | Calificación | Escalera | Circuito mensual |
|---------------------|--------------|----------|------------------|
| Correcto (forma aceptada) | `good` | sin cambios | +1 repaso; el siguiente a +30 días |
| Correcto con un error de tipeo | `hard` | sin cambios | +1 repaso; el siguiente a +30 días |
| Correcto después de «Ver en español» | `hard` | sin cambios | +1 repaso; el siguiente a +30 días |
| Incorrecto o vacío | `again` | **lapso** con `ladder-v1`: baja dos escalones (vuelve a "Repasando"), `lapse_count + 1` | sale: `next_consolidation_at = NULL`, `consolidation_count = 0` |

Si después vuelve a dominarse, empieza otra vez con 4 repasos del mes.

### 3. Armar un repaso

- **Cuándo hay uno:** palabras del mismo par de idiomas con `next_consolidation_at <= ahora`. **Lo pendiente se
  acumula** (D3 a): no se pierde ni cuenta como hecho.
- **De 2 a 6 palabras por historia.** Primero las más atrasadas. Si son más de 6, se reparten en partes parejas
  (7 → 4 + 3, nunca 6 + 1); la persona hace una historia por vez.
- **Una sola palabra pendiente:** se suma la del par que toque antes, dentro de los próximos 7 días. Si no hay ninguna,
  no hay repaso todavía y la palabra espera.
- **Largo del párrafo** (aproximado, ±30 %):

  | Palabras | 2 | 3 | 4 | 5 | 6 |
  |----------|---|---|---|---|---|
  | Palabras del texto | 30 | 50 | 70 | 90 | 100 |

### 4. El ejercicio (D1 b)

- Un párrafo en el idioma que se aprende, con **huecos numerados** `____1 … ____N`, uno por palabra, en cualquier
  orden.
- La persona **escribe** cada palabra; no hay banco de palabras.
- **Pista por hueco:** la definición en el idioma que se aprende si la palabra la tiene (PRD-03); si no, su
  significado. Con definición, el botón **«Ver en español»** muestra la traducción y, si esa palabra se acierta,
  cuenta como `hard` (misma regla que en los huecos de un solo término).
- **Evaluación por hueco**, igual que `cloze`: formas aceptadas (1–5 por hueco, que devuelve el servicio) más un error
  de tipeo, sin distinguir mayúsculas.
- Se responde **la historia completa de una vez**: un envío con todos los huecos, idempotente. Genera **un intento por
  palabra** en `review_attempts` (tipo nuevo `story_cloze`) dentro de una transacción.

### 5. Generación: servicio Python

AGENTS.md: el backend nunca habla con proveedores de IA, así que pasa por el servicio lingüístico, que es quien llama a
Groq.

- Endpoint interno nuevo **`POST /internal/v1/stories`**, prompt versionado `stories/v1` y contrato con JSON Schema y
  fixtures.
- **Petición:** idiomas, nivel, palabras (`ref`, `term`, `meaning`, `definition`) y largo objetivo.
- **Respuesta:** `text` con los huecos, la traducción del párrafo (para el resultado) y, por hueco, `ref`, número y
  formas aceptadas.
- **Reglas de calidad:**
  - cada palabra aparece exactamente una vez y como hueco;
  - ninguna palabra del repaso aparece fuera de su hueco;
  - el largo cae en la tabla;
  - el texto es apto para todas las edades.

  Si no cumple, se regenera una vez.
- **Demo** (identificado): el párrafo se arma uniendo ejemplos revisados del diccionario demo, uno por palabra.
- **Respaldo sin IA** (`origin = 'fallback'`, etiquetado): el mismo armado con los ejemplos guardados de cada palabra.
  Las palabras sin un ejemplo que contenga el término quedan para otro mes. Si no quedan al menos dos palabras, se
  dice "No pudimos armar el repaso ahora" y no se finge un texto.
- **Costo:** una llamada por historia y como mucho 4 por palabra en toda su vida. Se mide con IA-03.

### 6. Datos

Todo en PostgreSQL, con una migración aditiva:

- **`review_states`:** `consolidation_count` y `next_consolidation_at`, más un índice parcial por usuario donde
  `next_consolidation_at` no es nulo.
- **Tabla nueva `story_exercises`:** usuario, par de idiomas, `text`, traducción, versión de esquema y de prompt,
  origen, proveedor, modelo y fechas.
- **Tabla nueva `story_exercise_words`:** historia, palabra, número de hueco y formas aceptadas.
- **`practice_sessions.kind`:** enum `daily | monthly`, `daily` por defecto. Un repaso del mes es una sesión `monthly`
  con un ítem por palabra que apunta a la historia y a su hueco.
- **`exercise_type`:** se agrega el valor `story_cloze`. Agregar un valor a un enum es una migración segura.

### 7. Privacidad

Se manda al proveedor lo mismo que hoy para los ejercicios (término, significado y definición), sin datos de la
persona. La historia es **de esa persona** (no se comparte entre usuarios, a diferencia de IA-02) y se borra con su
cuenta. Las palabras agregadas a mano también participan, porque ya se usan hoy para generar ejercicios.

### 8. Interfaz y textos

Boceto en celular (maqueta con la paleta y las tipografías de TIPI; los textos y las pistas son de ejemplo):

| Practicar | Ejercicio | Resultado |
|-----------|-----------|-----------|
| ![Tarjeta Repaso del mes en Practicar](img/ADR-0022-tarjeta.png) | ![Historia con huecos numerados y un campo por hueco](img/ADR-0022-ejercicio.png) | ![Resultado por palabra](img/ADR-0022-resultado.png) |

- **Practicar:** cuando hay un repaso disponible aparece una tarjeta **⭐ Repaso del mes** arriba de "Empezar". No suma
  al contador de pendientes de la pestaña, para no mezclar los repasos diarios con este.
- **Pantalla del ejercicio** (celular primero, ver el boceto): el párrafo con los huecos como **fichas numeradas** y,
  debajo, **un campo por hueco**, con su número y su pista. Así el texto no se rompe en pantallas chicas y el lector
  de pantalla lee cada campo con su etiqueta ("Hueco 2: a short sleep during the day").
- **Resultado:** el párrafo completo con cada palabra en verde (acertada) o en naranja (con la respuesta esperada), y
  por palabra "Repaso 2 de 4 ✓" o "Vuelve a Repasando". Sonido de festejo si acertó todas.
- **Textos:**
  - Tarjeta: «⭐ Repaso del mes» · «Una historia con N palabras que ya dominás» · botón «Empezar el repaso».
  - Encabezado: «Repaso del mes» · «Completá la historia con las palabras que faltan».
  - Campo: «Hueco N» con la pista debajo; botón «Ver en español».
  - Enviar: «Revisar». Resultado: «¡Historia completa!» o «Casi: repasá las marcadas».
  - Sin repaso todavía: no se muestra nada; no hay botones que no hacen nada.
  - Respaldo sin IA: insignia «Historia simple», como «Ejercicio simple».
  - No se pudo armar: «No pudimos armar el repaso ahora. Probá más tarde.»

## Alternativas consideradas

- **Banco de palabras para elegir (D1 a):** más fácil y mejor en celular, pero es reconocimiento, no recuperación.
  Descartada por decisión del producto.
- **Repaso extra que no toca la escalera (D2 a):** más simple, pero un fallo en una palabra "dominada" no tendría
  consecuencia. Descartada.
- **Campos dentro del texto:** se lee más natural, pero en un celular de 360 px los campos rompen las líneas y la
  navegación con teclado salta entre renglones. Se eligieron fichas en el texto y campos debajo.
- **Una tabla de calendario aparte:** innecesaria, porque la relación es 1:1 con `review_states`.

## Consecuencias

- Las palabras dominadas siguen activas entre el mes 1 y el 4, con un ejercicio que exige escribir en contexto.
- Un fallo tiene costo real: la palabra vuelve a "Repasando". Conviene que la pista ayude (definición, con «Ver en
  español» como red).
- Hay un tipo de sesión nuevo (`monthly`): el progreso y la exportación lo tienen que contemplar.
- Se depende de la calidad del prompt `stories/v1` para textos naturales con 5–6 palabras. PRD-02e lo evalúa con Groq
  real antes de darlo por bueno.
