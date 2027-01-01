/* Positionen der Handy-App «Traccar Client» lesen (Bastian 2027-01-01: «Handyapps, die einfach das GPS-Signal senden»).
   Traccar Client (gratis, iPhone + Android) sendet per HTTP an eine frei wählbare Adresse, im «OsmAnd»-Format:
     – neuere Versionen: POST mit JSON { device_id, location: { timestamp, coords: { latitude, longitude, accuracy, speed, heading }, battery: { level, is_charging } } }
     – ältere Versionen und andere Apps: Felder in der Adresse oder als Formular: id|deviceid, lat, lon|location=lat,lon, timestamp, accuracy, speed, bearing|heading, batt
   Gibt { kennung, lat, lng, acc, t, speed, batt, laden } zurück oder { fehler }. Ohne Zusatzpakete, damit es auch in Tests läuft. */
'use strict';
const zahl = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const kennungOk = s => typeof s === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(s.trim());
function zeit(v, jetzt) {
  if (v == null || v === '') return jetzt;
  let t = null;
  if (/^\d+(\.\d+)?$/.test(String(v))) { t = +v; if (t < 1e11) t *= 1000; }         // Sekunden oder Millisekunden
  else { const d = Date.parse(String(v).replace(' ', 'T')); if (!isNaN(d)) t = d; }
  if (t == null) return jetzt;
  return Math.min(t, jetzt);                                                          // Uhr des Handys vorgehend → jetzt
}
function lesen(methode, url, typ, body, jetzt) {
  jetzt = jetzt || Date.now();
  let p = {};
  try { p = Object.fromEntries(new URL(url, 'http://x').searchParams); } catch (e) {}
  const text = Buffer.isBuffer(body) ? body.toString('utf8') : String(body || '');
  if (methode === 'POST' && text.trim()) {
    if (/json/i.test(typ || '') || /^\s*[{[]/.test(text)) {
      let j; try { j = JSON.parse(text); } catch (e) { return { fehler: 'JSON nicht lesbar' }; }
      if (Array.isArray(j)) j = j[j.length - 1];                                     // mehrere auf einmal → die neueste
      const L = j && (j.location || j), c = (L && L.coords) || {};
      if (Array.isArray(L)) return lesen('POST', url, 'application/json', JSON.stringify({ device_id: j.device_id, location: L[L.length - 1] }), jetzt);
      const b = (L && L.battery) || {};
      const r = { kennung: String(j.device_id ?? j.id ?? p.id ?? p.deviceid ?? '').trim(), lat: zahl(c.latitude), lng: zahl(c.longitude),
        acc: zahl(c.accuracy), t: zeit(L && L.timestamp, jetzt), speed: zahl(c.speed), batt: zahl(b.level) != null ? Math.round(zahl(b.level) * 100) : null, laden: b.is_charging === true };
      return pruefen(r);
    }
    try { Object.assign(p, Object.fromEntries(new URLSearchParams(text))); } catch (e) {}
  }
  let lat = zahl(p.lat), lng = zahl(p.lon ?? p.lng);
  if ((lat == null || lng == null) && p.location) { const [a, b] = String(p.location).split(','); lat = zahl(a); lng = zahl(b); }
  return pruefen({ kennung: String(p.id ?? p.deviceid ?? '').trim(), lat, lng, acc: zahl(p.accuracy), t: zeit(p.timestamp, jetzt),
    speed: zahl(p.speed), batt: zahl(p.batt), laden: p.charge === 'true' });
}
function pruefen(r) {
  if (!kennungOk(r.kennung)) return { fehler: 'Kennung fehlt oder ungültig' };
  if (r.lat == null || r.lng == null || Math.abs(r.lat) > 90 || Math.abs(r.lng) > 180 || (r.lat === 0 && r.lng === 0)) return { fehler: 'keine Position', kennung: r.kennung };
  r.lat = +r.lat.toFixed(6); r.lng = +r.lng.toFixed(6); r.acc = r.acc != null ? Math.max(0, Math.round(r.acc)) : 0;
  return r;
}
module.exports = { lesen, kennungOk };
