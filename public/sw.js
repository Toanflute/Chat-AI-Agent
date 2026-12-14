/* GopChat Service Worker – PWA shell + offline fallback */
const VERSION = 'gopchat-v1.0.0';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/app.css',
  '/js/app.js',
  '/js/api.js',
  '/js/ui.js',
  '/js/icons.js',
  '/js/views/login.js',
  '/js/views/dashboard.js',
  '/js/views/inbox.js',
  '/js/views/projects.js',
  '/js/views/candidates.js',
  '/js/views/content.js',
  '/js/views/ai.js',
  '/js/views/employees.js',
  '/js/views/reports.js',
  '/js/views/settings.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.allSettled(SHELL_ASSETS.map((asset) => cache.add(new Request(asset, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Không cache API

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(SHELL_CACHE);
        cache.put('/index.html', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('/index.html')) || new Response(
          '<!doctype html><meta charset="utf-8"><title>Ngoại tuyến</title><meta name="viewport" content="width=device-width,initial-scale=1"><div style="font-family:system-ui;display:grid;place-content:center;min-height:100vh;text-align:center;padding:24px"><h1 style="font-size:22px">GopChat đang ngoại tuyến</h1><p style="color:#6b7490;margin-top:8px">Kiểm tra kết nối mạng rồi thử lại.</p></div>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) {
      fetch(request).then((res) => {
        if (res.ok) caches.open(RUNTIME_CACHE).then((c) => c.put(request, res.clone()));
      }).catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(request);
      if (res.ok && (url.pathname.startsWith('/css/') || url.pathname.startsWith('/js/') || url.pathname.startsWith('/icons/'))) {
        const cache = await caches.open(RUNTIME_CACHE);
        cache.put(request, res.clone());
      }
      return res;
    } catch {
      return new Response('', { status: 504, statusText: 'Ngoại tuyến' });
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
