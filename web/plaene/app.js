/* Einsatzpläne – Feuerwehr RTL. Objektpläne (PDF) mit Standort und Radius. Gespeichert in Firestore
   («pl_objekte», PDF in Stücken unter «chunks»), nur für Konten. Für die Startseite wird ein kleiner Index
   (Name, Adresse, Koordinaten, Radius) lokal als «fw-plaene» abgelegt → Hinweis «Einsatzplan vorhanden». */
const VERSION = '1.16.0';
const CFG = window.PL_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const CHUNK = 700000, MAXPDF = 8 * 1024 * 1024;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nrm = s => String(s || '').toLowerCase();
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
/* Geometrie: Punkt (Radius), Strecke (Korridor beidseitig) oder Fläche (Polygon + Rand) */
const M_LAT = 111320, mLng = lat => 111320 * Math.cos(lat * Math.PI / 180);
const encL = a => (a || []).map(p => ({ la: p[0], lo: p[1] }));       // Firestore: keine verschachtelten Listen
const decL = a => (a || []).map(p => Array.isArray(p) ? p : [p.la, p.lo]);
const ptsOf = o => decL(o.line);
/* Mehrere PDF pro Plan (Bastian 2026-12-22): o.pdfs = [{ id, titel, name, size, n, t, v }], o.pdf = erstes PDF (für ältere Apps). Alte Pläne: nur o.pdf. */
const docsOf = o => (o && o.pdfs && o.pdfs.length) ? o.pdfs : (o && o.pdf ? [Object.assign({ id: 'd0', titel: 'Plan' }, o.pdf)] : []);
const center = pts => { const n = pts.length; return n ? [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n] : null; };
const TAGS = ['BMA', 'Schlüsselhülse', 'Schlüsseldepot', 'Tiefgarage', 'Sprinkler', 'Gefahrstoffe', 'Photovoltaik', 'Gas', 'Personen nachts', 'Hydrant', 'Aufzug', 'RWA'];
const TILE = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg';
/* Distanz für den automatischen Hinweis: Plan auf einem Punkt ohne eigenen Radius → Standard-Distanz (⚙ Einstellungen, Firestore config/plaene).
   Gleiche Regel in allen Apps: shared/fwplattform.js › planR. */
const P_DEF = 50;
const planDef = () => window.FWPlattform ? FWPlattform.planDef() : P_DEF;
const eigen = o => window.FWPlattform ? FWPlattform.planEigen(o) : !!(o && o.rEigen);
const RAD = o => { o = Object.assign({}, o, { bis: null }); return window.FWPlattform ? FWPlattform.planR(o) : (o.geo === 'flaeche' ? (o.radius || 0) : o.geo === 'linie' ? (o.radius || 100) : (eigen(o) ? o.radius : P_DEF)); };
/* Temporäre Pläne: bis = Ende des gewählten Tages (ms); erst = Konto, das den Plan erstellt hat */
const abgelaufen = o => !!(o && o.bis && o.bis < Date.now());
const dTag = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const meinTemp = o => !!(o && o.bis && S.user && String(o.erst || '').toLowerCase() === String(S.user.email || '').toLowerCase());
/* Rechte der Rolle (Einstellungen › Rollen › Einsatzpläne); ohne Rolle / Administrator: alles.
   erstellen = neue (auch temporäre) Pläne anlegen, eigene temporäre ändern und löschen; bearbeiten = alle Pläne ändern, Musterpläne, Standard-Distanz; loeschen = alle Pläne löschen */
const may = r => !window.FWZugriff || FWZugriff.darf('plaene', r);
const canNew = () => may('erstellen') || may('bearbeiten');
const canEdit = o => may('bearbeiten') || (may('erstellen') && meinTemp(o));
const canDel = o => may('loeschen') || (may('erstellen') && meinTemp(o));
function rechte() {
  $('#bAdd').hidden = !canNew(); $('#bMuster').classList.toggle('nr', !may('bearbeiten')); $('#bSet').hidden = !may('bearbeiten'); // Standard-Distanz: wer Pläne bearbeiten darf (Bastian 23.12.)
}
addEventListener('fw-zugriff', () => { rechte(); renderDet(); });
const HOME = (window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905]); // Startort aus Einstellungen › Plattform

/* ---------- Firebase ---------- */
let F, fs, A, auth, O;
const S = { list: [], sel: null, user: null, err: '', gem: '', q: '', off: JSON.parse(localStorage.getItem('pl-offline') || '{}') };
function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t; el.title = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln «Einsatzpläne» veröffentlichen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    O = F.collection(fs, 'pl_objekte');
  } catch (e) { $('#sync').textContent = 'Keine Verbindung'; msg('Einsatzpläne brauchen beim ersten Öffnen Internet.'); renderList(); return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
let started = false;
function start() {
  if (started) return; started = true;
  F.onSnapshot(F.query(O, F.orderBy('name')), q => {
    S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); S.err = ''; sync();
    writeIndex(); renderAll();
    const h = location.hash.match(/o=([\w-]+)/); if (h && !S.sel) select(h[1], true);
  }, fail);
  F.onSnapshot(F.doc(fs, 'config', 'plaene'), d => {
    if (!d.exists() && d.metadata.fromCache) return; // noch nichts vom Server: gemerkten Wert behalten
    const v = d.exists() ? d.data() : {}; S.pdUpd = v.upd || 0; S.pdBy = v.by || '';
    S.kat = Array.isArray(v.kat) ? v.kat.filter(k => k && k.id && k.name) : null;
    if (window.FWPlattform) FWPlattform.setPlanDef(v.radius); renderAll(); renderSet();
  }, e => console.warn('config/plaene', e));
  if (window.FWOffline && !(window.FWDemo && FWDemo.on)) FWOffline.auto({ F, fs });   // Offlinemodus: Vorrat alle 12 Std. nachladen
}
// kleiner Index für den Hinweis auf der Startseite (gleiche Herkunft → gleicher Speicher)
function writeIndex() {
  const idx = S.list.filter(o => o.lat != null || o.trig).map(o => ({ id: o.id, name: o.name, adr: o.adr || '', lat: o.lat ?? null, lng: o.lng ?? null, radius: o.radius || null, rEigen: o.rEigen, bis: o.bis || null, stand: o.stand || '', tags: o.tags || [], geo: o.geo || 'punkt', pts: ptsOf(o), trig: o.trig || '', pdf: docsOf(o).length > 0 }));
  try { localStorage.setItem('fw-plaene', JSON.stringify({ t: Date.now(), list: idx })); } catch (e) {}
}

/* ---------- Übersicht ---------- */
const gemeinde = o => o.gemeinde || (String(o.adr || '').match(/\d{4}\s+([^,]+)$/) || [])[1] || '';
const isOld = o => { const m = String(o.pruef || '').match(/(\d{1,2})\.(\d{4})/); if (!m) return false; return new Date(+m[2], +m[1] - 1, 1) < new Date(); };
/* Kategorien (config/plaene.kat): «merkmal» = alle Pläne mit diesem Merkmal, «temp» = alle temporären, «frei» = Pläne selbst zuordnen (Feld kat am Plan).
   Ein Plan kann in mehreren Kategorien sein. Anlegen, umbenennen, löschen: wer Pläne bearbeiten darf. */
const DEFKAT = [{ id: 'bma', name: 'BMA', art: 'merkmal', merkmal: 'BMA' }, { id: 'temp', name: 'Temporäre Einsatzpläne', art: 'temp' }];
const kats = () => Array.isArray(S.kat) ? S.kat : DEFKAT;
const inKat = (o, k) => k.art === 'merkmal' ? (o.tags || []).includes(k.merkmal) : k.art === 'temp' ? !!o.bis : (o.kat || []).includes(k.id);
/* EIN Filter für Karte und Liste (Bastian 2026-12-27): Merkmale, eigene Kategorien und Arten. Innerhalb einer Gruppe «oder», zwischen den Gruppen «und». */
const FI = { mk: new Set(), kat: new Set(), art: new Set(), artAuf: false };
const fAnz = () => FI.mk.size + FI.kat.size + FI.art.size;
const fPasst = o => (!FI.mk.size || mkOf(o).some(m => FI.mk.has(m.id))) && (!FI.art.size || FI.art.has(artOf(o)))
  && (!FI.kat.size || kats().some(k => FI.kat.has(k.id) && inKat(o, k)));
