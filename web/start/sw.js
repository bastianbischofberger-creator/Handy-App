/* Service Worker der Startseite: macht sie offline verfügbar.
   Nach jedem Update der Dateien hier die Versionsnummer erhöhen. */
importScripts('../shared/fwoffline-sw.js'); // Offlinemodus: Kartenkacheln aus dem Gerät
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const CACHE = 'start-1.25.73';
const SHELL = ['../shared/fwmerge.js', '../shared/symbole/alarm.svg', '../shared/symbole/alarmeingang.svg', '../shared/symbole/alarmstufe.svg', '../shared/symbole/anleitungen.svg', '../shared/symbole/archiv.svg', '../shared/symbole/asue.svg', '../shared/symbole/aufgebot.svg', '../shared/symbole/bilder.svg', '../shared/symbole/checkliste.svg', '../shared/symbole/chemiewehr.svg', '../shared/symbole/einsatzleiter.svg', '../shared/symbole/einstellungen.svg', '../shared/symbole/elw.svg', '../shared/symbole/fahrtenbuch.svg', '../shared/symbole/funk.svg', '../shared/symbole/fu.svg', '../shared/symbole/fuehrung.svg', '../shared/symbole/gefahrgut.svg', '../shared/symbole/journal.svg', '../shared/symbole/kartendruck.svg', '../shared/symbole/lagekarte.svg', '../shared/symbole/maschinist.svg', '../shared/symbole/material.svg', '../shared/symbole/meldungen.svg', '../shared/symbole/mehrfach.svg', '../shared/symbole/mittel.svg', '../shared/symbole/plaene.svg', '../shared/symbole/rapport.svg', '../shared/symbole/route.svg', '../shared/symbole/schaden.svg', '../shared/symbole/schicht.svg', '../shared/symbole/strasse.svg', '../shared/symbole/teilen.svg', '../shared/symbole/wasser.svg', '../shared/symbole/wiki.svg', '../shared/fwoffline.js', '../shared/fwhintergrund.js', '../shared/fwdemo.js', '../shared/fwsandbox.js', '../shared/fwdemo-szenario.js', '../shared/fwcl.js', '../shared/fwmusterplaene.js', './', './index.html', './logo.png', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  '../asue/icon-192.png', '../mehrfach/icon-192.png', '../aufgebot/icon-192.png', '../vendor/leaflet/leaflet.js', '../vendor/leaflet/leaflet.css', '../asue/config.js', '../shared/fwui.js', '../shared/fwsync.js', '../shared/fwarchiv.js', '../shared/fwstatus.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('start-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Zuerst aus dem Netz (neuste Version), offline aus dem Cache. */
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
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
      const res = await timeout(net, hit ? (r.mode === 'navigate' ? 2000 : 1500) : 4000);
      if (res && res.ok) return res;
    } catch (err) { e.waitUntil(net.catch(() => {})); }
    if (hit) return hit;
    if (r.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  }));
});
