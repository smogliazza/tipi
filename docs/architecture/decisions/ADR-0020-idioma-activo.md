# ADR-0020 — Idioma activo: cambiarlo desde el inicio y practicar por idioma

- Estado: Aceptado
- Fecha: 2026-10-20
- Relacionado: [ADR-0019](ADR-0019-rediseno-app-de-juego.md) (navegación), [ADR-0008](ADR-0008-modelo-termino-significado.md) (qué se guarda al traducir)

## Contexto

Cambiar el idioma que se aprende exigía ir a Configuración. Además, la práctica, los pendientes y el progreso
mezclaban las palabras de todos los idiomas: con un solo idioma no se notaba, con varios sí.

El modelo de datos ya lo permitía sin cambios: cada palabra guarda su par (`vocabulary_items.learning_language_code`
y `native_language_code`), su calendario (`review_states`) es por palabra, y el idioma que se aprende es solo una
preferencia (`user_preferences.learning_language_code`).

## Decisión

1. **Idioma activo = preferencia.** El inicio muestra el idioma que se aprende como botón; al tocarlo se elige otro
   entre los habilitados (salvo el nativo) y se guarda con `PUT /preferences`. Cambiarlo **no toca** palabras ni
   calendarios. El idioma nativo se sigue cambiando en Configuración.
2. **Filtro opcional `learningLanguage`** en `POST /practice-sessions` (cuerpo) y en `GET /reviews/due`,
   `GET /reviews/summary` y `GET /progress` (consulta). Sin él, todo funciona como antes (todos los idiomas): los
   clientes existentes no cambian.
3. **`byLanguage`** en `GET /reviews/summary`: palabras y vencidas por idioma (siempre todos, aunque se filtre),
   para el selector y los chips.
4. **Racha e hitos son de la persona**, no del idioma: se calculan siempre con todo. Con filtro, `/progress` filtra
   palabras por estado y actividad.
5. **Practicar** arranca con el idioma activo; si hay palabras en más de un idioma aparecen chips
   (Todos · Inglés 7 · Francés 3). El contador de la navegación y el aviso diario siguen siendo del total.
6. **Demo identificada:** el diccionario demo es solo inglés → español. Con otro par, el traductor lo dice ("La demo
   solo traduce entre inglés y español") en vez de simular una traducción. Los ejercicios de otros idiomas usan el
   respaldo sin IA, ya identificado.

Sin migraciones: los índices existentes (`vocabulary_items_user_pair_idx`, `review_states_user_status_idx`) cubren
los filtros a esta escala.

## Criterios de aceptación

1. Desde `/app` se cambia el idioma que se aprende en dos toques, sin pasar por Configuración.
2. Volver a un idioma muestra sus palabras y su calendario intactos.
3. Practicar permite elegir idioma (o todos) cuando hay más de uno.
4. Sin `learningLanguage`, las respuestas son las mismas que antes (más `byLanguage`).

## Consecuencias

- Cada idioma es un "mazo" separado sin duplicar datos. Una palabra se guarda en el idioma activo al momento de
  traducir.
- Si algún día se quiere una racha por idioma, se deriva de `review_attempts` unido a `vocabulary_items`; hoy no se
  muestra para no sumar presión.
