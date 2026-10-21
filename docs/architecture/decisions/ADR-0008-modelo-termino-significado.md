# ADR-0008 — Vocabulario como término + significado

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

El traductor funciona en las dos direcciones (es → en y en → es). Si se guardara "texto original" y "traducción" tal como se tradujeron, la mitad del vocabulario quedaría al revés para practicar: a veces la palabra a recordar estaría en el texto original y otras en la traducción. Los ejercicios necesitan saber siempre cuál es la palabra en el idioma que se aprende.

## Opciones consideradas

1. **Guardar `source_text` / `translated_text` + dirección** — fiel a la búsqueda, pero cada consulta y ejercicio debe resolver la dirección.
2. **Guardar `term` (idioma que se aprende) + `meaning` (idioma nativo)** — normalizado para el aprendizaje; la dirección de la búsqueda original se guarda solo como dato informativo.

## Decisión

Opción 2. Cada elemento de vocabulario tiene:

- `learning_language_code` y `native_language_code` (pares distintos entre sí);
- `term`: palabra o expresión en el idioma que se aprende;
- `meaning`: el significado que se practica. Por defecto, la traducción principal; buscando hacia el idioma nativo, la persona puede elegir otro de los sentidos (agregado 2026-10-21);
- `senses`: lista JSONB validada de sentidos alternativos;
- `lookup_direction`: `to_native` o `to_learning` (cómo la buscó la persona).

Al guardar desde una traducción, el backend mapea el resultado: si la persona tradujo hacia el idioma que aprende, `term` es la traducción principal y `meaning` es lo que escribió; si tradujo hacia su idioma nativo, al revés.

**Elegir el significado (agregado 2026-10-21).** Buscando hacia el idioma nativo, los sentidos están en el idioma de la persona y son significados posibles: puede elegir con cuál guardar la palabra. Los demás quedan en `senses` (sirven de distractores). El backend reconoce el origen de la traducción también para un sentido no principal, pero los ejemplos de la traducción (que ilustran la principal) no heredan ese origen y el cliente no los envía. Cambiar `meaning` de una palabra guardada conserva su calendario y retira los ejercicios guardados (practicaban el significado anterior). Una palabra sigue teniendo un solo significado; varios por palabra queda en el backlog (implementation-plan, punto 3).

## Consecuencias

- Los ejercicios y la unicidad (`user_id, learning_language_code, native_language_code, term_normalized`) son simples.
- Cambiar el idioma que se aprende en preferencias no rompe nada: cada elemento conserva su propio par.
- La caché de traducciones sigue guardando la consulta tal cual (origen → destino), porque es independiente del aprendizaje.