// Kategorien vom Typ «Merkmal», die schon als Merkmal-Knopf da sind (z. B. BMA), nicht doppelt zeigen
const katZeigen = () => kats().filter(k => !(k.art === 'merkmal' && MK.some(m => m.t.includes(k.merkmal))));
function filtered() {
  const q = nrm(S.q).trim();
  return S.list.filter(o => (!S.gem || gemeinde(o) === S.gem) && fPasst(o) && (!q || nrm(o.name + ' ' + o.adr + ' ' + o.typ + ' ' + (o.tags || []).join(' ')).includes(q)));
}
function renderChips() {
  const g = [...new Set(S.list.map(gemeinde).filter(Boolean))].sort();
  $('#cG').innerHTML = ['', ...g].map(x => `<button type="button" data-g="${esc(x)}" class="${S.gem === x ? 'on' : ''}">${esc(x || 'Alle')}</button>`).join('');
  for (const id of [...FI.kat]) if (!kats().some(k => k.id === id)) FI.kat.delete(id);
  const n = (f, set, id) => S.list.filter(f).length, cnt = {}, mc = {};
  S.list.forEach(o => { const a = artOf(o); cnt[a] = (cnt[a] || 0) + 1; mkOf(o).forEach(m => { mc[m.id] = (mc[m.id] || 0) + 1; }); });
  const N = x => ` <span class="n">${x || 0}</span>`, an = fAnz();
  $('#cK').innerHTML = '<span class="kl">Filter</span>' + (an ? '<button type="button" class="reset" data-f="reset">✕ Alle zeigen</button>' : '')
    + MK.filter(m => mc[m.id] || FI.mk.has(m.id)).map(m => `<button type="button" data-mk="${m.id}" class="fm ${FI.mk.has(m.id) ? 'on' : ''}">${mkHtml(m)}${esc(m.n)}${N(mc[m.id])}</button>`).join('')
    + katZeigen().map(k => `<button type="button" data-k="${esc(k.id)}" class="${FI.kat.has(k.id) ? 'on' : ''}">${esc(k.name)}${N(n(o => inKat(o, k)))}</button>`).join('')
    + `<button type="button" data-f="arten" class="${FI.art.size ? 'on' : ''}" aria-expanded="${FI.artAuf}">Arten${FI.art.size ? ' (' + FI.art.size + ')' : ''} ${FI.artAuf ? '▴' : '▾'}</button>`
    + (may('bearbeiten') ? '<button type="button" class="add" data-k="+">+ Kategorie</button>' : '');
  const cA = $('#cA'); cA.hidden = !FI.artAuf;
  cA.innerHTML = FI.artAuf ? ARTEN.filter(a => cnt[a.id] || FI.art.has(a.id)).map(a => `<button type="button" data-art="${a.id}" class="fm ${FI.art.has(a.id) ? 'on' : ''}"><span class="d" style="background:${a.c}">${a.svg}</span>${esc(a.n)}${N(cnt[a.id])}</button>`).join('') : '';
}
function renderList() {
  const l = filtered();
  $('#list').innerHTML = l.length ? l.map(o => `<li><button type="button" data-o="${o.id}" class="${S.sel === o.id ? 'sel' : ''}">${(n => n > 1 ? `<span class="pdfic">${n}<br>PDF</span>` : n ? '<span class="pdfic">PDF</span>' : '<span class="pdfic no">kein<br>PDF</span>')(docsOf(o).length)}<span class="li-t"><b>${esc(o.name)}</b><small>${esc(o.adr || 'ohne Adresse')}</small><small class="${isOld(o) ? 'old' : ''}">${o.stand ? 'Stand ' + esc(o.stand) : 'ohne Stand'}${isOld(o) ? ' – überprüfen' : ''}${S.off[o.id] === o.upd ? ' · offline ✓' : ''}</small>${o.bis ? `<small class="tmp${abgelaufen(o) ? ' ab' : ''}">${abgelaufen(o) ? 'Temporär, abgelaufen am ' : 'Temporär bis '}${dTag(o.bis)}</small>` : ''}${docsOf(o).length ? '' : '<small class="nopdf">Kein Plan hinterlegt</small>'}</span><span class="typ">${esc(o.typ || '')}</span></button></li>`).join('')
    : `<li class="empty">${S.list.length ? 'Keine Treffer.' : (S.user ? 'Noch keine Einsatzpläne. Mit «+ Plan hinzufügen» den ersten Testplan erfassen.' : 'Anmelden, um die Einsatzpläne zu sehen.')}</li>`;
}
let map = null, pins = null;
// Namensschild nur mit Maus (PC); auf iPhone/iPad blitzte es beim Antippen kurz auf
const HOVER = matchMedia('(hover: hover) and (pointer: fine)').matches;
const tip = (l, t, op) => HOVER ? l.bindTooltip(t, op) : l;
const metersPerPx = () => map ? 156543.03 * Math.cos(map.getCenter().lat * Math.PI / 180) / Math.pow(2, map.getZoom()) : 1;
/* ---- Markierungen auf der Karte (Bastian 2026-12-26, Variante C) ----
   Symbol + Farbe pro Art (Typ), nahe Pläne werden bis Zoom 15 zu einer Zahl zusammengefasst,
   ab Zoom 16 (oder ausgewählt) Namensschild mit den Merkmal-Symbolen. Linien dünn, Bahn schwarz-weiss.
   «Legende · Filter»: ist ein Merkmal gewählt, sieht man auch von weit weg nur diese Pläne mit Symbol. */
const SV = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const ARTEN = [
  ['wohnen', 'Wohnen', '#d9480f', '<path d="M12 3.5 2.5 11.5h2.8V20h5v-5.2h3.4V20h5v-8.5h2.8z"/>'],
  ['heim', 'Heim / Spital', '#c2255c', '<path d="M9.6 3.5h4.8v6.1h6.1v4.8h-6.1v6.1H9.6v-6.1H3.5V9.6h6.1z"/>'],
  ['schule', 'Schule', '#1864ab', '<path d="M12 3.5 1.5 9 12 14.5 20 10.3V16h2V9zM5.5 13.2v3.6c0 1.6 2.9 3.4 6.5 3.4s6.5-1.8 6.5-3.4v-3.6L12 16.6z"/>'],
  ['gewerbe', 'Gewerbe / Industrie', '#6741d9', '<path d="M2.5 21V11l5 3v-3l5 3v-3l5 3V3.5h4V21z"/>'],
  ['halle', 'Halle / Versammlung', '#0b7285', '<circle cx="8" cy="7.5" r="3.2"/><circle cx="16.3" cy="7.5" r="3.2"/><path d="M1.8 20.5c0-4.2 2.6-7.3 6.2-7.3s6.2 3.1 6.2 7.3zM13 13.7c1-.4 2.1-.5 3.3-.5 3.6 0 6.1 3.1 6.1 7.3h-6.6c0-2.8-1-5.2-2.8-6.8z"/>'],
  ['hotel', 'Hotel', '#9c36b5', '<path d="M2 5.5h2.4V13h6.8V8h7.6a3.3 3.3 0 0 1 3.3 3.3v9.2h-2.4v-3H4.4v3H2z"/><circle cx="7.6" cy="10.2" r="2.3"/>'],
  ['tg', 'Tiefgarage', '#343a40', '<path fill-rule="evenodd" d="M4.5 11.5l1.7-4.7a2 2 0 0 1 1.9-1.3h7.8a2 2 0 0 1 1.9 1.3l1.7 4.7v7h-2.6v-2H7.1v2H4.5zm2.6-.3h9.8l-1.1-3.4H8.2zM7.8 12.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm8.4 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/>'],
  ['land', 'Landwirtschaft', '#5c940d', '<path fill-rule="evenodd" d="M12 2.8 2.8 9v12h18.4V9zM8.6 14.6h6.8V21H8.6z"/>'],
  ['bahn', 'Bahn', '#212529', '<path fill-rule="evenodd" d="M7.2 2.8h9.6a3.2 3.2 0 0 1 3.2 3.2v9a3.2 3.2 0 0 1-2 3l2 3.2h-2.5l-1.8-2.9H8.3l-1.8 2.9H4l2-3.2a3.2 3.2 0 0 1-2-3V6a3.2 3.2 0 0 1 3.2-3.2zM6.4 6.6v4.6h11.2V6.6zM8 13.4a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm8 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/>'],
  ['strasse', 'Autobahn / Strasse', '#00843d', '<path d="M3 7.2h18v2.6H3zM9.3 11.4h2l-.6 9.6H5.6zM12.7 11.4h2l3.7 9.6h-5.1zM5.5 9.8h2.3v2.4H5.5zM16.2 9.8h2.3v2.4h-2.3z"/>'],
  ['wasser', 'Gewässer', '#1971c2', '<path d="M2 9.2c2.5-2.2 4.6-2.2 7 0s4.5 2.2 7 0 4.4-2.2 6 0M2 15.6c2.5-2.2 4.6-2.2 7 0s4.5 2.2 7 0 4.4-2.2 6 0" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'],
  ['anderes', 'Anderes', '#6c757d', '<circle cx="12" cy="12" r="4.6"/>']
].map(([id, n, c, p]) => ({ id, n, c, svg: SV(p) }));
const ARTI = Object.fromEntries(ARTEN.map(a => [a.id, a]));
function artOf(o) {
  const t = String(o.typ || '').toLowerCase(), n = String(o.name || '');
  if (/^wohn/.test(t)) return 'wohnen'; if (/^heim|spital/.test(t)) return 'heim'; if (/^schul/.test(t)) return 'schule';
  if (/^gewerbe|industrie/.test(t)) return 'gewerbe'; if (/^halle|versamml/.test(t)) return 'halle'; if (/^hotel/.test(t)) return 'hotel';
  if (/tiefgarage/.test(t)) return 'tg'; if (/landw/.test(t)) return 'land'; if (/^bahn/.test(t)) return 'bahn';
  if (/autobahn|strasse/.test(t)) return 'strasse'; if (/gewässer|wasser/.test(t)) return 'wasser';
  if (!t || t === 'anderes') { if (/\bA\d+\b|Autobahn|tunnel/i.test(n)) return 'strasse'; if (/Rhein\b|Hafen|See\b|Bach\b/i.test(n)) return 'wasser'; }  // ältere Pläne mit «Anderes»
  return 'anderes';
}
// Merkmale mit eigenem Symbol (Bastian: Schlüsselhülse, BMA, Tiefgarage, Photovoltaik)
const MK = [
  { id: 'bma', n: 'BMA', t: ['BMA'], cls: 'mk-bma', h: '<span>BMA</span>' },
  { id: 'key', n: 'Schlüsselhülse', t: ['Schlüsselhülse', 'Schlüsseldepot'], cls: 'mk-key', h: SV('<circle cx="7.5" cy="12" r="4.3" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M11.4 10.6h10.1v2.8h-1.8v3.2h-2.8v-3.2h-1.6v2.4h-2.8v-2.4h-1.1z" fill="currentColor"/>') },
  { id: 'tg', n: 'Tiefgarage', t: ['Tiefgarage'], typ: /tiefgarage/i, cls: 'mk-tg', h: '<span>P</span>' },
  { id: 'pv', n: 'Photovoltaik', t: ['Photovoltaik'], cls: 'mk-pv', h: SV('<path d="M2.5 17.5 5.5 7h13l3 10.5z" fill="currentColor"/><path d="M4.3 12.3h15.4M9.8 7l-1.3 10.5M14.2 7l1.3 10.5" stroke="#fab005" stroke-width="1.4"/><path d="M11 17.5h2V21h-2z" fill="currentColor"/>') }
];
const mkOf = o => MK.filter(m => (o.tags || []).some(t => m.t.includes(t)) || (m.typ && m.typ.test(o.typ || '')));
const mkHtml = m => `<span class="mk ${m.cls}" title="${m.n}">${m.h}</span>`;
/* EIN Symbol pro Objekt (Bastian 2026-12-26): beim Erfassen wählbar (Feld sym); «auto» = BMA vor Schlüsselhülse vor Tiefgarage vor Photovoltaik,
   ohne diese Merkmale das Symbol der Art. Ist im Filter ein Merkmal gewählt, zeigt das Objekt dieses. */
