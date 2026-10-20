/*
 * Service worker de TIPI (Fase 7, ADR-0017). Escrito a mano, sin dependencias.
 *
 * - Interfaz: las páginas van primero a la red y, sin conexión, se responde con la última
 *   copia de index.html. Los archivos de /assets/ (con hash en el nombre) se guardan al usarse.
 * - Datos: solo LECTURAS de la lista de abajo, primero a la red; sin conexión se devuelve la
 *   última respuesta guardada, con la cabecera `X-TIPI-Offline: 1`. Nunca escrituras, login,
 *   traducciones, práctica ni exportación.
 * - Privacidad: la copia de datos se borra al cerrar sesión o eliminar la cuenta (lo hace la
 *   app) y cuando la API responde 401.
 * - Notificaciones: muestra el resumen diario y, al tocarlo, abre la práctica.
 *
 * Con `?cache=off` (desarrollo) no intercepta nada: solo sirve para las notificaciones.
 */
const VERSION = 'v1';
const SHELL_CACHE = `tipi-shell-${VERSION}`;
const DATA_CACHE = 'tipi-data'; // sin versión: la app la borra por nombre (src/lib/pwa)
const SHELL_FILES = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png'];
const CACHE_ENABLED = !new URL(self.location.href).searchParams.has('cache');

/** Lecturas que se guardan para ver sin conexión (con o sin query string). */
const READABLE_API =
  /^\/api\/v1\/(me|preferences|languages|progress|reviews\/(summary|due)|vocabulary(\/[0-9a-f-]{36})?)$/;

self.addEventListener('install', (event) => {
  if (CACHE_ENABLED) {
    event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)));
  }
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith('tipi-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (!CACHE_ENABLED) return;
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    if (READABLE_API.test(url.pathname)) event.respondWith(readThrough(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(page(request));
    return;
  }
  if (url.pathname.startsWith('/assets/') || SHELL_FILES.includes(url.pathname) || url.pathname.startsWith('/icons/')) {
    event.respondWith(asset(request));
  }
});

async function page(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put('/', response.clone());
    return response;
  } catch {
    return (await cache.match('/')) ?? Response.error();
  }
}

async function asset(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function readThrough(request) {
  const cache = await caches.open(DATA_CACHE);
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cached = await cache.match(request);
    if (!cached) return Response.error();
    const headers = new Headers(cached.headers);
    headers.set('X-TIPI-Offline', '1');
    return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
  }
  if (response.status === 401) {
    await caches.delete(DATA_CACHE);
  } else if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' ? data.title : 'TIPI';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      lang: 'es',
      tag: typeof data.tag === 'string' ? data.tag : 'tipi',
      data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/app' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? '/app', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.location.origin));
      if (open) return open.navigate(target).then((client) => (client ?? open).focus());
      return self.clients.openWindow(target);
    }),
  );
});
