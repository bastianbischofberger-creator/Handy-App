/* Offlinemodus der Feuerwehr-Apps (Einstellungen › 6 · Dieses Gerät › Offlinemodus).
   Gilt nur für das Gerät, auf dem er eingeschaltet ist (localStorage «fw-offline»).

   Stufe 1 «Vorrat» (Knopf «Jetzt laden», danach von selbst alle 12 Std., wenn eine App mit Konto offen ist):
     apps       alle Apps und die Lagekarte starten ohne Internet (Service Worker jeder App registrieren)
     grunddaten Feuerwehr, Personen, Fahrzeuge, Geräte, Funkkanäle (Firestore-Zwischenspeicher + fw-stammdaten/fw-plattform)
     wissen     Checklisten, Strassenrettung (Originalseiten), RTL Wiki (mit Anhängen); Gefahrgut ist schon in der App
     plaene     alle Einsatzpläne mit PDF → Cache «fw-offline-daten» (über Firestore-REST, nicht im SDK-Speicher,
                der sonst bei grossen PDFs aufgeräumt würde). Die App Einsatzpläne liest zuerst von dort (FWOffline.planPdf).
     karte      Luftbild + Landeskarte über den gewählten Gemeinden bis zur gewählten Stufe → Cache «fw-karten»
   Stufe 2 «Beim Alarm» (alarm): sobald ein Einsatz mit Standort auf dem Gerät ist (fw-einsatz oder Einsatzleiter),
     Luftbild bis Stufe 19 und Landeskarte bis 18 im Umkreis → Cache «fw-karten-e-<Zeit>» (die 3 neusten bleiben),
     dann die Pläne, nächste zuerst.
   Die Service Worker holen Kacheln aus allen Caches (shared/fwoffline-sw.js) und vergrössern ohne Internet die gröbere Stufe.
   Fair Use geo.admin.ch: nur gewählte Gebiete, gebremst (höchstens 6 gleichzeitig, 15 pro Sekunde), keine ganze Schweiz.
   Ein iPad lädt nichts, solange keine App offen ist: darum der Vorrat, und beim Alarm eine App offen lassen bis «Offline bereit ✓». */
