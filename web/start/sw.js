/* Service Worker der Startseite: macht sie offline verfügbar.
   Nach jedem Update der Dateien hier die Versionsnummer erhöhen. */
importScripts('../shared/fwoffline-sw.js'); // Offlinemodus: Kartenkacheln aus dem Gerät
const CACHE = 'start-1.25.20';
const SHELL = ['../shared/symbole/alarm.svg', '../shared/symbole/alarmstufe.svg', '../shared/symbole/anleitungen.svg', '../shared/symbole/archiv.svg', '../shared/symbole/asue.svg', '../shared/symbole/aufgebot.svg', '../shared/symbole/bilder.svg', '../shared/symbole/checkliste.svg', '../shared/symbole/einsatzleiter.svg', '../shared/symbole/einstellungen.svg', '../shared/symbole/elw.svg', '../shared/symbole/fahrtenbuch.svg', '../shared/symbole/fu.svg', '../shared/symbole/fuehrung.svg', '../shared/symbole/gefahrgut.svg', '../shared/symbole/journal.svg', '../shared/symbole/kartendruck.svg', '../shared/symbole/lagekarte.svg', '../shared/symbole/material.svg', '../shared/symbole/mehrfach.svg', '../shared/symbole/mittel.svg', '../shared/symbole/plaene.svg', '../shared/symbole/rapport.svg', '../shared/symbole/route.svg', '../shared/symbole/schaden.svg', '../shared/symbole/schicht.svg', '../shared/symbole/strasse.svg', '../shared/symbole/teilen.svg', '../shared/symbole/wasser.svg', '../shared/symbole/wiki.svg', '../shared/fwoffline.js', '../shared/fwhintergrund.js', '../shared/fwdemo.js', '../shared/fwdemo-szenario.js', '../shared/fwcl.js', '../shared/fwmusterplaene.js', './', './index.html', './logo.png', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  '../asue/icon-192.png', '../mehrfach/icon-192.png', '../aufgebot/icon-192.png', '../vendor/leaflet/leaflet.js', '../vendor/leaflet/leaflet.css', '../asue/config.js', '../shared/fwui.js', '../shared/fwsync.js', '../shared/fwarchiv.js'];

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
    try {
      const res = await fetch(r, { cache: 'no-cache' });
      if (res && res.ok) { c.put(r, res.clone()); return res; }
    } catch (err) {}
    const hit = await c.match(r, { ignoreSearch: true });
    if (hit) return hit;
    if (r.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  }));
});
