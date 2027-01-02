/* Einsatzdisplay ELW – Bildschirm (TV) im ELW. Fester Link anzeige.html?k=<Schlüssel>, ohne Anmeldung (anonym).
   Liest nur das eine Dokument sh_freigaben/<k> (Felder, die in der Kachel «Einsatzdisplay ELW» angewählt sind).
   Ohne Einsatz: Ruhebild mit Logo und Uhr. Verbindet sich nach einem Netzunterbruch selbst wieder; lädt nachts frisch.
   ?vorschau=1: für die Vorschau in der Kachel (Mauszeiger sichtbar, kein automatisches Neuladen).
   ?beispiel=1&f=skizze,asue,…: Beispiel-Einsatz ohne Datenbank (Vorschau, wenn gerade kein Einsatz läuft). */
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Q = new URLSearchParams(location.search);
const k = Q.get('k') || '', VS = Q.get('vorschau') === '1', BSP = Q.get('beispiel') === '1', PM = VS && Q.get('pm') === '1';
if (VS || BSP) document.body.classList.add('vs');
const TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const dauer = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? m + ' Min' : Math.floor(m / 60) + ' h ' + pad(m % 60); };
const show = id => ['vRuhe', 'vEin', 'vEnde'].forEach(v => { $('#' + v).hidden = v !== id; });

let sh = null, online = false, lastSnap = 0, FB = null;
function tick() {
  const n = new Date();
  $('#rClock').textContent = hm(n); $('#kClock').textContent = hm(n);
  $('#rDate').textContent = `${TAGE[n.getDay()]}, ${n.getDate()}. ${MON[n.getMonth()]} ${n.getFullYear()}`;
  if (sh && sh.data && sh.data.e) { kopfZeit(sh.data); kopfRap(sh.data); badge(); zeiten(); }
}
setInterval(tick, 1000);
// Einbrennschutz im Ruhebild: alle 2 Min. ein paar Pixel verschieben
let shf = 0; setInterval(() => { shf = (shf + 1) % 4; $('#vRuhe').style.transform = `translate(${[0, 10, 10, 0][shf]}px,${[0, 0, 10, 10][shf]}px)`; }, 120000);

function ende(t, s) { $('#eT').textContent = t; $('#eS').textContent = s; show('vEnde'); }

/* ---------- Verbindung ---------- */
async function boot() {
  if (BSP) { sh = beispiel(); online = true; render(); return; }
  // Vorschau in der Kachel: Daten kommen direkt von der Einstellseite (gleicher Ursprung), keine eigene Verbindung
  if (PM) { addEventListener('message', e => { if (e.origin !== location.origin || !e.data || !e.data.elw) return; sh = e.data.elw; online = true; render(); }); return; }
  if (!/^[a-z0-9]{20,40}$/.test(k)) return ende('Link unvollständig', 'Bitte in der Kachel «Einsatzdisplay ELW» den Link für den Bildschirm kopieren und hier öffnen.');
  try {
    const [appM, Au, F] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.initializeApp(CFG.firebase, 'elw-anzeige');
    const auth = Au.getAuth(app);
    await Au.setPersistence(auth, Au.browserLocalPersistence).catch(() => {});
    await new Promise(r => { const u = Au.onAuthStateChanged(auth, () => { u(); r(); }); });
    if (!auth.currentUser) await Au.signInAnonymously(auth);
    const fs = F.getFirestore(app); FB = { F, fs };
    F.onSnapshot(F.doc(fs, 'sh_freigaben', k), { includeMetadataChanges: true }, d => {
      online = !d.metadata.fromCache; lastSnap = Date.now();
      if (!d.exists()) return ende('Link nicht gültig', 'Diesen Link gibt es nicht. Bitte den aktuellen Link aus der Kachel «Einsatzdisplay ELW» öffnen.');
      sh = d.data(); render();
    }, e => {
      // Gesperrt (neuer Link erstellt) oder kein Zugriff: Hinweis, später nochmals versuchen
      ende('Link nicht mehr gültig', 'Für diesen Bildschirm wurde ein neuer Link erstellt. Bitte den aktuellen Link aus der Kachel «Einsatzdisplay ELW» öffnen.');
      if (!VS) setTimeout(() => location.reload(), 5 * 60000);
    });
  } catch (e) {
    ende('Keine Verbindung', 'Der Bildschirm versucht es in einer Minute wieder.');
    if (!VS) setTimeout(() => location.reload(), 60000);
  }
}
addEventListener('online', () => { if (!lastSnap && !BSP && !VS) location.reload(); badge(); });
addEventListener('offline', badge);
if (!VS && !BSP) {
  // Alle ~6 Std. frisch laden (Speicher, neue Version) – aber nicht mitten in einem Einsatz
  setInterval(() => { if (!(sh && sh.data && sh.data.e)) location.reload(); }, 6 * 3600000 + Math.random() * 600000);
  // Firestore verbindet selbst wieder; falls nicht: nach 10 Min. ohne Verbindung neu laden
  setInterval(() => { if (navigator.onLine && !online && Date.now() - lastSnap > 10 * 60000) location.reload(); }, 60000);
}

