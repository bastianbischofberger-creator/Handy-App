/* Route & Sperren – Feuerwehr RTL (Testaufbau).
   Route ab Depot(s) zum Einsatzort. Berücksichtigt zeitlich begrenzte Strassensperren (mit optionaler Umleitung)
   und die Vorgabe «Bahnübergänge meiden». Routing: Valhalla (valhalla1.openstreetmap.de, FOSSGIS),
   Bahnübergänge: OpenStreetMap über die Overpass-API. Gemeinsame Daten: Firestore config/routing. */
const VERSION = '1.4.0';
// Navi zum Auftrag: route/?nav=lat,lng&n=Bezeichnung – nur die Navigation, ab eigenem Standort, ohne Anmeldung (Handy-Seite Mehrfachereignis)
const NAVQ = (() => { const q = new URLSearchParams(location.search), m = (q.get('nav') || '').match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  // von=ma: aus der App Maschinist (Einsatzort des aktuellen Einsatzes), sonst Handy-Seite des Mehrfachereignisses
  return m ? { lat: +m[1], lng: +m[2], label: (q.get('n') || 'Einsatzort').slice(0, 120), ma: q.get('von') === 'ma' } : null; })();
if (NAVQ) document.body.classList.add('navmode');
const CFG = window.RT_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
// Öffentliche OpenStreetMap-Abfragedienste – oft überlastet, darum mehrere der Reihe nach versuchen
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const TILE = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg';
const HOME = (window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905]); // Startort aus Einstellungen › Plattform
const W_SP = 14, W_BX = 15;          // halbe Breite Sperr-Korridor / Bahnübergangs-Quadrat in Metern
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ${hm(t)}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 4500); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);

/* ---------- Geometrie (lokal in Metern, genügt für das Einsatzgebiet) ---------- */
const M_LAT = 111320, mLng = lat => 111320 * Math.cos(lat * Math.PI / 180);
const toXY = (p, o) => [(p[1] - o[1]) * mLng(o[0]), (p[0] - o[0]) * M_LAT];
const toLL = (xy, o) => [o[0] + xy[1] / M_LAT, o[1] + xy[0] / mLng(o[0])];
function segRects(pts, w) { // pro Strecken-Abschnitt ein Rechteck (Korridor) → Ringe [[lon,lat],…]
  const rings = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const o = pts[i], a = [0, 0], b = toXY(pts[i + 1], o), L = Math.hypot(b[0], b[1]) || 1;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy * w, ny = ux * w;
    const A = [a[0] - ux * w, a[1] - uy * w], B = [b[0] + ux * w, b[1] + uy * w];
    const c = [[A[0] + nx, A[1] + ny], [B[0] + nx, B[1] + ny], [B[0] - nx, B[1] - ny], [A[0] - nx, A[1] - ny]];
    const ring = c.map(p => toLL(p, o)).map(p => [p[1], p[0]]); ring.push(ring[0]); rings.push(ring);
  }
  return rings;
}
function boxRing(p, w) { const o = p; const c = [[-w, -w], [w, -w], [w, w], [-w, w]].map(q => toLL(q, o)).map(q => [q[1], q[0]]); c.push(c[0]); return c; }
function distSeg(p, a, b) { // Distanz Punkt–Strecke in Metern
  const o = p, A = toXY(a, o), B = toXY(b, o), dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, -(A[0] * dx + A[1] * dy) / L)) : 0;
  return Math.hypot(A[0] + t * dx, A[1] + t * dy);
}
const distLine = (p, line) => { let m = Infinity; for (let i = 0; i < line.length - 1; i++) m = Math.min(m, distSeg(p, line[i], line[i + 1])); return m; };
const lineNear = (line, path, d) => path.some(p => distLine(p, line) <= d);
function decode6(s) { // Valhalla-Polyline (Genauigkeit 6)
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < s.length) {
    for (const k of [0, 1]) { let b, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k === 0) lat += d; else lng += d; }
    out.push([lat / 1e6, lng / 1e6]);
  }
  return out;
}

/* ---------- Daten ---------- */
let D = { depots: [], sperren: [], bahn: { meiden: true, list: [] } };
const now = () => Date.now();
const stOf = x => x.st || (x.ok ? 'ok' : 'meiden');
const ST_TXT = { sperre: 'gesperrt', meiden: 'meiden', ok: 'erlaubt' };
const sState = s => { const v = s.von ? +new Date(s.von) : 0, b = s.bis ? +new Date(s.bis) : Infinity; return now() < v ? 'plan' : now() > b ? 'alt' : 'akt'; };
const active = () => D.sperren.filter(s => sState(s) === 'akt' && s.pts && s.pts.length > 1);

/* ---------- Firebase (config/routing) ---------- */
let F, fs, A, auth, ref;
const S = { user: null, err: '' };
function sync() { const el = $('#sync'); let c = 'ok', t = 'Synchronisiert'; if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; } el.className = 'sync ' + c; el.textContent = t; }
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); };
async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    ref = F.doc(fs, 'config', 'routing');
  } catch (e) { if (NAVQ) { NVM.sp = 'ohne'; return nvReady(); } $('#sync').textContent = 'Keine Verbindung'; msg('Beim ersten Öffnen braucht es Internet.'); return; }
  if (NAVQ) return nvBoot(appM);
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) { start(); maOrt(u); } });
}
/* Ortung des Fahrzeugs (App Maschinist, shared/fwmaort.js): ist sie auf diesem Gerät eingeschaltet, sendet auch diese Seite
   den Standort weiter, solange sie offen ist (Bastian 2026-12-28). Nur mit Konto, nie über die anonyme Handy-Anmeldung. */
