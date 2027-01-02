/* Einsatzjournal – Feuerwehr RTL
   Offline-fähige Web-App. Mehrere Personen/Geräte arbeiten über Firebase am selben Journal
   (gleiches Projekt und gleiche Konten wie Atemschutzüberwachung und Mehrfachereignisse). */
(function () {
'use strict';
const VERSION = '1.17.1';
const CFG = window.JR_CONFIG || {};
const FB_VERSION = '10.12.2';

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
if (window.FWPlattform) $('#hTitle').textContent = FWPlattform.kurz(); // Kurzname aus Einstellungen › Plattform
const pad = n => String(n).padStart(2, '0');
const hms = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const tagD = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };  // Datum nur, wenn nicht von heute
const dmy = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const ICO_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const ICO_KEY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>';
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 3500); }

/* Geräte-Einstellungen (nur dieses Gerät): Name, offenes Journal, Geräte-ID */
const LP = (() => {
  let o = {}; try { o = JSON.parse(localStorage.getItem('journal-prefs')) || {}; } catch (e) {}
  if (!o.dev) o.dev = uid();
  const persist = () => { try { localStorage.setItem('journal-prefs', JSON.stringify(o)); } catch (e) {} };
  persist();
  return { get: k => o[k], set: (k, v) => { o[k] = v; persist(); } };
})();

/* ---------- Zustand ---------- */
const S = { list: [], jid: null, meta: null, entries: [], view: null, missing: false };
const SY = { mode: 'local', pending: false, error: '', user: null };
let BE = null;

/* ================= Speicher: nur lokal ================= */
function LocalBackend() {
  const KEY = 'journal-db-v2';
  let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!db || !db.journale) db = { journale: {} };
  let cur = null, curCb = null, listCb = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { msg('Speicher auf diesem Gerät ist voll.'); } };
  const emitList = () => listCb && listCb(Object.entries(db.journale).map(([id, j]) => ({ id, ...clone(j.meta), n: Object.keys(j.eintraege).length })));
  const emitCur = () => { if (!curCb) return; const j = db.journale[cur];
    curCb(j ? { meta: clone(j.meta), entries: clone(Object.values(j.eintraege)), missing: false } : { meta: null, entries: [], missing: true }); };
  const ch = () => { persist(); emitCur(); emitList(); };
  let setCb = null;
  return {
    mode: 'local',
    watchSettings(cb) { setCb = cb; cb(clone(db.settings || {})); },
    putSettings(o) { db.settings = clone(o); persist(); setCb && setCb(clone(o)); },
    watchList(cb) { listCb = cb; emitList(); },
    open(id, cb) { cur = id; curCb = cb; emitCur(); },
    close() { cur = null; curCb = null; },
    create(id, meta) { db.journale[id] = { meta: clone(meta), eintraege: {} }; ch(); },
    putMeta(id, patch) { const j = db.journale[id]; if (!j) return; j.meta = { ...j.meta, ...clone(patch) }; ch(); },
    putEntry(id, e) { const j = db.journale[id]; if (!j) return; j.eintraege[e.id] = clone(e); ch(); },
    delEntry(id, eid) { const j = db.journale[id]; if (!j) return; delete j.eintraege[eid]; ch(); },
    // Mittelübersicht: nur die geänderten Teile (ein Fahrzeug bzw. AdF) übernehmen
    putMittel(id, patch) { const j = db.journale[id]; if (!j) return; const m = j.meta.mittel || {}; j.meta.mittel = { ...m, ...clone(patch), fz: { ...(m.fz || {}), ...clone(patch.fz || {}) }, ex: { ...(m.ex || {}), ...clone(patch.ex || {}) } }; ch(); },
    // Alarmstufe / Nachaufgebot (fwnach.js): { nach, mittel } tief zusammenführen wie Firestore merge
    putDeep(id, patch) { const j = db.journale[id]; if (!j) return; const deep = (a, b) => { const o = { ...(a && typeof a === 'object' ? a : {}) }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? deep(o[k], v) : v; return o; }; j.meta = deep(j.meta, clone(patch)); ch(); },
    delJournal(id) { delete db.journale[id]; ch(); }
  };
}