const symOf = o => { const mk = mkOf(o);
  if (FI.mk.size) { const f = mk.find(m => FI.mk.has(m.id)); if (f) return f; }
  if (o.sym === 'art') return null; const w = MK.find(m => m.id === o.sym); return w || mk[0] || null; };
const kurz = s => String(s || '').replace(/^MUSTER\s+/, '');
let leg = null, legAuf = false;
/* «Legende» unten links erklärt nur die Symbole (gefiltert wird oben im Filter). Zeigt nur, was bei den Plänen vorkommt. */
function renderLeg(l) {
  if (!leg) {
    const C = L.Control.extend({ onAdd: () => { const d = L.DomUtil.create('div', 'pleg'); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
      d.addEventListener('click', e => { if (!e.target.closest('[data-lg]')) return; legAuf = !legAuf; renderLeg(S.list.filter(o => o.lat != null)); }); return d; } });
    new C({ position: 'bottomleft' }).addTo(map); leg = map._controlCorners.bottomleft.lastChild;
  }
  const art = new Set(l.map(artOf)), mk = new Set(l.flatMap(o => mkOf(o).map(m => m.id)));
  leg.className = 'pleg' + (legAuf ? ' auf' : '');
  leg.innerHTML = `<div class="lgk"><button type="button" data-lg="auf" class="tg" aria-expanded="${legAuf}">${legAuf ? 'Legende schliessen' : 'Legende'}</button></div>` + (legAuf ? `
    <div class="lgr">${MK.filter(m => mk.has(m.id)).map(m => `<span class="li">${mkHtml(m)}${esc(m.n)}</span>`).join('')}</div>
    <div class="lgr">${ARTEN.filter(a => art.has(a.id)).map(a => `<span class="li"><span class="d" style="background:${a.c}">${a.svg}</span>${esc(a.n)}</span>`).join('')}</div>
    <small class="lgh">Ein Symbol pro Objekt: BMA vor Schlüsselhülse, Tiefgarage, Photovoltaik, sonst Art. Rand = Farbe der Art. Zahl = mehrere Pläne, antippen zum Heranzoomen.</small>` : '');
}
function planLinie(o, a, P, z, sel) {
  const fern = z < 15, op = fern ? .55 : .9, w = fern ? 2 : 3.5, on = () => select(o.id, true);
  if (sel) L.polyline(P, { color: '#44546a', weight: Math.max(8, 2 * RAD(o) / metersPerPx()), opacity: .15, interactive: false }).addTo(pins);
  if (a.id === 'bahn') {
    tip(L.polyline(P, { color: '#212529', weight: (sel ? w + 2 : w) + 2, opacity: op, bubblingMouseEvents: false }), esc(o.name)).on('click', on).addTo(pins);
    L.polyline(P, { color: '#fff', weight: Math.max(1.5, w - 1.5), opacity: op, dashArray: '7 7', interactive: false }).addTo(pins); return;
  }
  L.polyline(P, { color: '#fff', weight: w + 3, opacity: op * .8, interactive: false }).addTo(pins);
  tip(L.polyline(P, { color: a.c, weight: sel ? w + 2 : w, opacity: op, bubblingMouseEvents: false }), esc(o.name)).on('click', on).addTo(pins);
}
function planPins(l0) {
  renderLeg(S.list.filter(o => o.lat != null));
  const z = map.getZoom(), W = map.getSize().x, l = l0, items = [];
  for (const o of l) {
    const sel = o.id === S.sel, a = ARTI[artOf(o)], g = o.geo || 'punkt', P = ptsOf(o);
    if (g === 'linie' && P.length > 1) planLinie(o, a, P, z, sel);
    else if (g === 'flaeche' && P.length > 2) tip(L.polygon(P, { color: a.c, weight: 2.5, dashArray: '6 4', fillOpacity: sel ? .22 : .07, bubblingMouseEvents: false }), esc(o.name)).on('click', () => select(o.id, true)).addTo(pins);
    else if (sel) L.circle([o.lat, o.lng], { radius: RAD(o), color: '#44546a', weight: 2, fillOpacity: .12, interactive: false }).addTo(pins);
    items.push({ o, a, sel, p: map.latLngToLayerPoint([o.lat, o.lng]) });
  }
  // weit weg: nahe Pläne zu einer Zahl zusammenfassen (nicht, wenn ein Merkmal gefiltert ist)
  let gruppen = items.map(i => [i]);
  // nah (oder mit Merkmal-Filter) nur Pläne am selben Objekt (wenige Pixel auseinander) zusammen
  const R = z < 16 && !FI.mk.size ? 40 : 12;
  gruppen = [];
  for (const it of items) { const g = !it.sel && gruppen.find(g => !g[0].sel && g[0].p.distanceTo(it.p) < R); if (g) g.push(it); else gruppen.push([it]); }
  for (const g of gruppen) {
    if (g.length > 1) {
      const lat = g.reduce((s, i) => s + i.o.lat, 0) / g.length, lng = g.reduce((s, i) => s + i.o.lng, 0) / g.length;
      const ring = g.map((i, k) => `${i.a.c} ${k / g.length * 360}deg ${(k + 1) / g.length * 360}deg`).join(',');
      tip(L.marker([lat, lng], { icon: L.divIcon({ className: '', html: `<div class="pcl" style="background:conic-gradient(${ring})"><b>${g.length}</b></div>`, iconSize: [38, 38], iconAnchor: [19, 19] }), bubblingMouseEvents: false, keyboard: false }),
        g.map(i => esc(i.o.name)).join('<br>'), { direction: 'top', offset: [0, -18] })
        .on('click', () => { const b = L.latLngBounds(g.map(i => [i.o.lat, i.o.lng]));
          if (z >= 17 || map.getBoundsZoom(b.pad(.5)) <= z) select(g[0].o.id, true); else map.fitBounds(b.pad(.5), { maxZoom: 18 }); }).addTo(pins);
      continue;
    }
    const { o, a, sel } = g[0], mk = mkOf(o), sy = symOf(o), s = sel ? 38 : 30;
    let extra = '';
    if (z >= 16 || sel) {
      const x = map.latLngToContainerPoint([o.lat, o.lng]).x, links = x > W * .55;   // Schild auf die Seite mit mehr Platz, damit es am Rand nicht abgeschnitten wird
      extra = `<div class="plab ${links ? 'li' : 're'}" style="--o:${s + 4}px;max-width:${Math.max(120, Math.round((links ? x : W - x) - s / 2 - 12))}px;border-color:${a.c}"><span class="nm">${esc(kurz(o.name))}</span>${mk.map(mkHtml).join('')}</div>`;
    }
    tip(L.marker([o.lat, o.lng], { zIndexOffset: sel ? 1000 : 0, keyboard: false, icon: L.divIcon({ className: '', html: `<div class="pp${sel ? ' sel' : ''}${sy ? ' ms ' + sy.cls : ''}" style="--c:${a.c}">${sy ? sy.h : a.svg}${isOld(o) ? '<span class="old" title="überprüfen">!</span>' : ''}${extra}</div>`, iconSize: [s, s], iconAnchor: [s / 2, s / 2] }), bubblingMouseEvents: false }),
      esc(o.name), { direction: 'top', offset: [0, -s / 2] })
      .on('click', () => select(o.id, true)).addTo(pins);
  }
}
function renderMap() {
  if (!window.L) return;
  if (!map) {
    L.Control.Attribution.prototype.options.prefix = false;
    map = L.map('map').setView(HOME, 14);
    L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(map);
    pins = L.layerGroup().addTo(map);
    map.on('zoomend', renderMap);
    map.on('click', () => { if (S.sel) select(null); });   // Tipp neben die Pläne: Auswahl weg, Karte wieder gross
  }
  pins.clearLayers();
  planPins(filtered().filter(o => o.lat != null));
}
function renderDet() {
  const o = S.list.find(x => x.id === S.sel), d = $('#det'), D = docsOf(o);
  placeDet();
  if (!o) { d.hidden = true; return; }
  d.hidden = false;
  d.innerHTML = `<button type="button" class="back" data-a="back">‹ Alle Einsatzpläne</button><div class="info"><span class="mute" style="font-size:13px;font-weight:700;letter-spacing:.06em">AUSGEWÄHLT</span><b>${esc(o.name)}</b>
    <div class="mute">${esc(o.adr || 'ohne Adresse')} · ${o.geo === 'linie' ? 'Strecke, Bereich ±' + RAD(o) + ' m' : o.geo === 'flaeche' ? 'Fläche + ' + RAD(o) + ' m Rand' : 'Radius ' + RAD(o) + ' m' + (eigen(o) ? ' (eigener Wert)' : ' (Standard)')}</div>
    <div class="mute">${o.stand ? 'Stand ' + esc(o.stand) : 'ohne Stand'}${o.pruef ? ' · Überprüfung ' + esc(o.pruef) : ''}</div>
    ${o.bis ? `<div style="font-weight:700;margin-top:4px;color:${abgelaufen(o) ? 'var(--old)' : 'var(--c)'}">${abgelaufen(o) ? 'Temporärer Plan, abgelaufen am ' + dTag(o.bis) + ': erscheint bei keinem Einsatz mehr' : 'Temporärer Plan, gültig bis ' + dTag(o.bis)}</div>` : ''}
    ${D.length ? '' : '<div style="color:var(--red);font-weight:700;margin-top:4px">Kein Plan (PDF) hinterlegt</div>'}
    ${o.tags && o.tags.length ? `<div class="tags">${o.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
    ${o.bem ? `<p style="margin:8px 0 0">${esc(o.bem)}</p>` : ''}</div>
    ${D.length ? `<div class="docs"><div class="dh"><b>${D.length > 1 ? D.length + ' Pläne' : 'Plan'}</b><button type="button" class="pri" data-a="open" data-d="0">${D.length > 1 ? 'Alle ansehen' : 'Plan öffnen'}</button></div>
      <div class="ths">${D.map((x, i) => { const k = thKey(o, x), t = TH.get(k);
        return `<button type="button" class="th" data-a="open" data-d="${i}" data-k="${esc(k)}"><span class="thi">${t && t.url ? `<img alt="" src="${t.url}">` : 'PDF'}</span><span class="tht"><b>${esc(x.titel || x.name || 'Plan')}</b><small>${t ? esc(t.info) : Math.round((x.size || 0) / 1024) + ' KB'}</small></span></button>`; }).join('')}</div></div>` : ''}
    <div class="acts">${canEdit(o) ? '<button type="button" data-a="edit">Bearbeiten</button>' : ''}${canDel(o) ? '<button type="button" class="danger" data-a="del">Löschen</button>' : ''}</div>`;
  if (D.length) thWatch(o);
}
/* PC/iPad: Objektseite links anstelle der Liste; Handy: unter der Karte */
const PHONE = matchMedia('(max-width:600px)');
function placeDet() { const d = $('#det'), host = PHONE.matches ? $('#map').parentNode : $('#lsec'); if (d.parentNode !== host) host.appendChild(d); }
PHONE.addEventListener('change', () => { placeDet(); if (map) setTimeout(() => map.invalidateSize(), 30); });
/* Vorschaubilder: 1. Seite jedes PDF, erst geladen, wenn sichtbar; gemerkt pro PDF-Stand */
const TH = new Map(), BL = new Map(), thQ = []; let thRun = 0, thIO = null;
const thKey = (o, x) => o.id + '|' + (x.v || x.id || 0) + '|' + (x.size || 0);
const AFMT = [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210]];
function fmtOf(w, h) { const a = Math.min(w, h) * 25.4 / 72, b = Math.max(w, h) * 25.4 / 72, f = AFMT.find(([, x, y]) => Math.abs(a - x) < 6 && Math.abs(b - y) < 6);
  return (f ? f[0] : Math.round(a) + '×' + Math.round(b) + ' mm') + (w > h ? ' quer' : ' hoch'); }
async function blobOf(o, dm) { const k = thKey(o, dm); if (BL.has(k)) return BL.get(k);
  const b = await pdfBlob(o, dm); BL.set(k, b); if (BL.size > 40) BL.delete(BL.keys().next().value); return b; }
let thO = null;
function thWatch(o, sel) {
  thO = o;
  if (!thIO) thIO = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; thIO.unobserve(e.target); const k = e.target.dataset.k;
    if (!TH.has(k) && !thQ.some(q => q.k === k)) { const x = thO && docsOf(thO)[+e.target.dataset.d]; if (x) { thQ.push({ k, o: thO, x }); thNext(); } } }), { rootMargin: '120px' });
  document.querySelectorAll(sel || '#det .th').forEach(b => { if (!TH.has(b.dataset.k)) thIO.observe(b); });
}
async function thNext() {
  if (thRun >= 2 || !thQ.length) return; const j = thQ.shift(); thRun++;
  try {
    await pdfLib(); const blob = await blobOf(j.o, j.x);
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    const pg = await doc.getPage(1), v = pg.getViewport({ scale: 1 }), sc = Math.min(240 / v.width, 220 / v.height), vp = pg.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const t = { url: cv.toDataURL('image/jpeg', .82), info: fmtOf(v.width, v.height) + (doc.numPages > 1 ? ' · ' + doc.numPages + ' S.' : '') };
    cv.width = cv.height = 0; doc.destroy(); TH.set(j.k, t);
    document.querySelectorAll('[data-k]').forEach(b => { if (b.dataset.k === j.k) { b.querySelector('.thi').innerHTML = `<img alt="" src="${t.url}">`; const s = b.querySelector('.tht small'); if (s) s.textContent = t.info; } });
  } catch (e) { TH.set(j.k, { url: '', info: navigator.onLine ? 'Vorschau fehlt' : 'offline nicht da' }); }
  thRun--; thNext();
}
function renderAll() { renderChips(); renderList(); renderMap(); renderDet(); }
function select(id, doCenter) { const center = doCenter;
  S.sel = id; history.replaceState(null, '', id ? '#o=' + id : location.pathname); renderList(); renderMap(); renderDet();
  const o = S.list.find(x => x.id === id); if (!(center && o && o.lat != null && map)) return;
  const P = ptsOf(o); if ((o.geo === 'linie' || o.geo === 'flaeche') && P.length > 1) map.fitBounds(L.latLngBounds(P).pad(.2)); else map.setView([o.lat, o.lng], 17);
}
/* Handy: Umschalter «Karte | Einsatzpläne» (Wahl wird gemerkt) */
function tab(t) {
  t = t === 'karte' ? 'karte' : 'liste'; document.body.classList.toggle('t-karte', t === 'karte'); document.body.classList.toggle('t-liste', t === 'liste');
  document.querySelectorAll('#tabs [data-t]').forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-selected', b.dataset.t === t); });
  try { localStorage.setItem('pl-tab', t); } catch (e) {}
  if (t === 'karte' && map) setTimeout(() => map.invalidateSize(), 30);
}
tab(localStorage.getItem('pl-tab') || 'liste');
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab(b.dataset.t); scrollTo(0, 0); } });
$('#q').addEventListener('input', e => { S.q = e.target.value; renderList(); renderMap(); });
$('#cG').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; S.gem = b.dataset.g; renderAll(); });
const tgl = (set, id) => { set.has(id) ? set.delete(id) : set.add(id); };
$('#cK').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.k === '+') return katForm(null);
  if (b.dataset.f === 'reset') { FI.mk.clear(); FI.kat.clear(); FI.art.clear(); }
  else if (b.dataset.f === 'arten') FI.artAuf = !FI.artAuf;
  else if (b.dataset.mk) tgl(FI.mk, b.dataset.mk); else if (b.dataset.k) tgl(FI.kat, b.dataset.k); else return;
  renderAll(); });
$('#cA').addEventListener('click', e => { const b = e.target.closest('[data-art]'); if (!b) return; tgl(FI.art, b.dataset.art); renderAll(); });
$('#list').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return;
  if (matchMedia('(max-width:600px)').matches) { tab('karte'); scrollTo(0, 0); if (map) map.invalidateSize(); }   // Karte zuerst sichtbar, sonst passt der Ausschnitt nicht
  select(b.dataset.o, true); }); // Handy: zur Karte wechseln und Plan zeigen
$('#det').addEventListener('click', async e => {
  const a = e.target.closest('[data-a]'); if (!a) return; const o = S.list.find(x => x.id === S.sel); if (!o) return;
  if (a.dataset.a === 'back') { select(null); return; }
  if (a.dataset.a === 'open') openPdf(o, +(a.dataset.d || 0));
  if (a.dataset.a === 'edit' && canEdit(o)) openForm(o);
  if (a.dataset.a === 'del' && canDel(o)) {
    if (!confirm(`«${o.name}» mit dem Plan endgültig löschen – auf allen Geräten?`)) return;
    try { const q = await F.getDocs(F.collection(O, o.id, 'chunks')); await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); await F.deleteDoc(F.doc(O, o.id)); select(null); msg('Gelöscht'); }
    catch (err) { fail(err); }
  }
});

/* ---------- PDF ---------- */
async function loadPdf(o, dm, fromCache) {
  const get = fromCache ? F.getDocsFromCache : F.getDocs;
  const q = await get(dm.v ? F.query(F.collection(O, o.id, 'chunks'), F.where('v', '==', dm.v)) : F.query(F.collection(O, o.id, 'chunks'), F.orderBy(F.documentId())));
  if (q.size < (dm.n || 1)) throw new Error('unvollständig');
  const b64 = [...q.docs].sort((a, b) => a.id < b.id ? -1 : 1).map(d => d.data().d).join(''), bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: 'application/pdf' });
}
/* Plan in der App ansehen (pdf.js): window.open mit Blob-Adresse bleibt in der iPhone-Heimbildschirm-App leer */
const PJ = '../vendor/pdfjs/';
const pdfLib = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PJ + 'pdf.min.js'; sc.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PJ + 'pdf.worker.min.js'; res(); }; sc.onerror = () => rej(new Error('PDF-Leser fehlt')); document.head.appendChild(sc); });
async function pdfBlob(o, dm) {
  let blob = window.FWOffline ? await FWOffline.planPdf(o, dm) : null;   // Offlinemodus: PDF liegt schon auf dem Gerät
  if (!blob) try { blob = await loadPdf(o, dm, true); } catch (e) { blob = await loadPdf(o, dm, false); }
  return blob;
}
const V = { o: null, doc: null, blob: null, zoom: 1, page: 1, io: null };
async function pageTo(doc, n, cv, wCss, hCss, z) {   // Seite n so gross wie möglich in wCss × hCss (ganz sichtbar), mal Zoom z
  const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), sc = Math.min(wCss / v1.width, hCss ? hCss / v1.height : Infinity) * (z || 1);
  const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(12e6 / (v1.width * v1.height * sc * sc)));   // Leinwand höchstens 12 MP (iPhone-Grenze)
  const vp = pg.getViewport({ scale: sc * dpr });
  // zuerst unsichtbar zeichnen, dann austauschen: beim Zoomen bleibt das alte Bild stehen, bis das scharfe fertig ist
  const tmp = document.createElement('canvas'); tmp.width = Math.round(vp.width); tmp.height = Math.round(vp.height);
  const g = tmp.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, tmp.width, tmp.height);
  if (cv._task) try { cv._task.cancel(); } catch (e) {}
  const task = cv._task = pg.render({ canvasContext: g, viewport: vp });
  try { await task.promise; } catch (e) { if (e && e.name === 'RenderingCancelledException') return; throw e; }
  if (cv._task !== task) return; cv._task = null;
  cv.width = tmp.width; cv.height = tmp.height; cv.getContext('2d').drawImage(tmp, 0, 0);
  cv.style.width = Math.round(vp.width / dpr) + 'px'; cv.style.height = Math.round(vp.height / dpr) + 'px';
  tmp.width = tmp.height = 0;
}
/* Mehrere PDF: im offenen Plan mit ‹ › oder Wischen zum nächsten PDF (Bastian 2026-12-22: nicht jedes einzeln antippen) */
async function openPdf(o, di, last) {
  const D = docsOf(o); di = di || 0; const dm = D[di]; if (!dm) return msg('Bei diesem Objekt ist kein Plan hinterlegt.');
  V.o = o; V.dm = dm; V.di = di; V.nd = D.length; V.doc = null; V.blob = null; V.page = 1; V.zoom = 1;
  $('#pvT').textContent = o.name; $('#pvP').textContent = '';
  const sel = $('#pvD'); sel.hidden = D.length < 2;
  const st = $('#pvS'); st.hidden = D.length < 2;
  if (D.length > 1) {
    if (st.dataset.o !== o.id + '|' + o.upd) { st.dataset.o = o.id + '|' + o.upd;
      st.innerHTML = D.map((x, i) => { const k = thKey(o, x), t = TH.get(k); return `<button type="button" class="st" data-st="${i}" data-d="${i}" data-k="${esc(k)}" title="${esc(x.titel || x.name)}"><span class="thi">${t && t.url ? `<img alt="" src="${t.url}">` : 'PDF'}</span><span>${esc(x.titel || x.name || 'Plan')}</span></button>`; }).join('');
      setTimeout(() => thWatch(o, '#pvS .st'), 50); }
    st.querySelectorAll('.st').forEach(b => b.classList.toggle('on', +b.dataset.st === di));
    const cur = st.querySelector('.st.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  if (D.length > 1) { sel.innerHTML = D.map((x, i) => `<option value="${i}">${i + 1}/${D.length} · ${esc(x.titel || x.name)}</option>`).join(''); sel.value = String(di); }
  $('#pvB').innerHTML = '<p class="empty">Plan wird geladen …</p>'; if (!$('#dPv').open) $('#dPv').showModal();
  try {
    await pdfLib(); const blob = await blobOf(o, dm); if (V.o !== o || V.dm !== dm) return;
    V.blob = blob; V.doc = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    S.off[o.id] = o.upd; localStorage.setItem('pl-offline', JSON.stringify(S.off)); renderList();
  } catch (e) { if (V.o === o) $('#pvB').innerHTML = `<p class="empty">${!navigator.onLine ? 'Plan ist auf diesem Gerät noch nicht offline verfügbar.' : 'Plan konnte nicht geladen werden.'}</p>`; return; }
  if (V.o === o && V.dm === dm) pvBuild(last ? V.doc.numPages : 1);
}
function pvBuild(go) {
  const B = $('#pvB'), doc = V.doc; if (!doc) return;
  if (V.io) V.io.disconnect();
  B.innerHTML = '<div class="pvin">' + Array.from({ length: doc.numPages }, (_, i) => `<div class="pvpg" data-n="${i + 1}"><canvas></canvas><span>${i + 1}</span></div>`).join('') + '</div>';
  $('#dPv').classList.toggle('one', doc.numPages < 2 && (V.nd || 1) < 2);
  V.fw = B.clientWidth - 24; V.fh = B.clientHeight - 24;   // Zoom 1 = ganze Seite sichtbar; Zoom z = z-mal so gross
  // Platz reservieren (Seitenverhältnis der 1. Seite), dann nur sichtbare Seiten zeichnen
  doc.getPage(1).then(p => { const v = p.getViewport({ scale: 1 }), sc = Math.min(V.fw / v.width, V.fh / v.height) * V.zoom;
    B.querySelectorAll('.pvpg').forEach(d => { d.style.minHeight = Math.round(v.height * sc) + 'px'; d.style.minWidth = Math.round(v.width * sc) + 'px'; });
    V.io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting && !en.target._done) { en.target._done = true; pageTo(doc, +en.target.dataset.n, en.target.querySelector('canvas'), V.fw, V.fh, V.zoom).then(() => { en.target.style.minHeight = ''; en.target.style.minWidth = ''; }).catch(() => {}); } }), { root: B, rootMargin: '600px 600px' });
    B.querySelectorAll('.pvpg').forEach(d => V.io.observe(d));
    pvGo(go, false); });
}
/* Zoomen (Zwei Finger, Doppeltipp, − / +): Seiten sofort grösser/kleiner (unscharf), dann scharf neu zeichnen.
   fx/fy = Punkt im Inhalt, der unter mx/my im Fenster bleiben soll. */
function pvZoom(z, fx, fy, mx, my) {
  const B = $('#pvB'), el = B.querySelector('.pvin'); z = Math.min(5, Math.max(1, z)); if (z < 1.05) z = 1;
  const k = z / V.zoom; V.zoom = z; if (!el) return;
  el.style.transform = '';
  const px = (s, f) => s ? (parseFloat(s) * f) + 'px' : s;
  el.querySelectorAll('.pvpg').forEach(d => { const c = d.querySelector('canvas');
    c.style.width = px(c.style.width, k); c.style.height = px(c.style.height, k);
    d.style.minHeight = px(d.style.minHeight, k); d.style.minWidth = px(d.style.minWidth, k);
    d._done = false; if (V.io) { V.io.unobserve(d); V.io.observe(d); } });
  B.scrollLeft = (fx - 12) * k + 12 - mx; B.scrollTop = (fy - 12) * k + 12 - my;
}
const pvZoomBtn = f => { const B = $('#pvB'), mx = B.clientWidth / 2, my = B.clientHeight / 2; pvZoom(V.zoom * f, B.scrollLeft + mx, B.scrollTop + my, mx, my); };
if (window.FWPinch) FWPinch.attach($('#pvB'), { zoom: () => V.zoom, min: 1, max: 5, done: pvZoom });
function pvGo(n, smooth) {
  if (!V.doc) return;
  if (n > V.doc.numPages && V.di < V.nd - 1) return openPdf(V.o, V.di + 1);        // nächstes PDF
  if (n < 1 && V.di > 0) return openPdf(V.o, V.di - 1, true);                      // voriges PDF, letzte Seite
  n = Math.min(Math.max(1, n), V.doc.numPages); const d = $(`#pvB .pvpg[data-n="${n}"]`);
  if (d) d.scrollIntoView({ block: 'start', inline: 'nearest', behavior: smooth ? 'smooth' : 'auto' }); V.page = n; pvLabel();
}
const pvLabel = () => { $('#pvP').textContent = V.doc && V.doc.numPages > 1 ? `S. ${V.page}/${V.doc.numPages}` : ''; };
$('#pvB').addEventListener('scroll', () => {
  const B = $('#pvB'), r = B.getBoundingClientRect(), y = r.top + r.height / 3; let n = V.page;
  for (const d of B.querySelectorAll('.pvpg')) { const q = d.getBoundingClientRect(); if (q.top <= y && q.bottom >= y) { n = +d.dataset.n; break; } }
  if (n !== V.page) { V.page = n; pvLabel(); }
}, { passive: true });
$('#pvS').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b && V.o) openPdf(V.o, +b.dataset.st); });
$('#pvD').addEventListener('change', e => { if (V.o) openPdf(V.o, +e.target.value); });
{ let sx = 0, sy = 0, one = false;   // Wischen links/rechts (nur ungezoomt): nächstes/voriges Blatt
  $('#pvB').addEventListener('touchstart', e => { one = e.touches.length === 1; if (one) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  $('#pvB').addEventListener('touchend', e => { if (!one || e.touches.length || V.zoom > 1 || !V.doc) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) pvGo(V.page + (dx < 0 ? 1 : -1), true); }, { passive: true }); }
$('#dPv').addEventListener('click', async e => {
  const b = e.target.closest('[data-v]'); if (!b) return; const a = b.dataset.v;
  if (a === 'prev') pvGo(V.page - 1, true); if (a === 'next') pvGo(V.page + 1, true);
  if (a === 'zin' || a === 'zout') pvZoomBtn(a === 'zin' ? 1.5 : 1 / 1.5);
  if (a === 'zu') $('#dPv').close();
  if (a === 'teilen') {   // PDF weitergeben oder in «Dateien» sichern
    if (!V.blob) return; const name = (V.dm && V.dm.name) || 'Einsatzplan.pdf', f = new File([V.blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: V.o.name }); } catch (err) {} return; }
    const u = URL.createObjectURL(V.blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
  }
});
$('#dPv').addEventListener('close', () => { delete $('#pvS').dataset.o; if (V.io) V.io.disconnect(); $('#pvB').innerHTML = ''; V.o = null; V.doc = null; V.blob = null; });
$('#bOff').onclick = async () => {
  if (!S.user) return msg('Zuerst anmelden');
  if (!navigator.onLine) return msg('Dafür braucht es Internet');
  const l = S.list.filter(o => docsOf(o).length); let n = 0;
  for (const o of l) { msg(`Lade ${++n} von ${l.length} …`); try { for (const dm of docsOf(o)) await loadPdf(o, dm, false); S.off[o.id] = o.upd; } catch (e) {} }
  localStorage.setItem('pl-offline', JSON.stringify(S.off)); renderList(); msg(`${n} Pläne offline verfügbar`);
};

