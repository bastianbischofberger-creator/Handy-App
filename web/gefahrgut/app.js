/* Gefahrgut – Feuerwehr RTL. Orange Tafel entschlüsseln (Gefahrnummer nach ADR), Absperr- und Gefahrenbereich mit Wind
   auf der swisstopo-Karte, Meldeschema für Chemiewehr / Einsatzzentrale. Stoff zur UN-Nummer aus shared/un-liste.js (ADR 2025, Tabelle A). */
(function () {
'use strict';
const VERSION = '1.5.0';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 3500); }
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const fw = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);

/* ---------- Gefahrnummer (ADR): Bedeutungen in shared/fwadr.js (gleich im Chemiewehr-Feld) ---------- */
let X = false;
function decode() {   // Bedeutung der Gefahrnummer + Stoff aus der ADR-Liste (shared/un-liste.js, Bastian 2026-12-26)
  const r = $('#res'), gn = $('#iGn').value.replace(/\D/g, ''), un = $('#iUn').value.replace(/\D/g, ''), h = FWADR.html(gn, un, X);
  const st = un.length === 4 ? (FWADR.stoff(un, gn) || (window.FWUN_LISTE ? '<div class="cgst leer"><small>UN ' + un + '</small>Nicht in der Stoffliste (ADR).</div>' : '')) : '';
  r.innerHTML = (st + h) || '<p class="mute">Gefahrnummer und UN-Nummer eingeben – Bedeutung und Stoff erscheinen hier.</p>';
}
$('#iGn').addEventListener('input', decode); $('#iUn').addEventListener('input', decode);
$('#bX').onclick = () => { X = !X; $('#bX').classList.toggle('on', X); decode(); };
const tafelText = () => { const gn = $('#iGn').value.trim(), un = $('#iUn').value.trim(); return gn || un ? `${X ? 'X' : ''}${gn}${un ? ' / UN ' + un : ''}` : ''; };
$('#bUn').onclick = () => {
  const un = $('#iUn').value.replace(/\D/g, '');
  if (un.length !== 4) return msg('UN-Nummer hat 4 Ziffern');
  window.open('https://www.google.com/search?q=' + encodeURIComponent('UN ' + un + ' Gefahrgut Stoff ERICard'), '_blank', 'noopener');
};

/* ---------- Kontakte ---------- */
let K = load('gg-kontakte', { cw: '', tel: '' });
function renderK() {
  $('#sCw').value = K.cw; $('#sTel').value = K.tel;
  $('#bCall').hidden = !K.tel; $('#bCall').textContent = (K.cw || 'Chemiewehr') + ' anrufen';
}
$('#bSave').onclick = () => { K = { cw: $('#sCw').value.trim(), tel: $('#sTel').value.trim() }; save('gg-kontakte', K); renderK(); kSend(); msg(NET ? 'Gespeichert – gilt auf allen Geräten' : 'Gespeichert (noch nur auf diesem Gerät)'); };
$('#bCall').onclick = () => { if (K.tel) location.href = 'tel:' + K.tel.replace(/[^\d+]/g, ''); };

/* ---------- Meldung ---------- */
const MF = ['mEr', 'mOrt', 'mTafel', 'mStoff', 'mVer', 'mWind', 'mZu', 'mMa'];
let M = load('gg-meldung', {});
const AUS = ['Ja', 'Nein', 'Unklar'];
function renderM() {
  const F = fw();
  for (const k of MF) $('#' + k).value = M[k] ?? '';
  if (!M.mEr && F) $('#mEr').value = F.bez;
  if (!M.mOrt && F) $('#mOrt').value = F.adr || '';
  if (!M.mTafel) $('#mTafel').value = tafelText();
  if (!M.mWind && W.dir) $('#mWind').value = 'Wind aus ' + W.dir;
  $('#cA').innerHTML = AUS.map(a => `<button type="button" data-a="${a}" class="${M.aus === a ? 'on' : ''}">${a}</button>`).join('');
}
for (const k of MF) $('#' + k).addEventListener('input', e => { M[k] = e.target.value; mSave([k]); });
$('#cA').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; M.aus = M.aus === b.dataset.a ? '' : b.dataset.a; mSave(['aus']); renderM(); });
$('#bClear').onclick = () => { if (!confirm('Meldung leeren?')) return; const alle = [...MF, 'aus']; M = {}; for (const k of alle) M[k] = ''; mSave(alle); renderM(); };
$('#bCopy').onclick = async () => {
  const v = k => $('#' + k).value.trim();
  const L = [`Gefahrgut-Meldung ${hm(Date.now())}`, `Ereignis: ${v('mEr')}`, `Ort: ${v('mOrt')}`, `Gefahrnummer/UN: ${v('mTafel')}`, `Stoff/Menge/Behälter: ${v('mStoff')}`, `Austritt: ${M.aus || '–'}`, `Verletzte/Betroffene: ${v('mVer')}`, `Wind/Wetter: ${v('mWind')}`, `Zufahrt/Sammelplatz: ${v('mZu')}`, `Massnahmen: ${v('mMa')}`];
  try { await navigator.clipboard.writeText(L.join('\n')); msg('Meldung kopiert'); } catch (e) { msg('Kopieren nicht möglich'); }
};

