#!/usr/bin/env node
/* Ortung – Empfangsstelle für Handys mit der App «Traccar Client» (Bastian 2027-01-01: Test mit einem Handy).

   Was es tut:
   1. Nimmt die Positionen der Handys an (HTTP, Standard-Port 5055, gleiches Format wie ein Traccar-Server).
   2. Sucht zur Kennung des Handys das Fahrzeug: Einstellungen › Apps › Maschinist › «Ortung und Karte», Spalte «Handy-Kennung»
      (gespeichert in ad_state/ma-cfg.traccar). Unbekannte Kennungen werden nicht gezeigt, nur gemeldet.
   3. Schreibt den Standort GENAU wie die App Maschinist nach ad_state/ma-pos → erscheint auf Lagekarte, Depot- und ELW-Bildschirm.
      Es gelten dieselben Häkchen «Wann wird geortet» (Immer / Einsatz / Übung). Während eines offenen Einsatzes auch der Verlauf
      journale/{Einsatz}/ma_spur/{Fahrzeug}. Noch NICHT: automatisch «am Einsatzort» ins Journal (macht weiterhin die App Maschinist).
   4. Jede Minute ein Lebenszeichen nach ad_state/ortung_status (zeigt Einstellungen: «Empfangsstelle meldet sich», unbekannte Kennungen).

   Start:   node index.js             (liest .env im gleichen Ordner)
   Probe:   node index.js --trocken   (ohne Firebase: zeigt nur an, was ankommt – zum Ausprobieren)
   Anleitung: README.md */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { lesen } = require('./lesen.js');

const VERSION = '1.0.0';
const DIR = __dirname;
const log = (...a) => console.log(new Date().toISOString(), ...a);
(function envLaden() {
  const f = path.join(DIR, '.env'); if (!fs.existsSync(f)) return;
  for (const z of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = z.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (!m || z.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
})();
const E = process.env;
const TROCKEN = process.argv.includes('--trocken');
const PORT = +E.PORT || 5055;
const START = Date.now();

/* ---------- Firebase ---------- */
let db = null;
if (!TROCKEN) {
  if (!E.GOOGLE_APPLICATION_CREDENTIALS) { console.error('Fehlt in .env: GOOGLE_APPLICATION_CREDENTIALS (Datei des Firebase-Dienstkontos, siehe README.md). Zum Ausprobieren ohne Firebase: node index.js --trocken'); process.exit(2); }
  if (!path.isAbsolute(E.GOOGLE_APPLICATION_CREDENTIALS)) E.GOOGLE_APPLICATION_CREDENTIALS = path.join(DIR, E.GOOGLE_APPLICATION_CREDENTIALS);
  if (!fs.existsSync(E.GOOGLE_APPLICATION_CREDENTIALS)) { console.error('Dienstkonto-Datei nicht gefunden: ' + E.GOOGLE_APPLICATION_CREDENTIALS); process.exit(2); }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: E.FIREBASE_PROJECT || 'asue-e0f21' });
  db = getFirestore(); db.FV = FieldValue;
}
process.on('unhandledRejection', e => log('Fehler:', e && e.message ? e.message : e));

/* ---------- Einstellungen und Einsatz (wie shared/fwmaort.js und shared/fweinsatz.js) ---------- */
const S = { cfg: {}, einsatz: null, zuletzt: {}, unbekannt: {}, geraete: {}, anzahl: 0, fehler: '' };
const STD_G = { immer: false, einsatz: true, uebung: true, demo: true };
const erlaubt = (id, m) => { const g = ((S.cfg.geraete || {})[id]) || {}; const r = { ...STD_G, ...g }; return !!(r.immer || (m && r[m])); };
const modus = () => S.einsatz ? (S.einsatz.uebung ? 'uebung' : 'einsatz') : '';
const fahrzeug = k => { const x = (S.cfg.traccar || {})[k]; return x && typeof x === 'object' && x.id ? x : null; };
if (db) {
  db.doc('ad_state/ma-cfg').onSnapshot(d => { S.cfg = d.exists ? d.data() : {}; log('Einstellungen geladen:', Object.keys(S.cfg.traccar || {}).length, 'Handy-Kennung(en)'); }, e => { S.fehler = 'Einstellungen: ' + e.message; log(S.fehler); });
  // Offener Einsatz: der neuste, nicht geschlossen, frisch (gleiche Regel wie fweinsatz.js ohne Gerätewahl)
  db.collection('el_einsaetze').orderBy('t', 'desc').limit(15).onSnapshot(q => {
    const now = Date.now(), L = q.docs.map(d => ({ id: d.id, ...d.data() }));
    const o = L.find(x => !x.closed && x.t && now - x.t < 3 * 86400e3 && (now - x.t < 12 * 3600e3 || (x.upd && now - x.upd < 3 * 3600e3)));
    const alt = S.einsatz && S.einsatz.id; S.einsatz = o ? { id: o.id, uebung: !!o.uebung, bez: o.bez || '' } : null;
    if ((S.einsatz && S.einsatz.id) !== alt) log('Offener Einsatz:', S.einsatz ? S.einsatz.bez + ' (' + S.einsatz.id + ')' : 'keiner');
  }, e => log('Einsätze nicht lesbar:', e.message));
}

