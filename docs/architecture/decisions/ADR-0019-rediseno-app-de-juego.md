# ADR-0019 — Rediseño: una app con objetivo claro y aire de juego

- Estado: Aceptado
- Fecha: 2026-10-20
- Reemplaza en parte: [ADR-0013](ADR-0013-frontend-fase-3.md) (estructura de pantallas e identidad provisoria)

## Contexto

El fundador quiere presentar TIPI en Plan Ceibal. Pidió que se vea **más amigable y con más pinta de juego**, y que funcione **más como app que como página web**, con un objetivo muy claro:

1. **Lo principal es traducir y guardar**, con un selector de idioma a mano.
2. **El paso siguiente es practicar**, solo las palabras que tocan.
3. Todo lo demás va en un menú aparte ("Agregar una palabra a mano", "Guardadas recientemente", progreso, configuración), con textos cortos y al grano.

La identidad de la Fase 3 (verde petróleo sobre crema) era deliberadamente sobria y provisoria.

## Decisión

### Navegación

| Antes | Ahora |
|-------|-------|
| Encabezado con 5 enlaces y "Cerrar sesión"; el inicio apilaba pendientes, traductor, alta manual y recientes | **Tres destinos**: **Traducir** (inicio: solo el traductor), **Practicar** (con la cantidad pendiente) y **Más** (menú). Barra inferior en el celular y barra lateral en pantallas anchas |
| "Agregar a mano" y "Guardadas recientemente" en el inicio | En **Más**: "Agregar una palabra" (`/app/agregar`) y "Guardadas recientemente" (`/app/biblioteca`, las más nuevas primero) |
| "Cerrar sesión" siempre visible | En **Más** |

El encabezado queda mínimo: el logo, la racha (si están activadas) y "Modo demo" cuando corresponde.

### Paleta "Pasto y mandarina"

Blanco y verde césped, como pidió el fundador, pero corrida del verde lima amarillento de Duolingo hacia un verde pasto más profundo. Lleva un acento **mandarina** para los premios y la racha, y **sol** para las estrellas. Todos los pares de texto cumplen **WCAG AA (≥ 4,5:1)**, medidos al definirla. Los verdes vivos se usan solo como decoración.

| Token | Claro | Oscuro | Uso |
|-------|-------|--------|-----|
| Fondo / superficie | `#f6fbf7` / `#ffffff` | `#0f1a14` / `#16241c` | Pantalla y tarjetas |
| Texto / secundario | `#13261c` / `#4d5f55` | `#e8f3ec` / `#9fb3a7` | 15,9:1 y 6,8:1 |
| Pasto (acento) | `#14853f` (4,7:1 con blanco) | `#4ade80` (texto `#06210f`) | Botón principal, enlaces, progreso |
| Pasto vivo | `#22b35a` | `#22c55e` | Solo decoración (barras, bordes) |
| Mandarina | `#ff8a3d` (texto oscuro) / `#b5470a` (como texto) | `#ffa366` | Racha, festejo, "casi" |
| Sol | `#ffc83d` | `#ffd166` | Estrellas, hitos |

### Tipografía e íconos

- **Fredoka** (títulos, botones y números grandes): redondeada y lúdica, distinta de la de Duolingo.
- **Nunito** (texto).
- Las dos son variables, con licencia OFL, servidas desde el propio sitio con `@fontsource-variable`. La CSP no cambia (`font-src 'self'`).
- Íconos con `lucide-react` (ISC, solo se incluyen los que se usan).

### Estilo de "juego"

- Botones grandes y redondeados con un borde inferior que da volumen y se "hunde" al tocarlos.
- Opciones de práctica como fichas grandes.
- Barra de progreso de la sesión y festejo breve al acertar. El festejo respeta `prefers-reduced-motion`.
- Resumen con estrellas según aciertos, racha con llama, hitos como insignias.
- **Sin puntos inventados:** solo se muestra lo que el backend ya calcula (aciertos, racha, hitos, estados). AGENTS.md: nada que aparente funcionar sin hacerlo.
- Textos cortos. Configuración en grupos con títulos breves.

### Sonidos (agregado el 2026-10-20)

- Cinco sonidos cortos: **guardar** (pop), **empezar** la práctica (barrido), **acierto** (ding-ding), **error** (tono grave y suave, sin retar) y **sesión completa** (arpegio; solo si se terminó, no al cortar antes).
- Se **sintetizan con Web Audio** (`frontend/src/lib/sound/sounds.ts`): sin archivos de audio, sin licencias, sin red ni dependencias. Si el navegador no tiene Web Audio, simplemente no suenan.
- Activados por defecto. Se apagan en **Configuración → Sonidos** o con el botón de parlante en la práctica (útil en clase). Es una preferencia **del dispositivo** (`localStorage`, clave `tipi.sounds`): no viaja al servidor, no necesita migración y no es un dato personal.
- Nunca suenan con la pestaña oculta. El sonido acompaña a lo visual; ninguna información depende solo del sonido.

### Lo que no cambia

La API, los contratos, la lógica (el frontend sigue sin calcular repasos), la accesibilidad (axe sin violaciones en claro y oscuro, teclado, foco), el soporte offline y la PWA. **No hay logo ni mascota definitivos** (sigue fuera del MVP): la marca es la palabra TIPI con la tipografía nueva y el ícono "T" con los colores nuevos.

## Criterios de aceptación

1. El inicio muestra **solo** el traductor: selector de idioma, campo, "Traducir", resultado y "Guardar".
2. Practicar arranca con un toque y muestra solo lo que toca, con progreso visible.
3. "Agregar una palabra", "Guardadas recientemente", progreso, configuración y "Cerrar sesión" están en **Más**.
4. Ninguna pantalla tiene párrafos largos; la configuración entra en grupos cortos.
5. axe sin violaciones en todas las pantallas, en claro y oscuro, en celular y escritorio. Todos los tests (unitarios y E2E) pasan.

## Consecuencias

- Tres dependencias nuevas en el frontend: dos tipografías (~30–40 KB cada una en `woff2` para latín) y `lucide-react`.
- Cambian los textos y la estructura que usaban los tests: se actualizan en el mismo cambio.
- Cambiar la paleta sigue siendo editar un archivo: `frontend/src/styles/tokens.css`.