/* ---------- Anzeige ---------- */
function badge() {
  const b = $('#sync'); if (!sh) return;
  const min = Math.round((Date.now() - (sh.upd || 0)) / 60000);
  if (BSP || PM) { b.className = 'sync ok'; b.textContent = BSP ? 'Beispiel' : 'Vorschau'; return; }
  if (!navigator.onLine || !online) { b.className = 'sync err'; b.textContent = 'Keine Verbindung · Stand ' + hm(sh.upd); return; }
  if (min > 4) { b.className = 'sync warn'; b.textContent = 'Stand ' + hm(sh.upd); b.title = 'Kein Gerät mit offenem Einsatzleiter'; return; }
  b.className = 'sync ok'; b.textContent = 'Live';
}
function kopfZeit(d) {
  const E = d.e;
  $('#kD').innerHTML = E.t ? `Alarm ${hm(E.t)}<b>${esc(dauer((E.closed ? (sh.upd || Date.now()) : Date.now()) - E.t))}</b>` : '';
}
/* Nächster Rapport im Kopf (Bastian 2026-12-23: «nicht so gross, aber sichtbar»). 5 Min. vorher gelb, zur Uhrzeit weiss «jetzt» (15 Min.) */
function kopfRap(d) {
  const el = $('#kR'), now = Date.now(), r = (d.rap || []).filter(x => x && x.t + 15 * 60000 > now).sort((a, b) => a.t - b.t)[0];
  el.hidden = !r || !!(d.e && d.e.closed); if (el.hidden) return;
  const lauf = r.t <= now, bald = !lauf && r.t - now <= 5 * 60000, m = Math.ceil((r.t - now) / 60000);
  el.className = 'rp' + (lauf ? ' lauf' : bald ? ' bald' : '');
  el.innerHTML = `${esc(r.art)}${r.ort ? ' · ' + esc(r.ort) : ''}<b>${lauf ? 'jetzt' : hm(r.t) + (m <= 90 ? ` <small style="font-size:.6em">in ${m} Min</small>` : '')}</b>`;
}
function zeiten() { document.querySelectorAll('[data-tin]').forEach(el => { el.textContent = dauer(Date.now() - +el.dataset.tin); });
  if (window.FWMayday) document.querySelectorAll('[data-may]').forEach(el => { el.textContent = FWMayday.uhr(Date.now() - +el.dataset.may); }); }

