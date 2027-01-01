/* Einsatzarchiv – Feuerwehr RTL.
   Sammelt alles, was zu einem Einsatz eingegangen ist (Journale, Atemschutz, Mehrfachereignisse, Einsatzbilder,
   Lageskizze, Einsatzleiter), gruppiert nach dem Einsatz-Schlüssel «fw-<Zeit>» der Startseite.
   Dashboard pro Einsatz + Downloadcenter (alles oder Auswahl als ZIP, einzelne Dateien direkt).
   Zustand Offen → Geschlossen → Archiviert (shared/fwstatus.js): hier wieder eröffnen und archivieren, mit Rechten.
   Übungen: 24 Std. nach dem Beenden automatisch gelöscht. Nur mit Konto (staff). PDF/ZIP-Bausteine: shared/fwarchiv.js. */
const VERSION = '1.7.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const dt = t => t ? dmy(t) + ' ' + hm(t) : '–';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
$('#ver').textContent = 'Einsatzarchiv v' + VERSION;
const A = window.FWArchiv, ST = window.FWStatus;
// Rechte der Rolle (Einstellungen › Rollen › Einsatzarchiv): was man sehen und herunterladen darf. Gilt nur in dieser App.
const darf = (app, r) => !window.FWZugriff || FWZugriff.darf(app, r);
const SEE = { journale: 'journal', asue: 'asue', mf: 'mf', bilder: 'bilder', lk: 'lage', el: 'el', mittel: 'mittel', fuehrung: 'fuehrung' };
const sieht = k => !SEE[k] || darf('archiv', SEE[k]);
const mayDl = () => darf('archiv', 'download');
// Archivierte Einsätze: nur mit «Archivierte Einsätze ansehen» oder «Einsatz archivieren» (sonst gar nicht geladen, auch nicht über Suche oder Link)
const siehtArch = () => darf('archiv', 'archiv_sehen') || darf('archiv', 'archivieren');

// Quellen: Name, Farbe (wie die Kacheln der Startseite)
const SRC = {
  journale: ['Journal', '#7a3db8'], asue: ['Atemschutz', '#c8102e'], mf: ['Mehrfachereignis', '#1557c0'],
  bilder: ['Bilder', '#b8860b'], lk: ['Lageskizze', '#1d7a46'], el: ['Einsatzleiter', '#16181a'], shares: ['Geteilt', '#6a3fb5']
};

let F, fs, Au, auth;
const S = { user: null, err: '', groups: [], abschluss: {}, q: '', f: 'alle', sel: new Set(), cur: null, D: null, files: [], dsel: new Set(), tab: 'uebersicht', busy: false };

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Verbunden';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) location.reload(); else if (S.user) loadList(); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – mit dem richtigen Konto anmelden' : 'Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

