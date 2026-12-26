'use strict';
// Lets the installed game open without internet.
// Online, the newest version always wins; the saved copy is used when offline or when the connection is very slow.

const CACHE = 'keecatch';
const FILES = ['./', 'index.html', 'style.css', 'game.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
const SLOW_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  const fromNetwork = fetch(request).then(async (res) => {
    if (res.ok) {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(request, copy);
    }
    return res;
  });
  e.waitUntil(fromNetwork.catch(() => {})); // keep saving even if the saved copy was shown first

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request, { ignoreSearch: true });
    if (!saved) return fromNetwork;
    const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS, saved));
    return Promise.race([fromNetwork.catch(() => saved), slow]);
  })());
});
