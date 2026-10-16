# ADR-0013 — Implementación del frontend (Fase 3)

- Estado: Aceptado
- Fecha: 2026-10-16

## Contexto

[ADR-0007](ADR-0007-stack-frontend.md) fija el stack del frontend. Al construir las pantallas de la Fase 3 hubo que elegir versiones, resolver cómo se cargan las variables de entorno y qué mostrar de las funciones que todavía no existen (traducción y práctica, Fases 4 y 5).

## Decisión

| Tema | Decisión | Motivo |
|------|----------|--------|
| Versiones | React Router **8.4** (modo librería: `BrowserRouter`/`Routes`), Tailwind CSS **4.3** (`@tailwindcss/vite`), React Hook Form 7 + Zod 4, Radix Dialog, TanStack Query 5 | Versiones estables publicadas hace meses. En React Router 8 se usan solo las API del modo librería, estables desde la v6. |
| Tokens | `src/styles/tokens.css` define `--tipi-*` (claro y oscuro con `prefers-color-scheme`); `index.css` los expone a Tailwind con `@theme inline` (`bg-surface`, `text-muted`, `border-line`…) | Cambiar la identidad es editar un archivo (ADR-0007). Con `inline`, las utilidades leen la variable y el modo oscuro funciona sin clases extra. |
| Variables de entorno | `vite.config.ts` **no** lee el `.env` de la raíz con `envDir`: toma de ahí solo las claves `VITE_*` (con `node:util.parseEnv`) y las inyecta con `define` | Vite toma `NODE_ENV` de cualquier `.env` que lea; el de la raíz trae `NODE_ENV=development` (es del backend), y `vite build` empaquetaba las versiones de **desarrollo** de React (742 kB). Ver [troubleshooting](../../development/troubleshooting.md). |
| Carga | Pantallas privadas con `React.lazy` por ruta | La landing descarga 313 kB (99 kB gzip) en vez de 742 kB. |
| Rutas | `/` landing, `/app` panel, `/app/bienvenida`, `/app/biblioteca`, `/app/biblioteca/:id`, `/app/configuracion`, `/estado` (diagnóstico) | URLs en español, legibles para la persona usuaria. `/app` es el destino que usa el backend tras el login. |
| Funciones pendientes | Traductor (Fase 4), sesiones de práctica (Fase 5) y notificaciones (Fase 7) se muestran como **"Próximamente"**, sin campos ni botones | Regla de AGENTS.md: no dejar controles que aparenten funcionar. Mientras tanto, el panel permite **agregar palabras a mano** (`origin: manual`) contra la API real. |
| Cuenta demo | Nace con el onboarding completado (ya trae idiomas y vocabulario); el frontend le asigna la zona horaria del navegador | Evita un paso sin sentido en la demo y muestra bien las fechas. |
| Accesibilidad | Encabezado de cada página con foco al navegar, enlace "Saltar al contenido", `aria-live` para avisos, diálogos con Radix, `aria-invalid` + `aria-describedby` en campos, objetivos táctiles de 44 px, `prefers-reduced-motion` | Requisitos de `frontend/AGENTS.md`. Se verifica con axe-core en los tests y en Chromium (contraste incluido). |
| Errores de la API | `ApiError` con `code`, `message` (ya en español) y `details`; los 4xx no se reintentan; un 401 en cualquier consulta vuelve a la landing | Formato común de errores (ADR-0012). |

## Consecuencias

- Agregar una variable pública es agregarla a `.env.example` con prefijo `VITE_`; `vite.config.ts` la toma sola.
- Los tipos de la API se regeneran con `make contracts`; un `@ApiProperty` anulable sin `type` aparece como `Record<string, never>` en el frontend (hay un test que lo impide, `backend/test/openapi.e2e-spec.ts`).
- Al llegar las Fases 4 y 5, los bloques "Próximamente" del panel se reemplazan por el traductor y el botón de práctica.