/* ---------- Musterpläne (frei erfunden, shared/fwmusterplaene.js) ---------- */
$('#bMuster').onclick = async () => {
  if (!may('bearbeiten')) return msg('Deine Rolle darf keine Pläne hinzufügen');
  if (!S.user) return msg('Zuerst anmelden');
  if (!window.FWMuster) return msg('Musterpläne nicht geladen');
  const have = FWMuster.list.filter(o => S.list.some(x => x.id === o.id)).length;
  if (!confirm(`${FWMuster.list.length} Musterpläne (frei erfunden, «MUSTER» im Namen) für Rheineck, Thal und Lutzenberg speichern?${have ? ' Bereits vorhandene Musterpläne werden ersetzt.' : ''} Löschen: einzeln oder in Einstellungen › Muster / Demo.`)) return;
  $('#bMuster').disabled = true;
  try { await FWMuster.saveAll((p, d) => F.setDoc(F.doc(fs, ...p.split('/')), d), S.user.email, (n, all) => msg(`Musterplan ${n} von ${all} wird gespeichert …`)); msg('Musterpläne gespeichert ✓'); }
  catch (e) { fail(e); }
  $('#bMuster').disabled = false;
};

/* ---------- Formular ---------- */
let edit = null, fpos = null, fdocs = [], ftags = [], fmap = null, fpin = null, fcirc = null, fgeo = 'punkt', fline = [], flay = null;
const GEO = {
  punkt: { hint: 'Adresse wählen oder Karte antippen, um den Punkt zu setzen.', rl: 'Radius für automatischen Hinweis', info: 'Liegt der Einsatzort in diesem Kreis, zeigt die Startseite «Einsatzplan vorhanden».', min: 20, max: 500, step: 10, def: 50 },
  linie: { hint: 'Strecke entlang der Strasse/Autobahn Punkt für Punkt antippen (z. B. Anschluss bis Anschluss).', rl: 'Bereich links und rechts der Strecke', info: 'Liegt der Einsatzort in diesem Band entlang der Strecke, zeigt die Startseite «Einsatzplan vorhanden».', min: 20, max: 300, step: 10, def: 60 },
  flaeche: { hint: 'Ecken des Sektors der Reihe nach antippen (mind. 3 Punkte).', rl: 'Zusätzlicher Rand um die Fläche', info: 'Liegt der Einsatzort in der Fläche oder im Rand, zeigt die Startseite «Einsatzplan vorhanden».', min: 0, max: 300, step: 10, def: 0 }
};
function setGeo(g, keepR) {
  fgeo = g; const c = GEO[g];
  document.querySelectorAll('#cGeo button').forEach(b => b.classList.toggle('on', b.dataset.geo === g));
  $('#geoHint').textContent = c.hint; $('#rL').textContent = c.rl; $('#geoInfo').textContent = c.info; $('#geoTools').hidden = g === 'punkt'; $('#gParz').hidden = g !== 'flaeche';
  const R = f.elements.radius; R.min = c.min; R.max = c.max; R.step = c.step; if (!keepR) R.value = g === 'punkt' ? planDef() : c.def;
  $('#rStdL').hidden = g !== 'punkt'; if (!keepR) f.elements.rStd.checked = true; stdF();
  drawF();
}
$('#cGeo').addEventListener('click', e => { const b = e.target.closest('[data-geo]'); if (b && b.dataset.geo !== fgeo) { fline = []; setGeo(b.dataset.geo); } });
/* Grundstück übernehmen (Bastian 2026-12-22): Parzelle der amtlichen Vermessung an der Adresse (oder Kartenmitte) als Fläche */
function simplify(P, eps) {   // Douglas-Peucker in Metern, P = [[lat,lng],…]
  const k = Math.cos(P[0][0] * Math.PI / 180) * 111320, Q = P.map(p => [p[1] * k, p[0] * 111320]);
  const dp = (a, b) => { let m = 0, i = -1; const [x1, y1] = Q[a], [x2, y2] = Q[b], L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
    for (let j = a + 1; j < b; j++) { const d = Math.abs((y2 - y1) * Q[j][0] - (x2 - x1) * Q[j][1] + x2 * y1 - y2 * x1) / L; if (d > m) { m = d; i = j; } }
    return m > eps ? [...dp(a, i).slice(0, -1), ...dp(i, b)] : [a, b]; };
  let far = 0; Q.forEach((q, j) => { if (Math.hypot(q[0] - Q[0][0], q[1] - Q[0][1]) > Math.hypot(Q[far][0] - Q[0][0], Q[far][1] - Q[0][1])) far = j; });
  if (!far) return P;
  Q.push(Q[0]); const idx = [...dp(0, far).slice(0, -1), ...dp(far, Q.length - 1).slice(0, -1)];
  return idx.map(j => P[j % P.length]);
}
$('#gParz').onclick = async () => {
  const c = fpos || (fmap && (m => ({ lat: m.lat, lng: m.lng }))(fmap.getCenter())); if (!c) return;
  const b = $('#gParz'); b.disabled = true; $('#geoHint').textContent = 'Grundstück wird gesucht …';
  try {
    const u = 'https://api3.geo.admin.ch/rest/services/api/MapServer/identify?geometryType=esriGeometryPoint&sr=4326&layers=all:ch.kantone.cadastralwebmap-farbe&tolerance=0&returnGeometry=true&geometryFormat=geojson&imageDisplay=100,100,96&lang=de'
      + `&geometry=${c.lng},${c.lat}&mapExtent=${c.lng - .005},${c.lat - .005},${c.lng + .005},${c.lat + .005}`;
    const r = await fetch(u).then(r => r.json()), ft = (r.results || []).find(x => x.geometry && /Polygon/.test(x.geometry.type));
    if (!ft) throw new Error('kein Grundstück');
    const ring = (ft.geometry.type === 'Polygon' ? ft.geometry.coordinates : ft.geometry.coordinates[0])[0].map(p => [+p[1].toFixed(6), +p[0].toFixed(6)]);
    if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    fline = simplify(ring, .5); drawF(); fmap.fitBounds(L.latLngBounds(fline).pad(.3));
    const nr = ft.properties && ft.properties.number;
    $('#geoHint').textContent = `Grundstück${nr ? ' Nr. ' + nr : ''} übernommen (amtliche Vermessung, ${fline.length} Ecken). Ecken bei Bedarf mit «Neu zeichnen» ändern.`;
    if (f.elements.bem && nr && !/Grundstück Nr\./.test(f.elements.bem.value)) f.elements.bem.value = (f.elements.bem.value ? f.elements.bem.value + ' ' : '') + `Geozone = Grundstück Nr. ${nr}.`;
  } catch (e) { $('#geoHint').textContent = navigator.onLine ? 'Kein Grundstück gefunden. Zuerst die Adresse wählen oder die Karte aufs Grundstück schieben.' : 'Dafür braucht es Internet.'; }
  b.disabled = false;
};
$('#gUndo').onclick = () => { fline.pop(); drawF(); };
$('#gClear').onclick = () => { fline = []; drawF(); };
const f = $('#fF');
function renderTags() { $('#cT').innerHTML = TAGS.map(t => `<button type="button" data-t="${esc(t)}" class="${ftags.includes(t) ? 'on' : ''}">${esc(t)}</button>`).join(''); renderKatF(); }
let fkat = [];
function renderKatF() { const F2 = kats().filter(k => k.art === 'frei'); $('#katFL').hidden = !F2.length;
  $('#cKF').innerHTML = F2.map(k => `<button type="button" data-kf="${esc(k.id)}" class="${fkat.includes(k.id) ? 'on' : ''}">${esc(k.name)}</button>`).join(''); }
