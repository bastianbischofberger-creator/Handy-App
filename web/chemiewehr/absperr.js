/* Feld «Absperrung» im Chemiewehr-Dashboard (Bastian 2026-12-26: «die Absperrung als Widget; wenn man dort etwas
   einzeichnet, soll es auf die Lagekarte gespiegelt werden»).
   Karte (Luftbild) mit der Lageskizze des Einsatzes (lk_skizzen/{Einsatz}, nur ansehen). Sperrzone und Gefahrenzone
   zeichnet man hier Punkt für Punkt; sie gehen nach journale/{Einsatz}/lage/zonen und die Lagekarte übernimmt sie in die
   Skizze (gleicher Stil wie dort). Bis die Lagekarte sie übernommen hat, zeigt das Feld die eigenen Zonen selbst.
   Dazu die Windrichtung (Signatur der Lagekarte, Schlüssel z.wind, von Hand gesetzt, keine Wetterdaten).
   Jede neue oder gelöschte Zone kommt ins Einsatzjournal. Keine Meterwerte: gezeichnet wird von Hand. */
(function () {
'use strict';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function msg(t) { const m = $('#msg'); if (!m) return; m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 3500); }
const NAME = { sperrzone: 'Sperrzone', gefahrenzone: 'Gefahrenzone', wind: 'Windrichtung' };
// Windrichtung (Bastian 2026-12-26): Signatur «Windrichtung» der Lagekarte, von Hand gesetzt; Pfeil zeigt, wohin der Wind weht
const RICHT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'], rName = r => RICHT[Math.round(((r || 0) % 360) / 45) % 8];
const PFEIL = r => `<svg viewBox="0 0 40 40" width="22" height="22" style="transform:rotate(${r}deg)" aria-hidden="true"><path d="M20 2L33 17H24.5V38H15.5V17H7Z" fill="currentColor"/></svg>`;
const S = { F: null, fs: null, U: null, id: null, E: null, lk: null, z: {}, un: [], neu: null };
let map = null, lay = null, draw = null, fit = true;

function karte() {
  if (map || !window.L) return;
  const c = window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905];
  map = L.map('abMap', { zoomControl: true, attributionControl: false }).setView(c, 15);
  L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20 }).addTo(map);
  lay = L.layerGroup().addTo(map); draw = L.layerGroup().addTo(map);
  if (window.FWKarte) FWKarte.wisch(map);   // iPad: ein Finger scrollt die Seite, zwei Finger bewegen die Karte
  if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize()).observe($('#abMap'));
  map.on('zoomend', zeichne);
  map.on('click', e => { if (!S.neu) return; const p = [e.latlng.lat, e.latlng.lng]; if (S.neu.typ === 'wind') S.neu.pts = [p]; else S.neu.pts.push(p); neuZeichnen(); leiste(); });
}
// Skizze der Lagekarte + eigene Zonen, die die Lagekarte noch nicht übernommen hat
function skizze() {
  const d = S.lk && S.lk.dr ? { symbols: S.lk.dr.symbols || [], lines: (S.lk.dr.lines || []).slice(), pin: S.lk.dr.pin || null } : { symbols: [], lines: [] };
  const zT = (S.lk && S.lk.zT) || {};
  for (const [id, e] of Object.entries(S.z)) {
    if (!e || !(e.t > (zT[id] || 0))) continue;
    if (e.typ === 'wind') { const sid = 'cw-' + id, j = d.symbols.findIndex(x => x.id === sid); d.symbols = d.symbols.slice(); if (j >= 0) d.symbols.splice(j, 1);
      if (!e.del && typeof e.la === 'number') d.symbols.push({ id: sid, typeId: 'sig_wind', coordinate: { latitude: e.la, longitude: e.lo }, rotation: e.rot || 0, z: 18 }); continue; }
    const lid = 'cw-' + id, i = d.lines.findIndex(l => l.id === lid);
    if (i >= 0) d.lines.splice(i, 1);
    if (!e.del && Array.isArray(e.pts) && e.pts.length > 2) d.lines.push({ id: lid, typeId: e.typ, points: e.pts.map(q => ({ latitude: q.la, longitude: q.lo })) });
  }
  return d;
}
function zeichne() {
  if (!map) return; lay.clearLayers();
  const LT = window.LAGE_TYPEN, d = skizze();
  if (LT) LT.drawReadOnly(L, map, lay, d, { noPin: S.E && S.E.lat != null });
  if (S.E && S.E.lat != null) L.circleMarker([S.E.lat, S.E.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#c8102e', fillOpacity: 1, interactive: false }).addTo(lay);
  if (fit && S.id) { const b = LT && (d.lines.length || d.symbols.length) ? LT.bounds(d) : null;
    if (b) { map.fitBounds(b, { padding: [20, 20], maxZoom: 18 }); fit = false; } else if (S.E && S.E.lat != null) { map.setView([S.E.lat, S.E.lng], 17); fit = false; } }
  liste();
}
function neuZeichnen() {
  draw.clearLayers(); if (!S.neu) return;
  if (S.neu.typ === 'wind') { const p = S.neu.pts[0]; if (p) L.marker(p, { interactive: false, icon: L.divIcon({ className: 'abwind', html: PFEIL(S.neu.rot), iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(draw); return; }
  const col = S.neu.typ === 'gefahrenzone' ? '#D32F2F' : '#D32F2F', fill = S.neu.typ === 'gefahrenzone' ? '#E8603C' : '#FFE45C';
  if (S.neu.pts.length > 2) L.polygon(S.neu.pts, { color: col, weight: 3, dashArray: '8 6', fillColor: fill, fillOpacity: .35, interactive: false }).addTo(draw);
  else if (S.neu.pts.length > 1) L.polyline(S.neu.pts, { color: col, weight: 3, dashArray: '8 6', interactive: false }).addTo(draw);
  S.neu.pts.forEach(p => L.circleMarker(p, { radius: 5, color: '#fff', weight: 2, fillColor: col, fillOpacity: 1, interactive: false }).addTo(draw));
}
const kann = () => !!(S.id && S.U && !(S.E && S.E.closed));
function leiste() {
  const n = S.neu, k = kann();
  $('#abStart').hidden = !!n; $('#abDraw').hidden = !n;
  document.querySelectorAll('#abStart button').forEach(b => b.disabled = !k);
  if (n) { $('#abHint').textContent = n.typ === 'wind' ? (n.pts.length ? `Wind weht nach ${rName(n.rot)} – Richtung wählen` : 'Windrichtung: Stelle auf der Karte antippen') : `${NAME[n.typ]}: Ecken auf der Karte antippen (${n.pts.length})`;
    $('#abOk').disabled = n.typ === 'wind' ? !n.pts.length : n.pts.length < 3; $('#abUndo').hidden = n.typ === 'wind'; $('#abUndo').disabled = !n.pts.length; }
  const rw = $('#abRicht'); rw.hidden = !n || n.typ !== 'wind';
  if (!rw.hidden) rw.innerHTML = RICHT.map((r, i) => `<button type="button" data-rot="${i * 45}" class="${(n.rot || 0) === i * 45 ? 'on' : ''}" aria-label="Wind weht nach ${r}" title="weht nach ${r}">${PFEIL(i * 45)}</button>`).join('');
  $('#abMap').classList.toggle('zeichnen', !!n);
  const h = $('#abH'), why = !S.U ? 'Nicht angemeldet: Absperrung gibt es nach dem Anmelden auf der Startseite.' : !S.id ? 'Kein laufender Einsatz. Die Absperrung kommt mit dem Einsatz des Einsatzleiters.' : S.E && S.E.closed ? 'Einsatz ist beendet.' : '';
  h.hidden = !why; h.textContent = why;
}
function liste() {
  const L2 = Object.entries(S.z).filter(([, e]) => e && !e.del).sort((a, b) => a[1].t - b[1].t);
  $('#abL').innerHTML = L2.map(([id, e]) => `<li>${e.typ === 'wind' ? `<b class="abwi">${PFEIL(e.rot || 0)}</b>` : `<i class="${e.typ}"></i>`}<span>${e.typ === 'wind' ? 'Wind weht nach ' + rName(e.rot) : NAME[e.typ] || 'Zone'} · ${hm(e.t)}${e.by ? ` <small>${esc(e.by)}</small>` : ''}</span>${kann() ? `<button type="button" data-del="${esc(id)}" aria-label="${NAME[e.typ]} löschen">✕</button>` : ''}</li>`).join('');
  $('#abN').textContent = L2.length ? String(L2.length) : '';
}
function journal(text) {
  const now = Date.now(), id = now.toString(36) + Math.random().toString(36).slice(2, 8);
  S.F.setDoc(S.F.doc(S.fs, 'journale', S.id, 'eintraege', id), { id, t: now, text, src: 'lage', who: (window.FWEinsatz && FWEinsatz.wer(S.U)) || 'Chemiewehr', dev: 'Chemiewehr', created: now }).catch(() => {});
}
function schreib(id, e) {
  S.z = { ...S.z, [id]: e }; zeichne();
  return S.F.setDoc(S.F.doc(S.fs, 'journale', S.id, 'lage', 'zonen'), { z: { [id]: e }, t: Date.now() }, { mergeFields: ['z.' + id, 't'] });
}
$('#abStart').addEventListener('click', e => { const b = e.target.closest('[data-typ]'); if (!b || !kann()) return; const w = b.dataset.typ === 'wind' && S.z.wind && !S.z.wind.del ? S.z.wind : null;
  S.neu = { typ: b.dataset.typ, pts: w ? [[w.la, w.lo]] : [], rot: w ? w.rot || 0 : 0 }; neuZeichnen(); leiste(); });
$('#abRicht').addEventListener('click', e => { const b = e.target.closest('[data-rot]'); if (!b || !S.neu) return; S.neu.rot = +b.dataset.rot; neuZeichnen(); leiste(); });
$('#abUndo').addEventListener('click', () => { if (S.neu) { S.neu.pts.pop(); neuZeichnen(); leiste(); } });
$('#abX').addEventListener('click', () => { S.neu = null; neuZeichnen(); leiste(); });
$('#abOk').addEventListener('click', async () => {
  const n = S.neu; if (!n || !kann()) return;
  if (n.typ === 'wind') { if (!n.pts.length) return; const p = n.pts[0], e = { typ: 'wind', la: +p[0].toFixed(7), lo: +p[1].toFixed(7), rot: n.rot || 0, t: Date.now(), by: (window.FWEinsatz && FWEinsatz.wer(S.U)) || '' };
    S.neu = null; neuZeichnen(); leiste();
    try { await schreib('wind', e); journal(`Chemiewehr: Windrichtung gesetzt – Wind weht nach ${rName(e.rot)} (auf der Lagekarte)`); msg('Windrichtung gespeichert – erscheint auf der Lagekarte'); } catch (x) { msg('Nicht gespeichert – Verbindung prüfen'); }
    return; }
  if (n.pts.length < 3) return;
  const id = uid(), e = { typ: n.typ, pts: n.pts.map(p => ({ la: +p[0].toFixed(7), lo: +p[1].toFixed(7) })), t: Date.now(), by: (window.FWEinsatz && FWEinsatz.wer(S.U)) || '' };
  S.neu = null; neuZeichnen(); leiste();
  try { await schreib(id, e); journal(`Chemiewehr: ${NAME[e.typ]} eingezeichnet (auf der Lagekarte)`); msg(`${NAME[e.typ]} gespeichert – erscheint auf der Lagekarte`); }
  catch (x) { msg('Nicht gespeichert – Verbindung prüfen'); }
});
$('#abL').addEventListener('click', async e => {
  const b = e.target.closest('[data-del]'); if (!b || !kann()) return; const id = b.dataset.del, z = S.z[id]; if (!z) return;
  if (!confirm(`${NAME[z.typ]} löschen? ${z.typ === 'wind' ? 'Sie' : 'Sie'} verschwindet auch auf der Lagekarte.`)) return;
  try { await schreib(id, { typ: z.typ, del: true, t: Date.now(), by: (window.FWEinsatz && FWEinsatz.wer(S.U)) || '' }); journal(`Chemiewehr: ${NAME[z.typ]} gelöscht`); } catch (x) { msg('Nicht gelöscht – Verbindung prüfen'); }
});

function folgen(id, E) {
  S.E = E;
  if (id !== S.id) {
    S.un.forEach(f => f()); S.un = []; S.id = id; S.lk = null; S.z = {}; fit = true; S.neu = null; if (draw) draw.clearLayers();
    if (id) {
      S.un.push(S.F.onSnapshot(S.F.doc(S.fs, 'lk_skizzen', id), d => { let dr = null; try { dr = d.exists() ? JSON.parse(d.data().d) : null; } catch (x) {} S.lk = dr ? { ...d.data(), dr } : null; zeichne(); }, () => {}));
      S.un.push(S.F.onSnapshot(S.F.doc(S.fs, 'journale', id, 'lage', 'zonen'), d => { S.z = d.exists() ? (d.data().z || {}) : {}; zeichne(); }, () => {}));
    }
  }
  karte(); zeichne(); leiste();
}
karte(); leiste();
(async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.on ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    let db; try { db = window.FWFs ? FWFs.init(Fm, app) : Fm.getFirestore(app); } catch (e) { db = Fm.getFirestore(app); }
    Au.onAuthStateChanged(Au.getAuth(app), u => {
      S.U = u && !u.isAnonymous ? u : null; if (!S.U || S.F) return leiste();
      S.F = Fm; S.fs = db; if (window.FWEinsatz) FWEinsatz.folge(Fm, db, folgen);
    });
  } catch (e) { leiste(); }
})();
})();