(function () {
'use strict';
if (window.FWOffline) return;
const SRC = (document.currentScript && document.currentScript.src) || location.href;
const BASE = new URL('../', SRC).href;                 // …/Handy-App/
const KEY = 'fw-offline', GKEY = 'fw-offline-gebiet';
const TILES = 'fw-karten', ETILES = 'fw-karten-e-', DATA = 'fw-offline-daten';
const PROJECT = 'asue-e0f21';
const REST = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/';
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const FB = { apiKey: 'AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw', authDomain: 'asue-e0f21.firebaseapp.com', projectId: PROJECT,
  storageBucket: 'asue-e0f21.firebasestorage.app', messagingSenderId: '699558716705', appId: '1:699558716705:web:71049c0b29ef0d4b160a60' };
const LB = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg';
const LK = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg';
const PARALLEL = 6, PER_SEC = 15, LB_KB = 25, LK_KB = 18;
// Feuerwehr-Apps mit eigenem Service Worker (nicht: arbeitszeit = anderes Projekt, privat = Polizei)
const APPS = ['start', 'einsatzleiter', 'fu', 'asue', 'aso', 'journal', 'bilder', 'checkliste', 'plaene', 'strasse', 'gefahrgut', 'chemiewehr', 'wiki', 'anleitungen',
  'mehrfach', 'mittel', 'alarmstufe', 'fuehrung', 'rapport', 'route', 'wasser', 'maschinist', 'alarm', 'elw', 'aufgebot', 'schicht', 'schaden', 'teilen', 'funk', 'fahrtenbuch', 'material', 'archiv', 'einstellungen'];
const TEILE = [
  { id: 'apps', name: 'Apps ohne Internet öffnen', info: 'Alle Feuerwehr-Apps und die Lagekarte starten auch ohne Internet.' },
  { id: 'grunddaten', name: 'Grunddaten', info: 'Feuerwehr, Personen, Fahrzeuge, Geräte, Funkkanäle und Standard-Distanz der Pläne.' },
  { id: 'wissen', name: 'Checklisten, Strassenrettung, Gefahrgut, RTL Wiki', info: 'Alle Checklisten, die Originalseiten der Strassenrettung und alle Wiki-Artikel mit Anhängen.' },
  { id: 'plaene', name: 'Einsatzpläne mit PDF', info: 'Alle Pläne mit ihren PDF. Neue und geänderte Pläne kommen von selbst dazu.' },
  { id: 'karte', name: 'Karte Einsatzgebiet', info: 'Luftbild und Landeskarte über den gewählten Gemeinden.' },
  { id: 'alarm', name: 'Beim Alarm: Umgebung des Einsatzorts', info: 'Sobald ein Einsatz mit Adresse da ist: Luftbild in voller Schärfe und Landeskarte rund um den Einsatzort, dann die Pläne, die nächsten zuerst.' }
];
const STUFEN = [
  { z: 16, name: 'Quartier', hint: 'Häuser erkennbar' },
  { z: 17, name: 'Strasse', hint: 'Einfahrten, Hauseingänge' },
  { z: 18, name: 'Gebäude', hint: 'Details wie Autos, Hydranten' },
  { z: 19, name: 'Sehr fein', hint: 'Luftbild fast volle Schärfe' }
];
const RADIEN = [500, 1000, 2000];
const DEF = () => ({ on: false, teile: { apps: true, grunddaten: true, wissen: true, plaene: true, karte: true, alarm: true },
  stufe: 18, radius: 1000, gemeinden: ['Rheineck', 'Thal', 'Lutzenberg'], stand: {}, alarm: null, vorrat: 0 });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const demo = () => !!(window.FWDemo && window.FWDemo.on);

function get() { const s = Object.assign(DEF(), lsGet(KEY, {})); s.teile = Object.assign(DEF().teile, s.teile || {}); s.stand = s.stand || {}; return s; }
function set(patch) { const s = Object.assign(get(), patch); lsSet(KEY, s); emit(); return s; }
function stand(teil, v) { const s = get(); s.stand[teil] = Object.assign({ t: Date.now() }, v); lsSet(KEY, s); emit(); }
const ein = teil => { const s = get(); return s.on && !!s.teile[teil]; };

/* ---------- Ereignis für die Anzeige ---------- */
let lauf = null;            // { art: 'vorrat'|'alarm', teil, txt, done, total, bytes, fehl, stop }
let emitT = 0;
function emit() { const n = Date.now(); if (n - emitT < 250) { clearTimeout(emit.t); emit.t = setTimeout(emit, 260); return; } emitT = n; try { window.dispatchEvent(new CustomEvent('fw-offline')); } catch (e) {} }

/* ---------- Geometrie (Web-Mercator 0…1), wie in privat/offline.js ---------- */
const mx = lon => (lon + 180) / 360;
const my = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
function edgesOf(rings) {
  const e = [];
  rings.forEach(ring => { for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; e.push([mx(a[1]), my(a[0]), mx(b[1]), my(b[0])]); } });
  return e;
}
function segHits(s, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1; const dx = s[2] - s[0], dy = s[3] - s[1];
  const p = [-dx, dx, -dy, dy], q = [s[0] - x0, x1 - s[0], s[1] - y0, y1 - s[1]];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}
function inside(edges, x, y) { let c = false; for (const s of edges) if ((s[1] > y) !== (s[3] > y) && x < (s[2] - s[0]) * (y - s[1]) / (s[3] - s[1]) + s[0]) c = !c; return c; }
// Kacheln zMin…zMax, die die Ringe berühren. cb(z,x,y); ohne cb nur zählen.
function walk(rings, zMin, zMax, cb) {
  const all = edgesOf(rings), counts = {};
  for (let z = zMin; z <= zMax; z++) counts[z] = 0;
  (function rec(z, x, y, edges, full) {
    const n = Math.pow(2, z);
    if (!full) {
      const x0 = x / n, y0 = y / n, x1 = (x + 1) / n, y1 = (y + 1) / n;
      const hit = edges.filter(s => segHits(s, x0, y0, x1, y1));
      if (!hit.length) { if (!inside(all, (x + 0.5) / n, (y + 0.5) / n)) return; full = true; }
      edges = hit;
    }
    if (full && !cb) { for (let k = Math.max(z, zMin); k <= zMax; k++) counts[k] += Math.pow(4, k - z); return; }
    if (z >= zMin) { counts[z]++; if (cb) cb(z, x, y); }
    if (z < zMax) for (let i = 0; i < 4; i++) rec(z + 1, x * 2 + (i & 1), y * 2 + (i >> 1), edges, full);
  })(0, 0, 0, all, false);
  return counts;
}
const sum = c => Object.values(c).reduce((a, b) => a + b, 0);
function kreis(lat, lng, r) {
  const ring = [], ky = r / 111320, kx = r / (111320 * Math.cos(lat * Math.PI / 180));
  for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI; ring.push([lat + ky * Math.sin(a), lng + kx * Math.cos(a)]); }
  return [ring];
}
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let max = 0, idx = -1;
    const [ay, ax] = pts[a], [by, bx] = pts[b], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][1] - ax) - dx * (pts[i][0] - ay)) / len; if (d > max) { max = d; idx = i; } }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplify(ring, tol) {
  const pts = ring.slice();
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 5) return pts;
  let far = 0, fd = -1;
  pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; far = i; } });
  return dp(pts.slice(0, far + 1), tol).concat(dp(pts.slice(far).concat([pts[0]]), tol).slice(1, -1));
}