$('#cKF').addEventListener('click', e => { const b = e.target.closest('[data-kf]'); if (!b) return; const k = b.dataset.kf; fkat = fkat.includes(k) ? fkat.filter(x => x !== k) : [...fkat, k]; renderKatF(); });
$('#cT').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t; ftags = ftags.includes(t) ? ftags.filter(x => x !== t) : [...ftags, t];
  if (t === 'BMA' && ftags.includes('BMA') && !ftags.includes('Schlüsselhülse')) ftags.push('Schlüsselhülse');   // BMA hat in der Regel eine Schlüsselhülse (abwählbar)
  renderTags(); });
function drawF() {
  if (!fmap) return;
  const r = +f.elements.radius.value; $('#rV').textContent = r + ' m';
  if (fpin) { fmap.removeLayer(fpin); fpin = null; } if (fcirc) { fmap.removeLayer(fcirc); fcirc = null; } if (flay) { fmap.removeLayer(flay); flay = null; }
  if (fgeo !== 'punkt') {
    flay = L.layerGroup().addTo(fmap);
    if (fline.length > 1) {
      if (fgeo === 'linie') { const px = 156543.03 * Math.cos(fline[0][0] * Math.PI / 180) / Math.pow(2, fmap.getZoom());
        L.polyline(fline, { color: '#44546a', weight: Math.max(6, 2 * r / px), opacity: .18 }).addTo(flay); L.polyline(fline, { color: '#44546a', weight: 5 }).addTo(flay); }
      else L.polygon(fline, { color: '#44546a', weight: 3, fillOpacity: .18 }).addTo(flay);
    }
    fline.forEach(p => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#16181a', fillOpacity: 1 }).addTo(flay));
    return;
  }
  if (!fpos) return;
  fcirc = L.circle([fpos.lat, fpos.lng], { radius: r, color: '#44546a', weight: 3, fillOpacity: .15 }).addTo(fmap);
  fpin = L.circleMarker([fpos.lat, fpos.lng], { radius: 10, color: '#fff', weight: 3, fillColor: '#44546a', fillOpacity: 1 }).addTo(fmap);
}
/* Punkt: «Standard-Distanz verwenden» oder eigener Radius */
function stdF() {
  const std = fgeo === 'punkt' && f.elements.rStd.checked, R = f.elements.radius;
  if (std) R.value = planDef();
  R.disabled = std; $('#rStdT').textContent = `Standard-Distanz verwenden (zurzeit ${planDef()} m)`;
  $('#rL').textContent = fgeo === 'punkt' ? (std ? 'Radius (Standard)' : 'Radius (eigener Wert für diesen Plan)') : GEO[fgeo].rl;
  drawF();
}
f.elements.rStd.addEventListener('change', stdF);
f.elements.radius.addEventListener('input', drawF);
function openForm(o) {
  edit = o || null; f.reset(); $('#fErr').textContent = '';
  fdocs = docsOf(o).map(d => ({ titel: d.titel || d.name.replace(/\.pdf$/i, ''), meta: d, file: null })); renderDocsF();
  $('#fT').textContent = o ? 'Einsatzplan bearbeiten' : 'Neuer Einsatzplan';
  ftags = o ? [...(o.tags || [])] : []; fkat = o ? [...(o.kat || [])] : kats().filter(k => k.art === 'frei' && FI.kat.has(k.id)).map(k => k.id); renderTags();
  fpos = o && o.lat != null ? { lat: o.lat, lng: o.lng } : null;
  fline = o ? ptsOf(o) : []; setGeo(o && o.geo ? o.geo : 'punkt', true);
  if (o) { for (const k of ['name', 'typ', 'adr', 'stand', 'pruef', 'bem', 'trig', 'sym']) if (o[k] != null) f.elements[k].value = o[k]; f.elements.radius.value = RAD(o); f.elements.rStd.checked = !eigen(o); stdF(); }
  f.elements.tmp.checked = !!(o && o.bis); f.elements.bis.value = o && o.bis ? isoTag(o.bis) : '';
  f.elements.tmp.disabled = !!(o && o.bis && !may('bearbeiten')); tmpF(); // nur mit «bearbeiten» wird aus einem temporären ein fester Plan
  $('#dF').showModal();
  if (!fmap) {
    fmap = L.map('fMap').setView(HOME, 14);
    if (window.FWKarte) FWKarte.wisch(fmap);
    L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(fmap);
    fmap.on('click', e => { if (fgeo === 'punkt') fpos = { lat: e.latlng.lat, lng: e.latlng.lng }; else fline.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); drawF(); });
    fmap.on('zoomend', drawF);
  }
  setTimeout(() => { fmap.invalidateSize(); if (fgeo !== 'punkt' && fline.length > 1) fmap.fitBounds(L.latLngBounds(fline).pad(.2)); else fmap.setView(fpos ? [fpos.lat, fpos.lng] : HOME, fpos ? 17 : 14); drawF(); }, 60);
}
$('#bAdd').onclick = () => { if (!S.user) return msg('Zuerst anmelden'); if (!canNew()) return msg('Deine Rolle darf keine Pläne erstellen'); openForm(null); };
/* Temporär: Datum zeigen; wer nur erstellen darf, kann einen eigenen temporären Plan nicht zu einem festen machen */
function tmpF() { const on = f.elements.tmp.checked; $('#bisL').hidden = !on; $('#tmpInfo').hidden = !on; f.elements.bis.required = on; }
f.elements.tmp.addEventListener('change', tmpF);
const isoTag = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
/* PDF im Formular: mehrere, je mit Titel; einzeln ersetzen oder entfernen */
const okPdf = file => { if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) { msg('Bitte nur PDF-Dateien wählen'); return false; } if (file.size > MAXPDF) { msg(`«${file.name}» ist grösser als 8 MB`); return false; } return true; };
function renderDocsF() {
  $('#docsF').innerHTML = fdocs.map((d, i) => `<div class="drop docrow"><span class="pdfic">PDF</span><div class="t"><input data-ti="${i}" value="${esc(d.titel)}" aria-label="Titel des PDF" placeholder="Titel, z. B. Erdgeschoss"><small>${esc(d.file ? d.file.name : d.meta.name)} · ${Math.round((d.file ? d.file.size : d.meta.size || 0) / 1024)} KB${d.file ? (d.meta ? ' · wird ersetzt' : ' · neu') : ''}</small></div>
    <label class="btn" style="margin:0">Ersetzen<input type="file" data-rep="${i}" accept="application/pdf" hidden></label><button type="button" data-rm="${i}" class="danger" aria-label="PDF entfernen">Entfernen</button></div>`).join('')
    || '<p class="mute" style="margin:0 0 8px">Noch kein PDF.</p>';
}
$('#docsF').addEventListener('input', e => { const t = e.target.closest('[data-ti]'); if (t) fdocs[+t.dataset.ti].titel = t.value; });
$('#docsF').addEventListener('change', e => { const t = e.target.closest('[data-rep]'); if (!t || !t.files[0] || !okPdf(t.files[0])) return; fdocs[+t.dataset.rep].file = t.files[0]; renderDocsF(); });
$('#docsF').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { fdocs.splice(+b.dataset.rm, 1); renderDocsF(); } });
$('#pdf').addEventListener('change', e => {
  for (const file of e.target.files) if (okPdf(file)) fdocs.push({ titel: file.name.replace(/\.pdf$/i, ''), meta: null, file });
  e.target.value = ''; renderDocsF();
});
// Adresssuche (amtliches Verzeichnis swisstopo)
let sT, res = [];
const clean = l => l.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = l => { const t = clean(l); const m = t.match(/^(.*?)\s(\d{4}\s.+)$/); return m ? m[1] + ', ' + m[2] : t; };
f.elements.adr.addEventListener('input', () => {
  clearTimeout(sT); const q = f.elements.adr.value.trim();
  if (q.length < 3) { res = []; $('#sug').hidden = true; return; }
  sT = setTimeout(async () => {
    try {
      const r = await fetch('https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&origins=address&sr=4326&limit=8&searchText=' + encodeURIComponent(q)).then(r => r.json());
      res = (r.results || []).map(x => x.attrs).filter(a => a && a.lat);
      $('#sug').innerHTML = res.map((a, i) => `<button type="button" data-i="${i}">${esc(fmt(a.label))}</button>`).join(''); $('#sug').hidden = !res.length;
    } catch (e) { $('#sug').hidden = true; }
  }, 250);
});
$('#sug').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return; const a = res[+b.dataset.i];
  f.elements.adr.value = fmt(a.label); fpos = { lat: a.lat, lng: a.lon }; $('#sug').hidden = true;
  if (fmap) fmap.setView([fpos.lat, fpos.lng], 17); drawF();
});
const toB64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); });
f.addEventListener('submit', async e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  e.preventDefault();
  const v = k => f.elements[k].value.trim();
  if (!v('name')) { $('#fErr').textContent = 'Objektname fehlt.'; return; }
  if (fgeo === 'punkt' && !fpos) { $('#fErr').textContent = 'Standort fehlt: Adresse wählen oder Karte antippen.'; return; }
  if (fgeo === 'linie' && fline.length < 2) { $('#fErr').textContent = 'Strecke fehlt: mindestens 2 Punkte auf der Karte antippen.'; return; }
  if (fgeo === 'flaeche' && fline.length < 3) { $('#fErr').textContent = 'Fläche fehlt: mindestens 3 Ecken auf der Karte antippen.'; return; }
  let bis = null;
  if (f.elements.tmp.checked) {
    const m = v('bis').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) { $('#fErr').textContent = 'Temporärer Plan: bitte «Gültig bis» wählen.'; return; }
    bis = new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999).getTime();
  }
  const repr = fgeo === 'punkt' ? fpos : (c => ({ lat: c[0], lng: c[1] }))(fgeo === 'linie' ? fline[Math.floor(fline.length / 2)] : center(fline));
  const id = edit ? edit.id : uid(), now = Date.now();
  const data = { name: v('name'), typ: v('typ'), adr: v('adr'), gemeinde: (v('adr').match(/\d{4}\s+([^,]+)$/) || [])[1] || '', lat: repr.lat, lng: repr.lng, radius: +f.elements.radius.value, geo: fgeo,
    ...(fgeo === 'punkt' ? { rEigen: !f.elements.rStd.checked } : {}), line: fgeo === 'punkt' ? [] : encL(fline),
    stand: v('stand'), pruef: v('pruef'), sym: v('sym'), tags: ftags, kat: fkat.filter(id => kats().some(k => k.id === id && k.art === 'frei')), bem: v('bem'), trig: v('trig'), upd: now, by: S.user.email, test: true, created: edit ? (edit.created || now) : now,
    bis, erst: edit ? (edit.erst || null) : String(S.user.email || '').toLowerCase() };
  $('#bSave').disabled = true;
  try {
    // ältere Pläne: Stücke ohne Kennung v bekommen eine, damit weitere PDF dazukommen können
    if (edit && fdocs.some(d => d.meta && !d.meta.v)) {
      const mv = now - 1, q = await F.getDocs(F.collection(O, id, 'chunks'));
      await Promise.all(q.docs.filter(x => !x.data().v).map(x => F.setDoc(x.ref, { v: mv }, { merge: true })));
      fdocs.forEach(d => { if (d.meta && !d.meta.v) d.meta = Object.assign({}, d.meta, { v: mv }); });
    }
    const pdfs = [];
    for (let i = 0; i < fdocs.length; i++) {
      const d = fdocs[i], titel = d.titel.trim() || (d.file || d.meta).name.replace(/\.pdf$/i, '');
      if (!d.file) { pdfs.push(Object.assign({}, d.meta, { id: d.meta.id || 'd' + i, titel })); continue; }
      const vv = now + i, b64 = await toB64(d.file), parts = [];
      for (let j = 0; j < b64.length; j += CHUNK) parts.push(b64.slice(j, j + CHUNK));
      for (let k = 0; k < parts.length; k++) { $('#fErr').textContent = `PDF ${i + 1} von ${fdocs.length} wird hochgeladen … ${k + 1}/${parts.length}`; await F.setDoc(F.doc(O, id, 'chunks', vv + '_' + String(k).padStart(3, '0')), { d: parts[k], v: vv }); }
      pdfs.push({ id: 'd' + vv, titel, name: d.file.name, size: d.file.size, n: parts.length, t: now, v: vv });
    }
    data.pdfs = pdfs; data.pdf = pdfs[0] || null;
    await F.setDoc(F.doc(O, id), data);
    if (edit) { const keep = new Set(pdfs.map(d => d.v)), q = await F.getDocs(F.collection(O, id, 'chunks')); await Promise.all(q.docs.filter(x => !keep.has(x.data().v)).map(x => F.deleteDoc(x.ref))); }
    $('#dF').close(); select(id, true); msg('Gespeichert');
  } catch (err) { $('#fErr').textContent = err && err.code === 'permission-denied' ? 'Kein Zugriff: In der Firebase-Konsole die Regeln (Abschnitt «Einsatzpläne») veröffentlichen.' : 'Speichern fehlgeschlagen: ' + (err.code || err.message); }
  $('#bSave').disabled = false;
});