/* ================= Speicher: Firebase (offline + Sync) ================= */
async function CloudBackend(fbConfig) {
  const B = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
  const [appM, Au, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
  const app = appM.initializeApp(fbConfig, 'journal');
  const auth = Au.getAuth(app);
  await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
  // Eine Anmeldung für alle Apps: Konto der anderen Apps übernehmen, bevor die Anmeldemaske entscheidet (shared/fwzugriff.js)
  if (window.FWZugriff && FWZugriff.verbinden && !(window.FWDemo && FWDemo.on)) await FWZugriff.verbinden(appM, Au).catch(() => {});
  let fs;
  try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  const J = F.collection(fs, 'journale');
  const fb = { F, fs };
  const fail = e => { SY.error = (e && e.code === 'permission-denied') ? 'Kein Zugriff – Firestore-Regeln prüfen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); renderSync(); };
  const w = p => p.catch(fail);
  let subs = [];
  return {
    mode: 'cloud', fb,
    onUser: cb => Au.onAuthStateChanged(auth, cb),
    login: (e, p) => Au.signInWithEmailAndPassword(auth, e, p),
    logout: () => window.FWZugriff && !(window.FWDemo && FWDemo.on) ? FWZugriff.logout() : Au.signOut(auth),   // Abmelden gilt in allen Apps
    watchSettings(cb) { F.onSnapshot(F.doc(fs, 'config', 'journal'), d => cb(d.exists() ? d.data() : {}), fail); },
    putSettings(o) { w(F.setDoc(F.doc(fs, 'config', 'journal'), clone(o))); },
    watchList(cb) { F.onSnapshot(F.query(J, F.orderBy('start', 'desc'), F.limit(60)), q => cb(q.docs.map(d => ({ id: d.id, ...d.data() }))), fail); },
    open(id, cb) {
      subs.forEach(u => u()); subs = [];
      const st = { meta: null, entries: [], missing: false }, p = {};
      const emit = () => { SY.pending = Object.values(p).some(Boolean); SY.error = ''; cb(st); renderSync(); };
      const o = { includeMetadataChanges: true };
      subs.push(F.onSnapshot(F.doc(J, id), o, d => { st.meta = d.exists() ? d.data() : null; st.missing = !d.exists() && !d.metadata.fromCache; p.m = d.metadata.hasPendingWrites; emit(); }, fail));
      subs.push(F.onSnapshot(F.collection(J, id, 'eintraege'), o, q => { st.entries = q.docs.map(d => d.data()); p.e = q.metadata.hasPendingWrites; emit(); }, fail));
    },
    close() { subs.forEach(u => u()); subs = []; },
    create(id, meta) { w(F.setDoc(F.doc(J, id), clone(meta))); },
    putMeta(id, patch) { w(F.setDoc(F.doc(J, id), clone(patch), { merge: true })); },
    putEntry(id, e) { w(F.setDoc(F.doc(J, id, 'eintraege', e.id), clone(e))); },
    // Mittelübersicht: merge schreibt nur das geänderte Fahrzeug, so überschreiben sich zwei Geräte nicht
    putMittel(id, patch) { w(F.setDoc(F.doc(J, id), { mittel: clone(patch) }, { merge: true })); },
    putDeep(id, patch) { w(F.setDoc(F.doc(J, id), clone(patch), { merge: true })); },
    delEntry(id, eid) { w(F.deleteDoc(F.doc(J, id, 'eintraege', eid))); },
    async delJournal(id) { const q = await F.getDocs(F.collection(J, id, 'eintraege')); await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); await F.deleteDoc(F.doc(J, id)); }
  };
}

/* Daten aus der ersten Testversion (nur dieses Gerät) einmalig übernehmen */
function migrateV1() {
  let old = null; try { old = JSON.parse(localStorage.getItem('fwrtl-journal-v1')); } catch (e) {}
  if (!old || !Array.isArray(old.journals) || !old.journals.length) return;
  for (const j of old.journals) {
    BE.create(j.id, { title: j.title, ort: j.ort || '', el: j.el || '', fu: j.who || '', start: j.start, end: j.end || null, closed: !!j.closed, createdBy: j.who || '' });
    for (const e of j.entries) BE.putEntry(j.id, { id: e.id, t: e.t, text: e.text, src: e.src, who: j.who || '', dev: LP.get('dev'), created: e.t });
  }
  if (old.who && !LP.get('name')) LP.set('name', old.who);
  try { localStorage.setItem('fwrtl-journal-v1-uebernommen', JSON.stringify(old)); localStorage.removeItem('fwrtl-journal-v1'); } catch (e) {}
}

/* Journale, die vorher nur auf diesem Gerät gespeichert waren, einmalig in die Synchronisation übernehmen */
function migrateLocal() {
  if (SY.mode !== 'cloud') return;
  let old = null; try { old = JSON.parse(localStorage.getItem('journal-db-v2')); } catch (e) {}
  if (!old || !old.journale || !Object.keys(old.journale).length) return;
  let n = 0;
  for (const [id, j] of Object.entries(old.journale)) { if (!j || !j.meta) continue; BE.create(id, j.meta); for (const e of Object.values(j.eintraege || {})) BE.putEntry(id, e); n++; }
  try { localStorage.setItem('journal-db-v2-uebernommen', JSON.stringify(old)); localStorage.removeItem('journal-db-v2'); } catch (e) {}
  if (n) msg(n + ' Journal' + (n > 1 ? 'e' : '') + ' von diesem Gerät in die Synchronisation übernommen.');
}

/* ---------- Sync-Anzeige ---------- */
/* Status antippen = jetzt synchronisieren (gemeinsames Fenster aller FW-Apps) */
$('#sync').addEventListener('click', () => { if (SY.mode === 'cloud' && SY.user && BE && BE.fb && window.FWSync) FWSync.open({ ...BE.fb, user: SY.user.email, onDone: () => { SY.error = ''; renderSync(); } }); });
function renderSync() {
  const el = $('#sync'); let cls = '', t = '';
  if (SY.mode === 'local') { cls = 'warn'; t = 'Nur dieses Gerät'; }
  else if (SY.error) { cls = 'err'; t = SY.error; }
  else if (!navigator.onLine) { cls = 'warn'; t = SY.pending ? 'Offline – wird später gesendet' : 'Offline'; }
  else if (SY.pending) { cls = 'warn'; t = 'Wird gesendet …'; }
  else { cls = 'ok'; t = 'Synchronisiert'; }
  el.className = 'sync ' + cls; el.textContent = t; el.title = t;
}
addEventListener('online', renderSync); addEventListener('offline', renderSync);

/* ---------- Uhr ---------- */
let draftT = null, timeManual = false;
function tick() {
  $('#clock').textContent = hm(Date.now());
  if (!draftT) $('#tBadge').textContent = hms(Date.now());
}
function setDraftTime(t) {
  draftT = t;
  $('#tBadge').textContent = hms(t || Date.now());
  $('#tBadge').classList.toggle('live', !t);
  $('#tNote').textContent = t ? (timeManual ? 'Zeit manuell gesetzt' : 'Zeit festgehalten') : 'Zeit wird beim ersten Wort festgehalten';
}
function resetDraft() {
  $('#txt').value = ''; $('#interim').textContent = ''; timeManual = false; usedVoice = false;
  $('#tEdit').hidden = true; $('#tBadge').hidden = false;
  setDraftTime(null); tick();
}

/* ---------- Ansichten ---------- */
const VIEWS = ['vName', 'vNew', 'vList', 'vJ', 'vEdit', 'vSet', 'vAll'];
function show(v) { S.view = v; VIEWS.forEach(id => $('#' + id).hidden = id !== v); scrollTo(0, 0); }
// Name: wer sich auf der Startseite angemeldet und den Namen gewählt hat, gilt als «Rolle (Name)» – sonst der Name, der hier eingetragen wurde
const zName = () => { let z = null; try { z = window.FWZugriff && !(window.FWDemo && FWDemo.on) && FWZugriff.read(); } catch (e) {} if (!z || z.test || (z.admin && z.konto === undefined) || !z.name) return ''; return z.rolle && z.rolle !== z.name ? `${z.rolle} (${z.name})` : z.name; };
const myName = () => zName() || LP.get('name') || '';

function openJ(id) {
  if (S.jid !== id) resetDraft();
  S.jid = id; LP.set('cur', id);
  BE.open(id, st => {
    S.meta = st.meta; S.entries = st.entries; S.missing = st.missing;
    if (S.jid !== id) return;
    if (!S.meta && S.missing) { S.jid = null; LP.set('cur', null); renderList(); show('vList'); return msg('Dieses Journal gibt es nicht mehr.'); }
    if (S.view === 'vJ' || S.view === null) renderJ();
  });
  renderJ();
}
function leaveJ() { stopRec(); if (BE && BE.close) BE.close(); S.jid = null; S.meta = null; S.entries = []; LP.set('cur', null); }

// Namen zu den Funktionen (Standardlogin): «FU 1: Hans Muster · FU 2: …», gepflegt im Feld der Führungsunterstützung
const fktText = j => window.FWFkt ? FWFkt.liste(j).map(FWFkt.zeile).join(' · ') : '';
function renderJ() {
  const j = S.meta;
  if (!j) { $('#hTitle').textContent = 'Wird geladen …'; show('vJ'); return; }
  $('#hTitle').textContent = j.title + (j.closed ? ' (abgeschlossen)' : '');
  $('#jfName').textContent = j.fu || '–';
  $('#meta').innerHTML = [
    ['Eröffnet', `${dmy(j.start)} ${hm(j.start)}`], ['Abgeschlossen', j.end && j.closed ? `${dmy(j.end)} ${hm(j.end)}` : ''],
    ['Ort', j.ort], ['Einsatzleiter', j.el], ['Funktionen', fktText(j)]
  ].filter(x => x[1]).map(([k, v]) => `<span>${k}: <b>${esc(v)}</b></span>`).join('');
  $('#cWho').textContent = myName() || '–';
  $('#sChName').hidden = !!zName();   // Name kommt aus dem Konto (Einstellungen › Benutzer): hier nicht ändern
  $('#comp').hidden = !!j.closed;
  $('#bJournals').hidden = !!fwRead();   // mit aktivem Einsatz kein Wechseln über das Dashboard
  $('#bClose').textContent = j.closed ? 'Wieder öffnen' : 'Journal abschliessen';
  renderEntries();
  show('vJ');
}
function renderEntries() {
  const es = [...S.entries].sort((a, b) => b.t - a.t), me = myName();
  $('#cnt').textContent = es.length ? `(${es.length})` : '';
  $('#list').innerHTML = es.length ? es.map(e => `
    <li class="e${e.who && e.who === me ? ' mine' : ''}${e.prio ? ' prio' + (window.FWPlattform ? FWPlattform.prioCls(e) : '') : ''}" data-id="${esc(e.id)}">
      <div class="t">${hm(e.t)}<small>:${pad(new Date(e.t).getSeconds())}</small>${tagD(e.t) ? `<small class="d">${tagD(e.t)}</small>` : ''}</div>
      <div class="x">${e.prio ? `<span class="hl">${esc(e.text)}</span>` : esc(e.text)}</div>
      <div class="act">
        <span class="src" title="${e.src === 'voice' ? 'gesprochen' : 'geschrieben'}${e.edited ? ' · bearbeitet' + (e.editedBy && e.editedBy !== e.who ? ' von ' + esc(e.editedBy) : '') : ''}">${e.src === 'voice' ? ICO_MIC : e.src === 'checkliste' ? '<span title="aus Checkliste (Einsatzleiter)">☑ </span>' : e.src === 'bilder' ? '<span title="Einsatzbilder">📷 </span>' : ''}<span class="by">${esc(e.who || 'unbekannt')}</span>${e.edited ? ' ✎' : ''}</span>
        ${S.meta && S.meta.closed ? '' : `<button class="ib${e.prio ? ' on' : ''}" data-a="prio" title="${e.prio ? 'Prio-Markierung entfernen' : 'Als Prio-Meldung markieren'}" aria-label="Prio">🖍️</button><button class="ib" data-a="edit" title="Bearbeiten" aria-label="Bearbeiten">✏️</button><button class="ib" data-a="del" title="Löschen" aria-label="Löschen">🗑</button>`}
      </div>
    </li>`).join('') : '<li class="empty">Noch keine Einträge. Schreib oder sprich den ersten Eintrag.</li>';
}
/* Rechte der Rolle (Einstellungen › Rollen, shared/fwzugriff.js). Ohne Rolle/Administrator: alles erlaubt. */
const RECHTE = ['neu', 'schreiben', 'aendern', 'eintrag_loeschen', 'abschliessen', 'journal_loeschen', 'pdf'];
const may = r => !window.FWZugriff || FWZugriff.darf('journal', r);
const nope = () => { msg('Das darf deine Rolle nicht.'); return false; };
function applyRechte() { for (const r of RECHTE) document.body.classList.toggle('no-' + r, !may(r)); }
applyRechte(); setInterval(applyRechte, 5000);
function renderList() {
  $('#bChName').hidden = !!zName();
  const FW = fwRead(), fj = FW && S.list.find(x => x.id === fwId(FW));
  $('#fwCard').hidden = !FW;
  if (FW) $('#fwCard').innerHTML = `<small>Aktiver Einsatz</small><b>${esc(FW.bez)}</b><div>${esc(FW.adr || '')}${FW.el ? ' · EL ' + esc(FW.el) : ''}${fj ? ' · Journal ' + (fj.closed ? 'abgeschlossen' : 'offen') : ''}</div>
    <div class="bb"><button id="bFw">${fj ? 'Journal öffnen →' : 'Journal für diesen Einsatz eröffnen →'}</button></div>`;
  // Mit Synchronisation: abgeschlossene Journale nur noch im Einsatzarchiv (Bastian 2026-12-28); ohne Sync bleiben sie hier
  const zuImArchiv = SY.mode === 'cloud';
  const js = (window.FWStatus ? FWStatus.sichtbar(S.list, j => j.fw || (/^fw\d+$/.test(j.id) ? 'fw-' + j.id.slice(2) : '')) : [...S.list]).filter(j => !(zuImArchiv && j.closed) || (FW && j.id === fwId(FW))).sort((a, b) => b.start - a.start);   // archivierte nur mit Recht
  $('#jList').innerHTML = js.length ? js.map(j => `
    <div class="jl" data-id="${esc(j.id)}">
      <div><b>${FW && j.id === fwId(FW) ? '<span class="tag fwt">Einsatz</span>' : ''}${esc(j.title)}</b>${j.closed ? '<span class="tag c">abgeschlossen</span>' : '<span class="tag">offen</span>'}
        <small>${dmy(j.start)} ${hm(j.start)}${j.fu ? ' · Journalführer: ' + esc(j.fu) : ''}${j.ort ? ' · ' + esc(j.ort) : ''}</small></div>
      <button data-a="open">${j.closed ? 'Ansehen' : 'Öffnen'}</button>
      <button class="ghost" data-a="del">Löschen</button>
    </div>`).join('') + (zuImArchiv ? '<div class="empty">Abgeschlossene Journale stehen nur noch im <a href="../archiv/">Einsatzarchiv →</a></div>' : '') : (zuImArchiv ? '<div class="empty">Keine offenen Journale. Abgeschlossene stehen im <a href="../archiv/">Einsatzarchiv →</a></div>' : '<div class="empty">Noch keine Journale.</div>');
  $('#bBack').hidden = !S.jid;
  $('#lName').textContent = myName() || '–';
  $('#lUser').textContent = SY.user && SY.user.email ? ` · angemeldet als ${SY.user.email}` : (SY.mode === 'local' ? ' · nur lokal gespeichert' : '');
  $('#bLogout').hidden = SY.mode !== 'cloud';
}
/* Einsatz von der Startseite: passendes Journal öffnen oder einmalig anlegen (feste ID, damit keine Doppel entstehen) */
function fwRead() { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } }
const fwId = FW => 'fw' + FW.t;
function openFw(FW) {
  const id = fwId(FW);
  if (!S.list.some(j => j.id === id)) BE.create(id, { title: FW.bez, ort: FW.adr || '', el: FW.el || '', fu: myName(), start: FW.t || Date.now(), end: null, closed: false, createdBy: myName(), fw: 'fw-' + FW.t });
  S.view = null; openJ(id); setTimeout(() => { const t = $('#txt'); if (t) t.focus(); }, 50);
}
function goHome() {
  if (!myName()) { $('#myName').value = ''; show('vName'); return; }
  const FW = fwRead();
  // aus der Schnellwahl des Einsatzleiters (#einsatz): Journal dieses Einsatzes öffnen, auch wenn es abgeschlossen ist
  const mi = location.hash === '#mittel';   // alte Links «Mittel» (früher Mittelübersicht hier): Journal des Einsatzes öffnen
  const ein = location.hash === '#einsatz' || mi; if (ein) history.replaceState(null, '', location.pathname + location.search);
  // Der Einsatzleiter gibt den Einsatz vor (Bastian 2026-12-23): mit aktivem Einsatz immer dessen Journal, keine Übersicht zum Wechseln
  if (FW) { const j = S.list.find(x => x.id === fwId(FW)); if (!j || !j.closed) return openFw(FW); S.view = null; return openJ(j.id); }
  const cur = LP.get('cur');
  if (cur) return openJ(cur);
  const open = S.list.filter(j => !j.closed);
  if (open.length === 1) return openJ(open[0].id);
  if (!S.list.length) { renderList(); show('vList'); return; }
  renderList(); show('vList');
}
function prepNew() { $('#nFu').value = myName(); show('vNew'); $('#nTitle').focus(); }