async function boot() {
  try {
    const [appM, AuM, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; Au = AuM;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) { $('#sync').className = 'sync err'; $('#sync').textContent = 'Keine Verbindung – antippen'; $('#list').innerHTML = '<li class="empty">Das Archiv braucht Internet.</li>'; return; }
  let first = true;
  Au.onAuthStateChanged(auth, u => {
    S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync();
    if (S.user) { A.setFB({ F, fs, user: S.user }); if (first) { first = false; loadList().then(route).then(aufr); } }
  });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await Au.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

/* ---------- Alle Einsätze finden ---------- */
// Jedes Dokument gehört über «fw» (bzw. die ID «fw<Zeit>») zu einem Einsatz der Startseite.
// Dokumente ohne Verbindung zur Startseite (z. B. ein Journal, das direkt eröffnet wurde) bilden einen eigenen Eintrag.
const COLL = [['journale', 'journale'], ['einsaetze', 'asue'], ['mf_ereignisse', 'mf'], ['bi_einsaetze', 'bilder'], ['el_einsaetze', 'el'], ['lk_skizzen', 'lk'], ['sh_freigaben', 'shares']];
const keyOf = (coll, d) => d.fw && /^fw-\d+$/.test(d.fw) ? d.fw : /^fw\d+$/.test(d.id) ? 'fw-' + d.id.slice(2) : coll === 'sh_freigaben' || coll === 'lk_skizzen' ? null : 'x-' + coll + '-' + d.id;
async function loadList() {
  if (!S.user) return;
  S.err = ''; sync();
  const G = new Map(), get = k => { if (!G.has(k)) G.set(k, { key: k, journale: [], asue: [], mf: [], bilder: [], el: null, lk: null, shares: [] }); return G.get(k); };
  try {
    const res = await Promise.all(COLL.map(([c]) => F.getDocs(F.collection(fs, c)).then(q => q.docs.map(d => ({ id: d.id, ...d.data() }))).catch(e => { if (c === 'journale') throw e; return []; })));
    COLL.forEach(([c, k], i) => res[i].forEach(d => { const key = keyOf(c, d); if (!key) return; const g = get(key); if (k === 'el' || k === 'lk') g[k] = d; else g[k].push(d); }));
    try { const a = await F.getDoc(F.doc(fs, 'config', 'fw_abschluss')); S.abschluss = a.exists() ? a.data() : {}; ST.merke(S.abschluss); } catch (e) { S.abschluss = {}; }
  } catch (e) { fail(e); $('#list').innerHTML = '<li class="empty">Einsätze konnten nicht geladen werden.</li>'; return; }
  let gs = [...G.values()].filter(g => g.journale.length || g.asue.length || g.mf.length || g.bilder.length || g.el || g.lk).map(meta);
  // Teile ohne Verbindung zur Startseite, aber mit gleichem Namen innerhalb von 24 Std., gehören zum selben Einsatz
  gs.sort((a, b) => (a.key.startsWith('fw-') ? 0 : 1) - (b.key.startsWith('fw-') ? 0 : 1) || a.t0 - b.t0);
  const keep = [];
  for (const g of gs) {
    const m = !g.key.startsWith('fw-') && keep.find(x => norm(x.bez) === norm(g.bez) && Math.abs(x.t0 - g.t0) < 864e5);
    if (!m) { keep.push(g); continue; }
    ['journale', 'asue', 'mf', 'bilder', 'shares'].forEach(k => m[k].push(...g[k])); if (!m.el) m.el = g.el; if (!m.lk) m.lk = g.lk;
  }
  // Übungen (Startseite «Einsatz auslösen › Übung») stehen in einer eigenen Liste und werden 24 Std. nach dem Beenden gelöscht (Bastian 2026-12-27)
  gs = keep.map(meta).filter(g => g.status !== 'arch' || siehtArch());
  S.groups = gs.sort((a, b) => b.t0 - a.t0);
  renderList();
}
const ALT = 72 * 3600e3;
// Übungen 24 Std. nach dem Beenden löschen (nur eindeutig markierte, siehe shared/fwstatus.js)
async function aufr() { try { const r = await ST.aufraeumen(F, fs); if (r && r.n) { msg(r.n === 1 ? '1 Übung automatisch gelöscht' : r.n + ' Übungen automatisch gelöscht'); await loadList(); route(); } } catch (e) {} }
// Teile eines Einsatzes mit Zustand (offen/geschlossen)
function parts(g) {
  const P = [], now = Date.now();
  g.journale.forEach(j => P.push({ k: 'journale', core: 1, name: `Journal «${j.title || 'ohne Titel'}»`, open: !j.closed, end: j.end, t: j.end || j.start }));
  g.asue.forEach(a => P.push({ k: 'asue', core: 1, name: `Atemschutz «${a.ereignis || 'ohne Name'}»`, open: !a.closed, end: a.end, t: a.end || a.start || a.created }));
  g.mf.forEach(m => P.push({ k: 'mf', core: 1, name: `Mehrfachereignis «${m.name || 'ohne Name'}»`, open: !m.closed, end: m.end, t: m.end || m.start }));
  if (g.el) P.push({ k: 'el', name: 'Einsatzleiter-Übersicht', open: !g.el.closed, end: g.el.end, t: g.el.end || g.el.upd || g.el.t });
  g.bilder.forEach(b => P.push({ k: 'bilder', name: `Einsatzbilder «${b.title || ''}»${b.offen && !b.closed ? ' (QR-Hochladen offen)' : ''}`, open: !b.closed, end: b.end, t: b.end || b.created }));
  g.shares.filter(s => s.aktiv && (!s.bis || s.bis > now)).forEach(s => P.push({ k: 'shares', name: `Teilen-Link an ${s.emp || '?'}`, open: true, t: s.upd || s.created }));
  return P;
}
function meta(g) {
  const j = g.journale[0], a = g.asue[0], m = g.mf[0], b = g.bilder[0], el = g.el;
  const t = /^fw-\d+$/.test(g.key) ? +g.key.slice(3) : null;
  g.bez = (el && el.bez) || (j && j.title) || (a && a.ereignis) || (m && m.name) || (b && b.title) || (g.lk && g.lk.name) || 'Einsatz ohne Namen';
  g.adr = (el && el.adr) || (j && j.ort) || (a && a.ort) || (b && b.ort) || (m && m.kp) || '';
  g.el_ = (el && el.el) || (j && j.el) || (a && a.el) || (m && m.el) || (b && b.el) || '';
  const starts = [t, el && el.t, ...g.journale.map(x => x.start), ...g.asue.map(x => x.start || x.created), ...g.mf.map(x => x.start), ...g.bilder.map(x => x.created)].filter(Boolean);
  g.t0 = t || Math.min(...starts, Date.now());
  // Status: abgeschlossen über die Startseite/das Archiv (Merker) oder wenn alle Hauptteile (Journal, ASÜ, Mehrfachereignis)
  // geschlossen sind. Teile ohne eigenes Ende (Einsatzleiter, Bilder, Teilen-Links) halten den Einsatz nur offen, wenn es keine Hauptteile gibt.
  // Ohne Aktivität seit 3 Tagen kommt ein offener Einsatz ins Archiv («nicht abgeschlossen»), damit nichts ewig «laufend» bleibt.
  g.parts = parts(g);
  const core = g.parts.filter(p => p.core), base = core.length ? core : g.parts;
  const last = Math.max(g.t0, ...g.parts.map(p => p.t || 0), (g.lk && g.lk.t) || 0, (el && el.upd) || 0);
  const mark = S.abschluss['k' + ST.id(g.key)];
  g.ueb = !!(el && el.uebung === true) || S.abschluss['u' + ST.id(g.key)] === true;   // nur die Markierung zählt, nie der Name
  const zu = !!mark || base.every(p => !p.open);
  g.closedAt = mark || (zu ? Math.max(...base.map(p => p.end || 0), 0) || 1 : 0); g.markZu = !!mark;
  g.I = ST.info(S.abschluss, g.key, zu ? g.closedAt : 0);
  // Zustand: 'arch' archiviert · 'abg' geschlossen (wartet auf Archivierung) · 'alt' nie geschlossen, 3 Tage still · 'lauf' offen
  g.status = g.I.z === 'arch' ? 'arch' : zu ? 'abg' : Date.now() - last > ALT ? 'alt' : 'lauf';
  g.closed = g.status !== 'lauf';
  g.offen = g.parts.filter(p => p.open);
  g.E = { bez: g.bez, adr: g.adr, el: g.el_, t: g.t0 };
  return g;
}
const tag = g => (g.ueb ? '<span class="st ueb">Übung</span>' : '') + (g.status === 'arch' ? '<span class="st off">archiviert</span>' : g.status === 'abg' ? '<span class="st zu">geschlossen</span>' : g.status === 'alt' ? '<span class="st alt" title="Seit 3 Tagen keine Aktivität, aber nie geschlossen">nie geschlossen</span>' : '<span class="st on">laufend</span>');
const loeschAm = g => g.closedAt > 1 ? g.closedAt + ST.UEB_STD * 3600e3 : 0;
const chips = g => Object.entries(SRC).filter(([k]) => sieht(k) && (k !== 'shares' || mayDl())).filter(([k]) => Array.isArray(g[k]) ? g[k].length : g[k]).map(([k, [n, c]]) => `<i style="--k:${c}">${esc(n)}${Array.isArray(g[k]) && g[k].length > 1 ? ' ' + g[k].length : ''}</i>`).join('');

/* ---------- Liste ---------- */
function renderList() {
  { const c = document.querySelector('#fChips [data-f=arch]'); if (c) c.hidden = !siehtArch(); if (S.f === 'arch' && !siehtArch()) S.f = 'alle'; }
  const all = S.groups, echt = all.filter(g => !g.ueb), lauf = all.filter(g => !g.closed), ueb = all.filter(g => g.ueb && g.closed),
    wart = echt.filter(g => g.status === 'abg' || g.status === 'alt'), abg = echt.filter(g => g.status === 'arch');
  const yr = new Date().getFullYear(), thisYear = echt.filter(g => new Date(g.t0).getFullYear() === yr).length;
  $('#lStats').innerHTML = [['Laufend', lauf.length, '#f2b705'], ['Wartet auf Archivierung', wart.length, '#c8102e'], ...(siehtArch() ? [['Archiviert', abg.length, '#4e5d6c']] : []), ['Einsätze ' + yr, thisYear, '#16181a']]
    .map(([l, n, c]) => `<div class="stat" style="--k:${c}"><b>${n}</b><span>${esc(l)}</span></div>`).join('');
  const q = norm(S.q);
  const hit = g => !q || norm([g.bez, g.adr, g.el_, dmy(g.t0)].join(' ')).includes(q);
  const zeig = k => S.f === 'alle' || S.f === k;
  const kopf = (t, info) => `<li class="empty" style="display:block;text-align:left;padding:14px 2px 4px"><h3 style="margin:0">${t}</h3>${info ? `<p class="mute" style="margin:2px 0 0;font-size:14.5px">${info}</p>` : ''}</li>`;
  const li = g => `<li><input type="checkbox" data-sel="${esc(g.key)}"${S.sel.has(g.key) ? ' checked' : ''} aria-label="Auswählen">
    <div class="dt"><b>${pad(new Date(g.t0).getDate())}.${pad(new Date(g.t0).getMonth() + 1)}.</b>${new Date(g.t0).getFullYear()} · ${hm(g.t0)}</div>
    <div class="tx" data-open="${esc(g.key)}"><b>${esc(g.bez)}</b>${tag(g)}
      <small>${esc([g.adr, g.el_ ? 'EL ' + g.el_ : '', g.ueb && g.closed && loeschAm(g) ? 'wird gelöscht ab ' + dt(loeschAm(g)) : ''].filter(Boolean).join(' · ') || '–')}</small><div class="src">${chips(g)}</div></div>
    <button type="button" data-open="${esc(g.key)}">Öffnen →</button></li>`;
  const L = zeig('lauf') ? lauf.filter(hit) : [], W = zeig('zu') ? wart.filter(hit) : [], U = zeig('ueb') ? ueb.filter(hit) : [], Z = zeig('arch') ? abg.filter(hit) : [];
  let h = '';
  if (L.length) h += kopf('Laufende Einsätze') + L.map(li).join('');
  if (W.length) h += kopf('Geschlossen – wartet auf Archivierung', `Wieder eröffnen während ${ST.fristStd()} Std. nach dem Schliessen, danach nur noch wer archivieren darf.`) + W.map(li).join('');
  if (U.length) h += kopf('Übungen und Tests', `Übungen werden ${ST.UEB_STD} Std. nach dem Beenden automatisch gelöscht. Das geschieht, sobald danach jemand mit Konto die Startseite oder das Einsatzarchiv öffnet.`) + U.map(li).join('');
  if (Z.length) { h += kopf('Archiv – archivierte Einsätze', 'Endgültig abgelegt, nicht mehr änderbar.');
    let y = null; for (const g of Z) { const gy = new Date(g.t0).getFullYear(); if (gy !== y) { y = gy; h += `<li style="border:0;padding:8px 2px 0"><b class="mute">${gy}</b></li>`; } h += li(g); } }
  $('#list').innerHTML = h || `<li class="empty">${all.length ? 'Nichts gefunden.' : 'Noch keine Einsätze gespeichert.'}</li>`;
  renderSel();
}
function renderSel() { const n = S.sel.size; $('#selBar').hidden = !n; $('#selN').textContent = n === 1 ? '1 Einsatz ausgewählt' : n + ' Einsätze ausgewählt'; }
$('#q').addEventListener('input', e => { S.q = e.target.value; renderList(); });
$('#fChips').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; S.f = b.dataset.f; $('#fChips').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderList(); });
$('#list').addEventListener('change', e => { const k = e.target.dataset.sel; if (!k) return; e.target.checked ? S.sel.add(k) : S.sel.delete(k); renderSel(); });
$('#list').addEventListener('click', e => { const o = e.target.closest('[data-open]'); if (o) location.hash = 'e=' + encodeURIComponent(o.dataset.open); });
$('#selClr').onclick = () => { S.sel.clear(); renderList(); };