/* ---------- Kategorien erstellen / ändern / löschen ---------- */
let kEdit = null;
function katForm(k) {
  if (!S.user) return msg('Zuerst anmelden'); if (!may('bearbeiten')) return msg('Nur wer Einsatzpläne bearbeiten darf, kann Kategorien anlegen');
  kEdit = k; const fk = $('#fKat'); fk.reset(); $('#kErr').textContent = ''; $('#kT').textContent = k ? 'Kategorie ändern' : 'Kategorie erstellen';
  fk.elements.kmerk.innerHTML = TAGS.map(t => `<option>${esc(t)}</option>`).join('');
  if (k) { fk.elements.kname.value = k.name; fk.elements.kart.value = k.art; if (k.merkmal) fk.elements.kmerk.value = k.merkmal; }
  fk.elements.kart.disabled = !!k; $('#kDel').hidden = !k; katArt(); $('#dKat').showModal();
}
function katArt() { const a = $('#fKat').elements.kart.value; $('#kMerkL').hidden = a !== 'merkmal'; $('#kInfo').textContent = a === 'frei' ? 'Beim Plan unter «Bearbeiten» die Kategorie antippen.' : a === 'temp' ? 'Alle Pläne mit «Temporärer Plan» erscheinen automatisch.' : 'Alle Pläne mit diesem Merkmal erscheinen automatisch.'; }
$('#fKat').elements.kart.addEventListener('change', katArt);
async function katSave(list, done) {
  $('#kErr').textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'plaene'), { kat: list, radius: planDef(), upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { $('#kErr').textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.kat = list; $('#dKat').close(); renderAll(); renderSetKat(); msg(done);
}
$('#fKat').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return; e.preventDefault();
  const fk = $('#fKat').elements, name = fk.kname.value.trim().slice(0, 40), art = kEdit ? kEdit.art : fk.kart.value;
  if (!name) { $('#kErr').textContent = 'Bitte einen Namen eingeben.'; return; }
  if (kats().some(k => k !== kEdit && nrm(k.name) === nrm(name))) { $('#kErr').textContent = 'Diese Kategorie gibt es schon.'; return; }
  const k = { id: kEdit ? kEdit.id : 'k' + uid(), name, art, ...(art === 'merkmal' ? { merkmal: fk.kmerk.value } : {}) };
  katSave(kEdit ? kats().map(x => x.id === kEdit.id ? k : x) : [...kats(), k], kEdit ? 'Kategorie geändert' : `Kategorie «${name}» erstellt`);
});
$('#kDel').onclick = () => { if (!kEdit || !confirm(`Kategorie «${kEdit.name}» löschen? Die Pläne bleiben erhalten.`)) return; katSave(kats().filter(x => x.id !== kEdit.id), 'Kategorie gelöscht'); };
function renderSetKat() { const u = $('#sKat'); if (!u) return; u.innerHTML = kats().map(k => `<li><span class="tx"><b>${esc(k.name)}</b><small>${k.art === 'merkmal' ? 'automatisch: Merkmal ' + esc(k.merkmal) : k.art === 'temp' ? 'automatisch: temporäre Pläne' : 'Pläne selbst zuordnen'}</small></span><button type="button" data-ke="${esc(k.id)}">Ändern</button></li>`).join(''); }
$('#sKat').addEventListener('click', e => { const b = e.target.closest('[data-ke]'); if (b) katForm(kats().find(k => k.id === b.dataset.ke)); });
$('#sKatAdd').onclick = () => katForm(null);

