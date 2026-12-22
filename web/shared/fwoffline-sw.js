/* Für die Service Worker der Feuerwehr-Apps (importScripts('../shared/fwoffline-sw.js') zuoberst im sw.js).
   Kartenkacheln von swisstopo: liegen sie im Offlinemodus-Speicher (Caches «fw-karten», «fw-karten-e-…», siehe
   shared/fwoffline.js), kommen sie von dort, sonst normal aus dem Internet. Ohne Internet und ohne gespeicherte Kachel
   wird die nächstgröbere gespeicherte Stufe vergrössert (bis 5 Stufen), damit die Karte nicht grau bleibt.
   Hier wird nichts gespeichert. self.fwKachel(request, weiter) für Service Worker mit eigener Kachel-Logik (mehrfach). */
(function () {
  const RE = /^(.*\/3857\/)(\d+)\/(\d+)\/(\d+)(\.\w+)$/;
  const mine = n => n === 'fw-karten' || n.startsWith('fw-karten-e-');
  async function find(url) {
    const names = (await caches.keys()).filter(mine);
    // neuster Einsatz zuerst, dann Einsatzgebiet
    names.sort((a, b) => (a === 'fw-karten') - (b === 'fw-karten') || (a < b ? 1 : -1));
    for (const n of names) { const hit = await (await caches.open(n)).match(url, { ignoreVary: true }); if (hit) return hit; }
    return null;
  }
  async function groeber(url) {
    const u = new URL(url), m = u.pathname.match(RE);
    if (!m || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
    const z = +m[2], x = +m[3], y = +m[4];
    for (let d = 1; d <= 5 && z - d >= 0; d++) {
      const px = x >> d, py = y >> d;
      u.pathname = m[1] + (z - d) + '/' + px + '/' + py + m[5];
      const hit = await find(u.href);
      if (!hit) continue;
      try {
        const bmp = await createImageBitmap(await hit.blob());
        const s = bmp.width / Math.pow(2, d), cv = new OffscreenCanvas(256, 256), ctx = cv.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, (x - (px << d)) * s, (y - (py << d)) * s, s, s, 0, 0, 256, 256);
        const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
        return new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } });
      } catch (e) { return null; }
    }
    return null;
  }
  async function antwort(r, weiter) {
    try { const hit = await find(r.url); if (hit) return hit; } catch (e) {}
    let res = null;
    try { res = await (weiter ? weiter() : fetch(r)); } catch (e) { res = null; }
    if (res && res.type !== 'error') return res;
    return (await groeber(r.url).catch(() => null)) || res || Response.error();
  }
  self.fwKachel = antwort;
  self.addEventListener('fetch', e => {
    const r = e.request;
    if (r.method !== 'GET' || self.fwKachelEigen) return;
    let u; try { u = new URL(r.url); } catch (x) { return; }
    if (u.hostname !== 'wmts.geo.admin.ch') return;
    e.respondWith(antwort(r));
  });
})();