let maStop = null;
function maOrt(u) {
  if (maStop || !u || u.isAnonymous || !window.FWMaOrt || !FWMaOrt.an()) return;
  let by = ''; try { const z = window.FWZugriff && FWZugriff.read(); by = z && (z.rolle || z.name) ? [z.rolle, z.name].filter(Boolean).join(' ') : u.email; } catch (e) { by = u.email; }
  if (FWMaOrt.watchCfg) FWMaOrt.watchCfg(F, fs);
  maStop = FWMaOrt.folge(F, fs, { by, quelle: 'Navi' });
}
// Navi-Modus: mit Konto die gemeinsamen Sperren lesen; sonst über die anonyme Anmeldung der Handy-Seite (gleicher App-Name → gleiche Anmeldung)
async function nvBoot(appM) {
  const withT = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  let u = null; try { await withT(auth.authStateReady(), 5000); u = auth.currentUser; } catch (e) {}
  maOrt(u);
  let db = fs;
  if (!u || u.isAnonymous) try {
    const app2 = appM.getApps().find(x => x.name === 'mf-checkin') || appM.initializeApp(CFG.firebase, 'mf-checkin'), au2 = A.getAuth(app2);
    await A.setPersistence(au2, A.browserLocalPersistence).catch(() => {});
    await withT(au2.authStateReady(), 5000); if (!au2.currentUser) await withT(A.signInAnonymously(au2), 10000);
    db = F.getFirestore(app2);
  } catch (e) { NVM.sp = 'ohne'; return nvReady(); }
  try { const d = await withT(F.getDoc(F.doc(db, 'config', 'routing')), 8000); applyD(d); NVM.sp = 'ok'; }
  catch (e) { NVM.sp = 'ohne'; }
  nvReady();
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
let started = false;
function start() {
  if (started) return; started = true;
  F.onSnapshot(ref, d => { applyD(d); S.err = ''; sync(); renderAll(); }, fail);
}
function applyD(d) {
  D = entpacken(d.exists() ? d.data() : {});
  BASIS = JSON.parse(JSON.stringify(D));
}
function entpacken(v) {
  return { depots: v.depots || [], sperren: (v.sperren || []).map(s => ({ ...s, pts: decL(s.pts), uml: decL(s.uml) })), bahn: { meiden: v.bahn ? v.bahn.meiden !== false : true, list: (v.bahn && v.bahn.list) || [] } };
}
// Firestore kennt keine verschachtelten Listen → Punkte als {la, lo} speichern
const encL = a => a ? a.map(p => ({ la: p[0], lo: p[1] })) : null;
const decL = a => a ? a.map(p => Array.isArray(p) ? p : [p.la, p.lo]) : null;
/* Zusammenführen statt überschreiben (Bastian 2027-01-02): ändern zwei Geräte gleichzeitig Sperren oder Depots, bleiben beide.
   BASIS = Stand, auf dem die Änderung hier beruht. Online in einem Zug (Transaktion), ohne Netz wie bisher. */
let BASIS = null, reihe = Promise.resolve();
const kopie = o => JSON.parse(JSON.stringify(o));
const packen = d => ({ ...d, sperren: d.sperren.map(s => ({ ...s, pts: encL(s.pts), uml: encL(s.uml) })), upd: now(), by: S.user ? S.user.email : '' });
function schreiben() {
  const basis = BASIS, mein = kopie(D); BASIS = kopie(mein);
  if (!navigator.onLine || !F.runTransaction || !window.FWMerge || !basis) return F.setDoc(ref, packen(mein));
  const lauf = versuch => F.runTransaction(fs, async tx => {
    const d = await tx.get(ref);
    tx.set(ref, packen(d.exists() ? FWMerge(basis, mein, entpacken(d.data())) : mein));
  }).catch(e => {
    if (e && (e.code === 'failed-precondition' || e.code === 'aborted') && versuch < 4) return lauf(versuch + 1);
    if (e && e.code === 'unavailable') return F.setDoc(ref, packen(mein));   // ohne Netz: wie bisher
    throw e;
  });
  return (reihe = reihe.catch(() => {}).then(() => lauf(0)));
}
const save = () => { if (!ref) return msg('Nicht verbunden'); return schreiben().catch(e => { fail(e); msg('Speichern fehlgeschlagen: ' + (e.code || e.message)); }); };

/* ---------- Karte ---------- */
L.Control.Attribution.prototype.options.prefix = false;
const map = L.map('map').setView(HOME, 14);
L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo · Route: OpenStreetMap/Valhalla' }).addTo(map);
const gBase = L.layerGroup().addTo(map), gRoute = L.layerGroup().addTo(map), gDraw = L.layerGroup().addTo(map);
let ziel = null; // {lat,lng,label}
const pinIcon = (bg, txt) => L.divIcon({ className: '', html: `<div style="background:${bg};color:#fff;font:700 12px Barlow,sans-serif;padding:3px 7px;border-radius:6px;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);white-space:nowrap;width:max-content;transform:translate(-50%,-50%)">${esc(txt)}</div>`, iconSize: [0, 0] });
function drawBase() {
  gBase.clearLayers();
  for (const s of D.sperren) {
    if (!s.pts || s.pts.length < 2) continue; const st = sState(s); if (st === 'alt') continue;
    const col = st === 'akt' ? '#c8102e' : '#d39b00';
    L.polyline(s.pts, { color: col, weight: 9, opacity: .8, dashArray: st === 'akt' ? null : '10 8' }).bindTooltip(`${esc(s.name)} (${st === 'akt' ? 'aktiv' : 'geplant'})`).addTo(gBase);
    if (s.uml && s.uml.length > 1) L.polyline(s.uml, { color: '#1d7a46', weight: 6, opacity: .85, dashArray: '2 10', lineCap: 'round' }).bindTooltip('Umleitung: ' + esc(s.name)).addTo(gBase);
  }
  for (const x of D.bahn.list) {
    const st = stOf(x), sz = st === 'sperre' ? 20 : 16;
    L.marker([x.lat, x.lng], { icon: L.divIcon({ className: '', html: `<div class="lx${st === 'ok' ? ' ok' : st === 'sperre' ? ' sp' : ''}"></div>`, iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] }) })
      .bindPopup(() => `<div class="lxpop" data-lx="${x.id}"><b>Bahnübergang${x.bez ? ': ' + esc(x.bez) : ''}</b>${['sperre', 'meiden', 'ok'].map(k => `<button type="button" data-st="${k}" class="${stOf(x) === k ? 'on' : ''}">${k === 'sperre' ? 'Gesperrt – immer umfahren' : k === 'meiden' ? 'Meiden (wenn eingeschaltet)' : 'Erlaubt'}</button>`).join('')}<button type="button" data-st="name">Bezeichnung …</button>${x.man ? '<button type="button" data-st="del" class="danger">Löschen</button>' : ''}</div>`)
      .addTo(gBase);
  }
  for (const d of D.depots) L.marker([d.lat, d.lng], { icon: pinIcon('#16181a', d.name) }).addTo(gBase);
  if (ziel) L.marker([ziel.lat, ziel.lng], { icon: pinIcon('#c8102e', 'Einsatz') }).addTo(gBase);
}

