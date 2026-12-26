const CACHE_NAME = 'krikbuzz-shell-v4';

const APP_SHELL = [
  '/',
  '/index.html',
  '/icon.svg',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    const response = await fetch('/index.html', {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error('Unable to fetch application shell');
    }

    await cache.put('/index.html', response.clone());
    await cache.put('/', response.clone());

    const html = await response.text();

    const assets = [
      ...html.matchAll(/(?:src|href)="([^"]+\/assets\/[^"]+)"/g)
    ].map(match => match[1]);

    await cache.addAll([
      ...APP_SHELL.filter(path =>
        path !== '/' && path !== '/index.html'
      ),
      ...assets
    ]);

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter(key =>
          key.startsWith('krikbuzz-shell-') &&
          key !== CACHE_NAME
        )
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/ws'
  ) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        return response;
      } catch {
        return (
          await caches.match('/index.html') ||
          Response.error()
        );
      }
    })());
    return;
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith((async () => {
      const cached = await caches.match(request);

      if (cached) return cached;

      try {
        return await fetch(request);
      } catch {
        return Response.error();
      }
    })());
  }
});
