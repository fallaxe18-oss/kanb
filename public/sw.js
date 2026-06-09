/* sw.js — KanbanBoardFree service worker
   Cache-first for hashed assets, network-first for HTML.
   HTML routes are NOT pre-cached here — they are served network-first
   at runtime so that fresh content with current asset hashes is always
   delivered. Only immutable shell assets are pre-cached.

   Bump CACHE on every deploy to invalidate stale assets. */
const CACHE = 'stack-v6';
const SHELL = ['/', '/favicon.svg', '/apple-touch-icon.svg', '/manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ includeUncontrolled: true }))
      .then((clients) => clients.forEach((c) => c.postMessage({ type: 'SW_ACTIVATED' })))
  );
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return; // never cache cross-origin

  // HTML — network-first, fall back to cache
  if (e.request.mode === 'navigate' || e.request.headers.get('accept')?.includes('text/html')) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      }).catch(() => caches.match(e.request).then((r) => r || caches.match('/')))
    );
    return;
  }

  // Static — cache-first
  e.respondWith(
    caches.match(e.request).then((c) => c || fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('/favicon.svg')))
  );
});
