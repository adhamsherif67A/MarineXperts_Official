const CACHE_NAME = 'marinexperts-site-v16';
const CORE_FILES = [
  './',
  './index.html',
  './schools.html',
  './behind-the-waves.html',
  './portal.html',
  './styles.css',
  './app.js',
  './pwa.js',
  './manifest.webmanifest',
  './assets/pwa-icon-192.png',
  './assets/pwa-icon-512.png',
  './assets/pwa-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/marinexperts-mark-trim.png',
  './assets/generation-mark.webp',
  './assets/mako.png',
  './assets/mako.webp',
  './assets/board-rahma.webp',
  './assets/board-adham.webp',
  './assets/board-mazen.webp',
  './assets/board-yassin.webp',
  './assets/board-abdelrahman.webp',
  './assets/board-mostafa.webp',
  './assets/board-youssef.webp',
  './assets/board-ahmed.webp',
  './assets/orca.webp',
  './assets/sponsor-makers-electronics.png',
  './assets/sponsor-solidworks.png',
  './assets/sponsor-synthesis-3d.png',
  './assets/sponsor-ansys.png',
  './assets/sponsor-altium.png',
  './assets/behind-waves-frame-01.webp',
  './assets/behind-waves-frame-02.webp',
  './assets/behind-waves-frame-03.webp'
];

self.addEventListener('install', event => {
  const requests = CORE_FILES.map(file => new Request(new URL(file, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(requests)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/\.mp4$/i.test(url.pathname)) return;

  event.respondWith(
    request.mode === 'navigate'
      ? fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(cached => cached || caches.match('./index.html')))
      : caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        }).catch(() => Response.error());
      })
  );
});
