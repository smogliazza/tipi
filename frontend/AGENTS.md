# frontend/ — instrucciones para agentes

## Propósito

Interfaz web de TIPI: landing, login, onboarding, traductor, biblioteca, práctica, progreso y configuración. Stack en [ADR-0007](../docs/architecture/decisions/ADR-0007-stack-frontend.md).

## Límites

- Solo consume la API pública `/api/v1` (mismo origen; en desarrollo, proxy de Vite).
- No calcula fechas de repaso ni decide si una respuesta es correcta.
- No contiene secretos: todo `VITE_*` termina en el navegador.
- No usa datos ficticios como sustituto silencioso. Si el backend informa modo demo, se muestra la etiqueta "Modo demo".
- No muestra controles de funciones no disponibles (por ejemplo, login con Google si `/auth/providers` dice que no está configurado).

## Estructura

```
src/
  app/          App.tsx (rutas, carga por ruta), providers.tsx (TanStack Query, avisos)
  features/     landing · session (useMe, RequireAuth) · onboarding · dashboard (Traducir, Agregar) · practice · more (menú Más) ·
                library · progress · settings · status · vocabulary · shared
  components/   UI accesible: Button (variantes y tamaños), Field, Feedback (Alert, Badge, estados), ConfirmDialog, Toasts, PageHeading,
                AppLayout (Traducir · Practicar · Más), Logo, OfflineBanner
  lib/          api/ (client con CSRF, endpoints, types desde schema.d.ts generado), format/dates (zona del usuario), labels,
                pwa/ (registro del service worker, copia offline, Web Push), sound/ (sonidos con Web Audio, ADR-0019)
  styles/       tokens.css (identidad, claro/oscuro) · index.css (Tailwind + @theme)
  test/         api-mock (fetch simulado por ruta), render (app completa en una URL), axe, fixtures
public/         sw.js (service worker escrito a mano, ADR-0017), manifest.webmanifest, íconos
tests/          e2e (Playwright, Fase 6; PWA en Fase 7) · smoke (verificación de un despliegue)
```

Convenciones:

- Navegación y estilo según [ADR-0019](../docs/architecture/decisions/ADR-0019-rediseno-app-de-juego.md): el inicio es solo el traductor; lo secundario va en **Más**. Textos cortos. Texto verde siempre con `text-accent-text` (`accent` es para fondos). Íconos de `lucide-react` con `aria-hidden`.

- Toda página usa `PageHeading` (título del documento + foco al navegar) y contempla carga, vacío, error (con reintento) y éxito; "sin conexión" lo muestra `OfflineBanner`.
- Datos del servidor solo con TanStack Query y `endpoints`/`queryKeys` de `lib/api/endpoints.ts`. Tipos desde `lib/api/types.ts` (generados), nunca escritos a mano.
- Formularios con React Hook Form + Zod, mensajes en español; los errores del servidor se muestran con `errorMessage(error)`.
- Funciones que todavía no existen: `ComingSoon` ("Próximamente"), nunca un botón que no hace nada.
- Tests: `renderApp('/ruta')` + `mockApi({...})`; las pantallas nuevas incluyen `expectNoA11yViolations()`.

## Comandos

```bash
pnpm install
pnpm dev
pnpm lint && pnpm typecheck
pnpm test
pnpm api:types        # regenera src/lib/api/schema.d.ts desde docs/architecture/openapi.json (o `make contracts`)
```

## Reglas

- Accesibilidad: navegable por teclado, foco visible, etiquetas, roles, `aria-live` para feedback de práctica, `prefers-reduced-motion`.
- Mobile-first (desde 360 px). Cada pantalla con estados de carga, vacío, error, éxito y sin conexión.
- Textos en español rioplatense natural, sin exagerar modismos.
- Prohibido `dangerouslySetInnerHTML`. Todo contenido generado se renderiza como texto.
- Fechas: la API da UTC; mostrar en la zona horaria del usuario (`/me`).
- Identidad visual en `src/styles/tokens.css`; sin logo ni mascota definitivos.

## No editar a mano

`src/lib/api/schema.d.ts` (generado), `pnpm-lock.yaml`.
