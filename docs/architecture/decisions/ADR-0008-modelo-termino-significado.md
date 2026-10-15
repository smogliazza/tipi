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
- `meaning`: traducción principal al idioma nativo;
- `senses`: lista JSONB validada de sentidos alternativos;
- `lookup_direction`: `to_native` o `to_learning` (cómo la buscó la persona).

Al guardar desde una traducción, el backend mapea el resultado: si la persona tradujo hacia el idioma que aprende, `term` es la traducción principal y `meaning` es lo que escribió; si tradujo hacia su idioma nativo, al revés.

## Consecuencias

- Los ejercicios y la unicidad (`user_id, learning_language_code, native_language_code, term_normalized`) son simples.
- Cambiar el idioma que se aprende en preferencias no rompe nada: cada elemento conserva su propio par.
- La caché de traducciones sigue guardando la consulta tal cual (origen → destino), porque es independiente del aprendizaje.