// Auswahl im Popup eines Bahnübergangs
// (Leaflet stoppt Klicks im Popup → Handler direkt am Popup anhängen)
map.on('popupopen', ev => { const el = ev.popup.getElement(); if (el && !el._lx) { el._lx = 1; el.addEventListener('click', lxClick); } });
function lxClick(e) {
  const b = e.target.closest('.lxpop [data-st]'); if (!b) return;
  const x = D.bahn.list.find(y => y.id === b.closest('.lxpop').dataset.lx); if (!x) return;
  const k = b.dataset.st;
  if (k === 'del') { if (!confirm('Bahnübergang löschen?')) return; D.bahn.list = D.bahn.list.filter(y => y !== x); }
  else if (k === 'name') { const t = prompt('Bezeichnung (z. B. «Bahnhofstrasse»)', x.bez || ''); if (t == null) return; x.bez = t.trim(); }
  else { x.st = k; delete x.ok; msg('Bahnübergang: ' + ST_TXT[k]); }
  map.closePopup(); save(); renderAll();
}

/* ---------- Zeichnen ---------- */
let mode = null, pts = [], drawCtx = null;
function startDraw(m, ctx, text) { mode = m; pts = []; drawCtx = ctx; $('#drawT').textContent = text; $('#draw').hidden = false; $('#dUndo').hidden = $('#dDone').hidden = !(m === 'sperre' || m === 'uml'); $('#dCancel').textContent = m === 'bahn' ? 'Fertig' : 'Abbrechen'; drawTmp(); }
function endDraw() { mode = null; pts = []; drawCtx = null; $('#draw').hidden = true; gDraw.clearLayers(); }
function drawTmp() { gDraw.clearLayers(); if (pts.length) { L.polyline(pts, { color: mode === 'uml' ? '#1d7a46' : '#c8102e', weight: 7 }).addTo(gDraw); pts.forEach(p => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#16181a', fillOpacity: 1 }).addTo(gDraw)); } }
map.on('click', e => {
  const p = [e.latlng.lat, e.latlng.lng];
  if (mode === 'ziel') { ziel = { lat: p[0], lng: p[1], label: 'Punkt auf Karte' }; $('#zAdr').value = ''; endDraw(); drawBase(); return; }
  if (mode === 'depot') { D.depots.push({ id: uid(), name: drawCtx.name, lat: p[0], lng: p[1] }); endDraw(); save(); renderAll(); msg('Depot gespeichert'); return; }
  if (mode === 'sperre' || mode === 'uml') { pts.push(p); drawTmp(); }
  if (mode === 'bahn') { D.bahn.list.push({ id: 'm' + uid(), lat: +p[0].toFixed(6), lng: +p[1].toFixed(6), st: 'sperre', man: true }); save(); renderAll(); msg('Gesperrter Bahnübergang gesetzt'); }
});
$('#dUndo').onclick = () => { pts.pop(); drawTmp(); };
$('#dCancel').onclick = endDraw;
$('#dDone').onclick = () => {
  if (pts.length < 2) return msg('Mindestens 2 Punkte antippen');
  if (mode === 'sperre') { D.sperren.push({ id: uid(), ...drawCtx, pts: pts.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]), uml: null }); msg('Sperre gespeichert'); }
  if (mode === 'uml') { const s = D.sperren.find(x => x.id === drawCtx.id); if (s) s.uml = pts.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]); msg('Umleitung gespeichert'); }
  endDraw(); save(); renderAll();
};