// Feste Felder nehmen ihre Höhe; Journal und Pendenzen (können lang werden) füllen den Rest
const GROW = { asue: 'flex:1 1 auto', ap: 'flex:1 1 auto', pend: 'flex:0 1 auto;max-height:45%;min-height:14vh', journal: 'flex:1 1 0;min-height:24vh' };
const box = (id, title, body, n, cls) => `<section class="box${cls ? ' ' + cls : ''}" data-id="${id}"${GROW[id] ? ` style="${GROW[id]}"` : ''}><h2>${esc(title)}${n != null && n !== '' ? `<span class="n">${esc(n)}</span>` : ''}</h2><div class="bd">${body}</div></section>`;
const leer = t => `<span class="mute">${esc(t)}</span>`;
const pfeil = (dir, size) => `<svg viewBox="0 0 40 40" style="transform:rotate(${(+dir + 180) % 360}deg)"><path d="M20 3L32 18H24V37H16V18H8Z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const RICHT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const richt = d => RICHT[Math.round(((+d % 360) + 360) % 360 / 45) % 8];

/* Adressen der Absprachepunkte: aus den Daten, sonst bei swisstopo nachschlagen (öffentlich) */
const adrC = {};
function adr(ll, known) {
  if (known) return known;
  const key = ll[0].toFixed(5) + ',' + ll[1].toFixed(5);
  if (key in adrC) return adrC[key] || 'Koordinaten ' + key.replace(',', ', ');
  adrC[key] = ''; if (window.LAGE_TYPEN && !BSP) LAGE_TYPEN.addressAt(ll[0], ll[1]).then(a => { if (a) { adrC[key] = a; render(); } }).catch(() => {});
  return 'Koordinaten ' + key.replace(',', ', ');
}

const TEILE = {
  asue: d => { const A = d.asue; if (!A) return null;
    const MY = A.may && A.may.t ? A.may : null;
    const rows = A.trupps.map(t => t.may && MY ? `<div class="row may"><b>Trupp ${esc(t.nr)}</b><span class="tx">MAYDAY${t.auftrag ? ' · ' + esc(t.auftrag) : ''}</span><span class="r" data-may="${+MY.t}">${FWMayday.uhr(Date.now() - MY.t)}</span></div>`
      : `<div class="row${t.not ? ' nf' : t.rz ? ' rz' : ''}"><b>Trupp ${esc(t.nr)}</b><span class="tx">${esc(t.auftrag || '')}</span><span class="r">${t.not ? 'NOTFALL' : t.rz ? 'Rückzug · ' : ''}${t.tIn && !t.not ? `<span data-tin="${+t.tIn}">${dauer(Date.now() - t.tIn)}</span>` : ''}</span></div>`).join('');
    const nf = MY ? `<span>Mayday</span><b style="color:#ffe600">${MY.nr ? 'T' + esc(MY.nr) : 'JA'}</b>` : `<span>Notfall</span><b style="${A.notfall ? 'color:#ff5a5a' : ''}">${A.notfall ? 'JA' : 'nein'}</b>`;
    // Haus wie im Einsatzleiter (Bastian 2026-12-25): Druck, Funkkanal, Auftrag; ohne Minuten. Alter Sender ohne Stockwerke → bisherige Liste
    if (window.FWRapport && FWRapport.bau) FWRapport.css();
    const haus = window.FWRapport && FWRapport.bau ? FWRapport.bau(A) : null;
    if (haus) return box('asue', 'Atemschutz', `<div class="sums"><div><span>Im Einsatz</span><b>${A.innen}</b></div><div><span>Bereit</span><b>${A.bereit || 0}</b></div><div>${nf}</div></div><div class="bauw">${haus}</div>`, null, MY ? 'may' : A.notfall ? 'alarm' : '');
    return box('asue', 'Atemschutz', `<div class="sums"><div><span>Im Einsatz</span><b>${A.innen}</b></div><div><span>Trupps total</span><b>${A.total}</b></div><div>${nf}</div></div>${rows || leer('Kein Trupp im Einsatz.')}`, null, MY ? 'may' : A.notfall ? 'alarm' : ''); },
  ap: d => { if (!d.ap || !window.LAGE_TYPEN) return null; const LT = LAGE_TYPEN; let n = 0;
    // Rettungsachse: Anfang/Ende als p0/p1 (Firestore nimmt keine Liste in einer Liste); alte Daten mit pts gehen auch
    d.ap.forEach(r => { if (r && !r.pts && r.p0 && r.p1) r.pts = [r.p0, r.p1]; });
    const rows = LT.SYMBOL_TYPES.map(t => { const r = d.ap.find(x => x.id === t.id) || {}; let info;
      if (r.pts && r.pts.length > 1) { n++; info = `${t.nr} ${esc(t.name)}<small>${esc(adr(r.pts[0], r.von))} → ${esc(adr(r.pts[r.pts.length - 1], r.bis))}</small>`; }
      else if (r.ll) { n++; info = `${t.nr} ${esc(t.name)}<small>${esc(adr(r.ll, r.adr))}</small>`; }
      else info = `${t.nr} ${esc(t.name)}<small>noch nicht gesetzt</small>`;
      return r.ll || r.pts ? `<div class="row"><span class="ic">${LT.svgDoc(t, 30)}</span><span class="tx">${info}</span></div>` : ''; }).join('');
    const offen = LT.SYMBOL_TYPES.filter(t => { const r = d.ap.find(x => x.id === t.id) || {}; return !(r.ll || r.pts); });
    return box('ap', 'Absprachepunkte', `<div class="ap">${rows}${offen.length ? `<div class="row leer"><span class="tx">Noch nicht gesetzt: ${offen.map(t => t.nr + ' ' + esc(t.name)).join(', ')}</span></div>` : ''}</div>`, n + '/6'); },
  pend: d => { if (!d.pend) return null; const now = Date.now();
    return box('pend', 'Pendenzen', d.pend.length ? `<div class="pd">${d.pend.map(p => { const rot = p.bis && p.bis + 30 * 60000 < now, gelb = !rot && p.bis && p.bis <= now; return `<div class="row${rot ? ' rot' : gelb ? ' gelb' : ''}"><span class="tx">${esc(p.txt)}${p.wer ? ` <span class="mute">(${esc(p.wer)})</span>` : ''}</span>${p.bis ? `<span class="r">${rot ? 'überfällig ' : gelb ? 'fällig ' : 'bis '}${hm(p.bis)}</span>` : ''}</div>`; }).join('')}</div>` : leer('Keine offenen Pendenzen.'), d.pend.length ? d.pend.length + ' offen' : ''); },
  mittel: d => { const M = d.mittel; if (!M) return null; const fz = M.fz || [], ex = M.ex || [];
    // Kompakt (Bastian 2026-12-23): eine Zeile Zahlen, darunter alle Namen klein
    return box('mittel', 'Mittel im Einsatz', `<div class="mz"><span><b>${fz.length}</b> Fahrzeuge</span><span><b>${M.adf == null ? '–' : M.adf}</b> AdF</span><span><b>${ex.length}</b> Extern</span></div>
      ${fz.length || ex.length ? `<div class="chips sm">${fz.map(n => `<span>${esc(n)}</span>`).join('')}${ex.map(x => `<span class="ex">${esc(x.name)}</span>`).join('')}</div>` : ''}`); },
  journal: d => { if (!d.journal) return null; const nurPrio = (sh.felder || []).includes('jprio') && !(sh.felder || []).includes('journal');
    return box('journal', nurPrio ? 'Prio-Meldungen' : 'Journal', d.journal.length ? `<div class="log">${d.journal.map(e => `<div class="row${e.prio ? ' p' + (window.FWPlattform ? FWPlattform.prioCls(e) : '') : ''}${neuJ(e.t) ? ' neu' : ''}"><time>${hm(e.t)}</time><span>${esc(e.text)}</span></div>`).join('')}</div>` : leer('Noch keine Einträge.')); },
  wetter: d => { const W = d.wx; if (!W) return d.e && d.e.lat != null ? null : null;
    return box('wetter', 'Wind und Wetter', `<div class="wx">${W.dir != null ? pfeil(W.dir) : ''}<div><div class="big">${W.wind != null ? Math.round(W.wind) + ' km/h' : '–'}${W.dir != null ? ' aus ' + richt(W.dir) : ''}</div>
      <div class="d">${W.boe != null ? 'Böen ' + Math.round(W.boe) + ' km/h · ' : ''}${W.temp != null ? Math.round(W.temp) + ' °C' : ''}${W.regen ? ' · Niederschlag ' + W.regen + ' mm' : ''}</div><div class="d mute">Stand ${hm(W.t)}</div></div></div>`, null); }
};
/* QR-Code für die Einsatzbilder (Bastian 2026-12-23): nur solange das Hochladen offen ist */
const qrSvg = url => { if (!url || !window.qrcode) return ''; try { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { return ''; } };
TEILE.qrbilder = d => { const svg = d.qrb && qrSvg(d.qrb.url); if (!svg) return null;
  return box('qrbilder', 'Bilder hochladen', `<div class="qrb"><div class="qrc">${svg}</div><ol><li>Mit der Handy-Kamera scannen</li><li>Name eingeben</li><li>Fotografieren oder Bilder wählen</li></ol></div>`); };
/* QR-Code Brandwache (Bastian 2026-12-29): AdF tragen sich selbst in den Schichtplan ein; nur solange das Eintragen offen ist */
const TG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], tagHm = t => TG[new Date(t).getDay()] + ' ' + hm(t);
TEILE.qrwache = d => { const W = d.qrw, svg = W && qrSvg(W.url); if (!svg) return null;
  return box('qrwache', 'Brandwache', `<div class="qrb"><div class="qrc">${svg}</div><div class="qrw"><b>${esc(W.title)}</b><span>${tagHm(W.start)} – ${tagHm(W.end)}</span>${W.frei == null ? '' : `<em class="${W.frei ? '' : 'voll'}">${W.frei ? W.frei + (W.frei === 1 ? ' Platz frei' : ' Plätze frei') : 'Alles besetzt'}</em>`}<span class="sc">Code scannen und freie Schicht wählen</span></div></div>`); };
TEILE.jprio = TEILE.journal;
/* Journal: was seit dem letzten Bild neu ist, gleitet oben hinein und leuchtet kurz */
let jTop = null; const jNeu = new Map();
function neuJ(t) { return jNeu.has(t) && Date.now() - jNeu.get(t) < 5000; }
function jMerken(d) { const L = d.journal || []; if (!L.length) return; const top = L[0].t;
  if (jTop != null) for (const e of L) { if (e.t > jTop && !jNeu.has(e.t)) jNeu.set(e.t, Date.now()); }
  jTop = Math.max(jTop || 0, top); }
/* Pendenzen: haben nicht alle Platz, wechseln die Seiten alle 8 Sek. */
let pdSeite = 0, pdT = null;
function pendBlaettern() {
  clearInterval(pdT); const bd = document.querySelector('.box[data-id=pend] .bd'), pd = bd && bd.querySelector('.pd'); if (!pd) return;
  const rows = [...pd.children]; rows.forEach(r => { r.hidden = false; }); const h = bd.clientHeight, seiten = [[]]; let y = 0;
  for (const r of rows) { const rh = r.offsetHeight; if (y + rh > h - 4 && seiten[seiten.length - 1].length) { seiten.push([]); y = 0; } seiten[seiten.length - 1].push(r); y += rh; }
  const n = document.querySelector('.box[data-id=pend] h2 .n');
  const zeig = () => { pdSeite %= seiten.length; rows.forEach(r => { r.hidden = !seiten[pdSeite].includes(r); }); pd.classList.remove('ein'); void pd.offsetWidth; pd.classList.add('ein');
    if (n) n.textContent = rows.length + ' offen' + (seiten.length > 1 ? ` · ${pdSeite + 1}/${seiten.length}` : ''); };
  if (seiten.length < 2) { pdSeite = 0; return; }
  bd.classList.add('nomask'); zeig(); pdT = setInterval(() => { pdSeite++; zeig(); }, 8000);
}

let map = null, lay = null, mapSig = '';
function render() {
  if (!sh) return;
  if (sh.aktiv === false) return ende('Link nicht mehr gültig', 'Für diesen Bildschirm wurde ein neuer Link erstellt. Bitte den aktuellen Link aus der Kachel «Einsatzdisplay ELW» öffnen.');
  const d = sh.data || {};
  if (!d.e) { if (map) { map.remove(); map = null; mapSig = ''; } show('vRuhe'); return; }
  show('vEin');
  const E = d.e;
  $('#kT').textContent = E.bez || 'Einsatz';
  $('#kS').textContent = [E.adr, E.stufe, E.el ? 'EL ' + E.el : ''].filter(Boolean).join(' · ');
  document.title = (E.bez || 'Einsatz') + ' – Einsatzdisplay ELW';
  kopfZeit(d); kopfRap(d); badge();
  $('#zu').hidden = !E.closed;
  const MY = d.asue && d.asue.may && d.asue.may.t && window.FWMayday ? d.asue.may : null, nt = $('#not');
  nt.classList.toggle('may', !!MY);
  if (MY) nt.innerHTML = `<span>⚠ MAYDAY · ${esc(FWMayday.wer(MY).toUpperCase())}</span><b data-may="${+MY.t}">${FWMayday.uhr(Date.now() - MY.t)}</b>`;
  else nt.textContent = 'ATEMSCHUTZNOTFALL';
  nt.hidden = !(MY || (d.asue && d.asue.notfall));

  const felder = (sh.felder || []).filter(f => f !== 'skizze'), mitKarte = (sh.felder || []).includes('skizze') && d.skizze != null;
  jMerken(d);
  if (d.rp && window.FWRapport) return rapportZeigen(d, mitKarte);
  if (d.z && d.z.feld) return einzelZeigen(d);
  einzelAus();
  // Rechte Spalte (Bastian 2026-12-23): Pendenzen oben, Journal darunter. Die übrigen Felder in der gewählten Reihenfolge dazwischen.
  const mid = [], right = { pend: null, journal: null, qrbilder: null, qrwache: null }; const seen = new Set();
  for (const f of felder) { const id = f === 'jprio' ? 'journal' : f; if (seen.has(id) || !TEILE[f]) continue; seen.add(id); const h = TEILE[f](d); if (!h) continue; if (id === 'wetter' && mitKarte) continue; if (id in right) right[id] = h; else mid.push(h); }
  const zweiQr = right.qrbilder && right.qrwache ? `<div class="qr2">${right.qrbilder}${right.qrwache}</div>` : right.qrbilder || right.qrwache;   // beide Codes nebeneinander
  const rechts = [right.pend, right.journal, zweiQr].filter(Boolean);   // QR-Code Bilder unten rechts unter dem Journal (Bastian 2026-12-23)
  const nm = mid.length, nmc = nm ? (mitKarte ? 1 : (nm > 3 ? 2 : 1)) : 0, mcols = Array.from({ length: nmc }, () => []);
  mid.forEach((p, i) => mcols[Math.min(nmc - 1, Math.floor(i / Math.ceil(nm / nmc)))].push(p));
  const cols = mcols.concat(rechts.length ? [rechts] : []);
  const g = $('#grid'); g.classList.toggle('dicht', mitKarte ? nmc > 0 && rechts.length > 0 : cols.length >= 3);
  const fr = mitKarte ? ['46fr'].concat(nmc ? ['26fr'] : []).concat(rechts.length ? [nmc ? '28fr' : '40fr'] : []) : cols.map(c => c === rechts ? '1.15fr' : '1fr');
  g.style.gridTemplateColumns = fr.join(' ');
  const colHtml = cols.map(c => `<div class="col">${c.join('')}</div>`).join('');
  if (mitKarte) {
    let mb = $('#mapBox');
    if (!mb) { if (map) { map.remove(); map = null; } g.innerHTML = '<section class="box mapbox" id="mapBox"><h2>Lage</h2><div id="map"></div><div class="windp" id="windp" hidden></div></section>'; mb = $('#mapBox'); }
    [...g.children].forEach(c => { if (c !== mb) c.remove(); });
    mb.insertAdjacentHTML('afterend', colHtml);
    drawMap(d);
  } else {
    if (map) { map.remove(); map = null; mapSig = ''; }
    g.innerHTML = colHtml || `<div class="col">${box('leer', 'Einsatz', leer('Für den Bildschirm sind keine Felder angewählt.'))}</div>`;
  }
  // Leere Listen nicht ausblenden (Maske nur, wenn der Inhalt überläuft)
  g.querySelectorAll('.box .bd').forEach(b => b.classList.toggle('nomask', b.scrollHeight <= b.clientHeight + 2));
  pendBlaettern();
}

/* Zentrale Steuerung (Bastian 2026-12-23): die FU schickt EIN Feld gross auf den Bildschirm (Lageskizze, ein Bild, Journal …) */
let bildSub = null, bild = null;
function einzelAus() { $('#grid').classList.remove('einz'); if (bildSub) { bildSub(); bildSub = null; } }
function bildHolen() {
  if (bildSub || !FB) return;
  bildSub = FB.F.onSnapshot(FB.F.doc(FB.fs, 'sh_freigaben', k + '-bild'), x => { bild = x.exists() ? x.data() : null; render(); }, () => { bild = null; });
}
function einzelZeigen(d) {
  clearInterval(pdT); const g = $('#grid'), z = d.z; g.classList.remove('dicht'); g.classList.add('einz'); g.style.gridTemplateColumns = '1fr';
  if (z.feld !== 'bilder' && bildSub) { bildSub(); bildSub = null; }
  if (z.feld === 'skizze' && d.skizze != null) {
    let mb = $('#mapBox');
    if (!mb) { if (map) { map.remove(); map = null; } g.innerHTML = '<section class="box mapbox" id="mapBox"><h2>Lage</h2><div id="map"></div><div class="windp" id="windp" hidden></div></section>'; mb = $('#mapBox'); }
    [...g.children].forEach(c => { if (c !== mb) c.remove(); });
    return drawMap(d);
  }
  if (map) { map.remove(); map = null; mapSig = ''; }
  let h;
  if (z.feld === 'bilder') {
    const p = z.foto; if (!BSP) bildHolen();
    const src = BSP ? (p ? '../bilder/logo.png' : '') : (p && bild && bild.fid === p.id && String(bild.img || '').startsWith('data:image/jpeg') ? bild.img : '');
    h = `<section class="box bildbox" data-id="bild"><h2>Bild${p ? `<span class="n">${p.nr} / ${p.n} · ${hm(p.t)}${p.by ? ' · ' + esc(p.by) : ''}</span>` : ''}</h2><div class="bd nomask">${
      !p ? leer('Zu diesem Einsatz gibt es noch keine Bilder.') : src ? `<img alt="" src="${esc(src)}">` : leer('Bild wird geladen …')}</div></section>`;
  } else {
    const f = z.feld === 'journal' && !(d.journal) ? null : TEILE[z.feld];
    h = f && f(d) || box('leer', (FWLIST[z.feld] || 'Feld'), leer(z.feld === 'qrbilder' ? 'Das Hochladen ist geschlossen.' : z.feld === 'qrwache' ? 'Zurzeit ist kein Schichtplan zum Eintragen offen.' : 'Dazu gibt es noch keine Daten.'));
  }
  g.innerHTML = `<div class="col">${h}</div>`;
  g.querySelectorAll('.box .bd').forEach(b => b.classList.toggle('nomask', b.scrollHeight <= b.clientHeight + 2));
  if (z.feld === 'pend') pendBlaettern();
}
const FWLIST = { skizze: 'Lage', asue: 'Atemschutz', ap: 'Absprachepunkte', pend: 'Pendenzen', journal: 'Journal', mittel: 'Mittel im Einsatz', wetter: 'Wind und Wetter', qrbilder: 'Bilder hochladen', qrwache: 'Brandwache' };

/* Rapport (App «Rapporte», von Hand gestartet): Karte bleibt links, rechts die Folie statt der Felder; ohne Karte über die ganze Breite */
let rpSig = '';
function rapportZeigen(d, mitKarte) {
  FWRapport.css(); clearInterval(pdT);
  // Folie mit Bild (Bilder / Einsatzplan): Bild kommt als eigenes Dokument (sh_freigaben/<key>-bild), sonst Bild-Abo beenden
  const bf = d.rp.bildFid; $('#grid').classList.remove('einz');
  if (bf && !BSP) bildHolen(); else if (bildSub) { bildSub(); bildSub = null; }
  const bsrc = BSP ? (bf ? '../bilder/logo.png' : '') : (bf && bild && bild.fid === bf && String(bild.img || '').startsWith('data:image/jpeg') ? bild.img : '');
  const g = $('#grid'); g.classList.remove('dicht');
  const sig = d.rp.id + ':' + d.rp.idx, neu = sig !== rpSig; rpSig = sig;
  const html = `<div class="col rpcol${mitKarte ? '' : ' voll'}${neu ? ' neu' : ''}">${FWRapport.folie(d.rp, d.rp.idx, { adr, live: true, bild: bsrc })}</div>`;
  if (mitKarte) {
    g.style.gridTemplateColumns = '54fr 46fr';
    let mb = $('#mapBox');
    if (!mb) { if (map) { map.remove(); map = null; } g.innerHTML = '<section class="box mapbox" id="mapBox"><h2>Lage</h2><div id="map"></div><div class="windp" id="windp" hidden></div></section>'; mb = $('#mapBox'); }
    [...g.children].forEach(c => { if (c !== mb) c.remove(); });
    mb.insertAdjacentHTML('afterend', html);
    drawMap(d);
  } else {
    if (map) { map.remove(); map = null; mapSig = ''; }
    g.style.gridTemplateColumns = '1fr'; g.innerHTML = html;
  }
}
// Zeiten auf der Folie (seit … / in … Min.) alle 30 Sek. nachführen
setInterval(() => { if (sh && sh.data && sh.data.rp) { rpSig = sh.data.rp.id + ':' + sh.data.rp.idx; render(); } }, 30000);

function drawMap(d) {
  const LT = window.LAGE_TYPEN; if (!window.L) return;
  let dr = null; try { dr = JSON.parse(d.skizze); } catch (e) {}
  if (!map) {
    L.Control.Attribution.prototype.options.prefix = false;
    map = L.map('map', { zoomControl: false, attributionControl: true, dragging: VS, scrollWheelZoom: VS, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: VS, zoomSnap: .25 });
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20, attribution: '© swisstopo' }).addTo(map);
    lay = L.layerGroup().addTo(map);
    map.on('zoomend', () => paint());
    if (window.ResizeObserver) new ResizeObserver(() => map && map.invalidateSize()).observe($('#map'));
    mapSig = '';
  }
  const E = d.e;
  const paint = () => {
    lay.clearLayers();
    if (dr && LT) LT.drawReadOnly(L, map, lay, dr, { noPin: E.lat != null });
    if (E.lat != null) { const pz = 22; L.marker([E.lat, E.lng], { interactive: false, icon: L.divIcon({ className: '', html: `<div style="width:${pz}px;height:${pz}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>`, iconSize: [pz, pz], iconAnchor: [pz / 2, pz] }) }).addTo(lay); }
    // Geortete Fahrzeuge + Einsatzleiter (Bastian 2026-12-28): nur aktueller Standort, Farbe nach Alter (shared/fwortkarte.js)
    if (d.ort && window.FWOrtKarte) for (const z of FWOrtKarte.zeichen(map, FWOrtKarte.liste(d.ort.pos), d.ort.cfg))
      L.marker(z.ll, { interactive: false, keyboard: false, zIndexOffset: z.z, icon: L.divIcon({ className: '', html: z.html, iconSize: [0, 0] }) }).addTo(lay);
  };
  drawMap.paint = paint;
  // Ausschnitt nur neu setzen, wenn sich die Skizze räumlich ändert
  const pts = []; if (dr && LT) { const b = LT.bounds(dr); if (b) pts.push(...b); } if (E.lat != null) pts.push([E.lat, E.lng]);
  const sig = JSON.stringify(pts.length > 1 ? L.latLngBounds(pts).toBBoxString() : pts);
  if (sig !== mapSig) {
    mapSig = sig; map.invalidateSize();
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(.12), { maxZoom: 19, animate: false });
    else if (pts.length) map.setView(pts[0], 18, { animate: false });
    else map.setView(window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905], 14, { animate: false });
  }
  paint();
  // Wind oben rechts auf der Karte (wenn «Wind und Wetter» gewählt)
  const W = d.wx, wp = $('#windp');
  if (wp) { wp.hidden = !(W && W.dir != null); if (W && W.dir != null) wp.innerHTML = `${pfeil(W.dir)}<span>Wind ${Math.round(W.wind)} km/h aus ${richt(W.dir)}<small>${W.boe != null ? 'Böen ' + Math.round(W.boe) + ' km/h' : ''}${W.temp != null ? ' · ' + Math.round(W.temp) + ' °C' : ''}</small></span>`; }
}
function paint() { if (drawMap.paint) drawMap.paint(); }
setInterval(paint, 30000);   // Alter der Standorte nachführen

