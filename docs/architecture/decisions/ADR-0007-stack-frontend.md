# ADR-0007 — Stack del frontend

- Estado: Aceptado
- Fecha: 2026-10-15

## Contexto

La especificación fija React + TypeScript + Vite, React Router y TanStack Query (o alternativa justificada), con formularios validados, diseño propio, accesible y mobile-first.

## Decisión

| Necesidad | Elección | Motivo |
|-----------|----------|--------|
| Build / dev server | Vite | Rápido, estándar, proxy de `/api` para cookies de primera parte en desarrollo. |
| Rutas | React Router (modo librería, rutas declarativas) | Suficiente para una SPA; sin SSR. |
| Estado remoto | TanStack Query | Caché, reintentos, invalidación tras mutaciones, estados de carga/error uniformes. |
| Formularios | React Hook Form + Zod | Validación tipada, poco re-render. |
| Estilos | Tailwind CSS con tokens de diseño en CSS variables | Velocidad y consistencia; los tokens permiten cambiar paleta e identidad sin rehacer componentes. |
| Componentes accesibles | Componentes propios sobre primitivas sin estilo (Radix UI) solo donde haga falta (diálogos, menús) | Accesibilidad de teclado/lector resuelta sin imponer una estética de plantilla. |
| Tipos de la API | `openapi-typescript` + cliente `fetch` propio fino | Contrato generado (ADR-0004). |
| Tests | Vitest + Testing Library; Playwright para un recorrido E2E en la Fase 6 | Estándar del ecosistema Vite. |
| Lint / formato | ESLint (config plana) + Prettier; `tsc --noEmit` | Criterio de aceptación de la spec. |

No se usa una librería de componentes con estética propia (MUI, Chakra, plantillas de shadcn sin personalizar) para no heredar un aspecto genérico.

## Consecuencias

- La identidad visual vive en `frontend/src/styles/tokens.css`; cambiar la paleta o la tipografía es editar tokens.
- Todo dato del servidor pasa por TanStack Query; no hay datos ficticios como sustituto silencioso.