/* ---------- Listen ---------- */
function renderSperren() {
  const order = { akt: 0, plan: 1, alt: 2 };
  const l = [...D.sperren].sort((a, b) => order[sState(a)] - order[sState(b)]);
  $('#sList').innerHTML = l.length ? l.map(s => { const st = sState(s); return `<li><div><span class="st ${st}">${st === 'akt' ? 'AKTIV' : st === 'plan' ? 'GEPLANT' : 'ABGELAUFEN'}</span><b>${esc(s.name)}</b></div>
    <span class="mute small">${esc(s.grund || '')}${s.grund ? ' · ' : ''}${s.von ? dt(s.von) : 'ab sofort'} – ${s.bis ? dt(s.bis) : 'offen'}</span>
    <span class="small">${s.uml ? '✓ Umleitung eingezeichnet' : 'Keine Umleitung – Route sucht selbst einen Weg'}</span>
    <div class="btns"><button type="button" data-z="${s.id}">Zeigen</button><button type="button" data-u="${s.id}">${s.uml ? 'Umleitung neu' : 'Umleitung zeichnen'}</button><button type="button" class="danger" data-x="${s.id}">Löschen</button></div></li>`; }).join('')
    : '<li class="mute">Noch keine Sperren.</li>';
}
function renderDepots() {
  $('#dList').innerHTML = D.depots.length ? D.depots.map(d => `<li><b>${esc(d.name)}</b><div class="btns"><button type="button" data-dz="${d.id}">Zeigen</button><button type="button" class="danger" data-dx="${d.id}">Löschen</button></div></li>`).join('')
    : '<li class="mute">Noch kein Depot. Name eingeben und auf der Karte setzen.</li>';
}
function renderBahn() {
  $('#bMeiden').checked = D.bahn.meiden;
  const n = D.bahn.list.length, c = k => D.bahn.list.filter(x => stOf(x) === k).length;
  $('#bInfo').textContent = n ? `${n} Bahnübergänge: ${c('sperre')} gesperrt, ${c('meiden')} meiden, ${c('ok')} erlaubt.` : 'Noch keine Bahnübergänge erfasst.';
}
function renderAll() { renderSperren(); renderDepots(); renderBahn(); drawBase(); }
$('#sList').addEventListener('click', e => {
  const z = e.target.closest('[data-z]'), u = e.target.closest('[data-u]'), x = e.target.closest('[data-x]');
  if (z) { const s = D.sperren.find(q => q.id === z.dataset.z); if (s && s.pts) map.fitBounds(L.latLngBounds(s.uml ? [...s.pts, ...s.uml] : s.pts).pad(.3)); }
  if (u) { const s = D.sperren.find(q => q.id === u.dataset.u); if (s) { map.fitBounds(L.latLngBounds(s.pts).pad(1)); startDraw('uml', { id: s.id }, 'Umleitung: Punkte entlang der Umleitungsstrecke antippen, von Anfang bis Ende'); } }
  if (x) { const s = D.sperren.find(q => q.id === x.dataset.x); if (s && confirm(`Sperre «${s.name}» löschen?`)) { D.sperren = D.sperren.filter(q => q !== s); save(); renderAll(); } }
});
$('#dList').addEventListener('click', e => {
  const z = e.target.closest('[data-dz]'), x = e.target.closest('[data-dx]');
  if (z) { const d = D.depots.find(q => q.id === z.dataset.dz); if (d) map.setView([d.lat, d.lng], 17); }
  if (x) { const d = D.depots.find(q => q.id === x.dataset.dx); if (d && confirm(`Depot «${d.name}» löschen?`)) { D.depots = D.depots.filter(q => q !== d); save(); renderAll(); } }
});
$('#bSperre').onclick = () => {
  if (!S.user) return msg('Zuerst anmelden');
  const name = $('#sName').value.trim(); if (!name) return msg('Bitte eine Bezeichnung eingeben');
  const von = $('#sVon').value, bis = $('#sBis').value;
  if (von && bis && new Date(bis) <= new Date(von)) return msg('«Bis» muss nach «Von» liegen');
  startDraw('sperre', { name, grund: $('#sGrund').value.trim(), von, bis }, 'Sperre: Punkte entlang der gesperrten Strasse antippen');
  $('#sName').value = $('#sGrund').value = $('#sVon').value = $('#sBis').value = '';
};
$('#bDepot').onclick = () => { if (!S.user) return msg('Zuerst anmelden'); const name = $('#dName').value.trim() || 'Depot'; $('#dName').value = ''; startDraw('depot', { name }, `«${name}»: Standort auf der Karte antippen`); };
$('#bMeiden').onchange = e => { D.bahn.meiden = e.target.checked; save(); };
$('#bLoadBahn').onclick = async () => {
  if (map.getZoom() < 12) return msg('Bitte näher hineinzoomen (Gemeindegebiet)');
  const b = map.getBounds(), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => v.toFixed(5)).join(',');
  const q = `[out:json][timeout:20];node["railway"="level_crossing"](${bb});out;`;
  $('#bLoadBahn').disabled = true;
  try {
    let r = null, n = 0;
    for (const srv of OVERPASS) {
      msg(`Lade Bahnübergänge … (Server ${++n} von ${OVERPASS.length})`);
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
      try { const res = await fetch(srv + '?data=' + encodeURIComponent(q), { signal: ac.signal }); if (res.ok) { r = await res.json(); clearTimeout(to); break; } } catch (e) {}
      clearTimeout(to);
    }
    if (!r) throw new Error('alle Server');
    const old = new Map(D.bahn.list.map(x => [x.id, x])); let neu = 0;
    for (const n of r.elements || []) { if (!old.has('n' + n.id)) { old.set('n' + n.id, { id: 'n' + n.id, lat: n.lat, lng: n.lon, st: 'meiden' }); neu++; } }
    D.bahn.list = [...old.values()]; save(); renderAll(); msg(`${(r.elements || []).length} Bahnübergänge im Ausschnitt, ${neu} neu`);
  } catch (e) { msg('OpenStreetMap-Dienst antwortet nicht. Später nochmals versuchen oder Übergänge von Hand setzen.'); }
  $('#bLoadBahn').disabled = false;
};
$('#bAddBahn').onclick = () => { if (!S.user) return msg('Zuerst anmelden'); startDraw('bahn', null, 'Bahnübergänge auf der Karte antippen – mehrere nacheinander möglich'); };

