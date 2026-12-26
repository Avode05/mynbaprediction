// Service worker: permette di installare l'app e aprirla anche offline
const CACHE = 'mnp-vnext-39';
const FILES = ['./', 'index.html', 'engine.js', 'model.js', 'bookmakers.js', 'tracking.js', 'vnext.js', 'tiro.js', 'data.json', 'manifest.json', 'icon.svg', 'icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

// copia salvata: indirizzo esatto, poi lo stesso senza la parte dopo "?"
const copia = async req => (await caches.match(req)) || caches.match(req, {ignoreSearch: true});

// Prima la rete (dati sempre aggiornati), poi la cache se sei offline o se il sito ha un guasto (5xx)
async function rispondi(req) {
  let r;
  const rete = fetch(req); rete.catch(() => {});   // se la rete non risponde entro 4 secondi si usa la copia, quando c'è
  try { r = await Promise.race([rete, new Promise(ok => setTimeout(ok, 4000)).then(() => copia(req))]) || await rete; }
  catch (e) { return (await copia(req)) || (req.mode === 'navigate' && await caches.match('index.html')) || Response.error(); }
  if (r.status >= 500) return (await copia(req)) || r;
  // gli indirizzi con "?" non si salvano: la cache crescerebbe e terrebbe copie vecchie
  if (r.ok && !new URL(req.url).search) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
  return r;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.startsWith('/w/')) return; // quote private: mai nella cache
  if (new URL(e.request.url).origin !== location.origin) return; // dati live ESPN: niente cache (crescerebbe ogni giorno)
  e.respondWith(rispondi(e.request));
});