/* ---------- Name dieses Geräts ---------- */
let afterName = null;
$('#bName').onclick = () => {
  const n = $('#myName').value.trim(); if (!n) { $('#myName').focus(); return msg('Bitte deinen Namen eintragen.'); }
  LP.set('name', n); const f = afterName; afterName = null;
  if (f) f(); else goHome();
};
$('#myName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#bName').click(); });
const askName = back => { if (zName() && FWZugriff.waehlen) return FWZugriff.waehlen(true);   // Name gilt für alle Apps: auf dem gemeinsamen Bildschirm wechseln
  afterName = back; $('#myName').value = myName(); show('vName'); $('#myName').focus(); };
$('#bChName').onclick = () => askName(() => { renderList(); show('vList'); });
$('#aChName').onclick = e => { e.preventDefault(); askName(() => renderJ()); };

/* ---------- Journale ---------- */
$('#bOpen').onclick = () => {
  if (!may('neu')) return nope();
  const title = $('#nTitle').value.trim(), fu = $('#nFu').value.trim();
  if (!title) { $('#nTitle').focus(); return msg('Bitte ein Ereignis eintragen.'); }
  if (!fu) { $('#nFu').focus(); return msg('Bitte den Journalführer eintragen.'); }
  let id = uid(), fw;
  // läuft noch kein aktiver Einsatz, wird dieses Journal zum aktiven Einsatz für alle Apps
  if (!fwRead()) { const t = Date.now(); if (window.FWForm) FWForm.publish({ bez: title, adr: $('#nOrt').value.trim(), el: $('#nEl').value.trim(), t, quelle: 'Journal' }); try { localStorage.setItem('fw-einsatz', JSON.stringify({ bez: title, adr: $('#nOrt').value.trim(), el: $('#nEl').value.trim(), t, quelle: 'Journal' })); } catch (e) {} id = 'fw' + t; fw = 'fw-' + t; }
  BE.create(id, { title, ort: $('#nOrt').value.trim(), el: $('#nEl').value.trim(), fu, start: Date.now(), end: null, closed: false, createdBy: myName(), ...(fw ? { fw } : {}) });
  ['#nTitle', '#nOrt', '#nEl'].forEach(s => $(s).value = '');
  S.view = null; openJ(id); setTimeout(() => $('#txt').focus(), 50);
};
$('#bNew').onclick = async () => {
  if (!may('neu')) return nope();
  // gemeinsames Fenster wie auf der Startseite; Journalführer = Name dieses Geräts (später unter «Bearbeiten» änderbar)
  const r = await window.FWForm.open({ app: 'Journal' }); if (!r) return;
  const id = r.fw ? 'fw' + r.t : uid();
  if (!S.list.some(j => j.id === id)) BE.create(id, { title: r.bez, ort: r.adr, el: r.el, fu: myName(), start: Date.now(), end: null, closed: false, createdBy: myName(), ...(r.fw ? { fw: r.fw } : {}) });
  S.view = null; openJ(id); setTimeout(() => { const t = $('#txt'); if (t) t.focus(); }, 50);
};
$('#fwCard').addEventListener('click', e => { if (e.target.closest('#bFw')) { const FW = fwRead(); if (FW) openFw(FW); } });
$('#bBack').onclick = () => renderJ();
$('#bJournals').onclick = () => { if (fwRead()) return renderJ(); stopRec(); renderList(); show('vList'); };
$('#bClose').onclick = () => {
  if (!may('abschliessen')) return nope();
  const j = S.meta; if (!j) return;
  if (j.closed) { const sp = window.FWStatus && FWStatus.sperre(j.fw || (/^fw\d+$/.test(S.jid || '') ? 'fw-' + S.jid.slice(2) : '')); if (sp) return alert(sp);   // zentral geschlossen/archiviert (shared/fwstatus.js)
    if (!confirm('Journal wieder öffnen, um weiterzuschreiben?')) return; BE.putMeta(S.jid, { closed: false, end: null }); return; }
  if (!confirm(`Journal «${j.title}» abschliessen? Es bleibt gespeichert und kann als PDF exportiert werden. Danach kann niemand mehr Einträge hinzufügen.`)) return;
  stopRec(); BE.putMeta(S.jid, { closed: true, end: Date.now(), closedBy: myName() });
};
$('#jList').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.closest('.jl').dataset.id, j = S.list.find(x => x.id === id); if (!j) return;
  if (b.dataset.a === 'open') { S.view = null; openJ(id); }
  if (b.dataset.a === 'del') {
    if (!may('journal_loeschen')) return nope();
    if (!confirm(`Journal «${j.title}» mit allen Einträgen endgültig löschen? Es wird auf allen Geräten gelöscht.`)) return;
    if (S.jid === id) leaveJ();
    Promise.resolve(BE.delJournal(id)).catch(() => msg('Löschen fehlgeschlagen.'));
  }
};

