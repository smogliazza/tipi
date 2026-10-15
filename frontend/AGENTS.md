# frontend/ — instrucciones para agentes

## Propósito

Interfaz web de TIPI: landing, login, onboarding, traductor, biblioteca, práctica, progreso y configuración. Stack en [ADR-0007](../docs/architecture/decisions/ADR-0007-stack-frontend.md).

## Límites

- Solo consume la API pública `/api/v1` (mismo origen; en desarrollo, proxy de Vite).
- No calcula fechas de repaso ni decide si una respuesta es correcta.
- No contiene secretos: todo `VITE_*` termina en el navegador.
- No usa datos ficticios como sustituto silencioso. Si el backend informa modo demo, se muestra la etiqueta "Modo demo".
- No muestra controles de funciones no disponibles (por ejemplo, login con Google si `/auth/providers` dice que no está configurado).

## Estructura prevista

```
src/
  app/          router, providers (TanStack Query), layout
  features/     auth · onboarding · translate · vocabulary · practice · progress · settings
  components/   UI reutilizable y accesible
  lib/          cliente API (fetch + CSRF), tipos generados de OpenAPI, fechas en zona del usuario
  styles/       tokens.css (identidad visual), base
public/
tests/          e2e (Playwright, Fase 6)
```

## Comandos (a partir de la Fase 1)

```bash
pnpm install
pnpm dev
pnpm lint && pnpm typecheck
pnpm test
pnpm api:types        # regenera src/lib/api/schema.d.ts desde docs/architecture/openapi.json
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
