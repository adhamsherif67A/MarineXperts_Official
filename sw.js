const CACHE_NAME = 'marinexperts-site-v70';
const CORE_FILES = [
  './',
  './index.html',
  './schools.html',
  './behind-the-waves.html',
  './portal.html',
  './members.html',
  './styles.css',
  './app.js',
  './assets/members.js',
  './assets/site-content.js',
  './assets/site-nav.js',
  './assets/site-content-core.mjs',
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
  './assets/board-nour.webp',
  './assets/orca.webp',
  './assets/sponsor-aast.webp',
  './assets/sponsor-makers-electronics.png',
  './assets/sponsor-synthesis-3d.png',
  './assets/sponsor-solidworks.png',
  './assets/sponsor-altium.png',
  './assets/sponsor-ansys.png'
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
  // Saved site content and the member announcements are edited from the board
  // studio; always read them fresh.
  if (/site-content\.json$/i.test(url.pathname)) return;
  if (/announcements\.json$/i.test(url.pathname)) return;
  // The home page previews read the gallery pages fresh, so a photo saved in the
  // studio shows up there without waiting for a new cache.
  if (url.searchParams.has('fresh')) return;
  // The studio and its script decide what a save writes. A cached copy would run
  // an older build against today's pages, so always read them fresh too.
  if (/\/(admin\.html|admin\.js|assets\/admin\.css)$/i.test(url.pathname)) return;

  // Styles and scripts are read network-first: a cached copy would keep showing
  // an old design until the whole cache version changed.
  if (/\.(css|js|mjs)$/i.test(url.pathname)) {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(cached => cached || Response.error()))
    );
    return;
  }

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