/* Journal bearbeiten (z. B. Wechsel des Journalführers) */
$('#bEdit').onclick = () => {
  if (!may('aendern')) return nope();
  const j = S.meta; if (!j) return;
  $('#eTitle').value = j.title || ''; $('#eOrt').value = j.ort || ''; $('#eEl').value = j.el || ''; $('#eFu').value = j.fu || '';
  stopRec(); show('vEdit');
};
$('#bEditCancel').onclick = () => renderJ();
$('#bEditSave').onclick = () => {
  const j = S.meta; if (!j) return;
  const p = { title: $('#eTitle').value.trim(), ort: $('#eOrt').value.trim(), el: $('#eEl').value.trim(), fu: $('#eFu').value.trim() };
  if (!p.title) return msg('Ereignis darf nicht leer sein.');
  if (!p.fu) return msg('Bitte den Journalführer eintragen.');
  const t = Date.now();
  BE.putMeta(S.jid, p);
  // Wechsel des Journalführers automatisch im Journal festhalten
  if (p.fu !== (j.fu || '')) BE.putEntry(S.jid, { id: uid(), t, text: `Journalführung übergeben: ${j.fu || '–'} → ${p.fu}`, src: 'auto', who: myName(), dev: LP.get('dev'), created: t });
  S.meta = { ...j, ...p }; renderJ();
};