/* ---------- Ziel ---------- */
$('#bZielMap').onclick = () => startDraw('ziel', null, 'Einsatzort auf der Karte antippen');
function fwZiel(quiet) {
  let e = null; try { e = JSON.parse(localStorage.getItem('fw-einsatz')); } catch (x) {}
  if (!e || e.lat == null) { if (!quiet) msg('Auf der Startseite ist kein Einsatz mit Adresse eröffnet'); return false; }
  ziel = { lat: e.lat, lng: e.lng, label: e.bez + ', ' + e.adr }; $('#zAdr').value = e.adr || ''; drawBase(); map.setView([e.lat, e.lng], 16); return true;
}
$('#bZielFw').onclick = () => fwZiel(false);
let sT, res = [];
const clean = l => l.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = l => { const t = clean(l); const m = t.match(/^(.*?)\s(\d{4}\s.+)$/); return m ? m[1] + ', ' + m[2] : t; };
$('#zAdr').addEventListener('input', () => {
  clearTimeout(sT); const q = $('#zAdr').value.trim(); if (q.length < 3) { $('#sug').hidden = true; return; }
  sT = setTimeout(async () => {
    try { const r = await fetch('https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&origins=address&sr=4326&limit=8&searchText=' + encodeURIComponent(q)).then(r => r.json());
      res = (r.results || []).map(x => x.attrs).filter(a => a && a.lat);
      $('#sug').innerHTML = res.map((a, i) => `<button type="button" data-i="${i}">${esc(fmt(a.label))}</button>`).join(''); $('#sug').hidden = !res.length; } catch (e) { $('#sug').hidden = true; }
  }, 250);
});
$('#sug').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const a = res[+b.dataset.i]; $('#zAdr').value = fmt(a.label); ziel = { lat: a.lat, lng: a.lon, label: fmt(a.label) }; $('#sug').hidden = true; drawBase(); map.setView([a.lat, a.lon], 16); });

/* ---------- Routing ---------- */
async function valhalla(locs, excl) {
  const body = { locations: locs.map(p => ({ lat: p[0], lon: p[1], type: p[2] || 'break' })), costing: 'auto', exclude_polygons: excl, directions_options: { language: 'de-DE', units: 'kilometers' } };
  // Höchstens 20 Sek. warten (Bastian 2026-12-29: Navi blieb bei «Route wird berechnet …» stehen)
  const ac = window.AbortController ? new AbortController() : null, to = setTimeout(() => ac && ac.abort(), 20000);
  let r, j;
  try { r = await fetch(VALHALLA, { method: 'POST', body: JSON.stringify(body), signal: ac ? ac.signal : undefined }); j = await r.json().catch(() => ({})); }
  catch (e) { const x = new Error(e && e.name === 'AbortError' ? 'timeout' : 'netz'); x.code = x.message; throw x; }
  finally { clearTimeout(to); }
  if (!r.ok || !j.trip) { const e = new Error(j.error || ('HTTP ' + r.status)); e.code = j.error_code; throw e; }
  const path = [], man = [];
  for (const l of j.trip.legs) { const off = path.length, s = decode6(l.shape); path.push(...s);
    for (const m of l.maneuvers || []) man.push({ idx: off + m.begin_shape_index, text: m.instruction, say: m.verbal_pre_transition_instruction || m.instruction, type: m.type }); }
  return { path, man, km: j.trip.summary.length, min: j.trip.summary.time / 60 };
}
const avoidList = () => D.bahn.list.filter(x => stOf(x) === 'sperre' || (D.bahn.meiden && stOf(x) === 'meiden'));
async function routeFrom(dep) {
  const sp = active(), start = [dep.lat, dep.lng], end = [ziel.lat, ziel.lng];
  // Umkreis Start–Ziel (+3 km) – weiter entfernte Übergänge spielen keine Rolle
  const la = [start[0], end[0]], lo = [start[1], end[1]], m = 3000 / M_LAT, mo = 3000 / mLng(start[0]);
  const near = x => x.lat > Math.min(...la) - m && x.lat < Math.max(...la) + m && x.lng > Math.min(...lo) - mo && x.lng < Math.max(...lo) + mo;
  const bx = avoidList().filter(near).slice(0, 60);
  const excl = [...sp.flatMap(s => segRects(s.pts, W_SP)), ...bx.map(x => boxRing([x.lat, x.lng], W_BX))];
  const info = { dep, warn: [], used: [] };
  // Gilt für eine aktive Sperre eine eingezeichnete Umleitung? → nur wenn der direkte Weg durch die Sperre führen würde
  let via = [];
  const withUml = sp.filter(s => s.uml && s.uml.length > 1);
  if (withUml.length) {
    let direct = null; try { direct = await valhalla([start, end], []); } catch (e) {}
    for (const s of withUml) if (direct && lineNear(s.pts, direct.path, W_SP)) {
      let u = s.uml; if (Math.hypot(...toXY(u[0], start)) > Math.hypot(...toXY(u[u.length - 1], start))) u = [...u].reverse();
      via.push(...u.map(p => [p[0], p[1], 'through'])); info.used.push(s.name);
    }
  }
  let r;
  try { r = await valhalla([start, ...via, end], excl); }
  catch (e) {
    if (via.length) { info.warn.push('Umleitung liess sich nicht befahren – Route ohne Umleitung berechnet.'); r = await valhalla([start, end], excl); info.used = []; }
    else throw e;
  }
  // Kontrolle: führt die Route trotzdem über einen gemiedenen Bahnübergang?
  const hit = avoidList().filter(x => distLine([x.lat, x.lng], r.path) < 12);
  const hs = hit.filter(x => stOf(x) === 'sperre');
  if (hs.length) info.warn.push(`ACHTUNG: ${hs.length} gesperrte${hs.length > 1 ? '' : 'r'} Bahnübergang nicht vermeidbar – auf der Karte rot markiert.`);
  if (hit.length > hs.length) info.warn.push(`${hit.length - hs.length} Bahnübergang${hit.length - hs.length > 1 ? 'e' : ''} (meiden) nicht vermeidbar.`);
  return { ...r, ...info, hit };
}
let routes = [], selR = 0;
function drawRoutes() {
  gRoute.clearLayers();
  routes.forEach((r, i) => { if (r.err) return; const sel = i === selR;
    L.polyline(r.path, { color: '#fff', weight: sel ? 11 : 8, opacity: .9 }).addTo(gRoute);
    L.polyline(r.path, { color: sel ? '#1565c0' : '#6b8fbf', weight: sel ? 7 : 5, opacity: sel ? 1 : .7 }).addTo(gRoute);
    if (sel) r.hit.forEach(x => L.circleMarker([x.lat, x.lng], { radius: 14, color: '#c8102e', weight: 4, fill: false }).addTo(gRoute)); });
  const r = routes[selR]; if (r && !r.err) map.fitBounds(L.latLngBounds(r.path).pad(.15));
}
function renderRes() {
  const sp = active(), av = avoidList().length;
  const head = `<p class="small mute" style="margin:0">Berücksichtigt: ${sp.length} aktive Sperre${sp.length === 1 ? '' : 'n'}${D.bahn.meiden ? `, ${av} gemiedene Bahnübergänge` : ', Bahnübergänge erlaubt'}.</p>`;
  $('#res').innerHTML = head + routes.map((r, i) => r.err ? `<div class="errl">${esc(r.dep.name)}: ${esc(r.err)}</div>`
    : `<button type="button" class="rt${i === selR ? ' sel' : ''}" data-r="${i}"><span class="mute small">ab ${esc(r.dep.name)}</span><br><b>${Math.round(r.min)} Min</b> · ${r.km.toFixed(1)} km
      ${r.used.length ? `<div class="small okl">Über Umleitung: ${esc(r.used.join(', '))}</div>` : ''}${r.warn.map(w => `<div class="warnl" style="margin-top:6px">${esc(w)}</div>`).join('')}</button>`).join('')
    + (routes.some(r => !r.err) ? `<div class="btns"><button type="button" class="pri" id="bNav">▶ Navigation starten (diese Route)</button></div>
      <div class="btns"><button type="button" id="bGoogle">Google Maps (mit Zwischenzielen)</button><button type="button" id="bApple">Apple Karten</button></div>
      ${sp.length || av ? '<div class="warnl">Google folgt der Route über Zwischenziele nur ungefähr, Apple kennt eure Sperren gar nicht. Sicher ist «Navigation starten».</div>' : ''}` : '');
  const go = u => window.open(u, '_blank', 'noopener');
  if ($('#bApple')) $('#bApple').onclick = () => go(`https://maps.apple.com/?daddr=${ziel.lat},${ziel.lng}&dirflg=d`);
  if ($('#bGoogle')) $('#bGoogle').onclick = () => { const r = routes[selR]; if (!r || r.err) return;
    // bis 8 Zwischenziele gleichmässig entlang der berechneten Route → Google folgt ihr weitgehend
    const P = r.path, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(...toXY(P[i], P[i - 1])));
    const L = cum[cum.length - 1], wp = []; for (let k = 1; k <= 8; k++) { const t = L * k / 9; const i = cum.findIndex(c => c >= t); if (i > 0) wp.push(P[i].map(v => v.toFixed(5)).join(',')); }
    go(`https://www.google.com/maps/dir/?api=1&origin=${r.dep.lat},${r.dep.lng}&destination=${ziel.lat},${ziel.lng}&waypoints=${encodeURIComponent(wp.join('|'))}&travelmode=driving&dir_action=navigate`); };
  if ($('#bNav')) $('#bNav').onclick = () => navStart(routes[selR]);
}
$('#res').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; selR = +b.dataset.r; renderRes(); drawRoutes(); });
$('#bRoute').onclick = async () => {
  if (!ziel) return msg('Zuerst ein Ziel wählen');
  if (!D.depots.length) return msg('Zuerst unter «Depots» ein Depot setzen');
  if (!navigator.onLine) return msg('Für die Routenberechnung braucht es Internet');
  $('#bRoute').disabled = true; $('#res').innerHTML = '<p class="mute">Berechne Route …</p>';
  routes = [];
  for (const d of D.depots) {
    try { routes.push(await routeFrom(d)); }
    catch (e) { routes.push({ dep: d, err: e.code === 442 || /No path/i.test(e.message) ? 'Kein Weg gefunden – Sperren/Vorgaben lassen keine Route zu.' : 'Routenberechnung fehlgeschlagen (' + e.message + ')' }); }
  }
  const ok = routes.map((r, i) => [r, i]).filter(x => !x[0].err).sort((a, b) => a[0].min - b[0].min);
  selR = ok.length ? ok[0][1] : 0;
  $('#bRoute').disabled = false; renderRes(); drawRoutes();
};

