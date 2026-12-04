/* ASSOCIATE ENGINEERS PWA Service Worker — Offline Shell & Static Asset Cache (Never Caches Firebase/Google Auth APIs) */
const CACHE_NAME = 'associate-engineers-v60';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/css/all.min.css',
  'https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.0/firebase-app-check-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore-compat.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
];

const STATIC_CDN_ALLOWLIST = [
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'www.gstatic.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async url => {
          try {
            const response = await fetch(url, { cache: 'reload' });
            if (response && (response.ok || response.type === 'opaque')) {
              await cache.put(url, response);
            }
          } catch (err) {
            console.warn('Pre-cache skip for:', url, err);
          }
        })
      );
    })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(k => k.startsWith('associate-engineers-') && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'AE_SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableStaticRequest(url) {
  if (url.origin === self.location.origin) {
    // Never intercept Firebase Auth helper endpoints or Vite dev endpoints
    if (
      url.pathname.startsWith('/__/') ||
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/@vite') ||
      url.pathname.startsWith('/@react-refresh') ||
      url.pathname.startsWith('/@fs/') ||
      url.pathname.startsWith('/node_modules/')
    ) {
      return false;
    }
    return true;
  }

  // Only cache explicit static frontend library/font CDNs (never Google Auth, Token, or Firestore APIs)
  if (url.hostname === 'www.gstatic.com') {
    return url.pathname.startsWith('/firebasejs/');
  }
  return STATIC_CDN_ALLOWLIST.includes(url.hostname);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Let Firebase Auth / Token / Firestore / Google OAuth / API calls bypass SW completely
  if (!isCacheableStaticRequest(url)) {
    return;
  }

  // 1. Navigation requests: Network-first with cached shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const networkResponse = await fetch(request, { signal: controller.signal });
          clearTimeout(timer);
          if (networkResponse && networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put('/index.html', networkResponse.clone()).catch(() => {});
            cache.put('/', networkResponse.clone()).catch(() => {});
            return networkResponse;
          }
        } catch (_) {
          // Offline or slow network — serve cached shell
        }

        const cached =
          (await caches.match(request, { ignoreSearch: true })) ||
          (await caches.match('/index.html')) ||
          (await caches.match('/'));

        if (cached) return cached;

        return new Response(
          '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASSOCIATE ENGINEERS</title></head><body style="background:#030712;color:#f8fafc;font:16px sans-serif;padding:24px"><h2>ASSOCIATE ENGINEERS</h2><p>Please connect to the internet once to complete offline setup.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      })()
    );
    return;
  }

  // 1b. Web App Manifest: Network-first so splash screen name/icons always update cleanly
  if (url.origin === self.location.origin && url.pathname === '/manifest.json') {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request, { cache: 'no-cache' });
          if (networkResponse && networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, networkResponse.clone()).catch(() => {});
            return networkResponse;
          }
        } catch (_) {
          // Offline fallback to cached manifest
        }
        return (await caches.match(request)) || Response.error();
      })()
    );
    return;
  }

  // 2. Cache-First ONLY for static same-origin assets and whitelisted CDN libraries (exact URL match)
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;

      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (err) {
        if (request.destination === 'image') {
          const fallbackIcon = await caches.match('/pwa-192x192.png');
          if (fallbackIcon) return fallbackIcon;
        }
        throw err;
      }
    })()
  );
});