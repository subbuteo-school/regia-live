/* Service Worker di Regia Live
 * - Pagina HTML: prima la rete (così un aggiornamento si vede subito), copia salvata se la rete è lenta o assente.
 * - Icone e manifest: copia salvata se la rete manca.
 * - Font Google e libreria del QR: cache-first.
 * - Firebase: mai toccato, ci pensa la pagina (coda di sincronizzazione e copia sul tablet).
 * Aumentare VERSIONE a ogni pubblicazione di nuovi file statici.
 */
const VERSIONE = 'regia-v10';
const CACHE_STATICA = VERSIONE + '-statica';
const CACHE_ESTERNI = 'regia-esterni';
const STATICI = [
  './regia-live.html',
  './manifest-regia.webmanifest',
  './icon-regia-live.png',
  './icon-regia-live-512.png',
  './icon-regia-live-maskable.png',
  './icon-regia-live-apple.png'
];
const ESTERNI = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];
const TIMEOUT_RETE_MS = 3000;

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE_STATICA)
      .then((cache) => Promise.all(STATICI.map((f) => cache.add(new Request(f, { cache: 'no-cache' })).catch(() => null)))) // un file mancante non blocca gli altri
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evento) => {
  // Il Portale sta sullo stesso dominio: si cancellano solo le vecchie copie di Regia
  evento.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n.startsWith('regia-') && n !== CACHE_STATICA && n !== CACHE_ESTERNI).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (evento) => {
  const richiesta = evento.request;
  if (richiesta.method !== 'GET') return;
  const url = new URL(richiesta.url);
  if (ESTERNI.includes(url.hostname)) { evento.respondWith(primaLaCopia(richiesta)); return; }
  if (url.origin === self.location.origin && STATICI.some((f) => url.pathname.endsWith(f.slice(1)))) evento.respondWith(primaLaRete(evento, url));
});

async function primaLaRete(evento, url) {
  const cache = await caches.open(CACHE_STATICA);
  const chiave = url.origin + url.pathname;
  // no-cache: salta anche la copia che GitHub Pages fa tenere al browser per 10 minuti
  const dallaRete = fetch(chiave, { cache: 'no-cache' }).then(async (risposta) => {
    if (risposta.ok) await cache.put(chiave, risposta.clone());
    return risposta;
  });
  evento.waitUntil(dallaRete.catch(() => null));
  const scadenza = new Promise((risolvi) => setTimeout(() => risolvi(null), TIMEOUT_RETE_MS));
  const risposta = await Promise.race([dallaRete.catch(() => null), scadenza]);
  if (risposta && risposta.ok) return risposta;
  const salvata = await cache.match(chiave);
  if (salvata) return salvata;
  return dallaRete.catch(() => new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
}

async function primaLaCopia(richiesta) {
  const cache = await caches.open(CACHE_ESTERNI);
  const salvata = await cache.match(richiesta);
  if (salvata) return salvata;
  const risposta = await fetch(richiesta);
  if (risposta.ok || risposta.type === 'opaque') await cache.put(richiesta, risposta.clone());
  return risposta;
}
