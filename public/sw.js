
const CACHE_NAME = 'krikbuzz-v1';

const APP_FILES = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;

  if (
    request.method !== 'GET' ||
    new URL(request.url).origin !== self.location.origin
  ) return;

  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache =>
          cache.put(request, copy)
        );
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;

      if (request.mode === 'navigate') {
        return caches.match('/index.html');
      }

      return new Response('Offline', { status: 503 });
    })
  );
});

// Display wicket notifications when the app is in the background.
self.addEventListener('push', (event) => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Krikbuzz Live', body: 'A new match update is available.' };
  }

  event.waitUntil(
    self.registration.showNotification(
      data.title || 'Krikbuzz Live',
      {
        body: data.body || 'A wicket has fallen!',
        icon: '/icon.svg',
        badge: '/icon.svg',
        tag: data.tag || 'krikbuzz-wicket',
        data: { url: data.url || '/' },
        vibrate: [200, 100, 200],
      }
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const target = new URL(
    event.notification.data?.url || '/',
    self.location.origin
  ).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        const existing = clients.find((client) => client.url.startsWith(self.location.origin));

        if (existing) {
          return existing.focus();
        }

        return self.clients.openWindow(target);
      })
  );
});