// Mehrere Einsätze in eine ZIP-Datei (je Einsatz ein Ordner)
$('#selZip').onclick = async () => {
  if (S.busy || !mayDl()) return; const gs = S.groups.filter(g => S.sel.has(g.key)); if (!gs.length) return;
  const p = $('#lProg'), st = (t, c) => { p.textContent = t; p.className = 'prog' + (c ? ' ' + c : ''); };
  S.busy = true; $('#selZip').disabled = true;
  try {
    await A.libs(); const zip = new window.JSZip(); let n = 0;
    for (const [i, g] of gs.entries()) { st(`Einsatz ${i + 1} / ${gs.length}: Daten werden geladen …`); const D = await loadData(g); n += (await A.addZip(zip, D, g.E, t => st(`Einsatz ${i + 1} / ${gs.length}: ${t}`))).length; }
    st('ZIP wird erstellt …'); const blob = await A.zipBlob(zip, st);
    const d = new Date(); await A.deliver(blob, `Einsatzarchiv_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${gs.length}_Einsaetze.zip`);
    st(`✓ ZIP mit ${gs.length} Einsätzen (${n} Dateien) gespeichert.`, 'ok');
  } catch (e) { st('Fehler: ' + (e && (e.code || e.message) || e), 'err'); }
  S.busy = false; $('#selZip').disabled = false;
};

