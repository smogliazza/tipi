# Flujos de usuario

> Estado: aprobado (Fase 0). Describe qué hace la persona y qué responde el sistema. Los endpoints mencionados están detallados en [api-contracts.md](../architecture/api-contracts.md).

## Navegación (ADR-0019)

La app tiene tres destinos, siempre visibles (barra inferior en el teléfono, columna lateral en pantallas anchas):

| Destino | Ruta | Qué hay |
|---------|------|---------|
| **Traducir** (inicio) | `/app` | Solo el traductor: idiomas con botón de intercambio, texto, resultado y **Guardar para practicar**. |
| **Practicar** | `/app/practica` | Empezar una sesión con las palabras que tocan. La pestaña muestra cuántas hay. |
| **Más** | `/app/mas` | Agregar una palabra a mano, Guardadas recientemente (mis palabras), Progreso, Configuración y Cerrar sesión. |

La cabecera muestra la racha solo si es mayor que cero (sin culpas por cortarla).

**Sonidos.** Guardar, empezar a practicar, acertar, errar y terminar una sesión tienen un sonido corto. Se apagan en Configuración → Sonidos o con el parlante de la práctica; la preferencia es de cada dispositivo.

**Idioma activo (ADR-0020).** En Traducir, el idioma que se aprende es un botón: al tocarlo se elige otro entre los disponibles (cada uno muestra cuántas palabras tenés). Cambiarlo no borra nada: cada idioma conserva sus palabras y su calendario. En Practicar y Progreso, si hay palabras en más de un idioma, unos chips permiten elegir uno o "Todos". El idioma nativo se cambia en Configuración.

## Conceptos previos

- **Idioma nativo**: el idioma en el que la persona entiende las explicaciones (por defecto, español).
- **Idioma que aprende**: el idioma del vocabulario que quiere recordar (por defecto, inglés).
- El traductor funciona **en ambas direcciones** entre esos dos idiomas. Al guardar, TIPI siempre guarda el **término** en el idioma que se aprende y su **significado** en el idioma nativo. Así los ejercicios practican siempre el idioma correcto, sin importar hacia qué lado se tradujo.

> Ejemplo: con nativo = español y aprende = inglés, si la persona escribe "ladrar" (es → en) o "bark" (en → es), en ambos casos se guarda el término `bark` con el significado `ladrar`.

## Flujo A — Primera visita

1. La persona entra a la **landing**: una explicación breve ("Traducí algo hoy y practicalo para recordarlo") y un ejemplo visual del recorrido traducir → practicar.
2. Puede **probar el modo demo** sin cuenta, si el servidor tiene `DEMO_MODE=true`. El modo demo usa una cuenta de demostración identificada y datos de ejemplo; todo está marcado con la etiqueta "Modo demo".
3. Para guardar vocabulario propio y sincronizar progreso, elige **Continuar con Google**.
4. Al volver del login por primera vez, ve un **onboarding de dos o tres pasos**:
   1. Idioma nativo e idioma que aprende (preseleccionados: español → inglés; cambiables).
   2. Cómo funciona el repaso: "Vas a ver cada palabra de nuevo justo antes de que se te olvide; podés practicar cuando quieras". Se confirma la zona horaria detectada por el navegador.
   3. **Recordatorios** (solo si el servidor tiene Web Push y este dispositivo puede recibirlos): "¿Te avisamos cuando tengas palabras para repasar?", con la hora editable (19:00 por defecto). **Sí, avisame** pide el permiso en ese toque, suscribe el navegador y guarda la hora; **Ahora no** sigue sin preguntar nada. En iPhone sin la app instalada explica cómo instalarla en lugar de mostrar el botón.
5. Llega al **inicio** (Traducir) con el traductor enfocado.

Errores contemplados: la persona cancela en Google → vuelve a la landing con el aviso "Cancelaste el inicio de sesión"; el `state` OAuth no coincide o expiró → "No pudimos verificar el inicio de sesión, probá de nuevo"; Google no está configurado → el botón se reemplaza por un aviso explícito (no hay botón falso).

## Flujo B — Traducir y guardar

1. En el inicio, la persona escribe una palabra o frase corta (máximo 200 caracteres). La dirección (es → en / en → es) se elige con un botón de intercambio.
2. El sistema muestra:
   - traducción principal;
   - sentidos alternativos relevantes (por ejemplo, *bank* → "banco (entidad)", "orilla (de un río)");
   - categoría gramatical y registro (formal, informal, coloquial) cuando existan;
   - entre 1 y 3 ejemplos naturales con su traducción.
3. Si el navegador soporta síntesis de voz para el idioma, aparece el botón **Escuchar**. Si no, el botón no se muestra.
4. Acción principal: **Guardar para practicar**. Acción secundaria: descartar (simplemente se limpia el resultado).
   - Buscando desde el idioma que se aprende, si hay otros sentidos se elige **con qué significado practicarla** (la más común viene marcada). Con otro sentido, el botón dice **Guardar como «corteza (de un árbol)»**, los ejemplos de la traducción no se guardan y los ejercicios se arman para ese sentido.
   - Si ya estaba guardada, se ve con qué significado se practica y, al elegir otro, **Cambiar a «…»** (conserva el calendario y renueva los ejercicios).
5. Al guardar:
   - se crea el elemento de vocabulario con sus sentidos y ejemplos;
   - se crea su estado de repaso con la **primera práctica en 5 minutos**;
   - si ya existía la misma palabra para ese par de idiomas, se avisa "Ya la tenés guardada" con un enlace al detalle (no se duplica).