/* ---------- Eintrag erfassen ---------- */
let usedVoice = false;
$('#txt').addEventListener('input', () => {
  if (!draftT && $('#txt').value.trim()) setDraftTime(Date.now());
  if (!$('#txt').value.trim() && !timeManual && !recOn) setDraftTime(null);
});
function addEntry() {
  if (!S.jid || !S.meta || S.meta.closed) return;
  if (!may('schreiben')) return nope();
  stopRec();
  const it = $('#interim').textContent.trim();
  const text = tidy(($('#txt').value + (it ? ' ' + applyDict(it) : '')).trim());
  if (!text) return msg('Der Eintrag ist leer.');
  const now = Date.now();
  BE.putEntry(S.jid, { id: uid(), t: draftT || now, text, src: usedVoice ? 'voice' : 'text', who: myName(), dev: LP.get('dev'), created: now, ...(prioNext ? { prio: true } : {}) });
  // Von Hand verbesserte diktierte Wörter: fragen, ob die App sie sich merken soll
  if (dictated) { DK.learn(dictated, text); dictated = ''; }
  resetDraft(); setPrio(false); msg('Eingetragen ✓');
}
$('#bAdd').onclick = addEntry;
/* Prio-Meldung: Eintrag wird wie mit gelbem Leuchtstift markiert */
let prioNext = false;
function setPrio(v) { prioNext = v; $('#bPrio').classList.toggle('on', v); $('#bPrio').setAttribute('aria-pressed', v); $('#txt').classList.toggle('prio', v); }
$('#bPrio').onclick = () => setPrio(!prioNext);
$('#txt').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addEntry(); } });

