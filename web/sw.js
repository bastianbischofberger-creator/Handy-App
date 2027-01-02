/* Service Worker der Feuerwehr-Lagekarte (web/index.html). Wird nur mit dem Offlinemodus registriert
   (Einstellungen › Offlinemodus, shared/fwoffline.js), damit die Lagekarte auch ohne Internet startet.
   Gilt nur für die Dateien der Lagekarte selbst (Hauptordner, vendor/, shared/). Alle Unterordner (andere Apps,
   Polizei Lagekarte, arbeitszeit) haben eigene Service Worker oder bleiben unberührt.
   Nach Änderungen an SHELL die Versionsnummer erhöhen. */
importScripts('shared/fwoffline-sw.js');
const CACHE = 'lk-1.0.49';
const SHELL = ['./', './index.html', './logo.png', './favicon.png', './icon-180.png', './icon-192.png', './icon-512.png', './manifest.webmanifest',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css', './vendor/leaflet-rotate/leaflet-rotate.js', './vendor/qrcode-generator/qrcode.js',
  './vendor/maplibre-gl/maplibre-gl.js', './vendor/maplibre-gl/maplibre-gl.css', './privat/schadenplatz.webp',
  './shared/fwdemo.js', './shared/fwsandbox.js', './shared/fwform.js', './shared/fwplattform.js', './shared/fwschnell.js', './shared/fwzugriff.js', './shared/fwappcheck.js', './shared/lagetypen.js', './shared/fwlagecfg.js', './shared/fwlksync.js', './shared/fwstamm.js',
  './shared/fwoffline.js', './shared/fwfzsym.js', './shared/fwortkarte.js', './shared/fwwerk.js', './shared/fwhilfsbild.js'];
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const FBMODS = [FB + 'firebase-app.js', FB + 'firebase-auth.js', FB + 'firebase-firestore.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))
    .concat(FBMODS.map(u => fetch(u).then(r => r.ok && c.put(u, r)).catch(() => {}))))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lk-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const ROOT = new URL('./', self.registration.scope).pathname;   // /Handy-App/
function mineUrl(u) {
  if (u.origin === location.origin) {
    if (!u.pathname.startsWith(ROOT)) return false;
    const rest = u.pathname.slice(ROOT.length);
    return !rest.includes('/') || rest.startsWith('vendor/') || rest.startsWith('shared/') || rest === 'privat/schadenplatz.webp';
  }
  return u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/');
}
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (!mineUrl(u)) return;
  const own = u.origin === location.origin;
  e.respondWith(caches.open(CACHE).then(async c => {
    if (own) {
      // zuerst aus dem Netz (neuste Version), ohne Verbindung aus dem Zwischenspeicher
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
    }
    const hit = await c.match(r);
    const net = fetch(r).then(res => { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || Response.error();
  }));
});
