/*
 * Minimal service worker (SPEC 04).
 * - Caches only the «Sin conexión» page and the app icons.
 * - Page navigations go to the network first; when the network fails, `/offline.html` is shown.
 * - Everything else (JS, CSS, images, the API) goes straight to the network, never cached,
 *   so a deploy is never hidden behind an old copy.
 */
const CACHE_NAME = 'mayelewoo-pwa-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/icons/inquilinos-192.png',
  '/icons/inquilinos-512.png',
  '/icons/inquilinos-maskable-512.png',
  '/icons/inquilinos-apple-180.png',
  '/icons/admin-192.png',
  '/icons/admin-512.png',
  '/icons/admin-maskable-512.png',
  '/icons/admin-apple-180.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(OFFLINE_URL).then((response) => response || Response.error()),
    ),
  );
});