/* ---------- ⚙ Einstellungen: Standard-Distanz ---------- */
const dt = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + hm(t); };
function renderSet() {
  const n = $('#sR'); if (!n || !$('#dSet').open || S.setDirty) return;
  n.value = planDef(); $('#sRV').textContent = planDef() + ' m';
  $('#sMeta').textContent = S.pdUpd ? `Zuletzt geändert ${dt(S.pdUpd)}${S.pdBy ? ' von ' + S.pdBy : ''}` : 'Noch nicht geändert (Voreinstellung 50 m).';
}
$('#bSet').onclick = () => { if (!may('bearbeiten')) return; S.setDirty = false; $('#sErr').textContent = ''; $('#dSet').showModal(); renderSet(); renderSetKat(); };
$('#sR').addEventListener('input', () => { S.setDirty = true; $('#sRV').textContent = $('#sR').value + ' m'; });
$('#fSet').addEventListener('submit', async e => {
  if (!e.submitter || e.submitter.value !== 'ok') { S.setDirty = false; return; }
  e.preventDefault();
  if (!S.user || !F) { $('#sErr').textContent = 'Zuerst anmelden.'; return; }
  if (!may('bearbeiten')) { $('#sErr').textContent = 'Nur wer Einsatzpläne bearbeiten darf, kann die Distanz ändern.'; return; }
  const r = Math.round(+$('#sR').value), now = Date.now();
  if (!(r >= 20 && r <= 500)) { $('#sErr').textContent = 'Bitte 20 bis 500 m wählen.'; return; }
  $('#sErr').textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'plaene'), { radius: r, upd: now, by: S.user.email }); }
  catch (x) { $('#sErr').textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  if (window.FWPlattform) FWPlattform.setPlanDef(r); S.pdUpd = now; S.pdBy = S.user.email; S.setDirty = false;
  $('#dSet').close(); renderAll(); msg(`Gespeichert: Pläne ohne eigenen Radius gelten jetzt bis ${r} m`);
});

renderList(); renderMap(); rechte(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.PL_VERSION = VERSION;