/* ---------- Navigation in der App (folgt genau der berechneten Route) ---------- */
const NV = { on: false, r: null, i: 0, watch: null, me: null, line: null, done: null, snd: true, said: {}, off: 0, busy: false, lock: null, pos: null };
const ARROW = t => ({ 9: '↗', 10: '→', 11: '↘', 12: '↩', 13: '↩', 14: '↙', 15: '←', 16: '↖', 4: '⚑', 5: '⚑', 6: '⚑', 26: '⟳', 27: '⟳' })[t] || '↑';
const say = t => { if (!NV.snd || !window.speechSynthesis) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'de-CH'; speechSynthesis.speak(u); } catch (e) {} };
const fmtD = m => m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : (m < 50 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10) + ' m';
function navCum(r) { r.cum = [0]; for (let i = 1; i < r.path.length; i++) r.cum.push(r.cum[i - 1] + Math.hypot(...toXY(r.path[i], r.path[i - 1]))); }
function navLoad(r) {
  NV.r = r; NV.i = 0; NV.said = {}; NV.off = 0; navCum(r);
  if (NV.line) NV.line.remove(); if (NV.done) NV.done.remove();
  NV.line = L.polyline(r.path, { color: '#1565c0', weight: 9, opacity: .95 }).addTo(map);
  NV.done = L.polyline([], { color: '#8aa4c4', weight: 9, opacity: .9 }).addTo(map);
  const hs = (r.hit || []).filter(x => stOf(x) === 'sperre');
  $('#navWarn').hidden = !hs.length; $('#navWarn').textContent = hs.length ? 'ACHTUNG: Route führt über einen gesperrten Bahnübergang!' : '';
}
async function navStart(r) {
  if (!r || r.err) return;
  if (!navigator.geolocation) return msg('Dieses Gerät liefert keinen Standort');
  NV.on = true; document.body.classList.add('nav'); ['navTop', 'navBot'].forEach(i => $('#' + i).hidden = false);
  gRoute.clearLayers(); navLoad(r); setTimeout(() => map.invalidateSize(), 60);
  try { NV.lock = await navigator.wakeLock.request('screen'); } catch (e) {}
  say('Navigation gestartet.' + (r.used && r.used.length ? ' Route über Umleitung.' : ''));
  NV.watch = navigator.geolocation.watchPosition(navPos, e => { $('#navTxt').textContent = e.code === 1 ? 'Standort nicht erlaubt – in den Einstellungen freigeben' : 'Warte auf GPS …'; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
}
function navStop() {
  NV.on = false; if (NV.watch != null) navigator.geolocation.clearWatch(NV.watch); NV.watch = null;
  try { NV.lock && NV.lock.release(); } catch (e) {} NV.lock = null; try { speechSynthesis.cancel(); } catch (e) {}
  [NV.me, NV.line, NV.done].forEach(l => l && l.remove()); NV.me = NV.line = NV.done = null;
  document.body.classList.remove('nav'); ['navTop', 'navBot', 'navWarn'].forEach(i => $('#' + i).hidden = true);
  setTimeout(() => { map.invalidateSize(); drawRoutes(); }, 60);
  if (NAVQ) nvShow();
}
function navPos(p) {
  if (!NV.on) return; const r = NV.r, me = [p.coords.latitude, p.coords.longitude]; NV.pos = me;
  if (!NV.me) NV.me = L.marker(me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 1000 }).addTo(map); else NV.me.setLatLng(me);
  // nächsten Punkt auf der Route suchen (nur vorwärts, kleines Fenster)
  let best = NV.i, bd = Infinity;
  for (let i = Math.max(0, NV.i - 5); i < Math.min(r.path.length - 1, NV.i + 400); i++) { const d = distSeg(me, r.path[i], r.path[i + 1]); if (d < bd) { bd = d; best = i; } }
  NV.i = best; NV.done.setLatLngs(r.path.slice(0, best + 1).concat([me]));
  map.setView(me, Math.max(map.getZoom(), 17), { animate: true });
  const seg = r.cum[best + 1] - r.cum[best], along = r.cum[best] + Math.min(seg, Math.hypot(...toXY(me, r.path[best])));  // Fortschritt innerhalb des Abschnitts
  const rest = Math.max(0, r.cum[r.cum.length - 1] - along), eta = new Date(Date.now() + rest / Math.max(r.km * 1000, 1) * r.min * 60000);
  $('#navEta').innerHTML = `${fmtD(rest)}<small>Ankunft ca. ${pad(eta.getHours())}:${pad(eta.getMinutes())} · ${Math.max(1, Math.round(rest / Math.max(r.km * 1000, 1) * r.min))} Min</small>`;
  if (rest < 40) { $('#navDist').textContent = 'Ziel'; $('#navTxt').textContent = 'Einsatzort erreicht'; $('#navAr').textContent = '⚑'; if (!NV.said.end) { NV.said.end = 1; say('Einsatzort erreicht.'); } return; }
  // von der Route abgekommen? (3 Messungen > 60 m, Genauigkeit beachten)
  if (bd > Math.max(60, (p.coords.accuracy || 0) * 1.5)) { if (++NV.off >= 3 && !NV.busy) navReroute(); } else NV.off = 0;
  const m = r.man.find(x => x.idx > best) || r.man[r.man.length - 1]; if (!m) return;
  const dm = Math.max(0, r.cum[Math.min(m.idx, r.cum.length - 1)] - along);
  $('#navDist').textContent = fmtD(dm); $('#navTxt').textContent = m.text; $('#navAr').textContent = ARROW(m.type);
  const k = r.man.indexOf(m);
  if (dm < 350 && dm > 120 && !NV.said[k + 'a']) { NV.said[k + 'a'] = 1; say('In ' + fmtD(dm).replace(',', ' Komma ') + ' ' + m.say); }
  if (dm <= 60 && !NV.said[k + 'b']) { NV.said[k + 'b'] = 1; say(m.say); }
}
async function navReroute() {
  if (!NV.pos || !navigator.onLine) return; NV.busy = true; $('#navTxt').textContent = 'Route wird neu berechnet …'; say('Route wird neu berechnet.');
  try { const r = await routeFrom({ lat: NV.pos[0], lng: NV.pos[1], name: 'Standort' }); navLoad(r); } catch (e) { $('#navTxt').textContent = 'Neuberechnung fehlgeschlagen – der blauen Linie folgen'; }
  NV.busy = false; NV.off = 0;
}
$('#navEnd').onclick = navStop;
$('#navRe').onclick = () => navReroute();
$('#navSnd').onclick = () => { NV.snd = !NV.snd; $('#navSnd').textContent = NV.snd ? 'Ton aus' : 'Ton an'; if (!NV.snd) try { speechSynthesis.cancel(); } catch (e) {} };
document.addEventListener('visibilitychange', async () => { if (NV.on && !document.hidden) try { NV.lock = await navigator.wakeLock.request('screen'); } catch (e) {} });

/* ---------- Tabs ---------- */
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  for (const t of ['route', 'sperren', 'bahn', 'depots']) $('#t-' + t).hidden = t !== b.dataset.t;
  setTimeout(() => map.invalidateSize(), 50);
});
setInterval(() => { renderSperren(); drawBase(); }, 60000); // Sperren werden zur richtigen Zeit aktiv bzw. verschwinden