/* ---------- Karte: Absperrung & Gefahrenbereich ---------- */
const RADII = [25, 50, 100, 200, 500, 1000], LENS = [100, 200, 500, 1000, 2000];
const DIRS = { N: 0, NO: 45, O: 90, SO: 135, S: 180, SW: 225, W: 270, NW: 315 };
let W = load('gg-karte', { lat: null, lng: null, r: null, dir: '', len: null });
let map = null, lay = null;
const fmtM = m => m >= 1000 ? (m / 1000) + ' km' : m + ' m';
function chips() {
  $('#cR').innerHTML = RADII.map(r => `<button type="button" data-r="${r}" class="${W.r === r ? 'on' : ''}">${fmtM(r)}</button>`).join('');
  $('#cW').innerHTML = '<button type="button" data-w="" class="' + (!W.dir ? 'on' : '') + '">Kein / unklar</button>' + Object.keys(DIRS).map(d => `<button type="button" data-w="${d}" class="${W.dir === d ? 'on' : ''}">${d}</button>`).join('');
  $('#cL').innerHTML = LENS.map(l => `<button type="button" data-l="${l}" class="${W.len === l ? 'on' : ''}"${W.dir ? '' : ' disabled'}>${fmtM(l)}</button>`).join('');
}
// Punkt in Distanz d (m) und Richtung b (Grad, 0 = Nord) – genügt für kurze Distanzen
const dest = (lat, lng, d, b) => { const R = 6371000, br = b * Math.PI / 180; return [lat + (d * Math.cos(br)) / R * 180 / Math.PI, lng + (d * Math.sin(br)) / (R * Math.cos(lat * Math.PI / 180)) * 180 / Math.PI]; };
function draw() {
  chips(); if (!map) return;
  lay.clearLayers();
  if (W.lat == null) { $('#lgInfo').textContent = 'Ereignisort auf der Karte antippen'; return; }
  L.circleMarker([W.lat, W.lng], { radius: 8, color: '#111', weight: 3, fillColor: '#f07d00', fillOpacity: 1 }).addTo(lay);
  if (W.dir && W.len) {
    const to = (DIRS[W.dir] + 180) % 360, pts = [[W.lat, W.lng]];
    for (let a = -30; a <= 30; a += 5) pts.push(dest(W.lat, W.lng, W.len, to + a));
    L.polygon(pts, { color: '#f07d00', weight: 3, fillOpacity: .3 }).addTo(lay);
  }
  if (W.r) L.circle([W.lat, W.lng], { radius: W.r, color: '#c8102e', weight: 3, fillOpacity: .25 }).addTo(lay);
  $('#lgInfo').textContent = [W.r ? 'Absperrung ' + fmtM(W.r) : '', W.dir ? 'Wind aus ' + W.dir : '', W.dir && W.len ? 'Gefahrenbereich ' + fmtM(W.len) : ''].filter(Boolean).join(' · ');
}
function initMap() {
  if (map || !window.L) return;
  const F = fw(), c = W.lat != null ? [W.lat, W.lng] : F && F.lat ? [F.lat, F.lng] : (window.FWPlattform ? FWPlattform.home([47.467, 9.589]) : [47.467, 9.589]);
  if (W.lat == null && F && F.lat) { W.lat = F.lat; W.lng = F.lng; save('gg-karte', W); }   // Vorschlag, noch nicht geteilt
  map = L.map('map').setView(c, 16);
  L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(map);
  lay = L.layerGroup().addTo(map);
  map.on('click', e => { W.lat = e.latlng.lat; W.lng = e.latlng.lng; wSave(); draw(); });
  draw();
}
document.querySelector('#t-karte').addEventListener('click', e => {
  const r = e.target.closest('[data-r]'), w = e.target.closest('[data-w]'), l = e.target.closest('[data-l]');
  if (r) W.r = W.r === +r.dataset.r ? null : +r.dataset.r;
  else if (w) { W.dir = w.dataset.w; if (!W.dir) W.len = null; }
  else if (l) W.len = W.len === +l.dataset.l ? null : +l.dataset.l;
  else return;
  wSave(); draw();
});

