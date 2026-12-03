const cacheName = 'xmas-static-' + '__VERSION__';
const files = '__ASSETS__';
const root = self.registration.scope;
const allowed = new Set(Array.from(files, file => new URL(file, root).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('xmas-static-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !allowed.has(request.url)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (request.mode === 'navigate') {
      try { return await fetch(request); } catch { return (await cache.match(request.url, { ignoreVary: true })) ?? Response.error(); }
    }
    return (await cache.match(request.url, { ignoreVary: true })) ?? fetch(request);
  }));
});