/* ---------- Einsatz-Daten laden ---------- */
async function loadData(g) {
  const D = { key: g.key, t0: g.t0, journale: g.journale.map(x => ({ ...x })), mf: g.mf.map(x => ({ ...x })), asue: g.asue.map(x => ({ ...x })), bilder: g.bilder.map(x => ({ ...x })),
    shares: g.shares, el: g.el, lk: g.lk, abschluss: g.closed && g.closedAt > 1 ? g.closedAt : 0 };
  // was die Rolle nicht sehen darf, wird gar nicht geladen (also auch nicht im Zeitstrahl, in den Zahlen, PDFs und ZIPs)
  ['journale', 'asue', 'mf', 'bilder'].forEach(k => { if (!sieht(k)) D[k] = []; });
  if (!sieht('el')) D.el = null; if (!sieht('lk')) D.lk = null;
  if (!sieht('mittel')) D.journale.forEach(j => { delete j.mittel; });
  if (!sieht('fuehrung')) D.journale.forEach(j => { delete j.fuehrung; });
  await A.fill(D); if (!sieht('journale')) D.wache = [];   // Namen der Brandwache nur mit dem Journal
  // Einträge, die ASÜ oder Mehrfachereignis ins Journal gespiegelt haben
  D.journale.forEach(j => { j.eintraege = (j.eintraege || []).filter(e => !(e.src === 'asue' && !sieht('asue')) && !(e.src === 'mf' && !sieht('mf'))); });
  return D;
}