/* ---------- Auf allen Geräten gleich (Bastian 2027-01-02) ----------
   Zum laufenden Einsatz: journale/{Einsatz}/lage/gefahrgut { m: Meldung, k: Karte, tf: Tafel }. Nummer der Chemiewehr: config/gefahrgut.
   Ohne offenen Einsatz bleiben Meldung und Karte ein Entwurf auf diesem Gerät. */
let NET = null, EID = null, unG = null, tafelTimer = null, letzter = null, offen = {};   // offen: ohne Einsatz Eingegebenes, noch nicht nachgereicht
const FREI = FWGeteilt.entwurf('gg-frei');
const fehl = () => msg('Nicht geteilt – Verbindung prüfen');
function teil(patch) {
  const werte = {}; for (const [g, v] of Object.entries(patch)) for (const [k, w] of Object.entries(v)) werte[g + '.' + k] = w;
  const felder = Object.keys(werte);
  if (!NET || !EID) return FREI.merke(werte);
  for (const n of felder) delete offen[n]; FREI.vergiss(felder);
  NET.F.setDoc(NET.F.doc(NET.fs, 'journale', EID, 'lage', 'gefahrgut'), { ...patch, t: Date.now() }, { mergeFields: [...felder, 't'] }).catch(fehl);
}
function mSave(keys) { save('gg-meldung', M); const p = {}; for (const k of keys) p[k] = M[k] || ''; teil({ m: p }); }
const kDaten = () => ({ lat: W.lat, lng: W.lng, r: W.r, dir: W.dir || '', len: W.len });
function wSave() { save('gg-karte', W); teil({ k: kDaten() }); }
function kSend() { if (NET) NET.F.setDoc(NET.F.doc(NET.fs, 'config', 'gefahrgut'), { cw: K.cw, tel: K.tel, upd: Date.now() }, { merge: true }).catch(fehl); }
const tfDaten = () => ({ gn: $('#iGn').value.replace(/\D/g, ''), un: $('#iUn').value.replace(/\D/g, ''), x: X });
function tafelJetzt() { if (!tafelTimer) return; clearTimeout(tafelTimer); tafelTimer = null; teil({ tf: tfDaten() }); }
const tafelSend = () => { clearTimeout(tafelTimer); tafelTimer = setTimeout(tafelJetzt, 500); };
$('#iGn').addEventListener('input', tafelSend); $('#iUn').addEventListener('input', tafelSend); $('#bX').addEventListener('click', tafelSend);
addEventListener('pagehide', tafelJetzt);
const tippt = el => document.activeElement === el;
function tafelZeigen(v) {
  if (!v || tafelTimer || tippt($('#iGn')) || tippt($('#iUn'))) return;   // eigene Eingabe noch unterwegs: nicht überschreiben
  $('#iGn').value = v.gn || ''; $('#iUn').value = v.un || ''; X = !!v.x; $('#bX').classList.toggle('on', X); decode();
}
for (const id of ['#iGn', '#iUn']) $(id).addEventListener('blur', () => setTimeout(() => tafelZeigen(letzter && letzter.tf), 50));
function vomServer(v, erstes) {
  letzter = v; tafelZeigen(v.tf);
  if (v.m) { Object.assign(M, v.m); save('gg-meldung', M); for (const k of MF) { const el = $('#' + k); if (k in v.m && !tippt(el)) el.value = v.m[k]; } if (!$('#t-meldung').hidden && !MF.some(k => tippt($('#' + k)))) renderM(); }
  if (v.k) { Object.assign(W, v.k); save('gg-karte', W); draw(); if (erstes && map && W.lat != null) map.setView([W.lat, W.lng], map.getZoom()); }
}
// Anderer Einsatz als der bisherige: alles leeren, ausser dem, was gerade eben ohne Einsatz eingegeben wurde
function neuBeginnen(frei) {
  const m = {}; for (const k of [...MF, 'aus']) if (frei['m.' + k]) m[k] = frei['m.' + k].v;
  M = m; save('gg-meldung', M); for (const k of MF) $('#' + k).value = M[k] || '';
  if (!Object.keys(frei).some(n => n.startsWith('k.'))) { W = { lat: null, lng: null, r: null, dir: '', len: null }; save('gg-karte', W); draw(); }
  if (!Object.keys(frei).some(n => n.startsWith('tf.'))) { $('#iGn').value = ''; $('#iUn').value = ''; X = false; $('#bX').classList.remove('on'); decode(); }
}
function einsatz(id) {
  if (id === EID) return;
  tafelJetzt(); if (unG) { unG(); unG = null; }
  EID = id; letzter = null; if (!id) return;
  offen = FREI.frisch();
  if (load('gg-ein', null) !== id) neuBeginnen(offen);
  save('gg-ein', id);
  let erstes = true;
  unG = NET.F.onSnapshot(NET.F.doc(NET.fs, 'journale', id, 'lage', 'gefahrgut'), { includeMetadataChanges: true }, d => {
    if (d.metadata.fromCache && !d.exists()) return;
    const v = d.exists() ? d.data() : {};
    if (!erstes) return vomServer(v, false);
    const p = {};   // ohne Einsatz Eingegebenes gilt, wo es neuer ist – auch gegenüber dem alten Stand aus dem Gerätespeicher
    for (const [n, e] of Object.entries(offen)) { const [g, k] = n.split('.'); if (!v[g] || !v[g][k] || e.t > (v.t || 0)) { (p[g] = p[g] || {})[k] = e.v; v[g] = { ...(v[g] || {}), [k]: e.v }; } }
    if (d.metadata.fromCache) return vomServer(v, false);
    erstes = false; offen = {}; FREI.leeren();
    if (Object.keys(p).length) teil(p);
    vomServer(v, true);
  }, fehl);
}
FWGeteilt.start((window.FW_CONFIG || {}).firebase, (F, fs) => {
  NET = { F, fs };
  F.onSnapshot(F.doc(fs, 'config', 'gefahrgut'), d => {
    if (d.exists()) { K = { cw: d.data().cw || '', tel: d.data().tel || '' }; save('gg-kontakte', K); if (!tippt($('#sCw')) && !tippt($('#sTel'))) renderK(); }
    else if (!d.metadata.fromCache && (K.cw || K.tel)) kSend();
  }, () => {});
  if (window.FWEinsatz) FWEinsatz.folge(F, fs, einsatz);
});

