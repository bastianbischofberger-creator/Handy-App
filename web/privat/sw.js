/* Service Worker der Polizei Lagekarte (nur /privat/).
   1. App-Dateien: zuerst aus dem Netz (immer neuste Version), ohne Verbindung aus dem Zwischenspeicher.
      So startet die App auch offline.
   2. Luftbild-Kacheln von swisstopo: liegen sie im Cache «pol-karten» (Offline-Karten, siehe privat/offline.js),
      kommen sie von dort, sonst normal aus dem Internet. Hier wird nichts von selbst gespeichert.
   Nach Änderungen an der Liste SHELL die Versionsnummer erhöhen. */
const CACHE = 'pol-shell-4';
const TILES = 'pol-karten';
const SHELL = ['./', './index.html', './offline.js', './logo.png', './favicon.png', './icon-180.png', './icon-192.png', './icon-512.png',
  './manifest.webmanifest', './schadenplatz.webp', '../shared/fwdemo.js', '../shared/fwsandbox.js', '../shared/fwform.js', '../shared/lagetypen.js',
  '../vendor/leaflet/leaflet.js', '../vendor/leaflet/leaflet.css',
  './kartendrehung.js', './live.js', '../vendor/qrcode-generator/qrcode.js',
  '../vendor/maplibre-gl/maplibre-gl.js', '../vendor/maplibre-gl/maplibre-gl.css'];

self.addEventListener('install', (e) => {
  // einzeln, damit eine fehlende Datei nicht alles verhindert
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pol-shell-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname === 'wmts.geo.admin.ch') {
    e.respondWith(caches.open(TILES).then((c) => c.match(r.url)).then((hit) => hit || fetch(r)).catch(() => fetch(r)));
    return;
  }
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    // Symbole, Bilder, Schriften, CSS und Dateien mit ?v=: sofort aus dem Gerät, im Hintergrund auffrischen (schneller Start bei langsamer Leitung)
    if (r.mode !== 'navigate' && (/^(image|font|style)$/.test(r.destination) || u.searchParams.has('v'))) {
      const hit0 = await c.match(r);
      if (hit0) { e.waitUntil(fetch(r, { cache: 'no-cache' }).then(res => { if (res && res.ok) return c.put(r, res); }).catch(() => {})); return hit0; }
    }
    // Liegt schon etwas im Gerät, höchstens 2 Sek. (Seite) bzw. 1,5 Sek. (Dateien) aufs Netz warten, sonst das Gespeicherte zeigen;
    // die neue Version kommt im Hintergrund nach (langsames Netz am Arbeits-PC: Seite blieb grau, Bastian 2026-12-26)
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(r, res.clone()); return res; });
    try {
      const res = await timeout(net, hit ? (r.mode === 'navigate' ? 2000 : 1500) : 5000);
      if (res && (res.ok || !hit)) return res;
    } catch (err) { e.waitUntil(net.catch(() => {})); }
    if (hit) return hit;
    if (r.mode === 'navigate') return (await c.match('./index.html', { ignoreSearch: true })) || (await c.match('./')) || Response.error();
    return Response.error();
  }));
});