$('#bTime').onclick = () => {
  const ed = $('#tEdit'); ed.value = hms(draftT || Date.now()); ed.hidden = false; $('#tBadge').hidden = true; ed.focus();
};
$('#tEdit').addEventListener('change', () => {
  const v = $('#tEdit').value; if (!v) return;
  const [h, m, s] = v.split(':').map(Number); const d = new Date(draftT || Date.now());
  d.setHours(h, m, s || 0, 0); timeManual = true; setDraftTime(d.getTime());
});
$('#tEdit').addEventListener('blur', () => { $('#tEdit').hidden = true; $('#tBadge').hidden = false; });

$('#list').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const li = b.closest('.e'), en = S.entries.find(x => x.id === li.dataset.id); if (!en) return;
  if ((b.dataset.a === 'edit' || b.dataset.a === 'prio' || b.dataset.a === 'save') && !may('aendern')) return nope();
  if (b.dataset.a === 'del') {
    if (!may('eintrag_loeschen')) return nope();
    if (!confirm(`Eintrag von ${hms(en.t)} (${en.who || 'unbekannt'}) löschen?`)) return;
    BE.delEntry(S.jid, en.id);
  }
  if (b.dataset.a === 'edit') {
    li.classList.add('editing');
    li.querySelector('.x').innerHTML = `<input type="time" step="1" value="${hms(en.t)}" style="width:auto;margin-bottom:6px"><textarea>${esc(en.text)}</textarea>`;
    li.querySelector('.act').innerHTML = '<span class="src"></span><button class="ghost" data-a="cancel">Abbrechen</button><button class="pri" data-a="save" style="min-height:36px">Speichern</button>';
    li.querySelector('textarea').focus();
  }
  if (b.dataset.a === 'prio') { BE.putEntry(S.jid, { ...en, prio: !en.prio, edited: Date.now(), editedBy: myName() }); return; }
  if (b.dataset.a === 'cancel') renderEntries();
  if (b.dataset.a === 'save') {
    const txt = li.querySelector('textarea').value.trim(); if (!txt) return msg('Text darf nicht leer sein.');
    const [h, m, s] = li.querySelector('input').value.split(':').map(Number); const d = new Date(en.t);
    if (!isNaN(h)) d.setHours(h, m, s || 0, 0);
    if (txt !== en.text || d.getTime() !== en.t) BE.putEntry(S.jid, { ...en, text: txt, t: d.getTime(), edited: Date.now(), editedBy: myName() });
    else renderEntries();
  }
};

/* ---------- Diktat: Fachbegriffe, Grunddaten, Strassen und Satzzeichen (gemeinsam: shared/fwdiktat.js) ---------- */
const DK = window.FWDiktat;
const DEF_WORDS = DK.DEF_WORDS;
const buildDict = w => DK.setWords(w);
const applyDict = t => DK.correct(t);
const tidy = t => DK.tidy(t);
const SETT = { words: DK.words() };

$('#aSet').onclick = e => {
  e.preventDefault(); stopRec();
  $('#sLang').value = LP.get('lang') || DK.lang();
  $('#sWords').value = DK.words();
  show('vSet');
};
$('#bSetCancel').onclick = () => renderJ();
$('#bSetReset').onclick = () => { if (confirm('Standardliste laden? Eigene Ergänzungen in der Liste gehen dabei verloren (erst beim Speichern).')) $('#sWords').value = DEF_WORDS; };
$('#bSetSave').onclick = () => {
  LP.set('lang', $('#sLang').value); DK.setLang($('#sLang').value);
  const w = $('#sWords').value.replace(/\r/g, '').trim();
  if (w !== DK.words()) BE.putSettings({ words: w, by: myName(), t: Date.now() });
  SETT.words = w; buildDict(w); msg('Gespeichert ✓'); renderJ();
};

