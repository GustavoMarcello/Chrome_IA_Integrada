/* Cache do aplicativo; os pesos de IA são armazenados separadamente pelo WebLLM. */
const SHELL_CACHE = 'chrome-ia-shell-v3';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch('./assets/offline-assets.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Manifesto offline não encontrado.');
    const assets = await response.json();
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('chrome-ia-shell-') && key !== SHELL_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    try {
      const response = await fetch(event.request);
      if (response.ok && cached) {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch {
      return cached || Response.error();
    }
  })());
});