/* ---------- Gemeinden (Umriss von swisstopo, einmal holen und merken) ---------- */
const SEARCH = 'https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&sr=4326&origins=gg25&limit=8&searchText=';
const GLAYER = 'ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill';
const clean = l => String(l || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function suche(q) {
  const j = await withTimeout(fetch(SEARCH + encodeURIComponent(q)).then(r => r.json()), 10000);
  return (j.results || []).map(r => r.attrs).filter(a => a && a.origin === 'gg25' && a.featureId != null).map(a => ({ name: clean(a.label), id: a.featureId }));
}
const gName = n => clean(n).replace(/\s*\([A-Z]{2}\)$/, '');
async function umriss(name, id) {
  const G = lsGet(GKEY, {});
  if (G[name] && G[name].rings) return G[name];
  if (id == null) {
    const l = await suche(name);
    const hit = l.find(a => gName(a.name).toLowerCase() === gName(name).toLowerCase()) || l[0];
    if (!hit) throw new Error('Gemeinde «' + name + '» nicht gefunden');
    id = hit.id;
  }
  const url = 'https://api3.geo.admin.ch/rest/services/api/MapServer/' + GLAYER + '/' + encodeURIComponent(id) + '?geometryFormat=geojson&sr=4326';
  const j = await withTimeout(fetch(url).then(r => r.json()), 20000);
  const g = (j.feature || j).geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates, rings = [];
  polys.forEach(p => p.forEach(ring => { const s = simplify(ring.map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]), 0.0001); if (s.length >= 3) rings.push(s); }));
  if (!rings.length) throw new Error('Umriss leer');
  G[name] = { id, rings }; lsSet(GKEY, G);
  return G[name];
}
async function gebietRings() {
  const out = [];
  for (const n of get().gemeinden) out.push(...(await umriss(n)).rings);
  return out;
}
function gebietRingsCached() {
  const G = lsGet(GKEY, {}), out = []; let fehlt = 0;
  for (const n of get().gemeinden) { if (G[n] && G[n].rings) out.push(...G[n].rings); else fehlt++; }
  return { rings: out, fehlt };
}
// Schätzung: Anzahl Kacheln und MB für eine Stufe
function schaetzung(rings, stufe) {
  if (!rings.length) return { n: 0, mb: 0 };
  const lb = sum(walk(rings, 8, stufe)), lk = sum(walk(rings, 8, Math.min(stufe, 18)));
  return { n: lb + lk, mb: Math.round((lb * LB_KB + lk * LK_KB) / 1000) };
}