6. Confirmación breve ("¡Guardada!") con dos atajos: ver la palabra o **Ir a practicar**.
7. Agregar una palabra a mano (sin traducir) vive en **Más → Agregar una palabra**.

Errores contemplados: proveedor caído o timeout → "No pudimos traducir ahora. Probá en unos segundos" con botón de reintento; límite de uso alcanzado → mensaje con el tiempo de espera; texto vacío o demasiado largo → validación en el formulario y en el servidor; modo demo con una palabra fuera del diccionario demo → "En modo demo solo hay un conjunto limitado de palabras" con la lista sugerida.

## Flujo C — Practicar

1. La pestaña **Practicar** muestra cuántas palabras están **pendientes**, y su pantalla lo dice en grande ("Tenés 7 palabras para practicar").
2. **Practicar** crea una sesión con hasta N ejercicios (N = preferencia del usuario, 10 por defecto, entre 3 y 20), con las palabras del idioma elegido (por defecto, el que se aprende; o todos):
   - primero las palabras vencidas, de la más atrasada a la menos;
   - si hay menos de 5 vencidas, se ofrece completar con **práctica extra** (las próximas a vencer). La práctica extra queda registrada pero **no adelanta** la programación.
3. Se presenta **una pregunta a la vez**. Tipos de ejercicio del MVP:
   - **Opción múltiple**: elegir el significado correcto de la palabra en una frase.
   - **Completar en contexto** (recuperación activa): escribir la palabra que falta en una frase.
   - **Significado en contexto**: elegir qué sentido tiene la palabra en un escenario breve.
4. Al responder, el servidor evalúa y devuelve si fue correcta, la respuesta esperada y una explicación breve. Si fue incorrecta, la corrección es amable ("Casi: era *bark*. En esta frase significa ladrar").
5. Si fue correcta, la persona puede indicar opcionalmente cómo le resultó: **Me costó** / **Bien** (predeterminado) / **Fácil**. Si no elige nada, se toma "Bien".
6. Al terminar se muestra el **resumen**: de una a tres estrellas según la proporción de aciertos, palabras practicadas y cuándo es la próxima revisión de cada una (en la zona horaria del usuario). No hay puntos inventados ni rankings. Si este dispositivo puede recibir notificaciones y todavía no se le ofrecieron, debajo aparece **una sola vez** "¿Te recordamos cuándo repasar?" (Sí, avisame / Ahora no). La respuesta se recuerda en el dispositivo (`localStorage`, clave `tipi.notify-asked`).
7. Si la persona abandona la sesión a la mitad, lo respondido queda guardado y la sesión se marca como abandonada; nada se pierde.

Errores contemplados: no hay palabras guardadas → estado vacío con invitación a traducir; el servicio lingüístico no está disponible → se usan ejercicios de respaldo generados de forma determinista a partir del propio vocabulario (sin IA, identificados como tales); conexión perdida a mitad de respuesta → reintento seguro gracias a la clave de idempotencia.

## Flujo D — Biblioteca y detalle

1. **Biblioteca**: lista paginada del vocabulario con búsqueda por texto y filtros por par de idiomas, estado (nueva, aprendiendo, repasando, dominada, archivada) y próxima práctica (vencidas, hoy, esta semana).
2. **Detalle de palabra**: término, significado, sentidos, ejemplos, notas personales, estado del repaso, próxima revisión e historial de intentos.
3. Acciones: editar significado/notas, **archivar** (pausa los repasos sin borrar), **eliminar** (borrado definitivo con confirmación).

## Flujo E — Progreso

Panel sencillo y motivador:

- repasos pendientes hoy;
- palabras por estado (nuevas, aprendiendo, repasando, dominadas);
- días activos en las últimas semanas y racha (desactivable desde configuración);
- hitos personales ("¡Tus primeras 10 palabras dominadas!").

Nunca se muestran mensajes de culpa por días sin practicar.

## Flujo F — Configuración

- Idioma nativo, idioma que aprende y zona horaria.
- Tamaño de sesión (3–20, 10 por defecto).
- Rachas activadas/desactivadas.
- Notificaciones (Fase 7): explicación antes de pedir permiso, hora del aviso, horario silencioso, notificación de prueba y desactivar. Si el servidor no tiene Web Push o el navegador no lo admite, la sección lo explica sin mostrar controles ([notifications.md](../domain/notifications.md)).
- Descargar tus datos (Fase 6): JSON completo o CSV del vocabulario.
- Cuenta: cerrar sesión, cerrar sesión en todos los dispositivos, eliminar cuenta (con confirmación escrita).
- Privacidad: explicación breve de qué datos se guardan.

## Flujo G — Demo sin cuenta

Disponible solo con `DEMO_MODE=true` y nunca en producción salvo decisión explícita documentada.

1. "Probar la demo" crea una **cuenta demo efímera** para ese visitante (`is_demo = true`, sin cuenta de Google ni contraseña, con vencimiento a las 24 h). Así dos visitantes nunca comparten ni pisan datos.
2. La cuenta efímera se llena con el vocabulario de ejemplo definido en el seeder (palabras demo) y no pasa por el onboarding: ya trae idiomas (español → inglés) y toma la zona horaria del navegador.
3. Toda la interfaz muestra la etiqueta "Modo demo". La traducción usa el diccionario demo y lo dice.
4. Una tarea programada del backend borra las cuentas demo vencidas (y todo lo asociado, por cascada).
5. Si la persona decide crear su cuenta real, inicia sesión con Google; los datos demo **no** se migran (se explica en pantalla).
