const CACHE_NAME = 'babel-flickr-v1.9.73';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css?v=1.9.73',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './src/app.js',
  './src/ui/publication.js',
  './src/config.js',
  './src/core/db.js',
  './src/core/babelAssets.js',
  './src/core/crypto.js',
  './src/core/qr.js',
  './src/core/flickrApi.js',
  './src/core/syncEngine.js',
  './src/core/analytics.js',
  './src/core/demoData.js',
  './src/auth/auth.js',
  './src/storage/localFileProvider.js',
  './src/services/oauthPopup.js',
  './src/services/googleAuth.js',
  './src/services/googleDriveSync.js',
  './src/services/oneDriveSync.js',
  './src/services/storageRegistry.js',
  './src/i18n/index.js',
  './src/i18n/fr.js',
  './src/i18n/en.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isCodeOrDoc =
    request.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('/');

  if (isCodeOrDoc) {
    const netReq =
      request.mode === 'navigate'
        ? request
        : new Request(request.url, { cache: 'no-cache' });
    event.respondWith(
      fetch(netReq)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);

      return cached || fetchPromise;
    })
  );
});