/* ---------- Beispiel (ohne Datenbank) ---------- */
function beispiel() {
  const now = Date.now(), M = 60000, la = 47.46752, lo = 9.58985;
  const P = (dx, dy) => ({ latitude: +(la + dy / 111320).toFixed(6), longitude: +(lo + dx / 75250).toFixed(6) });
  const sym = (id, typeId, dx, dy, x) => ({ id, typeId, coordinate: P(dx, dy), rotation: 0, scale: 1, z: 18, ...(x || {}) });
  const poly = (id, typeId, pts) => ({ id, typeId, points: pts.map(([x, y]) => P(x, y)) });
  const dr = { symbols: [sym('a', 'einsatzleitung', -70, -75), sym('b', 'sig_tlf', -30, -42), sym('c', 'sig_f', 4, 6), sym('d', 'sig_r', -6, 10), sym('e', 'sig_adl', 30, -42), sym('f', 'patientensammelstelle', -110, -60), sym('g', 'sig_hlf', -90, -42), sym('h', 'warteraum', -150, -90)],
    lines: [poly('z', 'gefahrenzone', [[-14, -10], [14, -10], [14, 14], [-14, 14]]), poly('s', 'sperrzone', [[-60, -45], [60, -45], [60, 50], [-60, 50]]), poly('r', 'rettungsachse', [[-160, -30], [-80, -28], [0, -26], [90, -24]])] };
  const ll = s => [s.coordinate.latitude, s.coordinate.longitude];
  const all = (Q.get('f') || '').split(',').filter(Boolean);
  const f = new Set(all.length ? all : ['skizze', 'asue', 'ap', 'pend', 'mittel', 'journal', 'qrbilder', 'wetter']);
  const d = { e: { bez: 'BEISPIEL Brand Mehrfamilienhaus', adr: 'Hauptstrasse 12, 9424 Rheineck', el: 'Muster Hans', t: now - 38 * M, stufe: 'Stufe 2', lat: la, lng: lo }, rap: [{ art: '1. Lagerapport', t: Math.ceil((now + 22 * M) / (5 * M)) * 5 * M, ort: 'ELW' }] };
  if (f.has('skizze')) d.skizze = JSON.stringify(dr);
  if (f.has('skizze')) { const o = (dx, dy, t, name, sym) => ({ lat: P(dx, dy).latitude, lng: P(dx, dy).longitude, t: now - t * M, name, sym });   // geortete Fahrzeuge (Beispiel)
    d.ort = { pos: { el: o(-95, -60, 0.5, 'Einsatzleiter'), m1: o(-45, -95, 2, 'TLF', 'tlf'), m2: o(120, -70, 9, 'HLF', 'hlf'), m3: o(-240, 40, 26, 'MTF', 'mtf'), m4: o(-47, -93, 1, 'ADL', 'adl'), m5: o(-43, -97, 3, 'Pio', 'rw') }, cfg: {} }; }
  if (f.has('ap')) d.ap = [{ id: 'patientensammelstelle', ll: ll(dr.symbols[5]), adr: 'Hauptstrasse 5, 9424 Rheineck' }, { id: 'sanhist' }, { id: 'rettungsachse', p0: [P(-160, -30).latitude, P(-160, -30).longitude], p1: [P(90, -24).latitude, P(90, -24).longitude], von: 'Bahnhofstrasse 2', bis: 'Hauptstrasse 20' }, { id: 'einsatzleitung', ll: ll(dr.symbols[0]), adr: 'Hauptstrasse 7, 9424 Rheineck' }, { id: 'sammelstelle' }, { id: 'warteraum', ll: ll(dr.symbols[7]), adr: 'Parkplatz Gemeindehaus' }];
  const BSPA = () => ({ innen: 3, total: 5, bereit: 1, draussen: 1, notfall: false, floors: ['UG', 'EG', '1. OG', '2. OG', 'Dach'], ...(Q.get('may') === '1' ? { may: { t: now - 72000, nr: '1', stock: '2. OG' } } : {}),
    trupps: [{ nr: '1', stock: '2. OG', kanal: 'K 12', p: 210, auftrag: 'Menschenrettung – Wohnung links', tIn: now - 17 * M, ...(Q.get('may') === '1' ? { may: true } : {}) }, { nr: '2', stock: '2. OG', kanal: 'K 12', p: 90, auftrag: 'Brandbekämpfung Wohnung', tIn: now - 11 * M }, { nr: '3', stock: 'Dach', kanal: 'K 14', p: 150, rz: true, auftrag: 'Kontrolle Dach', tIn: now - 24 * M }],
    bereitL: [{ nr: '4', kanal: 'K 14', p: 300, rett: true, auftrag: 'Rettungstrupp' }] });
  if (f.has('asue')) d.asue = BSPA();
  if (f.has('pend')) d.pend = [{ txt: 'Gasversorgung abstellen lassen', wer: 'Of Gruppe 2', bis: now - 3 * M }, { txt: 'Lüfter Treppenhaus stellen', wer: 'HLF', bis: now + 8 * M }, { txt: 'Bewohner zählen (Sammelstelle)', wer: 'Polizei', bis: null }, { txt: 'Notunterkunft organisieren', wer: 'Gemeinde', bis: now + 20 * M }, { txt: 'Stromversorgung prüfen', wer: 'EW', bis: now + 25 * M }, { txt: 'Ablösung Atemschutz bereitstellen', wer: 'Of Gruppe 1', bis: now + 12 * M }, { txt: 'Verpflegung für 30 Personen', wer: 'Fourier', bis: now + 60 * M }, { txt: 'Brandwache einteilen', wer: 'Einsatzleiter', bis: null }];
  if (f.has('mittel')) d.mittel = { fz: ['ADL', 'HLF', 'MS', 'TLF'], adf: 24, ex: [{ name: 'Rettungsdienst Rheintal', gruppe: 'Rettung' }, { name: 'Kantonspolizei', gruppe: 'Polizei' }, { name: 'FW Thal', gruppe: 'Nachbarwehr' }] };
  if (f.has('journal') || f.has('jprio')) d.journal = [{ t: now - 2 * M, text: 'Person aus 2. OG gerettet, an Rettungsdienst übergeben', prio: true }, { t: now - 6 * M, text: 'ADL in Stellung, Wasserbezug ab Hydrant Hauptstrasse' }, { t: now - 12 * M, text: 'Alarmstufe 2 – FW Thal aufgeboten', prio: true }, { t: now - 18 * M, text: 'Trupp 1 geht vor zur Menschenrettung' }, { t: now - 30 * M, text: 'Eintreffen TLF, Rauch aus Fenster 2. OG' }].filter(e => f.has('journal') || e.prio);
  if (f.has('wetter')) d.wx = { temp: 4, wind: 14, boe: 27, dir: 225, regen: 0, t: now - 4 * M };
  if (f.has('qrbilder')) d.qrb = { url: new URL('../bilder/upload.html?e=beispiel', location.href).href };
  if (f.has('qrwache')) d.qrw = { url: new URL('../schicht/eintragen.html?p=beispiel', location.href).href, title: 'Brandwache – Mehrfamilienhaus', start: Math.ceil(now / 3600000) * 3600000, end: Math.ceil(now / 3600000) * 3600000 + 24 * 3600000, frei: 11 };
  // ?rp=1&i=2: Beispiel eines laufenden Rapports (Vorschau in der App «Rapporte»)
  if (Q.get('rp') === '1' && window.FWRapport) d.rp = { id: 'bsp', art: '1. Lagerapport', t: now - 2 * M, ort: 'ELW', idx: +Q.get('i') || 0, e: d.e, wx: d.wx || { temp: 4, wind: 14, boe: 27, dir: 225, t: now },
    folien: FWRapport.neu('1. Lagerapport').map(x => ({ typ: x.typ, titel: x.titel, text: x.titel === 'Beurteilung' ? 'Brand in Wohnung 2. OG ist unter Kontrolle\nTreppenhaus verraucht, wird belüftet\nKeine weiteren Personen vermisst' : x.titel === 'Entschluss und Aufträge' ? 'Trupp 2: Nachlöscharbeiten\nHLF: Belüften Treppenhaus\nPolizei: Sperrung Hauptstrasse bleibt' : x.text })),
    ap: d.ap, asue: d.asue || BSPA(), mittel: d.mittel, pend: d.pend || [],
    prio: (d.journal || []).filter(e => e.prio), next: { art: '2. Lagerapport', t: now + 43 * M, ort: 'ELW' } };
  // ?z=bilder|skizze|journal …: Beispiel der zentralen Steuerung (ein Feld gross)
  if (Q.get('z')) { const zf = Q.get('z'); d.z = { feld: zf }; if (zf === 'bilder') d.z.foto = { id: 'b', t: now - 5 * M, by: 'Muster Anna', nr: 3, n: 7 }; }
  return { aktiv: true, felder: [...f], upd: now, data: d };
}

tick(); boot();
window.ELW_TEST = { render, get sh() { return sh; } };