/* ---------- Tabs ---------- */
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  for (const t of ['tafel', 'karte', 'meldung', 'setup']) $('#t-' + t).hidden = t !== b.dataset.t;
  if (b.dataset.t === 'karte') { initMap(); setTimeout(() => map && map.invalidateSize(), 50); }
  if (b.dataset.t === 'meldung') renderM();
});

renderK(); chips(); decode();
// Direkt zu einem Reiter (z. B. aus dem Chemiewehr-Dashboard): gefahrgut/#karte, #meldung, #setup
// Tafel aus dem Chemiewehr-Feld übernehmen: gefahrgut/#gn=33&un=1203&x=1
{ const q = new URLSearchParams(location.hash.slice(1)); if (q.has('un') || q.has('gn')) {
  $('#iGn').value = (q.get('gn') || '').replace(/\D/g, '').slice(0, 3); $('#iUn').value = (q.get('un') || '').replace(/\D/g, '').slice(0, 4);
  X = q.get('x') === '1'; $('#bX').classList.toggle('on', X); decode(); } }
const tabHash = () => { const h = location.hash.slice(1); const b = h && document.querySelector(`#tabs [data-t="${h}"]`); if (b) b.click(); };
tabHash(); addEventListener('hashchange', tabHash);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.GG_VERSION = VERSION;
})();