/* ---------- Position verarbeiten ---------- */
const dist = (a, b) => { const R = 6371e3, r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * R; };
async function verarbeiten(p) {
  S.anzahl++;
  const fz = fahrzeug(p.kennung), info = `${p.kennung}: ${p.lat}, ${p.lng} ±${p.acc} m` + (p.batt != null ? `, Akku ${p.batt} %` : '') + (p.laden ? ' (lädt)' : '');
  if (TROCKEN) { log('Position', info); return; }
  if (!fz) {
    if (!S.unbekannt[p.kennung]) log('Unbekannte Kennung', p.kennung, '– in Einstellungen › Apps › Maschinist › «Ortung und Karte» eintragen');
    S.unbekannt[p.kennung] = Date.now(); return;
  }
  S.geraete[p.kennung] = { t: p.t, fz: fz.id, name: fz.name || '', acc: p.acc, batt: p.batt, laden: p.laden, ein: Date.now() };
  const m = modus(), last = S.zuletzt[fz.id];
  if (last && p.t <= last.t) return;                                           // ältere Position (vom Handy nachgeschickt)
  if (!erlaubt(fz.id, m)) {
    if (!last || !last.aus) { S.zuletzt[fz.id] = { ...(last || {}), t: p.t, aus: true }; await db.doc('ad_state/ma-pos').set({ [fz.id]: { aus: true, t: Date.now(), by: 'Traccar' } }, { merge: true }); log(fz.name || fz.id, 'jetzt nicht gezeigt (Einstellung «Wann wird geortet»)'); }
    return;
  }
  // höchstens alle 10 Sek., bei Stillstand (< 25 m) alle 60 Sek. – schont die Gratis-Grenze von Firebase
  if (last && !last.aus && (p.t - last.t < 10000 || (p.t - last.t < 60000 && dist(last, p) < 25))) return;
  S.zuletzt[fz.id] = { lat: p.lat, lng: p.lng, t: p.t };
  const d = { lat: p.lat, lng: p.lng, acc: p.acc, t: p.t, name: fz.name || '', sym: fz.sym || '', by: 'Traccar', quelle: 'traccar', modus: m || 'immer' };
  if (p.batt != null) d.akku = p.batt;
  await db.doc('ad_state/ma-pos').set({ [fz.id]: d }, { merge: true });
  if (S.einsatz) db.doc(`journale/${S.einsatz.id}/ma_spur/${fz.id}`).set({ name: d.name, p: db.FV.arrayUnion({ lat: d.lat, lng: d.lng, t: d.t }) }, { merge: true }).catch(e => log('Verlauf:', e.message));
  log(fz.name || fz.id, info);
}

/* ---------- Lebenszeichen ---------- */
async function lebenszeichen() {
  if (!db) return;
  const now = Date.now();
  for (const [k, t] of Object.entries(S.unbekannt)) if (now - t > 24 * 3600e3) delete S.unbekannt[k];
  for (const [k, g] of Object.entries(S.geraete)) if (now - g.ein > 24 * 3600e3) delete S.geraete[k];
  try {
    await db.doc('ad_state/ortung_status').set({ t: now, start: START, version: VERSION, host: os.hostname().slice(0, 40), anzahl: S.anzahl,
      fehler: String(S.fehler || '').slice(0, 300), unbekannt: S.unbekannt, geraete: S.geraete });
  } catch (e) { log('Lebenszeichen nicht gesendet:', e.message); }
}

/* ---------- HTTP ---------- */
const server = http.createServer((req, res) => {
  const ende = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text || ''); };
  if (req.method === 'GET' && (req.url === '/' || req.url === '/favicon.ico')) return ende(200, 'Ortung Feuerwehr – Empfangsstelle läuft (Version ' + VERSION + ')');
  if (req.method !== 'GET' && req.method !== 'POST') return ende(405);
  const teile = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > 64 * 1024) { ende(413); req.destroy(); } else teile.push(c); });
  req.on('end', async () => {
    if (res.writableEnded) return;
    const p = lesen(req.method, req.url, req.headers['content-type'], Buffer.concat(teile));
    if (p.fehler) { if (p.fehler !== 'keine Position') log('Nicht gelesen:', p.fehler); return ende(p.fehler === 'keine Position' ? 200 : 400, p.fehler); }
    try { await verarbeiten(p); ende(200); }
    catch (e) { S.fehler = e.message; log('Nicht gespeichert:', e.message); ende(500); }      // Handy schickt später nochmals
  });
});
server.listen(PORT, () => log(`Ortung ${VERSION} wartet auf Port ${PORT}` + (TROCKEN ? ' (Probe ohne Firebase)' : '')));
if (db) { lebenszeichen(); setInterval(lebenszeichen, 60000); }
process.on('SIGTERM', () => { server.close(); lebenszeichen().finally(() => process.exit(0)); });