/* ---------- Navi zum Auftrag (?nav=…) ---------- */
const NVM = { sp: null, gps: null, gpsErr: '', r: null, err: '', busy: false };
const nvBack = () => { if (history.length > 1) history.back(); else { try { window.close(); } catch (e) {} setTimeout(() => { location.href = NAVQ && NAVQ.ma ? '../maschinist/' : '../mehrfach/checkin.html'; }, 300); } };
const nvExtern = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? `https://maps.apple.com/?daddr=${NAVQ.lat},${NAVQ.lng}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&destination=${NAVQ.lat},${NAVQ.lng}&travelmode=driving`;
function nvShow() {
  const c = $('#nvCard'), r = NVM.r;
  const st = NVM.err ? `<div class="errl">${esc(NVM.err)}</div>` : r ? `<p class="nvsum"><b>${Math.round(r.min)} Min</b> · ${r.km.toFixed(1)} km</p>`
    : `<p class="mute">${NVM.gps ? 'Route wird berechnet …' : NVM.gpsErr ? '' : 'Eigener Standort wird gesucht …'}</p>`;
  const notes = [NVM.gpsErr && `<div class="errl">${esc(NVM.gpsErr)}</div>`, r && r.used.length && `<div class="small okl">Über Umleitung: ${esc(r.used.join(', '))}</div>`,
    ...(r ? r.warn : []).map(w => `<div class="warnl">${esc(w)}</div>`),
    NVM.sp === 'ohne' && r && '<p class="small mute" style="margin:0">Strassensperren und Bahnübergänge konnten nicht geladen werden – Route ohne diese Vorgaben.</p>'].filter(Boolean).join('');
  c.innerHTML = `<span class="mute small">${NAVQ.ma ? 'Navigation zum Einsatzort' : 'Navigation zum Auftrag'}</span><h2>${esc(NAVQ.label)}</h2>${st}${notes}
    ${NVM.err || NVM.gpsErr ? '<button type="button" class="big" id="nvNeu">↻ Nochmals versuchen</button>' : ''}
    <button type="button" class="pri big" id="nvGo" ${r ? '' : 'disabled'}>${r ? '▶ Navigation starten' : NVM.err || NVM.gpsErr ? 'Keine Route' : 'Route wird berechnet …'}</button>
    <div class="btns"><button type="button" id="nvBack">${NAVQ.ma ? 'Zurück zum Maschinisten' : 'Zurück zum Auftrag'}</button><a class="btn" id="nvExt" href="${nvExtern()}" target="_blank" rel="noopener">Andere Karten-App</a></div>`;
  c.hidden = false;
  $('#nvGo').onclick = () => { c.hidden = true; navStart(NVM.r); };
  $('#nvBack').onclick = nvBack;
  if ($('#nvNeu')) $('#nvNeu').onclick = () => { NVM.err = ''; NVM.r = null; if (NVM.gpsErr || !NVM.gps) { NVM.gpsErr = ''; nvGps(); } else nvRoute(); };
}
function nvReady() { if (NVM.sp == null) NVM.sp = 'ohne'; nvRoute(); }
async function nvRoute() {
  if (!NVM.gps || NVM.sp == null || NVM.busy || NVM.r) return nvShow();
  NVM.busy = true; NVM.err = ''; nvShow();
  try { NVM.r = await routeFrom({ lat: NVM.gps[0], lng: NVM.gps[1], name: 'Standort' }); routes = [NVM.r]; selR = 0; drawRoutes(); drawBase(); }
  catch (e) { NVM.err = !navigator.onLine ? 'Kein Internet – Route kann nicht berechnet werden. «Andere Karten-App» benutzen.' : e.code === 'timeout' ? 'Der Routendienst antwortet nicht. «Nochmals versuchen» oder «Andere Karten-App» benutzen.' : e.code === 442 || /No path/i.test(e.message || '') ? 'Kein Weg gefunden. «Andere Karten-App» benutzen.' : 'Route konnte nicht berechnet werden. «Andere Karten-App» benutzen.'; }
  NVM.busy = false; nvShow();
}
function nvInit() {
  ziel = { lat: NAVQ.lat, lng: NAVQ.lng, label: NAVQ.label }; map.setView([ziel.lat, ziel.lng], 15); drawBase(); nvShow();
  setTimeout(() => map.invalidateSize(), 60);
  if (!navigator.geolocation) { NVM.gpsErr = 'Dieses Gerät liefert keinen Standort. «Andere Karten-App» benutzen.'; return nvShow(); }
  // Sperren nicht ewig abwarten: nach 10 Sek. ohne Antwort vom Server ohne Sperren rechnen (die Route kommt später nicht doppelt)
  setTimeout(() => { if (NVM.sp == null) { NVM.sp = 'ohne'; nvRoute(); } }, 10000);
  nvGps();
}
let nvMe = null;
function nvGps() {
  nvShow();
  navigator.geolocation.getCurrentPosition(p => { NVM.gps = [p.coords.latitude, p.coords.longitude];
    try { if (nvMe) nvMe.setLatLng(NVM.gps); else nvMe = L.circleMarker(NVM.gps, { radius: 9, color: '#fff', weight: 3, fillColor: '#1565c0', fillOpacity: 1 }).addTo(map); } catch (e) {}
    nvRoute(); },
    e => { NVM.gpsErr = e.code === 1 ? 'Standort nicht erlaubt. In den Einstellungen freigeben oder «Andere Karten-App» benutzen.' : 'Kein GPS-Empfang. Nochmals versuchen oder «Andere Karten-App» benutzen.'; nvShow(); },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
}

if (NAVQ) nvInit(); else fwZiel(true);
renderAll(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.RT_VERSION = VERSION;
window.RT_TEST = { navStart, navStop, NVM };  // nur für automatische Tests
