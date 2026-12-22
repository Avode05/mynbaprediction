// Service worker: permette di installare l'app e aprirla anche offline
const CACHE = 'mnp-vnext-12';
const FILES = ['./', 'index.html', 'engine.js', 'model.js', 'bookmakers.js', 'tracking.js', 'vnext.js', 'tiro.js', 'data.json', 'manifest.json', 'icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Prima la rete (dati sempre aggiornati), poi la cache se sei offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.startsWith('/w/')) return; // quote private: mai nella cache
  if (new URL(e.request.url).origin !== location.origin) return; // dati live ESPN: niente cache (crescerebbe ogni giorno)
  e.respondWith(
    fetch(e.request)
      .then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request))
  );
});
