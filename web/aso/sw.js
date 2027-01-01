/* Service Worker Ansicht «Offizier» der App Atemschutz (Programm aus ../einsatzleiter/): macht die App offline verfügbar.
   Nach jedem Update der App-Dateien hier die Versionsnummer erhöhen. */
importScripts('../shared/fwoffline-sw.js'); // Offlinemodus: Kartenkacheln aus dem Gerät
const CACHE = 'aso-1.77.0';
const SHELL = ['../shared/fwwerk.js', '../shared/fwdiktat.js', '../shared/fwstatus.js', '../shared/fwarchiv.js', '../shared/fwwache.js', '../schicht/plan.js', '../shared/fwoffline.js', '../shared/fwstamm.js', '../shared/lagetypen.js', '../shared/fwdemo.js', '../shared/fwsandbox.js', '../shared/fwdemo-szenario.js', '../shared/fwcl.js', '../shared/fwmusterplaene.js', './', './index.html', '../einsatzleiter/app.js', '../einsatzleiter/felder.js', '../einsatzleiter/logo.png', '../asue/manifest.webmanifest', '../asue/icon-192.png', '../asue/apple-touch-icon.png', '../shared/fwasansicht.js', '../shared/fwfunk.js', '../einsatzleiter/config.js', '../vendor/leaflet/leaflet.js', '../vendor/leaflet/leaflet.css', '../shared/fwsync.js', '../shared/fwui.js', '../shared/fwpinch.js', '../shared/fwhilfsbild.js', '../shared/fwkarte.js', '../shared/fwmatch.js', '../vendor/pdfjs/pdf.min.js', '../vendor/pdfjs/pdf.worker.min.js', '../shared/fwpend.js', '../vendor/qrcode-generator/qrcode.js', '../shared/fwverm.js', '../shared/fwmittel.js', '../shared/fwmaort.js', '../shared/fwrueck.js', '../shared/fwnach.js', '../shared/fwelw.js', '../shared/fwmayday.js', '../shared/fwfkt.js', '../bilder/foto.js'];
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const EXTRA = [];
const FBMODS = [FB + 'firebase-app.js', FB + 'firebase-auth.js', FB + 'firebase-firestore.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(EXTRA.map(u => fetch(u, { mode: 'no-cors' }).then(r => c.put(u, r)).catch(() => {})));
    await Promise.all(FBMODS.map(u => fetch(u).then(r => r.ok && c.put(u, r)).catch(() => {})));
  }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('aso-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const handled = u => u.origin === location.origin || u.hostname === 'cdnjs.cloudflare.com' || u.hostname === 'fonts.googleapis.com' ||
  u.hostname === 'fonts.gstatic.com' || (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/'));

/* Eigene Dateien: zuerst aus dem Netz (immer neuste Version), offline aus dem Cache.
   Fremde Bibliotheken (Firebase, Schriften): aus dem Cache, im Hintergrund aktualisieren. */
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (!handled(u)) return;
  const own = u.origin === location.origin;
  e.respondWith(caches.open(CACHE).then(async c => {
    if (own) {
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
      if (r.mode === 'navigate') return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      return Response.error();
    }
    const hit = await c.match(r);
    const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || Response.error();
  }));
});