/* ---------- Spracherkennung (Diktat) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recOn = false, finalBase = '', dictated = '';
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
function micHint(t) { const h = $('#micHint'); h.textContent = t; h.hidden = !t; }
function micUi() { $('#bMic').classList.toggle('rec', recOn); $('#micLbl').textContent = recOn ? 'Stopp' : 'Sprechen'; }
function startRec() {
  if (!SR) { micHint('Die Spracherkennung wird hier nicht unterstützt. Tipp ins Textfeld und benutze das Mikrofon auf der Tastatur (Diktieren).'); $('#txt').focus(); return; }
  micHint(navigator.onLine ? '' : 'Offline: Die Spracherkennung braucht je nach Gerät Internet. Sonst das Mikrofon der Tastatur benutzen.');
  if (!draftT) setDraftTime(Date.now());
  usedVoice = true; recOn = true; finalBase = $('#txt').value.trim();
  DK.loadStrassen(); const me = rec = new SR(); rec.lang = LP.get('lang') || DK.lang(); rec.continuous = true; rec.interimResults = true;
  rec.onresult = ev => {
    if (rec !== me || !recOn) return;   // spätes Ergebnis nach Stopp/Eintragen verwerfen
    let fin = '', intr = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else intr += r[0].transcript; }
    if (fin) { finalBase = tidy((finalBase + ' ' + applyDict(fin.trim())).trim()); $('#txt').value = cap(finalBase); dictated = $('#txt').value; }
    $('#interim').textContent = intr;
  };
  rec.onerror = ev => {
    if (rec !== me) return;
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { micHint('Mikrofon nicht erlaubt. Bitte in den Einstellungen den Mikrofon-Zugriff für den Browser erlauben.'); recOn = false; }
    else if (ev.error === 'network') { micHint('Keine Verbindung zur Spracherkennung. Mikrofon der Tastatur benutzen.'); recOn = false; }
    else if (ev.error === 'language-not-supported') rec.lang = 'de-DE';
  };
  rec.onend = () => {
    if (rec !== me) return;
    if ($('#interim').textContent) { finalBase = tidy((finalBase + ' ' + applyDict($('#interim').textContent.trim())).trim()); $('#txt').value = cap(finalBase); dictated = $('#txt').value; $('#interim').textContent = ''; }
    if (recOn) { try { me.start(); return; } catch (e) {} }
    recOn = false; micUi();
  };
  try { rec.start(); } catch (e) { recOn = false; }
  micUi();
}
// Stopp: Zwischentext übernehmen, Erkennung abbrechen; späte Ergebnisse werden verworfen (sonst kommt der Text nach dem Eintragen zurück)
function stopRec() {
  if (!recOn) return; recOn = false; const r = rec; rec = null;
  const it = $('#interim').textContent.trim();
  if (it) { finalBase = tidy((finalBase + ' ' + applyDict(it)).trim()); $('#txt').value = cap(finalBase); dictated = $('#txt').value; $('#interim').textContent = ''; }
  try { r.abort(); } catch (e) { try { r.stop(); } catch (x) {} } micUi();
}
$('#bMic').onclick = () => recOn ? stopRec() : startRec();

/* ---------- PDF ---------- */
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/→/g, '->').replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'").replace(/…/g, '...').replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '');
function logoData() {
  const img = $('#logo'); const c = document.createElement('canvas'); c.width = img.naturalWidth || 220; c.height = img.naturalHeight || 229;
  c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png');
}
async function exportPdf() {
  const j = S.meta; if (!j) return;
  if (!window.jspdf) return msg('PDF-Modul nicht geladen. App einmal mit Internet öffnen.');
  if (!S.entries.length) return msg('Noch keine Einträge.');
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40, TX = M + 50;
  let y = M;
  try { doc.addImage(logoData(), 'PNG', W - M - 48, M - 6, 48, 50); } catch (e) {}
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor('#c8102e'); doc.text('Einsatzjournal', M, y, { baseline: 'top' });
  y += 24; doc.setFontSize(13); doc.setTextColor('#16181a');
  const tl = doc.splitTextToSize(clean(j.title), W - 2 * M - 60); doc.text(tl, M, y, { baseline: 'top' }); y += tl.length * 16 + 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor('#5b6166');
  const meta = [['Eröffnet', `${dmy(j.start)} ${hm(j.start)}`], ['Abgeschlossen', j.closed && j.end ? `${dmy(j.end)} ${hm(j.end)}` : ''], ['Einsatzort', j.ort], ['Einsatzleiter', j.el], ['Journalführer', j.fu]].filter(x => x[1]);
  meta.forEach(([k, v]) => { doc.text(clean(`${k}: ${v}`), M, y, { baseline: 'top' }); y += 14; });
  { const ft = fktText(j); if (ft) { const fl = doc.splitTextToSize(clean('Funktionen: ' + ft), W - 2 * M - 60); doc.text(fl, M, y, { baseline: 'top' }); y += fl.length * 14; } }
  y += 8; doc.setDrawColor('#c8102e'); doc.setLineWidth(1.5); doc.line(M, y, W - M, y); y += 10;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor('#5b6166');
  // Schlanke Liste (Bastian 2027-01-02: mehr Einträge pro Seite): Zeit | Eintrag | Von in einer Zeile
  const VW = 122, VX = W - M - VW, TW = VX - TX - 8, LH = 11.5;
  const kopf = () => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor('#5b6166');
    doc.text('ZEIT', M, y, { baseline: 'top' }); doc.text('EINTRAG', TX, y, { baseline: 'top' }); doc.text('VON', VX, y, { baseline: 'top' }); y += 13; };
  kopf();
  const es = [...S.entries].sort((a, b) => a.t - b.t);
  let lastDay = dmy(j.start);
  for (const e of es) {
    doc.setFont('helvetica', e.prio ? 'bold' : e.src === 'auto' ? 'italic' : 'normal'); doc.setFontSize(9.5);   // in der Schrift messen, in der gedruckt wird
    const lines = doc.splitTextToSize(clean(e.text).trim(), TW);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); const wl = doc.splitTextToSize(clean(e.who || ''), VW);
    const day = dmy(e.t), dayRow = day !== lastDay;
    const rowH = Math.max(lines.length * LH, wl.length * 9);
    if (y + rowH + (dayRow ? 14 : 0) > H - M - 12) { doc.addPage(); y = M; kopf(); }
    if (dayRow) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor('#c8102e'); doc.text(day, M, y, { baseline: 'top' }); y += 14; lastDay = day; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor('#16181a'); doc.text(hms(e.t), M, y, { baseline: 'top' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor('#5b6166'); if (wl.length) doc.text(wl, VX, y + 1, { baseline: 'top' });
    doc.setFontSize(9.5); doc.setTextColor(e.src === 'auto' ? '#5b6166' : '#16181a');
    // Prio-Meldung: in der Prio-Farbe (Einstellungen › Plattform) hinterlegt und fett, wie im Journal
    if (e.prio) { const pc = (window.FWPlattform ? (FWPlattform.prioFor || FWPlattform.prio)(e) : { bg: '#ffe600', ink: '#16181a' }); doc.setTextColor(pc.ink); doc.setFillColor(pc.bg); doc.rect(TX - 3, y - 2, TW + 6, lines.length * LH + 1.5, 'F'); }
    doc.setFont('helvetica', e.prio ? 'bold' : e.src === 'auto' ? 'italic' : 'normal'); doc.text(lines, TX, y, { baseline: 'top', lineHeightFactor: LH / 9.5 });
    y += rowH + 2;
    doc.setDrawColor('#d8d4ce'); doc.setLineWidth(.5); doc.line(M, y, W - M, y); y += 4;
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#5b6166');
    doc.text(clean(`Einsatzjournal - ${j.title} - ${CFG.feuerwehr || (window.FWPlattform ? FWPlattform.kurz() : 'FW RTL')}`), M, H - 26); doc.text(`Seite ${i} / ${n}`, W - M, H - 26, { align: 'right' }); }
  const d = new Date(j.start);
  const slug = clean(j.title).replace(/[^A-Za-z0-9äöüÄÖÜ]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  const name = `Einsatzjournal_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${slug ? '_' + slug : ''}.pdf`;
  const blob = new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && 'ontouchend' in document) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  msg('PDF gespeichert.');
}
$('#bPdf').onclick = () => { if (!may('pdf')) return nope(); if (S.jid && S.meta) exportPdf(); else { renderList(); show('vList'); msg('Bitte zuerst ein Journal öffnen.'); } };

