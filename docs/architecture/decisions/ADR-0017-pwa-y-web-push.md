# ADR-0017 — PWA con lectura sin conexión y Web Push con resumen diario

- Estado: Aceptado
- Fecha: 2026-10-20

## Contexto

La Fase 7 pide evaluar la PWA (P1-01: instalable y "revisión offline limitada", solo lectura de vocabulario ya sincronizado) y Web Push "si es viable" (P1-02: consentimiento, horario silencioso, resumen diario agrupado, poder desactivar). Restricciones de AGENTS.md: la repetición espaciada vive en NestJS (no se puede practicar sin el servidor), no se agregan colas ni servicios nuevos, y no hay que dejar controles que aparenten funcionar.

## Decisión

### PWA

- **Manifest** (`frontend/public/manifest.webmanifest`) e íconos PNG 192/512, *maskable* y de Apple, generados del favicon.
- **Service worker escrito a mano** (`frontend/public/sw.js`, ~150 líneas, sin dependencias) en lugar de Workbox o `vite-plugin-pwa`. Lo que hace es poco y así se puede auditar entero: menos superficie y ninguna dependencia de build más.
  - Páginas: primero la red; sin conexión, la última copia de `index.html`. `/assets/*` (con hash) se guardan al usarse; dentro de la app se descargan en segundo plano todas las pantallas privadas, para que abran sin conexión aunque nunca se hayan visitado.
  - Datos: **solo lecturas** de una lista fija (`/me`, `/preferences`, `/languages`, `/progress`, `/reviews/summary`, `/reviews/due`, `/vocabulary` y `/vocabulary/{id}`), primero a la red y, sin conexión, la última respuesta guardada. Nunca escrituras, login, traducciones, práctica ni exportación.
  - **Privacidad:** la copia de datos (`tipi-data`) se borra al cerrar sesión, al cerrar todas las sesiones, al eliminar la cuenta y cuando la API responde 401. Así, en un dispositivo compartido, la siguiente persona no ve el vocabulario de la anterior.
  - En desarrollo se registra con `?cache=off`: no intercepta nada (no interfiere con Vite) y sirve para probar las notificaciones.
- **Sin práctica offline:** responder cambia el calendario en el servidor. La pantalla de práctica lo explica y desactiva "Empezar"; no se encolan respuestas para después (sería otra fuente de verdad del planificador).
- TanStack Query: consultas `offlineFirst` (sin conexión igual se intenta una vez, y responde el service worker) y escrituras `always`, que fallan enseguida con el error de red en lugar de quedar en pausa.

### Web Push

Es viable con lo que ya hay: el protocolo es estándar, Chrome, Edge, Firefox y Safari lo admiten (en iPhone/iPad, solo con la PWA instalada) y el envío cabe en la tarea programada del backend (`@nestjs/schedule`, una instancia; ADR-0012).

- **Librería `web-push` 3.6.7** (MPL-2.0) para el cifrado RFC 8291 y VAPID (RFC 8292), detrás del adaptador `PushSender`. En tests se usa uno simulado; nunca sale a la red.
- **Tabla `push_subscriptions`:** las claves del navegador (`p256dh`, `auth`) van **cifradas con AES-256-GCM** (`PUSH_SUBSCRIPTION_ENCRYPTION_KEY`). Con un volcado de la base no alcanza para mandar notificaciones. El diseño original separaba las dos claves; se guardan juntas en un solo campo cifrado (`keys_encrypted`), que es más simple y no agrega nada a la seguridad tenerlas separadas.
- **Anti-SSRF:** el backend hace POST a la URL que manda el navegador. Solo se aceptan HTTPS, sin puerto ni credenciales, hacia FCM, Mozilla, Apple o Windows.
- **Resumen diario** cada 5 minutos: a partir de la hora local elegida (19:00 si no se eligió), con un margen de 3 h, fuera del horario silencioso, **uno por día local** (`user_preferences.last_reminder_on`, marcado antes de enviar) y **solo si hay palabras vencidas**. El texto es "Tenés N palabras para repasar.", sin las palabras, porque se ve en la pantalla bloqueada.
- Suscripción anulada por el navegador (404/410) → se borra. Cinco fallas seguidas → se desactiva.
- **Consentimiento:** el permiso se pide solo al tocar "Activar notificaciones", después de explicar qué se envía. Se puede desactivar y mandar una de prueba (10 por hora).
- Al cerrar sesión se quita la suscripción de ese navegador; "cerrar sesión en todos los dispositivos" y eliminar la cuenta borran todas.
- **Sin claves VAPID** todo queda apagado: `GET /push/config` responde `enabled: false` y la interfaz lo dice, sin controles.

## Consecuencias

- La biblioteca y el progreso se pueden mirar sin conexión; practicar, traducir y guardar, no.
- Una dependencia nueva en el backend (`web-push`), estable pero sin versiones nuevas desde enero de 2024 (ver [costes y dependencias](../../operations/costs-and-dependencies.md)). Si queda abandonada, el adaptador permite reemplazarla.
- **No se probó la entrega real** a FCM, Mozilla ni Apple: Chromium sin interfaz no permite suscribirse a push. La lógica y el contrato están probados con el emisor simulado; falta una prueba manual con claves reales (pasos en [deployment.md](../../operations/deployment.md)).
- Con varias instancias del backend, la tarea del resumen correría en cada una. La marca `last_reminder_on` con `updateMany` condicional evita el doble envío, pero se repetiría el trabajo.
