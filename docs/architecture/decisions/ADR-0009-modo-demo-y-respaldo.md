# ADR-0009 — Modo demo honesto y ejercicios de respaldo sin IA

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

El sistema debe poder probarse sin claves de proveedores externos, pero sin fingir que se consultó a un proveedor real. Además, el servicio lingüístico o el proveedor pueden caerse; la práctica no debería quedar bloqueada por eso.

## Decisión

### Modo demo de proveedores (`TRANSLATION_PROVIDER=demo`, `CONTENT_PROVIDER=demo`)

- El servicio lingüístico responde desde un **diccionario demo versionado** (`services/language-ai/app/providers/demo_data/`) con un conjunto acotado de palabras en es ↔ en.
- Toda respuesta lleva `"mode": "demo"` y `provider: "demo"`; NestJS la propaga y el frontend muestra la etiqueta **Modo demo**.
- Para palabras fuera del diccionario devuelve el error tipado `demo_term_not_available` con sugerencias. **Nunca** inventa una traducción.
- Es el valor por defecto cuando no hay credenciales configuradas, y el servicio lo informa en `/health`.

### Cuenta demo (`DEMO_MODE=true`)

- Crea cuentas demo **efímeras** (24 h) por visitante con vocabulario de ejemplo. Una tarea programada las borra al vencer.
- Deshabilitada por defecto en producción (ver ADR-0005).

### Ejercicios de respaldo (`origin = 'fallback'`)

- Si el servicio lingüístico no responde o su salida no valida, NestJS arma ejercicios **deterministas** a partir de los datos del propio usuario: opción múltiple con distractores tomados de su vocabulario del mismo par, y completar la palabra en un ejemplo ya guardado.
- Se marcan como respaldo en la base y en la interfaz ("Ejercicio simple"). No usan IA ni lo aparentan.
- Si no hay datos suficientes para un ejercicio de respaldo (por ejemplo, menos de 4 palabras para opción múltiple), se usa el tipo "recordar el significado" con autoevaluación, también determinista.

## Consecuencias

- La aplicación completa es demostrable y testeable sin coste de IA.
- Los tests de contrato usan los mismos datos demo y fixtures.
- Hay que mantener el diccionario demo pequeño y revisado a mano: es contenido visible para usuarios.