/* ---------- Ein Einsatz (Dashboard) ---------- */
function route() {
  const m = location.hash.match(/^#e=(.+)$/), k = m && decodeURIComponent(m[1]), g = k && S.groups.find(x => x.key === k);
  $('#vList').hidden = !!g; $('#vE').hidden = !g;
  if (g) openE(g); else { S.cur = null; S.D = null; }
  scrollTo(0, 0);
}
addEventListener('hashchange', () => { if (S.groups.length) route(); });
$('#bBack').onclick = () => { if (history.length > 1 && /#e=/.test(location.hash)) history.back(); else location.hash = ''; };

async function openE(g) {
  S.cur = g; S.D = null; S.files = []; S.dsel.clear();
  applyRechte(); $('#eTitle').innerHTML = esc(g.bez) + ' ' + tag(g); renderOpen(g);
  const kv = [['Adresse', g.adr], ['Einsatzleiter', g.el_], ['Eröffnet', dt(g.t0)], ['Geschlossen', g.closed && g.status !== 'alt' ? (g.closedAt > 1 ? dt(g.closedAt) : 'ja') + (g.I.zuVon ? ' · ' + g.I.zuVon : '') : g.status === 'alt' ? 'nein (seit 3 Tagen keine Aktivität)' : 'noch nicht'],
    ['Archiviert', g.I.arch ? dt(g.I.arch) + (g.I.archVon ? ' · ' + g.I.archVon : '') : ''], ['Wieder eröffnet', g.I.w ? dt(g.I.w) + (g.I.wVon ? ' · ' + g.I.wVon : '') : ''], ['Alarmstufe', sieht('el') && g.el && g.el.stufe]].filter(x => x[1]);
  $('#eKv').innerHTML = kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  ['#eStats', '#eLast', '#eTl', '#eGal', '#dList'].forEach(s => $(s).innerHTML = '');
  $('#eStats').innerHTML = '<div class="empty">Daten werden geladen …</div>';
  setTab(S.tab); $('#bAllZip').disabled = true; $('#dZip').disabled = true;
  try {
    const D = await loadData(g); if (S.cur !== g) return;
    S.D = D; S.files = A.fileList(D, g.E); renderE(); $('#bAllZip').disabled = false;
    // offene Pendenzen (Einsatzleiter / Journal), z. B. was bei Einsatzende noch offen war
    const pz = D.journale.flatMap(j => (j.pend || []).filter(p => !p.done)).map(p => p.txt + (p.wer ? ' (' + p.wer + ')' : ''));
    if (pz.length) $('#eKv').insertAdjacentHTML('beforeend', `<dt>Offene Pendenzen</dt><dd>${pz.map(esc).join(' · ')}</dd>`);
    // Mittelübersicht (App «Mittel»): was im Einsatz war
    if (window.FWMittel) D.journale.forEach(j => { if (!j.mittel) return; const B = FWMittel.bericht(j.mittel); if (B.leer) return;
      const t = [B.fz.length ? B.fz.join(', ') : '', B.adf != null ? B.adf + ' AdF' : '', ...B.ex.map(([g, l]) => g + ': ' + l.join(', '))].filter(Boolean).join(' · ');
      $('#eKv').insertAdjacentHTML('beforeend', `<dt>Mittel</dt><dd>${esc(t)}</dd>`);
      const T = B.total; if (T.exFz || T.exAdf || B.ex.length) $('#eKv').insertAdjacentHTML('beforeend', `<dt>Total im Einsatz</dt><dd><b>${T.fz} Fahrzeuge · ${T.adf} AdF</b> (eigene ${T.ownFz} Fz / ${T.ownAdf} AdF, Partner &amp; Externe ${T.exFz} Fz / ${T.exAdf} AdF)${T.offen.length ? ' · ohne Anzahl: ' + esc(T.offen.join(', ')) : ''}</dd>`); });
    // Führungsstruktur (App «Führungsstruktur»): nur wenn beim Einsatz erfasst
    if (window.FWFuehrung) D.journale.forEach(j => { if (!j.fuehrung || FWFuehrung.leer(j.fuehrung)) return;
      const f = FWFuehrung.clean(j.fuehrung), t = FWFuehrung.text({ ...f, aktiv: true });
      $('#eKv').insertAdjacentHTML('beforeend', `<dt>Führung</dt><dd>${esc(t)}${f.aktiv ? '' : ' (danach zurück zur einfachen Führung)'}</dd>`); });
  } catch (e) { if (S.cur === g) $('#eStats').innerHTML = `<div class="empty">Daten konnten nicht geladen werden (${esc(e && (e.code || e.message))}).</div>`; }
}
const TAB_OK = { bilder: () => sieht('bilder'), lage: () => sieht('lk'), download: mayDl };
function applyRechte() {
  document.querySelectorAll('#tabs [data-t]').forEach(b => { const f = TAB_OK[b.dataset.t]; b.hidden = !!f && !f(); });
  $('#bAllZip').hidden = !mayDl(); $('#selZip').hidden = !mayDl(); $('#lb [data-a=dl]').hidden = !mayDl();
}
function setTab(t) {
  if (TAB_OK[t] && !TAB_OK[t]()) t = 'uebersicht';
  S.tab = t; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('#vE [data-pane]').forEach(s => s.hidden = s.dataset.pane !== t);
  if (t === 'lage') setTimeout(drawLk, 30);
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) setTab(b.dataset.t); });

function lkData(D) { try { return D.lk ? JSON.parse(D.lk.d) : null; } catch (e) { return null; } }
function renderE() {
  const D = S.D, g = S.cur, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const nE = sum(D.journale, j => j.eintraege.length), nF = sum(D.bilder, b => b.fotos.length), nT = sum(D.asue, a => a.teams.length), nA = sum(D.mf, m => m.auftraege.length);
  const lk = lkData(D), nL = lk ? (lk.symbols || []).length + (lk.lines || []).length + (lk.circles || []).length + (lk.measures || []).length : 0;
  const cl = D.el ? Object.values(D.el.ticks || {}).filter(Boolean).length : 0;
  const stat = (tab, k, n, label, sub) => `<button type="button" class="stat" data-go="${tab}" style="--k:${SRC[k][1]}"><b>${n}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  $('#eStats').innerHTML = [
    stat('zeit', 'journale', nE, 'Journal-Einträge', D.journale.length ? D.journale.length + (D.journale.length > 1 ? ' Journale' : ' Journal') : 'kein Journal'),
    stat('bilder', 'bilder', nF, 'Fotos', nF ? 'Einsatzbilder' : 'keine Bilder'),
    stat('lage', 'lk', nL, 'Elemente Lageskizze', D.lk ? 'Stand ' + dt(D.lk.t) : 'keine Skizze'),
    stat('zeit', 'asue', nT, 'Atemschutztrupps', D.asue.length ? 'Atemschutz-Journal' : 'keine Atemschutzüberwachung'),
    stat('zeit', 'mf', nA, 'Aufträge', D.mf.length ? D.mf.map(m => m.name).join(', ') : 'kein Mehrfachereignis'),
    stat('uebersicht', 'el', cl, 'Checklisten-Punkte erledigt', D.el ? 'Einsatzleiter' + (D.el.stufe ? ' · ' + D.el.stufe : '') : 'nicht im Einsatzleiter'),
    stat('download', 'shares', S.files.length, 'Dateien zum Herunterladen', 'Downloadcenter')
  ].filter((x, i) => sieht(['journale', 'bilder', 'lk', 'asue', 'mf', 'el', 'shares'][i]) && (i !== 6 || mayDl())).join('');
  const rows = A.gesamtRows(D);
  const tl = (list) => { let day = ''; return list.map(r => { const d = dmy(r.t), h = d !== day ? `<li class="day">${d}</li>` : ''; day = d;
    return h + `<li><span class="t">${hm(r.t)}</span><span class="s" style="--k:${r.srcC}">${esc(r.srcL)}</span><span class="x${r.prio ? ' p' + (window.FWPlattform ? FWPlattform.prioCls(r) : '') : ''}">${esc(r.text)}${r.by ? `<span class="by">${esc(r.by)}</span>` : ''}</span></li>`; }).join(''); };
  $('#eLast').innerHTML = rows.length ? tl(rows.slice(-8).reverse()) : '<li class="empty">Keine Einträge.</li>';
  $('#eTl').innerHTML = rows.length ? tl(rows) : '<li class="empty">Keine Einträge.</li>';
  const fotos = S.files.filter(f => f.grp === 'Bilder');
  $('#eGal').innerHTML = fotos.length ? fotos.map(f => `<figure data-f="${esc(f.path)}"><img src="${esc(f.thumb || '')}" alt="${esc(f.label)}" loading="lazy"><figcaption>${hm(f.t)}${f.by ? ' · ' + esc(f.by) : ''}</figcaption></figure>`).join('') : '<div class="empty">Keine Bilder zu diesem Einsatz.</div>';
  const lkF = S.files.find(f => f.grp === 'Lageskizze');
  $('#bLk').hidden = !lkF; if (lkF) $('#bLk').href = lkF.url;
  $('#lkInfo').textContent = D.lk ? `Stand ${dt(D.lk.t)}${D.lk.by ? ' · ' + D.lk.by : ''} · ${nL} Elemente` : 'Zu diesem Einsatz gibt es keine Lageskizze.';
  $('#map').hidden = !lk; lkDrawn = false; if (S.tab === 'lage') drawLk();
  renderFiles();
}
$('#eStats').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) setTab(b.dataset.go); });

/* Lageskizze (nur ansehen) */
let map = null, lay = null, lkDrawn = false;
function drawLk() {
  const D = S.D, sk = D && lkData(D); if (!sk || !window.L || lkDrawn) return;
  if (!map) { map = L.map('map', { attributionControl: false }).setView((window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905]), 15);
    if (window.FWKarte) FWKarte.wisch(map);
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20 }).addTo(map); lay = L.layerGroup().addTo(map); }
  map.invalidateSize(); lay.clearLayers();
  window.LAGE_TYPEN.drawReadOnly(L, map, lay, sk, {});
  const b = window.LAGE_TYPEN.bounds(sk); if (b) map.fitBounds(b, { padding: [30, 30], maxZoom: 18 });
  lkDrawn = true;
}

/* Bilder: gross ansehen */
let lbFile = null;
$('#eGal').addEventListener('click', async e => {
  const fg = e.target.closest('[data-f]'); if (!fg) return; const f = S.files.find(x => x.path === fg.dataset.f); if (!f) return;
  lbFile = f; const lb = $('#lb'), img = lb.querySelector('img'); img.src = f.thumb || ''; lb.querySelector('span').textContent = `${f.label} · ${dt(f.t)}${f.by ? ' · ' + f.by : ''}`; lb.showModal();
  try { const b = await f.make(); if (b && lbFile === f) { const u = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })); img.onload = () => setTimeout(() => URL.revokeObjectURL(u), 1000); img.src = u; } } catch (x) {}
});
$('#lb').addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (e.target === $('#lb') || (a && a.dataset.a === 'x')) $('#lb').close(); else if (a && a.dataset.a === 'dl' && lbFile) one(lbFile); });

/* ---------- Zustand: schliessen, wieder eröffnen, archivieren (shared/fwstatus.js) ---------- */
// Geschlossen wird zentral für den ganzen Einsatz (alle Teile, alle Geräte) mit dem Recht «Einsatz schliessen und wieder eröffnen».
const blocked = () => !ST.darfSchliessen();
function renderOpen(g) {
  const box = $('#eOpen'), o = g.offen || [], I = g.I; box.hidden = false;
  const knopf = (id, t, rot) => `<button type="button" class="pri" id="${id}"${rot ? ' style="background:var(--red);border-color:var(--red)"' : ''}>${t}</button>`;
  let h = '';
  if (g.status === 'lauf' || g.status === 'alt') {
    h = `<h2>${g.status === 'lauf' ? 'Offen' : 'Nie geschlossen'}</h2><p class="mute" style="margin:-4px 0 8px">${g.status === 'alt' ? 'Seit 3 Tagen keine Aktivität, aber nie geschlossen. Noch offen:' : 'Der Einsatz läuft, weil diese Teile noch offen sind:'}</p>
      <ul class="open">${o.map(p => `<li><i style="--k:${SRC[p.k][1]}"></i>${esc(p.name)}</li>`).join('')}</ul>
      ${ST.darfSchliessen() ? knopf('bClose', g.ueb ? 'Übung beenden' : 'Einsatz schliessen', 1) : '<p class="mute" style="margin:8px 0 0">Deine Rolle darf Einsätze nicht schliessen (Recht «Einsatz schliessen und wieder eröffnen»).</p>'}`;
  } else if (g.status === 'abg') {
    const W = ST.kannWieder(I), noch = o.length ? `<p class="mute" style="margin:8px 0 4px">Diese Teile sind noch offen:</p><ul class="open">${o.map(p => `<li><i style="--k:${SRC[p.k][1]}"></i>${esc(p.name)}</li>`).join('')}</ul>` : '';
    h = g.ueb
      ? `<h2>Übung beendet</h2><p style="margin:0 0 6px">Beendet ${g.closedAt > 1 ? dt(g.closedAt) : ''}${I.zuVon ? ' von ' + esc(I.zuVon) : ''}. <b>Wird ab ${esc(dt(loeschAm(g)))} automatisch gelöscht</b>, sobald jemand mit Konto die Startseite oder das Einsatzarchiv öffnet.</p>`
      : `<h2>Geschlossen – wartet auf Archivierung</h2><p style="margin:0 0 6px">Geschlossen ${g.closedAt > 1 ? dt(g.closedAt) : ''}${I.zuVon ? ' von ' + esc(I.zuVon) : ''}. In allen Apps nur noch ansehen.
        ${I.frist ? (Date.now() < I.frist ? `Wieder eröffnen möglich bis <b>${esc(dt(I.frist))}</b>.` : `Die Frist zum Wiedereröffnen (${ST.fristStd()} Std.) ist abgelaufen: nur noch wer archivieren darf.`) : ''}</p>`;
    h += noch + `<div class="bt" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${ST.darfSchliessen() ? knopf('bTitel', 'Titelblatt ergänzen') : ''}${W.ok ? knopf('bWieder', g.ueb ? 'Übung wieder eröffnen' : 'Wieder eröffnen') : ''}
      ${!g.ueb && ST.darfArchivieren() ? knopf('bArch', 'Archivieren', 1) : ''}${o.length && ST.darfSchliessen() ? knopf('bClose', 'Rest auch schliessen') : ''}</div>
      ${!W.ok && W.warum ? `<p class="mute" style="margin:8px 0 0">${esc(W.warum)}</p>` : ''}${!g.ueb && !ST.darfArchivieren() ? '<p class="mute" style="margin:6px 0 0">Archivieren darf nur, wer das Recht «Einsatz archivieren» hat (z. B. Kommandant).</p>' : ''}`;
  } else {
    h = `<h2>Archiviert</h2><p style="margin:0">Endgültig abgelegt ${esc(dt(I.arch))}${I.archVon ? ' von ' + esc(I.archVon) : ''}. Nicht mehr änderbar und nicht mehr wieder zu eröffnen. Ansehen und herunterladen geht weiterhin.</p>`;
  }
  box.innerHTML = h + '<p class="prog" id="cProg" style="margin:8px 0 0;min-height:0"></p>';
}
$('#eOpen').addEventListener('click', async e => {
  const b = e.target.closest('#bClose, #bWieder, #bArch, #bTitel'); if (!b || S.busy) return;
  const g = S.cur; if (!g) return;
  // Titelblatt: Zusammenfassung und fehlende Ankunftszeiten nachtragen (solange nicht archiviert)
  if (b.id === 'bTitel') { if (!S.D) return msg('Daten werden noch geladen …');
    if (await A.titelFrage(S.D, g.E, { titel: 'Titelblatt ergänzen', knopf: 'Speichern' })) { msg('✓ Titelblatt gespeichert'); const f = S.files.find(x => x.path === '00_Titelblatt.pdf'); if (f && confirm('Titelblatt jetzt als PDF ansehen?')) one(f); }
    return; }
  const p = $('#cProg'), st = (t, c) => { p.textContent = t; p.className = 'prog' + (c ? ' ' + c : ''); };
  let job, ok;
  if (b.id === 'bClose') {
    if (S.D && S.D.key === g.key && !(await A.titelFrage(S.D, g.E, { titel: (g.ueb ? 'Übung beenden' : 'Einsatz schliessen') + ': Titelblatt', knopf: 'Weiter', abbrechen: 'Zurück' }))) return;
    if (!confirm(`${g.ueb ? 'Übung' : 'Einsatz'} «${g.bez}» schliessen?\n\nAuf allen Geräten wird geschlossen:\n- ${(g.offen || []).map(p => p.name).join('\n- ') || 'alle Teile'}\n\nDie Daten bleiben gespeichert. ` +
      (g.ueb ? `Übungen werden ${ST.UEB_STD} Std. danach automatisch gelöscht.` : `Wieder eröffnen geht ${ST.fristStd()} Std. lang hier im Einsatzarchiv.`))) return;
    ok = '✓ Geschlossen';
    job = async () => {
      let adMf = null; try { const d = await F.getDoc(F.doc(fs, 'ad_state', 'mf')); adMf = d.exists() ? d.data() : null; } catch (x) {}
      const D = { key: g.key, journale: g.journale, mf: g.mf, asue: g.asue, bilder: g.bilder, el: g.el, shares: g.shares, alarm: null, adMf };
      const err = await A.closeAll(D, g.E, { src: 'Einsatzarchiv' });
      // Einsätze ohne Startseiten-Schlüssel: Merker selbst setzen, damit Frist und Archivierung gelten
      if (!err && !/^fw-\d+$/.test(g.key)) await F.setDoc(F.doc(fs, 'config', 'fw_abschluss'), { ['k' + g.key]: Date.now(), ['kv' + g.key]: ST.wer(S.user) }, { merge: true });
      try { const a = JSON.parse(localStorage.getItem('fw-einsatz')); if (a && 'fw-' + a.t === g.key) localStorage.removeItem('fw-einsatz'); } catch (x) {}
      return err;
    };
  } else if (b.id === 'bWieder') {
    if (!ST.kannWieder(g.I).ok) return;
    if (!confirm(`«${g.bez}» wieder eröffnen?\n\nJournale, Atemschutz, Mehrfachereignisse, Einsatzleiter und Bilder sind danach in allen Apps wieder offen. Das steht mit deinem Namen im Journal. Teilen-Links und die TV-Anzeige bleiben aus.`)) return;
    ok = '✓ Wieder eröffnet'; job = () => ST.wiederEroeffnen(F, fs, S.user, g, 'Einsatzarchiv');
  } else {
    if (!ST.darfArchivieren() || g.ueb) return;
    if (!confirm(`«${g.bez}» archivieren?\n\nDer Einsatz wird endgültig abgelegt. Danach kann ihn niemand mehr ändern oder wieder eröffnen. Ansehen und herunterladen geht weiterhin.`)) return;
    ok = '✓ Archiviert'; job = () => ST.archivieren(F, fs, S.user, g);
  }
  S.busy = true; b.disabled = true; st('Wird gespeichert …');
  try {
    const err = await job(); S.busy = false;
    if (err) { st(`${err} Teil(e) konnten nicht gespeichert werden (Internet oder Rechte prüfen).`, 'err'); b.disabled = false; return; }
    msg(ok); await loadList(); route();
  } catch (x) { S.busy = false; st('Fehler: ' + (x && (x.code || x.message) || x), 'err'); b.disabled = false; }
});

/* ---------- Downloadcenter ---------- */
const GRP = ['Übersicht', 'Journale', 'Atemschutz', 'Mehrfachereignisse', 'Bilder', 'Lageskizze'];
function renderFiles() {
  const by = GRP.map(n => [n, S.files.filter(f => f.grp === n)]).filter(([, l]) => l.length);
  $('#dList').innerHTML = by.length ? by.map(([n, l]) => `<li class="g"><input type="checkbox" data-g="${esc(n)}"${l.every(f => S.dsel.has(f.path)) ? ' checked' : ''} aria-label="${esc(n)} auswählen">${esc(n)} <span style="font:500 14px Barlow">(${l.length})</span></li>` +
    l.map(f => `<li><input type="checkbox" id="f_${esc(f.path)}" data-p="${esc(f.path)}"${S.dsel.has(f.path) ? ' checked' : ''}><label for="f_${esc(f.path)}">${esc(f.label)}<small>${esc(f.path)}</small></label><button type="button" data-dl="${esc(f.path)}" title="Diese Datei herunterladen">⬇</button></li>`).join('')).join('')
    : '<li class="empty">Zu diesem Einsatz gibt es noch nichts zum Herunterladen.</li>';
  $('#dAll').checked = S.files.length > 0 && S.files.every(f => S.dsel.has(f.path));
  $('#dZip').disabled = !S.dsel.size || S.busy; $('#dZip').textContent = S.dsel.size ? `Auswahl als ZIP (${S.dsel.size})` : 'Auswahl als ZIP';
}
$('#dList').addEventListener('change', e => {
  const t = e.target; if (t.dataset.p) t.checked ? S.dsel.add(t.dataset.p) : S.dsel.delete(t.dataset.p);
  if (t.dataset.g) S.files.filter(f => f.grp === t.dataset.g).forEach(f => t.checked ? S.dsel.add(f.path) : S.dsel.delete(f.path));
  renderFiles();
});
$('#dAll').addEventListener('change', e => { S.files.forEach(f => e.target.checked ? S.dsel.add(f.path) : S.dsel.delete(f.path)); renderFiles(); });
$('#dList').addEventListener('click', e => { const b = e.target.closest('[data-dl]'); if (b) { const f = S.files.find(x => x.path === b.dataset.dl); if (f) one(f); } });
const eProg = (t, c) => { const p = $('#eProg'); p.textContent = t; p.className = 'prog' + (c ? ' ' + c : ''); };
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', html: 'text/html', txt: 'text/plain' };
async function one(f) {
  if (S.busy || !mayDl()) return; S.busy = true; eProg('Datei wird erstellt …');
  try { if (/\.pdf$/.test(f.path)) await A.libs(); const c = await f.make(); if (!c) throw new Error('Datei ist leer oder fehlt');
    const ext = f.path.split('.').pop().toLowerCase(), name = f.path.split('/').pop();
    await A.deliver(new Blob([c], { type: MIME[ext] || 'application/octet-stream' }), name); eProg('✓ ' + name, 'ok'); }
  catch (e) { eProg('Fehler: ' + (e && (e.code || e.message) || e), 'err'); }
  S.busy = false; renderFiles();
}
async function zipSel(keep) {
  if (S.busy || !S.D || !mayDl()) return; S.busy = true; $('#bAllZip').disabled = true; $('#dZip').disabled = true;
  const g = S.cur;
  try { await A.libs(); const zip = new window.JSZip(); const list = await A.addZip(zip, S.D, g.E, eProg, keep);
    eProg('ZIP wird erstellt …'); const blob = await A.zipBlob(zip, eProg);
    const d = new Date(g.t0); await A.deliver(blob, `Einsatz_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${String(g.bez).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}${keep ? '_Auswahl' : ''}.zip`);
    eProg(`✓ ZIP gespeichert (${list.length} Dateien).`, 'ok'); }
  catch (e) { eProg('Fehler: ' + (e && (e.code || e.message) || e), 'err'); }
  S.busy = false; $('#bAllZip').disabled = false; renderFiles();
}
$('#bAllZip').onclick = () => zipSel(null);
$('#dZip').onclick = () => { const s = new Set(S.dsel); zipSel(p => s.has(p)); };

if ('serviceWorker' in navigator && !(window.FWDemo && FWDemo.on)) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
