/**
 * DreamBees Rooms - Progressive Web App Service Worker
 * Offline Latent Canvas Substrate & Asset Caching
 */

const CACHE_NAME = 'dreambees-mesh-v2';
const PRECACHE_ASSETS = [
  '/manifest.webmanifest',
  '/favicon.ico',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name.startsWith('dreambees-mesh-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Auth, API responses, and navigations must never enter the offline cache.
  if (event.request.method !== 'GET' || event.request.mode === 'navigate' ||
      url.pathname.startsWith('/auth/') || url.pathname.startsWith('/api/')) return;
  // Stale-While-Revalidate for static assets and local media
  if (
    url.origin === location.origin &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.endsWith('.png') ||
      url.pathname.endsWith('.jpg') ||
      url.pathname.endsWith('.svg') ||
      url.pathname.endsWith('.woff2'))
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(event.request).then((response) => {
          const fetchPromise = fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => response);
          return response || fetchPromise;
        });
      })
    );
  }
});