/* Mittelübersicht, Alarmstufe und Pendenzen: seit 2026-12-23 nicht mehr im Einsatzjournal (Bastian: «wieder nur auf Journal basierend»),
   sondern im Dashboard «Führungsunterstützung», im Einsatzleiter und in den Apps «Mittel» und «Alarmstufe». Die Daten im Journal-Dokument
   (mittel, nach) und ihre Journaleinträge bleiben unverändert. */
/* ---------- Start ---------- */
let started = false;
function start() {
  if (started) return; started = true;
  migrateV1(); migrateLocal();
  // Personen aus Einstellungen › Grunddaten als Vorschläge (Name, Einsatzleiter, Journalführer)
  if (window.FWStamm) { FWStamm.vorschlaege(['#myName', '#eEl', '#eFu', '#nEl', '#nFu']); if (BE.fb) FWStamm.watch(BE.fb.F, BE.fb.fs, () => {}); }
  // Diktat: gemerkte Korrekturen in die gemeinsame Wortliste (config/journal) schreiben; ohne Cloud lokal
  if (BE.fb) DK.connect(BE.fb.F, BE.fb.fs); else DK.onLearn = w => BE.putSettings({ words: w, by: myName(), t: Date.now() });
  BE.watchSettings(o => { if (o && typeof o.words === 'string') { SETT.words = o.words; buildDict(o.words); } });
  let first = true;
  BE.watchList(l => {
    S.list = l;
    if (first) { first = false; goHome(); }
    else if (S.view === 'vList') renderList();
  });
}
// Logo: mit aktivem Einsatz → Startseite; sonst im Journal → Übersicht der Journale, dort → Startseite aller Apps
$('#aHome').onclick = e => { if (S.view === 'vAll') { e.preventDefault(); renderJ(); return; } if (fwRead()) { stopRec(); return; }   // aktiver Einsatz: Logo führt zur Startseite
  if (S.view === 'vJ' || S.view === 'vEdit' || S.view === 'vSet') { e.preventDefault(); stopRec(); renderList(); show('vList'); } };
$('#bLogout').onclick = () => { if (confirm('Abmelden? Danach braucht dieses Gerät Internet, um sich wieder anzumelden.')) BE.logout(); };
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await BE.login(f.elements.email.value.trim(), f.elements.pw.value); }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung – für die erste Anmeldung braucht es Internet.' : 'Anmeldung fehlgeschlagen.'; }
});
async function boot() {
  tick(); setInterval(tick, 1000); renderSync();
  const fb = CFG.firebase;
  if (fb && fb.apiKey) {
    try {
      BE = await CloudBackend(fb); SY.mode = 'cloud';
      BE.onUser(u => { SY.user = u; $('#login').hidden = !!u; renderSync(); if (u) start(); else if (started) location.reload(); });
      return;
    } catch (e) { msg('Synchronisation nicht verfügbar – es wird nur auf diesem Gerät gespeichert.'); }
  }
  BE = LocalBackend(); SY.mode = 'local'; renderSync(); start();
}
boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.__JR = { S, VERSION, show, renderJ, get fb() { return BE && BE.fb ? { ...BE.fb, user: SY.user || null } : null; } };
})();