/* ---------- Kacheln laden (gebremst) ---------- */
const fill = (t, z, x, y) => t.replace('{z}', z).replace('{x}', x).replace('{y}', y);
function urls(rings, lbMax, lkMax, zMin, center) {
  const out = [];
  const add = (t, zA, zB) => {
    for (let z = zA; z <= zB; z++) {
      const l = []; walk(rings, z, z, (zz, x, y) => l.push([x, y]));
      if (center) { const n = Math.pow(2, z), cx = mx(center[1]) * n, cy = my(center[0]) * n; l.sort((a, b) => Math.hypot(a[0] + .5 - cx, a[1] + .5 - cy) - Math.hypot(b[0] + .5 - cx, b[1] + .5 - cy)); }
      l.forEach(([x, y]) => out.push(fill(t, z, x, y)));
    }
  };
  // Wichtiges zuerst: Landeskarte und Luftbild bis 18, dann die feinste Luftbild-Stufe
  add(LK, zMin, lkMax); add(LB, zMin, Math.min(lbMax, 18)); if (lbMax > 18) add(LB, 19, lbMax);
  return out;
}
async function kacheln(cacheName, list, L) {
  const c = await caches.open(cacheName), g = cacheName === TILES ? null : await caches.open(TILES);
  let next = 0, tick = Date.now(), n = 0;
  L.total += list.length; emit();
  const worker = async () => {
    while (!L.stop && next < list.length) {
      const u = list[next++];
      try {
        const hit = (await c.match(u, { ignoreVary: true })) || (g && await g.match(u, { ignoreVary: true }));
        if (hit) { L.done++;   // schon da (hier oder im Einsatzgebiet)
          L.bytes += +(hit.headers.get('content-length') || 0) || LB_KB * 1000; emit(); continue; }
        if (Date.now() - tick >= 1000) { tick = Date.now(); n = 0; }
        if (++n > PER_SEC) await sleep(Math.max(5, 1000 - (Date.now() - tick) + 5));
        let r = null;
        for (let i = 0; i < 2 && !r; i++) { try { r = await withTimeout(fetch(u, { mode: 'cors' }), 20000); } catch (e) { await sleep(800); } }
        if (r && r.ok) {
          const b = await r.blob(); L.bytes += b.size;
          await c.put(u, new Response(b, { headers: { 'Content-Type': r.headers.get('content-type') || 'image/jpeg', 'Content-Length': String(b.size) } }));
        } else if (!r || (r.status !== 404 && r.status !== 204 && r.status !== 400)) L.fehl++;
      } catch (e) {
        L.fehl++;
        if (e && e.name === 'QuotaExceededError') { L.stop = true; L.voll = true; }
      }
      L.done++; emit();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

/* ---------- Konto (für Pläne über REST) ---------- */
async function token(init) {
  if (demo()) return null;
  try {
    const [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]);
    let apps = appM.getApps();
    if (!apps.length && init) apps = [appM.initializeApp(FB)];
    for (const app of apps) {
      if (app.options.projectId !== PROJECT) continue;
      let au; try { au = A.getAuth(app); } catch (e) { continue; }
      if (au.authStateReady) await Promise.race([au.authStateReady(), sleep(5000)]);
      const u = au.currentUser;
      if (u && !u.isAnonymous) return await u.getIdToken();
    }
  } catch (e) {}
  return null;
}
const val = f => f == null ? null : 'stringValue' in f ? f.stringValue : 'integerValue' in f ? +f.integerValue : 'doubleValue' in f ? f.doubleValue
  : 'booleanValue' in f ? f.booleanValue : 'mapValue' in f ? obj(f.mapValue.fields || {}) : 'arrayValue' in f ? (f.arrayValue.values || []).map(val) : null;
const obj = fl => { const o = {}; for (const k in fl) o[k] = val(fl[k]); return o; };
async function restList(path, tok, mask) {
  let out = [], pt = '';
  do {
    const u = REST + path + '?pageSize=300' + (mask ? mask.map(m => '&mask.fieldPaths=' + m).join('') : '') + (pt ? '&pageToken=' + encodeURIComponent(pt) : '');
    const r = await withTimeout(fetch(u, { headers: { Authorization: 'Bearer ' + tok } }), 30000);
    if (!r.ok) throw Object.assign(new Error('REST ' + r.status), { status: r.status });
    const j = await r.json(); out = out.concat(j.documents || []); pt = j.nextPageToken || '';
  } while (pt);
  return out.map(d => Object.assign({ id: d.name.split('/').pop() }, obj(d.fields || {})));
}

/* ---------- Einsatzpläne ---------- */
/* Ein Plan kann mehrere PDF haben (o.pdfs, Bastian 2026-12-22); alte Pläne nur o.pdf. Je PDF ein eigener Eintrag im Speicher. */
const planDocs = o => (o && o.pdfs && o.pdfs.length) ? o.pdfs : (o && o.pdf ? [o.pdf] : []);
const planKey = (id, d) => BASE + 'offline/plan/' + encodeURIComponent(id) + (d && d.v ? '/' + encodeURIComponent(d.v) : '') + '.pdf';
const planVer = (o, d) => String((d && d.v) || o.upd || 0);
async function planPdf(o, d) {
  try {
    d = d || (o && o.pdf); if (!o || !d) return null;
    const r = await caches.match(planKey(o.id, d), { ignoreVary: true });
    if (r && r.headers.get('X-FW-V') === planVer(o, d)) return await r.blob();
  } catch (e) {}
  return null;
}
function b64blob(b64) { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Blob([u8], { type: 'application/pdf' }); }
// center [lat,lng]: nächste zuerst; nurR: nur Pläne in diesem Umkreis (m)
async function plaene(tok, L, center, nurR) {
  const list = await restList('pl_objekte', tok, ['name', 'pdf', 'pdfs', 'upd', 'lat', 'lng']);
  let todo = list.filter(o => planDocs(o).length);
  const d = o => (center && o.lat != null) ? Math.hypot((o.lng - center[1]) * 111320 * Math.cos(center[0] * Math.PI / 180), (o.lat - center[0]) * 111320) : 1e9;
  if (center) todo.sort((a, b) => d(a) - d(b));
  if (nurR) todo = todo.filter(o => d(o) <= nurR);
  const c = await caches.open(DATA);
  if (!nurR) { // gelöschte Pläne auch hier entfernen
    const ids = new Set(list.flatMap(o => planDocs(o).map(d => planKey(o.id, d))));
    for (const k of await c.keys()) if (k.url.includes('/offline/plan/') && !ids.has(k.url)) await c.delete(k);
  }
  L.total += todo.length; emit();
  let n = 0, bytes = 0;
  for (const o of todo) {
    if (L.stop) break;
    L.txt = 'Plan «' + (o.name || o.id) + '»';
    try {
      let ch = null, neu = false;
      for (const dm of planDocs(o)) {
        const have = await c.match(planKey(o.id, dm));
        if (have && have.headers.get('X-FW-V') === planVer(o, dm)) { bytes += +(have.headers.get('content-length') || 0); continue; }
        if (!ch) ch = await restList('pl_objekte/' + encodeURIComponent(o.id) + '/chunks', tok);
        const mine = dm.v ? ch.filter(x => String(x.v) === String(dm.v)) : ch;
        if (mine.length < (dm.n || 1)) throw new Error('unvollständig');
        const blob = b64blob(mine.sort((a, b) => a.id < b.id ? -1 : 1).map(x => x.d || '').join(''));
        await c.put(planKey(o.id, dm), new Response(blob, { headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(blob.size), 'X-FW-V': planVer(o, dm) } }));
        bytes += blob.size; neu = true;
      }
      n++;
      // App Einsatzpläne: Liste zeigt «offline verfügbar»
      if (neu) { const off = lsGet('pl-offline', {}); off[o.id] = o.upd; lsSet('pl-offline', off); }
    } catch (e) { L.fehl++; if (e && e.name === 'QuotaExceededError') { L.stop = true; L.voll = true; } }
    L.done++; emit();
  }
  return { n, von: todo.length, bytes };
}

/* ---------- Apps (Service Worker) ---------- */
async function apps(L) {
  if (!('serviceWorker' in navigator)) throw new Error('Dieser Browser kann keine Offline-Apps');
  const list = [{ sw: BASE + 'sw.js', scope: BASE }].concat(APPS.map(a => ({ sw: BASE + a + '/sw.js', scope: BASE + a + '/' })));
  L.total += list.length; emit();
  let ok = 0;
  for (const x of list) {
    if (L.stop) break;
    try {
      const reg = await navigator.serviceWorker.register(x.sw, { scope: x.scope });
      const w = reg.installing || reg.waiting;
      if (w) await Promise.race([new Promise(res => { const f = () => { if (w.state === 'activated' || w.state === 'redundant') res(); }; w.addEventListener('statechange', f); f(); }), sleep(30000)]);
      if (reg.active || (w && w.state === 'activated')) ok++; else L.fehl++;
    } catch (e) { L.fehl++; }
    L.done++; emit();
  }
  return { n: ok, von: list.length };
}

/* ---------- Grunddaten und Wissen (Firestore-Zwischenspeicher, gilt für alle Apps mit dem gleichen Konto) ---------- */
async function grunddaten(F, fs, L) {
  L.total += 4; emit();
  const one = async (p, cb) => { try { const d = await withTimeout(F.getDocFromServer(F.doc(fs, ...p)), 20000); if (cb && d.exists()) cb(d.data()); } catch (e) { L.fehl++; } L.done++; emit(); };
  await one(['config', 'stammdaten'], v => { if (window.FWStamm && v.init) FWStamm.write(v); });
  await one(['config', 'plattform'], v => { if (window.FWPlattform) FWPlattform.write(v); });
  await one(['config', 'plaene'], v => { if (window.FWPlattform && FWPlattform.setPlanDef) FWPlattform.setPlanDef(v.radius); });
  await one(['config', 'funk'], v => { if (window.FWFunk) FWFunk.write(v); else try { localStorage.setItem('fw-funk', JSON.stringify({ polycom: v.polycom || [], florian: v.florian || [] })); } catch (e) {} });
}
async function wissen(F, fs, L) {
  const coll = async (path, label) => { L.txt = label; try { const q = await withTimeout(F.getDocsFromServer(F.collection(fs, ...path)), 60000); return q.docs; } catch (e) { if (!(e && e.code === 'permission-denied')) L.fehl++; return []; } };
  L.total += 4; emit();
  await coll(['cl_vorlagen'], 'Checklisten'); L.done++; emit();
  await coll(['sr_heft'], 'Strassenrettung'); L.done++; emit();
  const art = await coll(['wiki_artikel'], 'RTL Wiki'); L.done++; emit();
  L.total += art.length; emit();
  for (const a of art) { if (L.stop) break; if ((a.data().anh || []).length) { await coll(['wiki_artikel', a.id, 'dateien'], 'Wiki-Anhänge'); await coll(['wiki_artikel', a.id, 'texte'], 'Wiki-Suchtext'); } L.done++; emit(); }
  await coll(['pl_objekte'], 'Liste der Einsatzpläne'); L.done++; emit();
}

/* ---------- Ablauf ---------- */
let busy = null, wake = null;
async function wakeOn() { try { if (navigator.wakeLock && !wake) wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
function wakeOff() { try { if (wake) wake.release(); } catch (e) {} wake = null; }
function neu(art) { return { art, teil: '', txt: '', done: 0, total: 0, bytes: 0, fehl: 0, stop: false, t0: Date.now() }; }
async function persist() { try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {} }

// Stufe 1. ctx = { F, fs } (Firestore der App, für Grunddaten und Wissen), nur = ['plaene', …] (sonst alle eingeschalteten)
async function vorrat(ctx, nur) {
  if (busy) return busy;
  const s = get(); if (!s.on || demo()) return null;
  const L = lauf = neu('vorrat'); wakeOn(); persist();
  busy = (async () => {
    const teile = TEILE.map(t => t.id).filter(t => t !== 'alarm' && s.teile[t] && (!nur || nur.includes(t)));
    for (const t of teile) {
      if (L.stop) break;
      L.teil = t; L.txt = TEILE.find(x => x.id === t).name; const f0 = L.fehl; emit();
      try {
        if (!navigator.onLine) { stand(t, { ok: false, txt: 'Kein Internet' }); continue; }
        if (t === 'apps') { const r = await apps(L); stand(t, { ok: r.n === r.von, txt: r.n + ' von ' + r.von + ' Apps bereit' }); }
        if (t === 'grunddaten' || t === 'wissen') {
          if (!ctx || !ctx.F || !ctx.fs) continue;   // nur aus einer App mit Firestore (z. B. Einstellungen, Einsatzleiter)
          if (t === 'grunddaten') await grunddaten(ctx.F, ctx.fs, L); else await wissen(ctx.F, ctx.fs, L);
          stand(t, { ok: L.fehl === f0, txt: L.fehl === f0 ? 'Geladen' : 'Teilweise geladen – nochmals versuchen' });
        }
        if (t === 'plaene') {
          const tok = await token(true);
          if (!tok) { stand(t, { ok: false, txt: 'Zuerst in einer App anmelden' }); continue; }
          const r = await plaene(tok, L);
          stand(t, { ok: r.n === r.von, txt: r.n + ' von ' + r.von + ' Plänen mit PDF', bytes: r.bytes });
        }
        if (t === 'karte') {
          L.txt = 'Gemeinden werden gesucht …'; emit();
          const rings = await gebietRings(), st = get().stufe;
          if (!rings.length) { stand(t, { ok: false, txt: 'Keine Gemeinde gewählt' }); continue; }
          const b0 = L.bytes; L.txt = 'Karte Einsatzgebiet';
          await kacheln(TILES, urls(rings, st, Math.min(st, 18), 8), L);
          stand(t, { ok: L.fehl === f0 && !L.stop, txt: (L.stop ? 'Angehalten' : L.fehl > f0 ? (L.fehl - f0) + ' Kartenstücke fehlen' : 'Bis Stufe «' + (STUFEN.find(x => x.z === st) || {}).name + '»') + ' · ' + get().gemeinden.join(', '), bytes: L.bytes - b0, stufe: st, gem: get().gemeinden.join('|') });
        }
      } catch (e) { stand(t, { ok: false, txt: 'Fehler: ' + (e && e.message || e) }); }
    }
    if (!L.stop) set({ vorrat: Date.now() });
    L.ende = Date.now(); lauf = L.voll ? Object.assign(L, { txt: 'Speicher voll' }) : null; wakeOff(); busy = null; emit();
  })();
  return busy;
}

// Stufe 2: e = { t, lat, lng, adr, bez }
const aKey = e => e && e.lat != null ? String(e.t || '') + '@' + (+e.lat).toFixed(5) + ',' + (+e.lng).toFixed(5) : '';
let alarmBusy = null;
async function einsatz(e, force) {
  if (!e || e.lat == null || !ein('alarm') || demo()) return null;
  const k = aKey(e), s = get();
  if (!force && s.alarm && s.alarm.key === k && s.alarm.ok) return null;
  if (alarmBusy) { if (alarmBusy.key === k) return alarmBusy.p; lauf && lauf.art === 'alarm' && (lauf.stop = true); await alarmBusy.p.catch(() => {}); }
  if (busy && lauf && lauf.art === 'vorrat') { lauf.stop = true; await busy.catch(() => {}); }   // Alarm geht vor
  if (!navigator.onLine) { set({ alarm: { key: k, adr: e.adr || '', t: Date.now(), ok: false, txt: 'Kein Internet – nur der Vorrat ist da' } }); return null; }
  const L = lauf = neu('alarm'); L.txt = 'Karte um den Einsatzort'; wakeOn(); persist();
  set({ alarm: { key: k, adr: e.adr || '', t: Date.now(), ok: false, txt: 'Wird geladen …' } });
  const p = (async () => {
    const r = get().radius || 1000, center = [+e.lat, +e.lng];
    const name = ETILES + (e.t || Date.now());
    try {
      await kacheln(name, urls(kreis(center[0], center[1], r), 19, 18, 11, center), L);
      // die 3 neusten Einsätze behalten
      const ks = (await caches.keys()).filter(n => n.startsWith(ETILES)).sort().reverse();
      for (const n of ks.slice(3)) if (n !== name) await caches.delete(n);
    } catch (x) { L.fehl++; }
    const kFehl = L.fehl;
    let pl = null;
    if (!L.stop && (ein('plaene') || ein('alarm'))) {
      L.txt = 'Einsatzpläne'; emit();
      const tok = await token(true);
      if (tok) { try { pl = await plaene(tok, L, center, ein('plaene') ? 0 : r + 500); } catch (x) { L.fehl++; } }
    }
    const ok = !L.stop && kFehl === 0;
    set({ alarm: { key: k, adr: e.adr || '', t: Date.now(), ok, kb: Math.round(L.bytes / 1000), plaene: pl ? pl.n : null,
      txt: L.voll ? 'Speicher voll' : L.stop ? 'Unterbrochen' : kFehl ? kFehl + ' Kartenstücke fehlen' : 'Karte ' + (r >= 1000 ? r / 1000 + ' km' : r + ' m') + ' um den Einsatzort' + (pl ? ', ' + pl.n + ' Pläne' : '') } });
    lauf = null; wakeOff(); alarmBusy = null; emit();
  })();
  alarmBusy = { key: k, p };
  return p;
}
function stop() { if (lauf) { lauf.stop = true; emit(); } }

/* ---------- Löschen ---------- */
async function loeschen(teil) {
  if (teil === 'karte') { await caches.delete(TILES); stand('karte', { ok: false, txt: 'Gelöscht', bytes: 0 }); }
  if (teil === 'alarm') { for (const n of await caches.keys()) if (n.startsWith(ETILES)) await caches.delete(n); set({ alarm: null }); }
  if (teil === 'plaene') {
    const c = await caches.open(DATA);
    for (const k of await c.keys()) if (k.url.includes('/offline/plan/')) await c.delete(k);
    stand('plaene', { ok: false, txt: 'Gelöscht', bytes: 0 });
  }
  emit();
}
async function speicher() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch (e) { return null; } }

/* ---------- Kurzanzeige (z. B. Startseite beim Einsatz) ---------- */
function kurz(e) {
  const s = get();
  if (!s.on) return null;
  if (lauf && lauf.art === 'alarm') return { cls: 'run', txt: 'Offline wird vorbereitet … ' + (lauf.total ? Math.floor(lauf.done / lauf.total * 100) : 0) + ' % · App offen lassen' };
  if (e && e.lat != null && s.teile.alarm) {
    const a = s.alarm;
    if (a && a.key === aKey(e)) return a.ok ? { cls: 'ok', txt: 'Offline bereit ✓ · ' + a.txt } : { cls: 'warn', txt: 'Offline unvollständig: ' + a.txt };
    return { cls: 'warn', txt: 'Offline noch nicht vorbereitet' };
  }
  if (lauf) return { cls: 'run', txt: 'Offline-Vorrat wird geladen … ' + (lauf.total ? Math.floor(lauf.done / lauf.total * 100) : 0) + ' %' };
  return s.vorrat ? { cls: 'ok', txt: 'Offline-Vorrat ✓' } : { cls: 'warn', txt: 'Offline-Vorrat noch nicht geladen' };
}

/* ---------- Von selbst ---------- */
const fwEinsatz = () => { const e = lsGet('fw-einsatz', null); return e && e.bez ? e : null; };
function check() {
  if (demo() || !get().on || !navigator.onLine) return;
  const e = fwEinsatz();
  if (e && e.lat != null && ein('alarm')) einsatz(e);
}
// Apps mit Firestore rufen das nach dem Start auf: Vorrat höchstens alle 12 Std. von selbst nachladen (ohne Karte, die bleibt)
function auto(ctx) {
  const s = get();
  if (!s.on || demo() || !navigator.onLine || busy || alarmBusy) return;
  if (s.vorrat && Date.now() - s.vorrat < 12 * 3600e3) return;
  if (!s.vorrat) return;     // das erste Mal von Hand in den Einstellungen («Jetzt laden»)
  setTimeout(() => vorrat(ctx, ['apps', 'grunddaten', 'wissen', 'plaene']), 4000);
}
window.addEventListener('storage', ev => { if (ev.key === 'fw-einsatz') setTimeout(check, 500); if (ev.key === KEY) emit(); });
window.addEventListener('online', () => setTimeout(check, 2000));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (lauf) wakeOn(); setTimeout(check, 800); } });
setTimeout(check, 1500);

window.FWOffline = { TEILE, STUFEN, RADIEN, get, set, stand, ein, vorrat, einsatz, stop, loeschen, speicher, planPdf, planDocs, kurz, check, auto,
  suche, umriss, gebietRingsCached, schaetzung, lauf: () => lauf, aKey, gName };
})();
