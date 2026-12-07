/* Keeps the planner working offline. Bump VERSION with every release so devices pick it up. */
const VERSION = 'planner-v11';
const FILES = ['./', 'index.html', 'app.js', 'core.js', 'store.js', 'config.js', 'icons.css', 'fonts/icons.woff2',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return; // Google sign-in and Drive go straight to the network
  if (r.mode === 'navigate') {
    e.respondWith(caches.match('index.html', { ignoreSearch: true }).then(m => m || fetch(r)));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r)));
});
