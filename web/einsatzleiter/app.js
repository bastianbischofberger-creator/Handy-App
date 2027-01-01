/* Einsatzleiter – Feuerwehr RTL. Übersicht für den Einsatzleiter, führt Daten aus den anderen Apps zusammen:
   Checklisten (nach Stichwort / Alarmstufe, Haken ins Journal), Gebäude aus der Atemschutzüberwachung, Einsatzdokumente (Ort + Stichwort),
   Mittel (Mehrfachereignisse), Journal, Führungsrhythmus, Wind und Wetter.
   Firestore: «el_einsaetze/{fw<Zeit>}» (gleiche ID wie das Einsatzjournal), Einträge in «journale/{id}/eintraege». */
const VERSION = '1.77.0';
/* Gleiches Programm für das Dashboard «Führungsunterstützung» (web/fu, <html data-modus="fu">, Bastian 2026-12-23):
   eigene Kachel und eigenes Recht, eigene Feld-Anordnung, eigene Notizen; «Einsatz beenden» können Einsatzleiter und FU. */
const FU = document.documentElement.dataset.modus === 'fu';
/* Ansicht «Offizier» der App Atemschutzüberwachung (web/aso, <html data-modus="aso">, Bastian 2026-12-30): gleiches Programm, KEINE eigene Kachel
   (Umschalter Überwacher/Offizier oben, shared/fwasansicht.js, Recht asue › offizier), eigene Feld-Anordnung und Notizen. Kein «Einsatz beenden». Trupp antippen = Details + neuer Auftrag (Druck erfassen bleibt beim Überwacher). */
const ASO = document.documentElement.dataset.modus === 'aso';
const NEBEN = FU || ASO;   // Dashboard neben dem Einsatzleiter (nicht der Einsatzleiter selbst)
const NAME = FU ? 'Führungsunterstützung' : ASO ? 'Atemschutzoffizier' : 'Einsatzleiter', SUB = FU ? 'Dashboard Führungsunterstützer' : ASO ? 'Dashboard Atemschutzoffizier' : 'Übersicht für den Einsatzleiter', ZURUECK = NEBEN ? 'Zurück zur Übersicht' : 'Zurück zum Einsatzleiter';
if (ASO) { const be = document.getElementById('bEnd'); if (be) be.parentNode.hidden = true; }
if (NEBEN) { const zb = document.querySelector('#dPv [data-v="klein"]'), zf = document.querySelector('#dBi form button'); if (zb) zb.textContent = ZURUECK; if (zf) zf.textContent = ZURUECK;
  /* «Einsatz beenden» können seit 2026-12-26 auch die FU (Bastian): Schritt 1 = beenden, Schritt 2 «Abschliessen & archivieren» macht danach jemand im System */ }
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const tagD = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };  // Datum nur, wenn nicht von heute
const dt = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '. ' + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const LP = { get: k => { try { return localStorage.getItem('el-' + k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('el-' + k) : localStorage.setItem('el-' + k, v); } catch (e) {} } };
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const fwRead = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const decL = a => (a || []).map(p => Array.isArray(p) ? p : [p.la, p.lo]);

let F, fs, A, auth, FAPP;
const S = { user: null, err: '', key: LP.get('cur'), E: null, cl: FWCL.readCache() || [], jl: [], asue: null, teams: [], floorsDef: '', mf: null, mfRes: [], mfSet: {}, plans: null, list: [], wx: null, lade: new Set() };
/* Noch keine Antwort vom Server? Dann zeigt ein Feld «wird geladen …» statt «Noch keine …» (Bastian 2026-12-25: Bilder sahen leer aus) */
const leer = (k, q) => { if (!q.empty || !q.metadata.fromCache || !navigator.onLine) S.lade.delete(k); };
const subs = {}; const unsub = k => { if (subs[k]) { subs[k](); delete subs[k]; } };
// Wer schreibt: angemeldete Rolle und Name (wie Atemschutz und Mehrfachereignisse); sonst wie bisher
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (z) { const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim(), r = (name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle); if (r) return r; }
  return LP.get('name') || (S.user ? S.user.email.split('@')[0] : NAME); };

/* ---------- Status ---------- */
function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln «Einsatzleiter» veröffentlichen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); };
const soft = () => {};   // Daten anderer Apps: fehlt der Zugriff, bleibt das Modul einfach leer

/* ---------- Firebase ---------- */
/* Firebase lädt nicht (kein Netz, Zwischenspeicher veraltet …): echten Grund zeigen, antippen = neu laden */
function bootFail(e) {
  console.error('Firebase-Start fehlgeschlagen', e);
  const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
  el.title = 'Antippen: neu laden';
  msg(navigator.onLine ? 'Firebase lädt nicht (' + ((e && (e.code || e.message)) || 'unbekannt') + '). Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.');
}
addEventListener('online', () => { if (!F) location.reload(); });
async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    FAPP = app; auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    if (window.FWDiktat) FWDiktat.connect(F, fs);
  } catch (e) { bootFail(e); return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) { start(); if (window.BI) BI.vidOn(FAPP).then(biVdMark, biVdMark); } });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

let started = false;
function start() {
  if (started) return; started = true;
  pzStart(); vmStart();
  if (window.FWWerk) FWWerk.connect(F, fs);   // Anmeldung fürs Geoportal (Einstellungen › Werkleitungen)
  felderCloud();
  // Vorlagen der Kachel «Checkliste»
  F.onSnapshot(F.collection(fs, 'cl_vorlagen'), q => { const l = q.docs.map(d => ({ id: d.id, ...d.data() })); if (l.length || !q.metadata.fromCache) { S.cl = l; FWCL.writeCache(S.cl); } if (!q.metadata.fromCache) FWCL.seed(F, fs, l, who()); render(); }, e => { render(); fail(e); }); // keine eingebauten Listen mehr: Muster nur über Einstellungen › Muster / Demo
  // Einsatzpläne (Ort und Stichwort) – direkt aus der Datenbank, falls auf diesem Gerät noch kein Index liegt
  F.onSnapshot(F.collection(fs, 'pl_objekte'), q => { S.plans = q.docs.map(d => { const o = d.data(); return { id: d.id, name: o.name, adr: o.adr || '', lat: o.lat ?? null, lng: o.lng ?? null, radius: o.radius || null, rEigen: o.rEigen, bis: o.bis || null, stand: o.stand || '', tags: o.tags || [], geo: o.geo || 'punkt', pts: decL(o.line), trig: o.trig || '', pdf: !!o.pdf, pdfm: o.pdf || null, docs: (o.pdfs && o.pdfs.length) ? o.pdfs : (o.pdf ? [o.pdf] : []), upd: o.upd || 0 }; }); renderDocs(); drawMap(); }, soft);
  // Standard-Distanz für Pläne auf einem Punkt (App Einsatzpläne › Einstellungen)
  F.onSnapshot(F.doc(fs, 'config', 'plaene'), d => { if ((d.exists() || !d.metadata.fromCache) && window.FWPlattform && FWPlattform.setPlanDef(d.exists() ? d.data().radius : null)) { renderDocs(); drawMap(); } }, () => {});
  // über «Abschliessen & archivieren» abgeschlossene Einsätze (Merker der Startseite) nicht mehr als offen zeigen – gleiche Regel wie Startseite und Einsatzarchiv
  F.onSnapshot(F.doc(fs, 'config', 'fw_abschluss'), d => { S.absch = d.exists() ? d.data() : {}; S.abschOk = S.abschOk || !d.metadata.fromCache; if (window.FWStatus) FWStatus.merke(S.absch); if (!S.E) { if (einzigAuf()) return; renderNone(); } }, soft);
  // laufende Einsätze (für «Einsatz wechseln»)
  F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(15)), q => { S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); S.listOk = S.listOk || !q.metadata.fromCache; if (beendetWeg()) return; if (!S.E) { if (einzigAuf()) return; renderNone(); } renderNeu(); }, fail);
  // Grunddaten (Kachel «Einstellungen»): Fahrzeuge und Geräte
  if (window.FWStamm) FWStamm.watch(F, fs, d => { S.stamm = d; renderMittel(); renderNach(); });
  if (window.FWNach) FWNach.watch(F, fs, () => renderNach());   // Alarmstufen + Notrufzentrale (Einstellungen)
  if (window.FWOffline && !(window.FWDemo && FWDemo.on)) FWOffline.auto({ F, fs });   // Offlinemodus: Vorrat alle 12 Std. nachladen
  // Einsatzdisplay ELW: solange der Einsatzleiter offen ist, bekommt der Bildschirm im ELW die angewählten Felder (shared/fwelw.js)
  // Auch im FU-Dashboard (Bastian 2026-12-23: die FU steuert den Bildschirm über das Feld «ELW-Bildschirm»)
  if (window.FWElw && !ASO && !(window.FWDemo && FWDemo.on)) try { FWElw.sender({ F, fs, onState: st => { S.elwCfg = st.cfg; } }); } catch (e) {}
  // Führungsrhythmus: Standard-Intervall aus den Einstellungen
  F.onSnapshot(F.doc(fs, 'config', 'einsatzleiter'), d => { if (!d.exists() && d.metadata.fromCache) return; S.vorOrt = d.exists() ? d.data().vorOrt || null : null; elOrt(); const v = d.exists() ? d.data().rh : null; LP.set('rhdef', [...RH, 0].includes(v) ? String(v) : null);
    // Standard-Anordnung der Felder für die ganze Feuerwehr (Einstellungen › Apps › Einsatzleiter › Felder, Bastian 2026-12-27)
    if (window.FWFelder && FWFelder.org) { const j = d.exists() ? d.data()[FU ? 'felderFu' : ASO ? 'felderAso' : 'felder'] : null; let o = null; try { o = typeof j === 'string' ? JSON.parse(j) : null; } catch (e) {} FWFelder.org(o); } }, soft);
  // ASÜ-Standard-Stockwerke
  F.onSnapshot(F.doc(fs, 'config', 'settings'), d => { S.floorsDef = (d.exists() && d.data().floors) || 'UG -1, EG, 1. OG, 2. OG, 3. OG, Dach'; S.asSet = d.exists() ? d.data() : {}; renderBau(); }, soft);
  if (window.FWFunk && $('#funk')) FWFunk.watch(F, fs, v => { S.funk = v; renderFunk(); });
  const FW = fwRead();
  S.auto = true;   // gemerkter Einsatz: nur zeigen, wenn er noch frisch ist (siehe frisch())
  // Der Einsatz, der auf der Startseite dieses Geräts gewählt ist, geht immer direkt auf – auch wenn er älter als 12 Std. ist (Bastian 2026-12-27)
  if (FW) return openFw(FW);
  if (S.key) return openKey(S.key);
  renderNone();
}
/* Einsatz von der Startseite (gleiches Gerät) übernehmen – einmalig anlegen */
async function openFw(FW) {
  const key = FW.el_id || 'fw' + FW.t, ref = F.doc(fs, 'el_einsaetze', key);
  // Sofort öffnen; die Prüfung «gibt es ihn schon?» läuft daneben (hängt der Gerätespeicher, bliebe sonst die Liste stehen)
  openKey(key);
  let exists = true; try { exists = await Promise.race([F.getDoc(ref).then(d => d.exists()), new Promise(r => setTimeout(() => r(null), 6000))]); } catch (e) { exists = false; }
  if (exists === null) return;   // keine Antwort: nichts anlegen, der Einsatz kommt über die Verbindung, sobald sie steht
  if (S.key !== key) return;
  if (!exists) F.setDoc(ref, { bez: FW.bez, adr: FW.adr || '', el: FW.el || '', lat: FW.lat ?? null, lng: FW.lng ?? null, t: FW.t, fw: 'fw-' + FW.t, stufe: '', closed: false, ticks: {}, extra: [], hidden: [], rh: { int: rhDef(), last: Date.now() }, created: Date.now(), by: S.user.email }, { merge: true }).catch(fail);
}
function openKey(key) {
  S.key = key; LP.set('cur', key); jMetaOk = false;
  ['E', 'jl', 'jm', 'asue', 'teams', 'mf', 'mfRes', 'lk', 'bi', 'biF', 'ap'].forEach(k => unsub(k));
  S.lk = null; S.ap = null; lkFit = true;
  // Absprachepunkte, die im Einsatzleiter gesetzt wurden (bis die Lagekarte sie übernommen hat)
  subs.ap = F.onSnapshot(F.doc(fs, 'journale', key, 'lage', 'ap'), d => { S.ap = d.exists() ? (d.data().p || null) : null; drawMap(); renderAp(); }, soft);
  /* Lageskizze aus der Lagekarte (kommt dort 3 Sek. nach jeder Änderung und beim Verlassen) */
  /* «Live» mit grünem Punkt nur, solange dieses Gerät wirklich mit dem Server verbunden ist (nicht nur Zwischenspeicher) */
  S.lkLive = false;
  subs.lk = F.onSnapshot(F.doc(fs, 'lk_skizzen', key), { includeMetadataChanges: true }, d => {
    let dr = null; try { dr = d.exists() ? JSON.parse(d.data().d) : null; } catch (e) {}
    S.lkLive = !d.metadata.fromCache && navigator.onLine;
    const neu = dr ? { ...d.data(), dr } : null;
    if (d.metadata.hasPendingWrites === false && S.lk && neu && S.lk.t === neu.t) { lkInfoRender(); return; } // nur Verbindung geändert
    S.lk = neu; drawMap(); renderAp();
  }, e => { S.lkLive = false; lkInfoRender(); soft(e); });
  subs.E = F.onSnapshot(F.doc(fs, 'el_einsaetze', key), { includeMetadataChanges: true }, d => {
    if (!d.exists()) { if (!d.metadata.fromCache) { S.E = null; renderNone(); } return; }
    const first = !S.E || S.E._key !== key; S.E = { ...d.data(), _key: key }; S.err = ''; sync();
    elOrt();
    if (!d.metadata.fromCache && beendetWeg()) return;
    if (!d.metadata.fromCache && S.auto && !frisch(S.E) && !istFw(key)) { zu(); msg('Älterer Einsatz noch offen – bitte wählen'); renderNone(); return; }
    if (!d.metadata.fromCache) S.auto = false;
    if (first) { watchOthers(); mapReset = true; fwSetzen(); ntOpen(key); }
    $('#ntTxt').readOnly = !!S.E.closed;
    fkSet(key); if (first) setTimeout(elAusKonto, 1500);
    render(); drawMap(); if (first) wetter();
    { const fj = JSON.stringify(S.E.fav || {}); if (fj !== S.favJ) { S.favJ = fj; if (V.o) { delete $('#pvR').dataset.o; pvStrip(V.o); pvFavBtn(); } } }
    // Offlinemodus: Karte und Pläne rund um den Einsatzort auf dieses Gerät (nur einmal pro Einsatz)
    if (first && window.FWOffline && S.E.lat != null && !(window.FWDemo && FWDemo.on)) FWOffline.einsatz({ t: S.E.t, lat: S.E.lat, lng: S.E.lng, adr: S.E.adr, bez: S.E.bez });
  }, fail);
  // Mittelübersicht steht im Journal-Dokument (gleich wie Einsatzjournal)
  S.jm = null; S.jn = null;
  subs.jm = F.onSnapshot(F.doc(fs, 'journale', key), d => { S.jm = d.exists() ? (d.data().mittel || {}) : {}; S.jn = d.exists() ? (d.data().nach || {}) : {}; renderMittel(); renderNach(); rueckStart(); }, soft);
  S.jl = []; S.lade.add('jl');
  subs.jl = F.onSnapshot(F.query(F.collection(fs, 'journale', key, 'eintraege'), F.orderBy('t', 'desc'), F.limit(10)), { includeMetadataChanges: true }, q => { leer('jl', q); S.jl = q.docs.map(d => d.data()); renderJ(); }, () => { S.lade.delete('jl'); renderJ(); });
}
/* Der im Einsatzleiter geöffnete Einsatz wird auf diesem Gerät der aktive Einsatz – so öffnen Lagekarte, Journal,
   Atemschutz und Bilder aus der Schnellwahl direkt diesen Einsatz */
function fwSetzen() {
  const E = S.E; if (!E || E.closed || !E.t || !E.bez || (E.fw && E.fw !== 'fw-' + E.t)) return;
  const FW = fwRead(); if (FW && FW.t === E.t && FW.el_id === S.key) return;
  try { localStorage.setItem('fw-einsatz', JSON.stringify({ bez: E.bez, adr: E.adr || '', el: E.el || '', lat: E.lat ?? null, lng: E.lng ?? null, t: E.t, quelle: 'Einsatzleiter', el_id: S.key })); } catch (e) {}
  try { window.dispatchEvent(new Event('fw-einsatz')); } catch (e) {}
}
/* Feld «Brandwache»: Schichtplan zu diesem Einsatz (shared/fwwache.js) */
let BW = null;
function bwOpen() { if (!BW && window.FWWache && window.SP && $('#wache')) BW = FWWache.mount($('#wache'), { F, fs, countEl: $('#waN'), soft }); if (BW) BW.open(S.key); }
/* ASÜ-Einsatz und Mehrfachereignis zum gleichen Einsatz */
function watchOthers() {
  bwOpen();
  const fwk = S.E.fw || 'fw-' + S.E.t;
  S.lade.add('asue'); S.lade.add('bi');
  subs.asue = F.onSnapshot(F.query(F.collection(fs, 'einsaetze'), F.where('fw', '==', fwk), F.limit(1)), { includeMetadataChanges: true }, q => {
    leer('asue', q); const d = q.docs[0]; if (d && S.asue && S.asue.id === d.id) { S.asue = { id: d.id, ...d.data() }; renderBau(); if (FK) FK.setAtem(S.asue); return; } unsub('teams'); S.asue = d ? { id: d.id, ...d.data() } : null; S.teams = [];
    if (d) subs.teams = F.onSnapshot(F.collection(fs, 'einsaetze', d.id, 'teams'), qq => { S.teams = qq.docs.map(x => x.data()); renderBau(); }, soft);
    renderBau(); if (FK) FK.setAtem(S.asue);
  }, () => { S.lade.delete('asue'); renderBau(); });
  subs.mf = F.onSnapshot(F.query(F.collection(fs, 'mf_ereignisse'), F.orderBy('created', 'desc'), F.limit(5)), q => {
    const d = q.docs.find(x => !x.data().closed && (x.data().created || 0) > (S.E.t || 0) - 12 * 3600e3); unsub('mfRes');   // gleiche Regel wie FWMittel.mfPick (Einsatzjournal)
    S.mf = d ? { id: d.id, ...d.data() } : null; S.mfRes = [];
    if (d) subs.mfRes = F.onSnapshot(F.collection(fs, 'mf_ereignisse', d.id, 'res'), qq => { S.mfRes = qq.docs.map(x => ({ id: x.id, ...x.data() })); renderMittel(); }, soft);
    renderMittel();
  }, soft);
  // Einsatzbilder zum gleichen Einsatz (App «Einsatzbilder»: bi_einsaetze mit fw = Einsatz der Startseite)
  BIL.eid = null; BIL.pend = null; BIL.fotos = []; BIL.i = -1;
  // Bilder sofort holen: die Nummer des Bilder-Einsatzes ist auf dem Gerät gemerkt (sonst zwei Abfragen nacheinander)
  const fotos = id => { unsub('biF'); BIL.eid = id; BIL.fotos = []; BIL.i = -1; renderBilder(); if (!id) return;
    subs.biF = F.onSnapshot(F.query(F.collection(fs, 'bi_einsaetze', id, 'fotos'), F.orderBy('t', 'asc')), { includeMetadataChanges: true }, qq => {
      leer('bi', qq); const l = qq.docs.map(x => ({ id: x.id, ...x.data() }));
      if (BIL.fotos.length === l.length && BIL.fotos.every((x, i) => x.id === l[i].id && x.thumb === l[i].thumb)) { if (!S.lade.has('bi')) renderBilder(); return; }
      biSet(l); }, () => { S.lade.delete('bi'); renderBilder(); }); };
  const biMerk = LP.get('bi-' + fwk); if (biMerk) fotos(biMerk); else renderBilder();
  subs.bi = F.onSnapshot(F.query(F.collection(fs, 'bi_einsaetze'), F.where('fw', '==', fwk), F.limit(1)), { includeMetadataChanges: true }, q => {
    const d = q.docs[0]; if (!d) { leer('bi', q); if (!S.lade.has('bi')) { LP.set('bi-' + fwk, null); if (BIL.eid) fotos(null); else renderBilder(); } return; }
    if (d.id === BIL.eid) return; LP.set('bi-' + fwk, d.id); fotos(d.id);
  }, () => { S.lade.delete('bi'); renderBilder(); });
 subs.mfSet = F.onSnapshot(F.doc(fs, 'config', 'mf_settings'), d => { S.mfSet = d.exists() ? d.data() : {}; renderMittel(); }, soft);
}

/* ---------- Beendete Einsätze nicht mehr zeigen (Bastian 2026-12-26: «warum kommen beendete Einsätze noch? sollte doch der neuste aufleuchten») ----------
   Beim Öffnen und sobald der geöffnete Einsatz beendet wird: der neuste laufende Einsatz (letzte 3 Tage) erscheint von selbst,
   sonst «Kein laufender Einsatz». Läuft der geöffnete Einsatz noch und kommt ein neuer dazu, springt nichts um: oben erscheint «Neuer Einsatz … Öffnen».
   Beendete bleiben im Einsatzarchiv (nichts wird gelöscht). «Einsatz wechseln» zeigt weiter die Liste (dort kein Umspringen). */
const NEU_MAX = 3 * 86400000;
/* Bastian 2026-12-26 nach dem Standardlogin: «bin in einem alten Einsatz vom 25.12 gelandet» – darum öffnet sich ein offener Einsatz nur von selbst,
   wenn er frisch ist: eröffnet vor höchstens 12 Std. oder in den letzten 3 Std. noch bearbeitet (Feld upd). Ältere offene Einsätze
   (z. B. nie beendet) stehen nur in der Liste «Noch offen seit …» zum Öffnen – eine lange Lage über Mitternacht verschwindet so nicht. */
const FRISCH_T = 12 * 3600e3, FRISCH_UPD = 3 * 3600e3;
const frisch = e => !!e && !e.closed && ((e.t && Date.now() - e.t < FRISCH_T) || (e.upd && Date.now() - e.upd < FRISCH_UPD));
/* Offene Einsätze – gleiche Regel wie Startseite: nicht geschlossen, nicht über das Archiv geschlossen, Aktivität in den letzten 3 Tagen */
// Übung «Nur dieses Gerät» (Startseite): nur auf dem Gerät, das sie ausgelöst hat
const offenL = () => S.list.filter(e => !e.closed && e.t && !(S.absch || {})['k' + e.t] && Date.now() - Math.max(e.t, e.upd || 0) < 72 * 3600e3 && !(e.nurHier && !istFw(e.id)));
/* Gerät ohne aktiven Einsatz und genau EIN Einsatz offen → direkt öffnen (wird damit hier aktiv). Mehrere → Liste, Antippen öffnet.
   (Bastian 2026-12-27: «Den Einsatz sollte es direkt öffnen»). Nicht nach «Einsatz wechseln» und nicht, solange die Daten nur aus dem Gerätespeicher kommen. */
function einzigAuf() {
  if (S.E || S.key || S.wahl || !S.listOk || !S.abschOk || fwRead()) return false;
  const L = offenL(); if (L.length !== 1) return false;
  S.auto = false; openKey(L[0].id); return true;
}
const istFw = k => { const FW = fwRead(); return !!FW && (FW.el_id === k || 'fw' + FW.t === k); };
const neuster = () => S.list.find(e => e.id !== S.key && frisch(e)) || null;
function zu() { ntOpen(null); if (BW) BW.close(); ['E', 'jl', 'jm', 'asue', 'teams', 'mf', 'mfRes', 'lk', 'bi', 'biF', 'ap'].forEach(k => unsub(k)); S.E = null; S.lk = null; S.ap = null; S.key = null; LP.set('cur', null); $('#elNeu').hidden = true; }
function beendetWeg() {
  if (!S.E || !S.E.closed || S.E._key !== S.key) return false;
  // Der beendete Einsatz ist auf diesem Gerät nicht mehr der aktive Einsatz (Lagekarte, Journal, Atemschutz … folgen ihm nicht mehr)
  const FW = fwRead(), k = S.key;
  if (FW && (FW.el_id === k || 'fw' + FW.t === k)) { try { localStorage.removeItem('fw-einsatz'); window.dispatchEvent(new Event('fw-einsatz')); } catch (e) {} }
  zu(); const n = neuster();
  if (n) { msg('Einsatz beendet – neuster laufender Einsatz geöffnet'); openKey(n.id); } else renderNone();
  return true;
}
/* Neuer Einsatz, während hier ein laufender offen ist: Hinweis statt Umspringen */
function renderNeu() {
  const b = $('#elNeu'); if (!b) return; const n = S.E && !S.E.closed ? S.list.find(e => !e.closed && e.t > (S.E.t || 0) && e.id !== S.key && Date.now() - e.t < NEU_MAX) : null;
  if (!n) { b.hidden = true; b.innerHTML = ''; return; }
  if (b.dataset.k === n.id && !b.hidden) return; b.dataset.k = n.id;
  b.innerHTML = `<span class="tx"><b>Neuer Einsatz:</b> ${esc(n.bez)}${n.adr ? ' · ' + esc(n.adr) : ''} · eröffnet ${dt(n.t)}</span><button type="button" class="pri" data-k="${esc(n.id)}">Öffnen</button>`;
  b.hidden = false;
}
$('#elNeu').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { zu(); S.auto = false; openKey(b.dataset.k); } });

/* ---------- Kein Einsatz ---------- */
function renderNone() {
  if (S.E) return; $('#elNeu').hidden = true; $('#vNone').hidden = false; $('#vMain').hidden = true; $('#bRh').hidden = true; $('#bRp').hidden = true; $('#hT').textContent = NAME; $('#sub').textContent = SUB; ['#bEin', '#wx'].forEach(x => $(x).hidden = true);
  /* Gleiche Liste wie auf der Startseite (Bastian 2026-12-27: «verwirrend»): nur «Offene Einsätze», neuester zuoberst, antippen = öffnen */
  const FW = fwRead(), p2 = n => String(n).padStart(2, '0'), hm = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }, dm = t => { const d = new Date(t); return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.'; };
  const UEB = /^ÜBUNG\s*[–-]?\s*/i, open = offenL().map(e => ({ ...e, hier: istFw(e.id) }));
  if (FW && FW.t && !open.some(e => e.hier) && !S.list.some(e => e.closed && istFw(e.id))) open.push({ id: '', bez: FW.bez, adr: FW.adr, t: FW.t, uebung: FW.uebung, hier: true });
  open.sort((a, b) => b.t - a.t);
  $('#vNone h2').textContent = 'Offene Einsätze';
  $('#noneFw').innerHTML = open.length ? '' : '<p class="mute" style="margin:6px 0 0">Zurzeit keine offenen Einsätze.</p>';
  $('#noneList').innerHTML = open.map(e => { const ueb = e.uebung || UEB.test(e.bez || '');
    return `<li><button type="button" ${e.hier ? 'data-fw="1"' : `data-k="${esc(e.id)}"`}><span class="nlzt"><b>${hm(e.t)}</b><small>${dm(e.t)}</small></span><span class="nltx"><b>${ueb ? '<i class="nueb">ÜBUNG</i> ' : '<i class="nein">EINSATZ</i> '}${esc(ueb ? String(e.bez || '').replace(UEB, '') : e.bez)}</b><small>${esc(e.adr || 'ohne Adresse')}</small></span>${e.hier ? '<i class="nhier" title="Dieser Einsatz ist auf diesem Gerät gewählt">Hier aktiv</i>' : ''}</button></li>`; }).join('');
}
$('#vNone').addEventListener('click', e => { S.auto = false; if (e.target.closest('[data-fw]') && fwRead()) return openFw(fwRead()); const b = e.target.closest('[data-k]'); if (b) openKey(b.dataset.k); });
$('#bSw').onclick = () => { S.wahl = true; zu(); renderNone(); };

/* ---------- Darstellung ---------- */
function render() {
  if (!S.E) return renderNone();
  const E = S.E;
  $('#vNone').hidden = true; $('#vMain').hidden = false; $('#bRh').hidden = !!E.closed; renderNeu();
  // Einsatzangaben im roten Kopf: Name gross, darunter Adresse · Einsatzleiter · eröffnet
  $('#hT').textContent = E.bez + (E.closed ? ' · beendet' : ''); $('#hT').title = E.bez;
  $('#sub').textContent = [E.adr || 'ohne Adresse', E.el ? 'EL ' + E.el : '', 'eröffnet ' + dt(E.t)].filter(Boolean).join(' · ');
  $('#bEin').hidden = false;
  $('#dEinT').textContent = E.bez; $('#dEinS').textContent = $('#sub').textContent;
  renderCl(); renderBau(); renderDocs(); renderMittel(); renderNach(); renderAp(); renderJ(); rhTick(); renderRap(); renderElwz();
  if (PZ) PZ.open(S.key, { closed: !!E.closed });
  if (VM) VM.open(S.key, { closed: !!E.closed });
}
const eText = () => S.E ? { bez: S.E.bez, stufe: S.E.stufe, lat: S.E.lat, lng: S.E.lng } : null;

/* ---------- Checklisten ---------- */
const tkey = (c, i) => c + '~' + i;
function shownCl() {
  const E = S.E, hid = new Set(E.hidden || []);
  // Nur Listen mit «direkt öffnen»; «nur in der Auswahl» erscheinen erst, wenn man sie im Auswahlfeld wählt (dann in E.extra)
  const auto = FWCL.match(S.cl, eText()).filter(x => !hid.has(x.c.id) && (!FWCL.auf || FWCL.auf(x.c))).map(x => ({ c: x.c, why: x.kw.join(', ') }));
  const man = (E.extra || []).filter(id => !auto.some(a => a.c.id === id)).map(id => S.cl.find(c => c.id === id)).filter(Boolean).map(c => ({ c, why: '' }));
  return [...auto, ...man];
}
const open = new Set();
// Immer nur EINE Checkliste sichtbar (Bastian 2026-12-26: «sehr unübersichtlich»). Das Auswahlfeld zeigt oben die Checklisten dieses
// Einsatzes mit Stand (2/10) – Tipp = diese anzeigen und hingleiten –, darunter die übrigen zum Hinzufügen. Wahl pro Gerät und Einsatz.
// Neu dazugekommene (z. B. Stichwort passt) bekommen «● neu», bis man sie einmal angesehen hat. Die anderen bleiben im DOM (hidden) für die Kurzansicht.
const clSel = () => LP.get('clsel-' + S.key), clSeen = () => { try { return new Set(JSON.parse(LP.get('clseen-' + S.key) || '[]')); } catch (e) { return new Set(); } };
const clSetSeen = set => LP.set('clseen-' + S.key, JSON.stringify([...set]));
function renderCl() {
  const E = S.E, ticks = E.ticks || {}, list = shownCl();
  const st = list.map(({ c }) => { const all = FWCL.items(c.text); return { id: c.id, done: all.filter(i => ticks[tkey(c.id, i.id)]).length, n: all.length }; });
  let cur = clSel(); if (!list.some(x => x.c.id === cur)) { const f = st.find(x => x.done < x.n) || st[0]; cur = f ? f.id : ''; }
  const seen = clSeen(); if (!LP.get('clseen-' + S.key)) { list.forEach(x => seen.add(x.c.id)); clSetSeen(seen); } // erster Blick: alles bekannt
  if (cur && !seen.has(cur)) { seen.add(cur); clSetSeen(seen); }
  $('#cls').innerHTML = list.map(({ c, why }) => {
    const secs = FWCL.parse(c.text), all = secs.flatMap(s => s.items), done = all.filter(i => ticks[tkey(c.id, i.id)]).length, pfo = all.some(i => i.pflicht && !ticks[tkey(c.id, i.id)]);
    const isOpen = open.has(c.id) || (!open.has('x' + c.id) && done < all.length);
    return `<details class="ck${pfo ? ' pfo' : ''}" data-c="${c.id}"${isOpen ? ' open' : ''}${c.id === cur ? '' : ' hidden'}><summary><b>${esc(c.name)}</b><span class="why${why ? '' : ' man'}" title="${why ? 'Treffer: ' + esc(why) : 'von Hand hinzugefügt'}">${why ? esc(why) : 'manuell'}</span><small>${done}/${all.length}</small></summary>
      <div class="pbar"><i style="width:${all.length ? Math.round(done / all.length * 100) : 0}%"></i></div>
      ${secs.map(s => `${s.title ? `<h4>${esc(s.title)}</h4>` : ''}${FWCL.note ? FWCL.note(s, esc, 'cl-nt sn') : ''}${s.items.map(i => { const t = ticks[tkey(c.id, i.id)];
        return `<button type="button" class="it${i.pflicht ? ' pf' : ''}${t ? ' on' : ''}" data-i="${i.id}"><span class="bx">${t ? '✓' : ''}</span><span class="tx">${esc(i.text)}${FWCL.note ? FWCL.note(i, esc) : ''}</span>${t ? `<span class="tm">${hm(t.t)} ${esc(t.by || '')}</span>` : ''}</button>`; }).join('')}`).join('')}
      <div class="ft"><button type="button" data-hide="${c.id}" class="ghost">Ausblenden</button></div></details>`;
  }).join('') || (!S.cl.length ? `<p class="empty">Noch keine Checklisten angelegt. Eigene in der App <a href="../checkliste/">Checklisten</a> erstellen oder Muster einfügen unter <a href="../einstellungen/">Einstellungen › Muster / Demo</a>.</p>` : '') || `<p class="empty">Keine Checkliste passt zum Stichwort «${esc(FWMatch.einsatzText(eText()))}». Oben rechts eine Checkliste wählen oder die Alarmstufe ergänzen.</p>`;
  const shown = new Set(list.map(x => x.c.id)), passt = FWCL.match(S.cl, eText()).map(x => x.c).filter(c => !shown.has(c.id)),
    rest = S.cl.filter(c => !shown.has(c.id) && !passt.includes(c)), neu = list.filter(x => !seen.has(x.c.id)).length;
  const opt = ({ c }, i) => { const x = st[i]; return `<option value="${c.id}"${c.id === cur ? ' selected' : ''}>${seen.has(c.id) ? '' : '● neu · '}${esc(c.name)} ${x.done}/${x.n}${x.n && x.done >= x.n ? ' ✓' : ''}</option>`; };
  $('#selCl').innerHTML = (list.length ? `<optgroup label="Checklisten im Einsatz${neu ? ` (${neu} neu)` : ''}">${list.map(opt).join('')}</optgroup>` : '<option value="" selected>+ Checkliste</option>')
    + (passt.length ? `<optgroup label="Passt zum Stichwort">${passt.map(c => `<option value="add:${c.id}">+ ${esc(c.name)}</option>`).join('')}</optgroup>` : '')
    + (rest.length ? `<optgroup label="+ Checkliste hinzufügen">${rest.map(c => `<option value="add:${c.id}">+ ${esc(c.name)}</option>`).join('')}</optgroup>` : '');
  $('#selCl').classList.toggle('neu', !!neu);
  $('#clN').textContent = list.length > 1 ? `(${list.length})` : '';
  $('#selCl').setAttribute('aria-label', 'Checkliste wählen oder hinzufügen');
}
function clZeige(id) {
  LP.set('clsel-' + S.key, id); open.add(id); open.delete('x' + id); renderCl();
  const d = $(`#cls details[data-c="${id}"]`), box = $('#cls'); if (!d) return;
  box.scrollTo ? box.scrollTo({ top: 0, behavior: 'smooth' }) : (box.scrollTop = 0); // Feld mit eigener Scrollfläche: an den Anfang der Liste
  const card = d.closest('.card'); if (card) { const r = card.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight - 120) card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
$('#cls').addEventListener('toggle', e => { const d = e.target.closest('details[data-c]'); if (!d) return; const id = d.dataset.c; if (d.open) { open.add(id); open.delete('x' + id); } else { open.delete(id); open.add('x' + id); } }, true);
$('#cls').addEventListener('click', e => {
  const h = e.target.closest('[data-hide]');
  if (h) { const id = h.dataset.hide; if (clSel() === id) LP.set('clsel-' + S.key, null); upd({ hidden: F.arrayUnion(id), extra: F.arrayRemove(id) }); return; }
  const b = e.target.closest('[data-i]'); if (!b || !S.E || S.E.closed) return;
  const cid = b.closest('[data-c]').dataset.c, c = S.cl.find(x => x.id === cid); if (!c) return;
  const it = FWCL.items(c.text).find(i => i.id === b.dataset.i); if (!it) return;
  const k = tkey(cid, it.id), was = (S.E.ticks || {})[k];
  if (was) {
    if (!confirm(`Haken bei «${it.text}» zurücknehmen?`)) return;
    F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), new F.FieldPath('ticks', k), F.deleteField(), 'upd', Date.now()).catch(fail);
    jEntry(`☐ Checkliste ${c.name}: «${it.text}» zurückgenommen`, 'checkliste');
  } else {
    const v = { t: Date.now(), by: who(), cl: c.name, txt: it.text, pf: !!it.pflicht, sec: it.sec || '' };
    F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), new F.FieldPath('ticks', k), v, 'upd', Date.now()).catch(fail);
    jEntry(`☑ Checkliste ${c.name}: ${it.text}`, 'checkliste');
  }
});
$('#selCl').addEventListener('change', e => { const v = e.target.value; if (!v) return;
  if (v.startsWith('add:')) { const id = v.slice(4); const seen = clSeen(); seen.add(id); clSetSeen(seen); upd({ extra: F.arrayUnion(id), hidden: F.arrayRemove(id) }); clZeige(id); return; }
  clZeige(v);
});
const upd = patch => S.key && F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), { ...patch, upd: Date.now() }).catch(fail);
// Feld «Stichwort» im Kopf entfernt (Bastian 2026-12-23: «raus nehmen»). Ein schon gespeicherter Wert (el_einsaetze.stufe) bleibt und wirkt weiter (Checklisten, Pläne).

/* ---------- Einsatzjournal (Gesamtjournal) ---------- */
let jMetaOk = false;
/* Namen zu den Funktionen (Standardlogin, shared/fwfkt.js): eine Frage nach der anderen, Zuordnung im Journal-Kopf */
let FK = null, fkInfo = { offen: 0, alle: 0, text: '' };
// Einsatzleiter des Einsatzes setzen (aus «Namen zu Funktionen» oder dem persönlichen Konto); ein Wechsel kommt ins Journal
function elSetzen(n, vorher) {
  if (!S.E || !n || n === S.E.el) return;
  const alt = vorher || S.E.el || '';
  upd({ el: n }); S.E.el = n; render();
  F.setDoc(F.doc(fs, 'journale', S.key), { el: n }, { merge: true }).catch(soft);
  if (alt && alt !== n) jEntry(`Einsatzleitung: ${n} übernimmt von ${alt}`);
}
// Persönliches Login (nicht Standardlogin): Wer den Einsatz im Einsatzleiter öffnet und noch kein EL eingetragen ist, wird Einsatzleiter
function elAusKonto() {
  if (NEBEN || !S.E || S.E.closed || S.E.el || (window.FWDemo && FWDemo.on)) return;
  let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (z && !z.fktLogin && !z.test && z.name && z.name !== 'Administrator') elSetzen(String(z.name).slice(0, 60), '');
}
function fkSet(key) {
  if (!window.FWFkt || !$('#fkt')) return;
  if (!FK) FK = FWFkt.mount($('#fkt'), { F, fs, ensure: () => jEnsure(), onEl: elSetzen, onAtem: atemSetzen, onChange: v => {
    fkInfo = v; const sec = document.querySelector('[data-feld="fkt"]'); if (sec) sec.classList.toggle('fktOffen', v.offen > 0);
    const n = $('#fkN'); if (n) { n.hidden = !v.offen; n.textContent = v.offen ? v.offen + ' offen' : ''; }
    if (window.FWFelder) FWFelder.mark('fkt', v.text); } });
  FK.setKey(key, S.E && S.E.t, S.E && S.E.closed); FK.setAtem(S.asue && S.E && S.asue.fw === (S.E.fw || 'fw-' + S.E.t) ? S.asue : null);
}
// Name aus «Namen zu Funktionen» auch in der Atemschutz-App (Kopf «Atemschutzüberwacher» / «Atemschutzoffizier»); ohne Recht dort bleibt er im Journal
function atemSetzen(feld, n) {
  if (!S.asue || !S.asue.id || (window.FWDemo && FWDemo.on) || S.asue[feld] === n) return;
  F.setDoc(F.doc(fs, 'einsaetze', S.asue.id), { [feld]: n }, { merge: true }).catch(e => console.warn('Atemschutz-Name', e && e.code));
}
async function jEnsure() {
  if (jMetaOk || !S.E) return; jMetaOk = true;
  const ref = F.doc(fs, 'journale', S.key);
  try { if ((await F.getDoc(ref)).exists()) return; } catch (e) {}
  F.setDoc(ref, { title: S.E.bez, ort: S.E.adr || '', el: S.E.el || '', fu: who(), start: S.E.t, end: null, closed: false, createdBy: who(), fw: S.E.fw || 'fw-' + S.E.t }, { merge: true }).catch(soft);
}
/* Einsatzleiter vor Ort (Bastian 2026-12-28: «Wenn der Einsatzleiter vor Ort ist, Radius definiert, gibt es einen automatischen
   Journaleintrag. Nur beim Einsatzleiter!» + «Einsatzleiter gehört auf die Karte im Depot»). Nur App Einsatzleiter (nicht FU), nur Funktion
   «EL» (nicht Stv.) bzw. persönliches Konto mit Rolle Einsatzleiter oder Administrator.
   - Ankunft: einmal pro Einsatz el_einsaetze/{id}.elVorOrt { t, by } + Journal «Einsatzleiter vor Ort», wenn näher als der Umkreis.
   - Standort (wann: Einstellungen › Apps › Maschinist › Ortung, Gerät «Einsatzleiter»): ad_state/ma-pos.el + Verlauf journale/{id}/ma_spur/el (shared/fwmaort.js) für die
     Karte (Lagekarte, Depot, ELW: shared/fwortkarte.js). Nur solange diese Seite offen ist.
   Einstellungen › Apps › Einsatzleiter: config/einsatzleiter.vorOrt { an (Standard ja), radius (Standard 100 m) }. */
const EL_ORT = { watch: null, key: null, busy: false };
function istEl() {
  let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (!z) return false;
  const stv = t => /stv|stellv/i.test(t || ''), el = t => /^el$|einsatzleit/i.test(String(t || '').trim());
  if (z.funktion) return !stv(z.funktion.kurz + ' ' + z.funktion.name) && (el(z.funktion.kurz) || el(z.funktion.name));
  return !!z.admin || (el(z.rolle) && !stv(z.rolle));
}
function elOrtStop() { if (EL_ORT.watch != null) navigator.geolocation.clearWatch(EL_ORT.watch); EL_ORT.watch = null; EL_ORT.key = null; }
// Wann der Standort des Einsatzleiters gespeichert wird: Einstellungen › Apps › Maschinist › Ortung (Gerät «Einsatzleiter», Start: Einsatz + Übung)
const elOffen = () => S.E && S.key && !S.E.closed ? S.E : null;
const elPosOk = () => !!(window.FWMaOrt && FWMaOrt.erlaubt('el', FWMaOrt.modus(elOffen())));
function elOrt() {
  if (window.FWMaOrt && !EL_ORT.cfgW && F && fs) EL_ORT.cfgW = FWMaOrt.watchCfg(F, fs, () => elOrt());
  const E = elOffen(), cfg = S.vorOrt || {};
  const ank = !!(E && cfg.an !== false && !E.elVorOrt && typeof E.lat === 'number' && typeof E.lng === 'number');
  const ok = !NEBEN && 'geolocation' in navigator && istEl() && (ank || elPosOk());
  if (!ok) { if (EL_ORT.sent && window.FWMaOrt && F && fs) { EL_ORT.sent = false; FWMaOrt.aus(F, fs, 'el', who()); } return elOrtStop(); }
  const wk = S.key || '-';
  if (EL_ORT.watch != null && EL_ORT.key === wk) return;
  elOrtStop(); EL_ORT.key = wk;
  EL_ORT.watch = navigator.geolocation.watchPosition(async p => {
    if ((p.coords.accuracy || 0) > 150) return;
    const E2 = elOffen(), key = S.key, pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    if (elPosOk()) { EL_ORT.sent = true; FWMaOrt.sendeAls(F, fs, 'el', pos, { name: 'Einsatzleiter', by: who(), quelle: 'Einsatzleiter', modus: FWMaOrt.modus(E2) || 'immer', einsatz: E2 ? key : '' }).catch(() => {}); }
    else if (EL_ORT.sent) { EL_ORT.sent = false; FWMaOrt.aus(F, fs, 'el', who()); }
    if (!E2 || E2.elVorOrt || EL_ORT.busy || (S.vorOrt && S.vorOrt.an === false) || typeof E2.lat !== 'number' || typeof E2.lng !== 'number') return;
    const r = Math.max(20, Math.min(1000, +(S.vorOrt && S.vorOrt.radius) || 100));
    const R = 6371e3, k = Math.PI / 180, dx = (pos.lng - E2.lng) * k * Math.cos((pos.lat + E2.lat) / 2 * k), dy = (pos.lat - E2.lat) * k;
    if (Math.hypot(dx, dy) * R > r) return;
    EL_ORT.busy = true;
    try {
      const ref = F.doc(fs, 'el_einsaetze', key), now = Date.now();
      const neu = await F.runTransaction(fs, async tx => { const d = await tx.get(ref); if (!d.exists() || d.data().elVorOrt) return false; tx.update(ref, { elVorOrt: { t: now, by: who() } }); return true; });
      if (neu && S.key === key) { jEntry('Einsatzleiter vor Ort', null, false, 'System'); /* automatisch → Autor «System» (Bastian 2026-12-28) */ msg('Einsatzleiter vor Ort – im Journal eingetragen'); }
    } catch (e) {} finally { EL_ORT.busy = false; }
  }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
}
function jEntry(text, src, prio, wer, pa) {
  if (!S.key) return; jEnsure(); const now = Date.now(), id = uid();
  F.setDoc(F.doc(fs, 'journale', S.key, 'eintraege', id), { id, t: now, text, src: src || 'text', who: wer || who(), dev: NAME, created: now, ...(prio ? { prio: true } : {}), ...(prio && pa ? { pa } : {}) }).catch(fail);
}
function renderJ() {
  if (window.FWFelder) FWFelder.mark('journal', S.jl.length ? (S.jl[0].id || S.jl[0].t) : '');
  $('#jLog').innerHTML = S.jl.slice(0, 8).map(e => `<li class="${e.prio ? 'prio' + (window.FWPlattform ? FWPlattform.prioCls(e) : '') : ''}"><time>${hm(e.t)}${tagD(e.t) ? `<small class="d">${tagD(e.t)}</small>` : ''}</time><span>${esc(e.text)}${e.who ? `<small>${esc(e.who)}</small>` : ''}</span></li>`).join('') || `<li class="empty" style="display:block">${S.lade.has('jl') ? 'Journal wird geladen …' : 'Noch keine Einträge.'}</li>`;
}
let qPrio = false;
$('#qPrio').onclick = () => { qPrio = !qPrio; $('#qPrio').classList.toggle('on', qPrio); };
const qAdd = () => { const t = $('#qTxt').value.trim(); if (!t) return; jEntry(t, 'text', qPrio); $('#qTxt').value = ''; qPrio = false; $('#qPrio').classList.remove('on'); msg('Eingetragen ✓'); };
// Mikrofon (Diktat) vor «!» – wie in allen Journal-Feldern
if (window.FWDiktat) FWDiktat.attach($('#qTxt'), { before: $('#qPrio'), submit: $('#qAdd') });
$('#qAdd').onclick = qAdd; $('#qTxt').addEventListener('keydown', e => { if (e.key === 'Enter') qAdd(); });

/* ---------- Pendenzen (shared/fwpend.js, gleiche Liste wie im Einsatzjournal) ---------- */
let PZ = null;
function pzStart() {
  if (PZ || !window.FWPend) return;
  PZ = FWPend.mount($('#pz'), { F, fs, who, log: t => jEntry(t, 'pendenz'), msg, fail, countEl: $('#pzN'), scrollCls: 'wgb', onChange: () => { if (window.FWFelder) FWFelder.mark('pendenzen', $('#pzN').hidden || $('#pzN').textContent === '0 offen' ? '' : $('#pzN').textContent); } });
  if (S.E) PZ.open(S.key, { closed: !!S.E.closed });
}
const pzText = () => PZ ? PZ.text() : [];

/* ---------- Vermisste Personen (shared/fwverm.js, Bastian 2026-12-23): Anzahl + vermuteter Ort, jede Änderung ins Journal ---------- */
let VM = null;
function vmStart() {
  if (VM || !window.FWVerm) return;
  VM = FWVerm.mount($('#vm'), { F, fs, who, log: (t, prio, pa) => jEntry(t, 'vermisst', prio, null, pa), msg, fail, countEl: $('#vmN'), scrollCls: 'wgb',
    onChange: v => { if (window.FWFelder) FWFelder.mark('vermisst', v.erfasst() ? v.offen() + '|' + v.gefunden() : ''); } });
  if (S.E) VM.open(S.key, { closed: !!S.E.closed });
}

/* ---------- Notizen (nur für den Einsatzleiter, NICHT im Journal, nicht im Archiv-PDF) ----------
   journale/{id}/notizen/el { txt, t, by } – gehört zum Einsatz, geht also bei «Übergabe EL» mit */
const NT = { key: null, ref: null, sav: '', tm: null, sub: null };
function ntStatus(d) {
  const el = $('#ntS'); if (!el) return;
  el.textContent = d && d.t ? `gespeichert ${hm(d.t)}${tagD(d.t) ? ' ' + tagD(d.t) : ''}${d.by ? ' · ' + d.by : ''}` : '';
}
// Neben dem Titel, wenn das Feld zugeklappt ist (Bastian 2026-12-29)
function ntKurz() { const n = $('#ntK'); if (!n) return; const t = $('#ntTxt').value.split('\n').map(x => x.trim()).filter(Boolean).join(' · '); n.hidden = !NT.da; n.textContent = t || 'Keine Notizen'; }
function ntSave() {
  clearTimeout(NT.tm); NT.tm = null; if (!NT.ref) return;
  const txt = $('#ntTxt').value; if (txt === NT.sav) return;
  NT.sav = txt; const d = { txt, t: Date.now(), by: who() };
  F.setDoc(NT.ref, d).then(() => ntStatus(d)).catch(fail);
}
function ntOpen(key) {
  if (!F || NT.key === key) return;
  if (NT.tm) ntSave(); if (NT.sub) { NT.sub(); NT.sub = null; }
  const ta = $('#ntTxt'); NT.key = key; NT.sav = ''; NT.da = false; ta.value = ''; ntStatus(null); ntKurz();
  if (!key) { NT.ref = null; return; }
  NT.ref = F.doc(fs, 'journale', key, 'notizen', FU ? 'fu' : ASO ? 'aso' : 'el');   // Führungsunterstützung: eigene Notizen
  NT.sub = F.onSnapshot(NT.ref, d => {
    const v = d.exists() ? d.data() : null, txt = v && typeof v.txt === 'string' ? v.txt : '';
    // Was gerade getippt (und noch nicht gespeichert) wird, nicht überschreiben
    if (!(document.activeElement === ta && ta.value !== NT.sav)) { ta.value = txt; NT.sav = txt; }
    NT.da = true; ntStatus(v); ntKurz();
    if (window.FWFelder) FWFelder.mark('notizen', v && v.txt ? v.t : '');
  }, soft);
}
$('#ntTxt').addEventListener('input', () => { ntKurz(); clearTimeout(NT.tm); NT.tm = setTimeout(ntSave, 1200); $('#ntS').textContent = 'wird gespeichert …'; });
$('#ntTxt').addEventListener('blur', () => { if (NT.tm) ntSave(); });
addEventListener('pagehide', () => { if (NT.tm) ntSave(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && NT.tm) ntSave(); });

/* ---------- Gebäude (ASÜ) ---------- */
const isEG = f => /^(eg|erdgeschoss|parterre)$/i.test(f.replace(/\s+/g, ''));
function tBadge(T) {
  const ps = (T.members || []).map(m => m.readings && m.readings.length ? m.readings[m.readings.length - 1].p : null).filter(p => p != null);
  const p = ps.length ? Math.min(...ps) : null, min = T.tIn ? Math.floor((Date.now() - T.tIn) / 60000) : null;
  const M = mayAkt(), drin = T.status === 'innen' || T.status === 'rueckzug', cls = `tb ${T.status}${T.vb ? ' vb' : ''}${T.rett ? ' rett' : ''}${p != null && p < 100 ? ' low' : ''}${drin && ((M && M.tid && M.tid === T.id) || T.inNot) ? ' may' : ''}`;
  if (NEBEN) return `<span class="${cls}"${T.vb ? ' title="VB-Atemschutz"' : ''}>${T.rett ? '🪓 ' : ''}${T.vb ? '<i class="vbi">VB</i>' : ''}${esc(T.nr)}${p != null ? ` <small>${p} bar</small>` : ''}${min != null && T.status !== 'bereit' ? ` <small>${min}'</small>` : ''}</span>`;
  // Einsatzleiter (Bastian 2026-12-25): statt Minuten seit Eingang den Funkkanal und, falls erfasst, den Auftrag
  const auf = [T.auftrag, T.zusatz].filter(Boolean).join(' – ');
  return `<span class="${cls}${auf ? ' mau' : ''}"${auf ? ` title="${esc(auf)}"` : ''}><span class="l1">${T.rett ? '🪓 ' : ''}${T.vb ? '<i class="vbi" title="VB-Atemschutz">VB</i>' : ''}${esc(T.nr)}${p != null ? ` <small>${p} bar</small>` : ''}${T.kanal ? ` <small class="k">${esc(T.kanal)}</small>` : ''}</span>${auf ? `<span class="au">${esc(auf)}</span>` : ''}</span>`;
}
/* Mayday aus der Atemschutzüberwachung (shared/fwmayday.js): Streifen oben, Feld gestreift, Trupp im Haus markiert */
const mayAkt = () => window.FWMayday && S.E && S.asue ? FWMayday.aktiv(S.asue) : null;
function mayInfo(M) {
  const T = M.tid ? S.teams.find(t => t.id === M.tid) : null, ps = T ? (T.members || []).map(m => m.readings && m.readings.length ? m.readings[m.readings.length - 1].p : null).filter(p => p != null) : [];
  const rt = S.teams.find(t => t.rett && t.fuer && String(t.fuer) === String(M.nr) && (t.status === 'innen' || t.status === 'rueckzug')), rb = S.teams.filter(t => t.rett && t.status === 'bereit' && !t.hidden);
  return [FWMayday.wer(T ? { nr: T.nr, stock: T.stock } : M), T && T.kanal ? 'Funk ' + T.kanal : '', ps.length ? 'tiefster Druck ' + Math.min(...ps) + ' bar' : '',
    rt ? 'Rettungstrupp ' + rt.nr + ' eingesetzt' : rb.length ? 'Rettungstrupp ' + rb.map(t => t.nr).join(', ') + ' bereit' : 'kein Rettungstrupp bereit'].filter(Boolean).join(' · ');
}
function renderMay() {
  const M = mayAkt(), b = $('#elMay'), card = document.querySelector('.wg>.card[data-feld=bau]'); if (!b) return;
  if (card) card.classList.toggle('may', !!M);
  if (!M) { if (!b.hidden) { b.hidden = true; b.innerHTML = ''; } return; }
  b.hidden = false;
  b.innerHTML = `<span class="t">⚠ MAYDAY</span><span class="tm" data-may="${+M.t}">${FWMayday.uhr(Date.now() - M.t)}</span><span class="tx">${esc(mayInfo(M))}</span><a href="../asue/">Atemschutz öffnen</a>`;
}
setInterval(() => { document.querySelectorAll('[data-may]').forEach(x => { x.textContent = FWMayday.uhr(Date.now() - +x.dataset.may); }); }, 1000);
function renderBau() {
  const el = $('#bau'); if (!S.E) return;
  renderMay(); renderTrupps(); renderFunk();
  // zugeklappt: neue Trupps / Wechsel blinken leicht; Rückzug oder Atemschutznotfall immer rot im Titel
  if (window.FWFelder) { const v = S.teams.filter(t => !t.hidden), al = v.filter(t => (t.status === 'rueckzug') || ((t.status === 'innen') && (t.inNot || t.fuer)));
    FWFelder.mark('bau', v.map(t => t.nr + ':' + t.status + ':' + (t.stock || '')).sort().join(',') + (mayAkt() ? ':may' : ''), mayAkt() ? 'MAYDAY · ' + FWMayday.wer(mayAkt()) : al.length ? (al.some(t => t.inNot || t.fuer) ? 'Atemschutznotfall' : 'Rückzug') + ' · Trupp ' + al.map(t => t.nr).join(', ') : ''); }
  if (!S.asue && S.lade.has('asue')) { el.innerHTML = '<p class="empty">Atemschutzüberwachung wird geladen …</p>'; return; }
  if (!S.asue) { el.innerHTML = '<p class="empty">Keine Atemschutzüberwachung zu diesem Einsatz. In der Atemschutzüberwachung den Einsatz von der Startseite öffnen.</p>'; return; }
  const fl = String(S.asue.floors || S.floorsDef || '').split(',').map(f => f.trim()).filter(Boolean);
  const vis = S.teams.filter(t => !t.hidden), inside = vis.filter(t => t.status === 'innen' || t.status === 'rueckzug'), nr = (a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true });
  const cnt = s => vis.filter(t => t.status === s).length, egI = fl.findIndex(isEG);
  const M = mayAkt();
  let h = (M ? `<div class="mline"><span>MAYDAY ${esc(FWMayday.wer(M))}</span><b data-may="${+M.t}">${FWMayday.uhr(Date.now() - M.t)}</b></div>` : '') + `<div class="sums"><div><span>im Einsatz</span><b>${inside.length}</b></div><div><span>bereit</span><b>${cnt('bereit')}</b></div><div><span>draussen</span><b>${cnt('draussen')}</b></div></div><div class="bau">`;
  // Haus wie in der Atemschutzüberwachung (Bastian 2026-12-23 «Dach als Dach»): oberstes Stockwerk «Dach» = Giebel mit den Trupps darin, sonst ein leeres Dach
  const hasDach = /^dach/i.test(fl[fl.length - 1] || '');
  if (!hasDach) h += '<div class="roof"></div>';
  for (let i = fl.length - 1; i >= 0; i--) {
    const ts = inside.filter(t => t.stock === fl[i]).sort(nr);
    if (i === fl.length - 1 && hasDach) { h += `<div class="dach${ts.length ? ' on' : ''}"><div class="fn">${esc(fl[i])}</div><div class="tm">${ts.map(tBadge).join('')}</div></div>`; continue; }
    h += `<div class="fl${egI >= 0 && i < egI ? ' ug' : ''}"><div class="fn">${esc(fl[i])}</div><div class="tm">${ts.map(tBadge).join('')}</div></div>`;
    if (i === egI) h += '<div class="ground"></div>';
  }
  h += '</div>';
  // Aussenbereich (Bastian 2026-12-30): eigene Zone zwischen Haus und «Bereit», sobald ein Trupp dort ist
  // Aussenbereich und anderer Ort in einer Zone (Bastian 2027-01-01)
  const aus = inside.filter(t => t.stock && !fl.includes(t.stock)).sort(nr), none = inside.filter(t => !t.stock).sort(nr), ready = vis.filter(t => t.status === 'bereit').sort(nr);
  if (aus.length) h += `<div class="zone aus">Aussenbereich / anderer Ort<div class="tm">${aus.map(tBadge).join('')}</div></div>`;
  if (none.length) h += `<div class="zone">Ohne Stockwerk<div class="tm">${none.map(tBadge).join('')}</div></div>`;
  if (ready.length) h += `<div class="zone">Bereit<div class="tm">${ready.map(tBadge).join('')}</div></div>`;
  el.innerHTML = h;
}
setInterval(() => { if (S.E && S.teams.length) renderBau(); }, 30000);

/* ---------- Feld «Atemschutztrupps» (Dashboard Atemschutzoffizier, Bastian 2026-12-30) ----------
   Alle Trupps klein in einer Zeile: Nummer (Farbe wie in der Atemschutzüberwachung), Ort, tiefster Druck, Rückzug in …, Auftrag, Funk.
   Rückzug / Notfall / Mayday stehen zuoberst. Antippen = Details (Leute, letzte Drücke) und «Neuen Auftrag geben».
   Gerechnet wie in der Atemschutzüberwachung (config/settings: Rückzugsdruck halber Anfangsdruck oder fest, Verbrauch geschätzt bis gemessen).
   Den Druck erfasst nur der Atemschutzüberwacher. Der neue Auftrag geht in den Trupp und ins Journal der Atemschutzüberwachung (wie dort). */
const AS_DEF = { interval: 10, rzMode: 'half', rzFixed: 150, pfeife: 55, defRate: 8, auftraege: 'Absuchen, Brandbekämpfung, Rettung' };
const asSet = () => ({ ...AS_DEF, ...(S.asSet || {}) });
const drin = T => T.status === 'innen' || T.status === 'rueckzug';
const lastP = m => m.readings && m.readings.length ? m.readings[m.readings.length - 1] : null;
function asCalc(T, now = Date.now()) {   // gleiche Rechnung wie asue/app.js mCalc/tCalc
  const st = asSet(), ms = (T.members || []).filter(m => m.readings && m.readings.length);
  if (!ms.length || !drin(T)) return null;
  let best = null;
  for (const m of ms) {
    const r = m.readings, a = r[0], b = r[r.length - 1]; let rate = +st.defRate || 8;
    if (r.length > 1) { const d = (b.t - a.t) / 60000; if (d >= 0.5 && a.p > b.p) rate = (a.p - b.p) / d; }
    const rz = Math.max(Math.round(st.rzMode === 'fixed' ? +st.rzFixed : (m.p0 || a.p) / 2), +st.pfeife || 55);
    const tRz = b.t + Math.max(0, b.p - rz) / rate * 60000;
    const est = Math.max(0, Math.round(b.p - rate * (now - b.t) / 60000));
    if (!best || tRz < best.tRz) best = { tRz }; best.min = Math.min(best.min ?? 1e9, est);
  }
  const lr = Math.max(...ms.map(m => lastP(m).t));
  return { ...best, check: lr + (+st.interval || 10) * 60000 };
}
const tNot = T => drin(T) && (T.inNot || (mayAkt() && mayAkt().tid === T.id));
const tName = T => (T.vb ? 'VB-Atemschutz ' : T.rett ? 'Rettungstrupp ' : 'Trupp ') + T.nr;
const aufTx = T => [T.auftrag, T.zusatz].filter(Boolean).join(' – ');
function tNr(T) { return `<span class="trn ${T.status}${T.vb ? ' vb' : ''}${T.rett ? ' rett' : ''}${tNot(T) ? ' may' : ''}">${T.rett ? '🪓' : ''}${T.vb ? '<i>VB</i>' : ''}${esc(T.nr)}</span>`; }
function renderTrupps() {
  const el = $('#trupps'); if (!el || !S.E) return;
  const n = $('#trN');
  if (!S.asue) { if (n) n.hidden = true; el.innerHTML = `<p class="empty">${S.lade.has('asue') ? 'Atemschutzüberwachung wird geladen …' : 'Noch keine Atemschutzüberwachung zu diesem Einsatz. Sie beginnt, sobald der Atemschutzüberwacher den Einsatz öffnet.'}</p>`; return; }
  const now = Date.now(), vis = S.teams.filter(t => !t.hidden), nr = (a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true });
  const rang = T => tNot(T) ? 0 : T.status === 'rueckzug' ? 1 : T.status === 'innen' ? 2 : 3;
  const ein = vis.filter(drin).sort((a, b) => rang(a) - rang(b) || nr(a, b)), ber = vis.filter(t => t.status === 'bereit').sort(nr), dr = vis.filter(t => t.status === 'draussen').sort(nr);
  if (n) { n.hidden = false; n.textContent = `${ein.length} im Einsatz · ${ber.length} bereit`; }
  const zeile = T => {
    const k = asCalc(T, now), ps = (T.members || []).map(lastP).filter(Boolean).map(x => x.p), p = k ? k.min : ps.length ? Math.min(...ps) : null;   // im Einsatz geschätzt wie in der Überwachung (≈)
    const rz = !drin(T) ? '' : T.status === 'rueckzug' ? '<b class="trw">Rückzug läuft</b>' : k ? (k.tRz <= now ? '<b class="trw">Rückzug fällig</b>' : `<span>Rückzug in <b>${Math.max(0, Math.round((k.tRz - now) / 60000))}'</b></span>`) : '';
    const seit = drin(T) && T.tIn ? `seit ${Math.floor((now - T.tIn) / 60000)}'` : '';
    const fae = k && k.check <= now && T.status === 'innen' ? '<span class="trf">Druck fällig</span>' : '';
    return `<button type="button" class="tr ${T.status}${tNot(T) ? ' not' : ''}" data-tr="${esc(T.id)}">${tNr(T)}<span class="tro">${esc(T.stock || (drin(T) ? 'ohne Ort' : T.status === 'bereit' ? 'bereit' : 'draussen'))}</span>`
      + `<span class="trp${p != null && p < 100 ? ' low' : ''}">${p != null ? `${k ? '≈' : ''}<b>${p}</b> bar` : ''}</span><span class="trz">${rz}${seit ? `<small>${seit}</small>` : ''}${fae}</span>`
      + `<span class="tra">${tNot(T) ? '<b class="trnot">NOTFALL</b> ' : ''}${esc(aufTx(T) || 'Kein Auftrag')}</span><span class="trk">${esc(T.kanal || '')}</span></button>`;
  };
  let h = '';
  if (ein.length) h += `<div class="trg">Im Einsatz</div>` + ein.map(zeile).join('');
  if (ber.length) h += `<div class="trg">Bereit</div>` + ber.map(zeile).join('');
  if (dr.length) h += `<div class="trg">Draussen</div><div class="trdr">${dr.map(T => `<button type="button" class="trc" data-tr="${esc(T.id)}">${tNr(T)}</button>`).join('')}</div>`;
  el.innerHTML = h || '<p class="empty">Noch keine Trupps erfasst.</p>';
  if (window.FWFelder) FWFelder.mark('trupps', vis.map(t => t.nr + ':' + t.status + ':' + (t.stock || '') + ':' + aufTx(t)).sort().join(','), ein.some(tNot) ? 'Atemschutznotfall' : ein.some(t => t.status === 'rueckzug') ? 'Rückzug · Trupp ' + ein.filter(t => t.status === 'rueckzug').map(t => t.nr).join(', ') : '');
  if ($('#dTr').open) trDetail();
}
setInterval(() => { if (S.E && $('#trupps') && S.teams.length) renderTrupps(); }, 15000);
// Darf diese Rolle einen Auftrag geben? = Trupps bearbeiten in der Atemschutzüberwachung (das prüft auch der Server)
const darfAuf = () => { try { return !window.FWZugriff || FWZugriff.darf('asue', 'trupps:bearbeiten'); } catch (e) { return true; } };
const TR = { id: null, auf: '' };
function trDetail() {
  const T = S.teams.find(t => t.id === TR.id), d = $('#dTr'); if (!T) { d.close(); return; }
  const now = Date.now(), k = asCalc(T, now), ST = { innen: 'im Einsatz', rueckzug: 'Rückzug', bereit: 'bereit', draussen: 'draussen' };
  $('#trT').innerHTML = `${tNr(T)} ${esc(tName(T))} <small>${esc(ST[T.status] || T.status)}${tNot(T) ? ' · NOTFALL' : ''}</small>`;
  const inf = [['Ort', T.stock || '–'], ['Funk', T.kanal || '–'], ['Eingang', T.tIn ? hm(T.tIn) + (drin(T) ? ` (seit ${Math.floor((now - T.tIn) / 60000)}')` : '') : '–'],
    ['Rückzug', !drin(T) ? '–' : T.status === 'rueckzug' ? 'läuft' : k ? hm(k.tRz) + (k.tRz > now ? ` (in ${Math.round((k.tRz - now) / 60000)}')` : ' (fällig)') : '–'],
    ['Nächste Druckkontrolle', k && T.status === 'innen' ? hm(k.check) + (k.check <= now ? ' (fällig)' : '') : '–']];
  $('#trI').innerHTML = inf.map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('');
  const st = asSet(), schaetz = m => { const r = m.readings || [], a = r[0], b = r[r.length - 1]; if (!b || !drin(T)) return null; let rate = +st.defRate || 8; if (r.length > 1) { const d = (b.t - a.t) / 60000; if (d >= 0.5 && a.p > b.p) rate = (a.p - b.p) / d; } return Math.max(0, Math.round(b.p - rate * (now - b.t) / 60000)); };
  $('#trM').innerHTML = (T.members || []).map(m => { const l = lastP(m), e = schaetz(m), v = e != null ? e : l ? l.p : null; return `<li><span>${esc(m.name || 'ohne Namen')}</span><b class="${v != null && v < 100 ? 'low' : ''}">${v != null ? (e != null ? '≈' : '') + v + ' bar' : '–'}</b><small>${l ? (e != null ? 'gemessen ' + l.p + ' um ' : 'gemessen ') + hm(l.t) : ''}</small></li>`; }).join('') || '<li class="empty">Keine Leute erfasst.</li>';
  $('#trA').textContent = aufTx(T) || 'Kein Auftrag erfasst';
  const kann = darfAuf() && !S.E.closed && T.status !== 'draussen';
  $('#trNeu').hidden = !kann; $('#trNo').hidden = kann || T.status === 'draussen';
  $('#trNo').textContent = S.E.closed ? 'Einsatz ist beendet.' : 'Deine Rolle darf keinen Auftrag geben (Recht in Einstellungen › Rollen).';
}
function trChips() {
  const l = String(asSet().auftraege || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean);
  $('#trC').innerHTML = l.map(a => `<button type="button" data-a="${esc(a)}" class="${TR.auf === a ? 'on' : ''}">${esc(a)}</button>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tr]'); if (!b || !b.closest('#trupps')) return;
  const T = S.teams.find(t => t.id === b.dataset.tr); if (!T) return;
  TR.id = T.id; TR.auf = ''; $('#trF').reset(); trChips(); trDetail(); $('#dTr').showModal();
});
$('#trC') && $('#trC').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; TR.auf = TR.auf === b.dataset.a ? '' : b.dataset.a; trChips(); });
$('#trF') && $('#trF').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value === 'zu') return;
  e.preventDefault();
  const T = S.teams.find(t => t.id === TR.id); if (!T || !S.asue || !darfAuf()) return;
  const frei = $('#trF').elements.frei.value.trim(), zusatz = $('#trF').elements.zusatz.value.trim().slice(0, 120);
  const auftrag = (TR.auf || frei).slice(0, 120);
  if (!auftrag) { msg('Zuerst einen Auftrag wählen oder schreiben'); return; }
  if (auftrag === (T.auftrag || '') && zusatz === (T.zusatz || '')) { $('#dTr').close(); return; }
  const alt = aufTx(T) || 'kein Auftrag', neu = [auftrag, zusatz].filter(Boolean).join(' – '), now = Date.now(), lid = uid();
  F.updateDoc(F.doc(fs, 'einsaetze', S.asue.id, 'teams', T.id), { auftrag, zusatz }).catch(fail);
  F.setDoc(F.doc(fs, 'einsaetze', S.asue.id, 'log', lid), { t: now, text: `${tName(T)}: Auftrag geändert von «${alt}» zu «${neu}»`, dev: who() || NAME }).catch(fail);
  T.auftrag = auftrag; T.zusatz = zusatz; renderTrupps();
  msg('Neuer Auftrag für ' + tName(T) + ' ✓'); $('#dTr').close();
});

/* ---------- Feld «Funkkanäle» (gemeinsame Liste aus der App Funkkanäle, shared/fwfunk.js) ----------
   Zu jedem Kanal stehen die Trupps, die ihn gerade benutzen (Funk im Trupp gleich wie Kanalname oder -nummer). */
function renderFunk() {
  const el = $('#funk'); if (!el || !window.FWFunk) return;
  const l = FWFunk.alle(S.funk || undefined), ein = S.teams.filter(t => !t.hidden && t.kanal && t.status !== 'draussen');
  const norm = x => String(x || '').toLowerCase().replace(/^k(anal)?\s*/, '').replace(/\s+/g, '');
  const trOf = c => ein.filter(t => [c.name, c.nr].filter(Boolean).some(v => norm(v) === norm(t.kanal)));
  const frei = ein.filter(t => !l.some(c => trOf(c).includes(t)));
  let h = l.map(c => { const ts = trOf(c); return `<li class="${ts.length ? 'on' : ''}"><span><b>${esc(c.name)}</b>${c.nr ? ` <small>${esc(c.nr)}</small>` : ''}<small class="fz">${esc([c.netzName, c.zweck].filter(Boolean).join(' · '))}</small></span><span class="ft">${ts.map(tNr).join('')}</span></li>`; }).join('');
  const fk = [...new Set(frei.map(t => t.kanal))];
  h += fk.map(k => `<li class="on"><span><b>${esc(k)}</b><small class="fz">Funk aus der Atemschutzüberwachung</small></span><span class="ft">${frei.filter(t => t.kanal === k).map(tNr).join('')}</span></li>`).join('');
  el.innerHTML = h ? `<ul class="fkl">${h}</ul>` : '<p class="empty">Noch keine Funkkanäle eingetragen (App «Funkkanäle»).</p>';
}

/* ---------- Einsatzdokumente ---------- */
/* Favoriten (Bastian 2026-12-23): Stern pro PDF, gilt nur für diesen Einsatz (Feld «fav» im Einsatz, alle Geräte, auch FU).
   Favoriten stehen zuerst; «Nur Favoriten» blendet die übrigen PDF in der Vorschauleiste aus (Wahl pro Gerät). */
const favK = (o, k) => o.id + '~' + ((o.docs && o.docs[k] && o.docs[k].id) || k);
const isFav = (o, k) => !!(S.E && S.E.fav && S.E.fav[favK(o, k)]);
const favN = o => (o.docs && o.docs.length ? o.docs : [0]).filter((_, k) => isFav(o, k)).length;
const favNur = () => LP.get('favnur') === '1';
// Reihenfolge der PDF eines Objekts: Favoriten zuerst; bei «Nur Favoriten» nur diese (gibt es keine, alle)
function favOrder(o, alle) {
  const ix = Array.from({ length: Math.max(1, (o.docs || []).length) }, (_, k) => k), f = ix.filter(k => isFav(o, k));
  if (!alle && favNur() && f.length) return f;
  return f.concat(ix.filter(k => !isFav(o, k)));
}
const STAR = on => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="${on ? '#ffd23f' : 'none'}" stroke="${on ? '#ffd23f' : 'currentColor'}" stroke-width="2" stroke-linejoin="round"/></svg>`;
function favSet(o, k) {
  if (!S.E || !S.key || !F) return; if (S.E.closed) return msg('Einsatz ist abgeschlossen');
  const fk = favK(o, k), on = !isFav(o, k);
  S.E.fav = { ...(S.E.fav || {}) }; if (on) S.E.fav[fk] = Date.now(); else delete S.E.fav[fk];   // sofort zeigen, Datenbank folgt
  F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), new F.FieldPath('fav', fk), on ? Date.now() : F.deleteField(), 'upd', Date.now()).catch(fail);
  favShow();
}
// Nach Änderung (auch von einem anderen Gerät): Stern im Kopf, Vorschauleiste und Feld neu
function favShow() {
  if (V.o) { delete $('#pvR').dataset.o; pvStrip(V.o); pvFavBtn(); if (V.doc) pvLabel(); }
  delete $('#docs').dataset.pv; renderDocs();
}
function pvFavBtn() {
  const b = $('#pvF'); if (!b || !V.o) return; const on = isFav(V.o, V.di);
  b.innerHTML = STAR(on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  b.title = on ? 'Favorit für diesen Einsatz – antippen entfernt den Stern' : 'Als Favorit markieren (nur für diesen Einsatz)'; b.setAttribute('aria-label', b.title);
}
/* Pläne des Einsatzes = automatisch (Ort, Stichwort) ohne ausgeblendete + von Hand hinzugefügte (Bastian 2026-12-23,
   z. B. Alarm am falschen Ort). Steht im Einsatz: plx {planId: Zeit} und plaus {planId: Zeit}; am Plan ändert sich nichts. */
function curPlans() {
  const all = S.plans || FWMatch.readPlans(), E = S.E || {}, aus = E.plaus || {}, plx = E.plx || {};
  const auto = FWMatch.plans(eText(), all).filter(o => !aus[o.id]);
  const man = Object.keys(plx).sort((a, b) => plx[a] - plx[b]).filter(id => !auto.some(o => o.id === id))
    .map(id => all.find(o => o.id === id)).filter(Boolean).map(o => ({ ...o, man: true, why: 'von Hand hinzugefügt' }));
  return man.concat(auto);
}
function plSet(feld, id, on) {
  if (!S.E || !S.key || !F) return; if (S.E.closed) return msg('Einsatz ist abgeschlossen');
  S.E[feld] = { ...(S.E[feld] || {}) }; if (on) S.E[feld][id] = Date.now(); else delete S.E[feld][id];
  F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), new F.FieldPath(feld, id), on ? Date.now() : F.deleteField(), 'upd', Date.now()).catch(fail);
  renderDocs();
}
// «＋»: alle Pläne, nächstgelegene zuerst; Suche nach Name, Adresse, Stichwort
function plxList() {
  const q = FWMatch.norm($('#plxQ').value).trim(), E = S.E || {}, drin = new Set(curPlans().map(o => o.id));
  const kx = 111320 * Math.cos((E.lat || 47) * Math.PI / 180), dist = o => E.lat == null || o.lat == null ? Infinity : Math.hypot((o.lng - E.lng) * kx, (o.lat - E.lat) * 111320);
  const L = (S.plans || FWMatch.readPlans()).filter(o => !window.FWPlattform || !FWPlattform.planAktiv || FWPlattform.planAktiv(o))
    .filter(o => !q || q.split(/\s+/).every(w => FWMatch.norm([o.name, o.adr, (o.tags || []).join(' '), o.trig].join(' ')).includes(w)))
    .map(o => ({ o, d: dist(o) })).sort((a, b) => a.d - b.d || String(a.o.name).localeCompare(b.o.name, 'de'));
  if (PLX.karte) { plxDraw(L.map(x => x.o), drin);   // Karte: alle gefundenen Pläne, darunter nur die angetippten
    if (!PLX.hit) { $('#plxL').innerHTML = `<p class="plxhint">${L.length ? 'Auf der Karte einen Plan antippen. Liegen mehrere übereinander, erscheinen hier alle.' : (S.plans || []).length ? 'Kein Plan gefunden.' : 'Pläne werden geladen …'}</p>`; return; }
    L.splice(0, L.length, ...L.filter(x => PLX.hit.includes(x.o.id)).sort((a, b) => PLX.hit.indexOf(a.o.id) - PLX.hit.indexOf(b.o.id))); }
  L.splice(60);
  const km = d => !isFinite(d) ? '' : d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0) + ' km';
  $('#plxL').innerHTML = L.map(({ o, d }) => `<button type="button" data-plx="${esc(o.id)}"${drin.has(o.id) ? ' class="drin"' : ''}><b>${drin.has(o.id) ? '✓ ' : ''}${esc(o.name)}</b><small>${[o.adr, km(d), drin.has(o.id) ? 'schon im Einsatz' : '', o.pdf ? ((o.docs || []).length > 1 ? o.docs.length + ' PDF' : '') : 'ohne PDF'].filter(Boolean).map(esc).join(' · ')}</small></button>`
    + (PLX.id === o.id ? `<div class="plxw"><p>Welche PDF sind wichtig? Sie bekommen einen Stern und stehen zuerst. Keine gewählt = alle gleich.</p><div class="docd">${o.docs.map((x, k) => `<button type="button" data-plxd="${k}" aria-pressed="${PLX.sel.has(k)}"${PLX.sel.has(k) ? ' class="fav"' : ''}>${PLX.sel.has(k) ? '★ ' : ''}${esc(x.titel || x.name || 'Plan')}</button>`).join('')}</div><button type="button" class="pri" data-plxok>${drin.has(o.id) ? 'Sterne setzen' : 'In den Einsatz holen'}${PLX.sel.size ? ` (${PLX.sel.size} mit Stern)` : ''}</button></div>` : '')).join('')
    || `<p class="empty">${(S.plans || []).length ? 'Kein Plan gefunden.' : 'Pläne werden geladen …'}</p>`;
}
const PLX = { id: null, sel: new Set(), karte: false, hit: null, map: null, lay: null };
/* Karte im Dialog: Einsatzort + alle Pläne (Punkt mit Umkreis, Linie, Fläche); grün = schon im Einsatz.
   Antippen sucht alle Pläne an dieser Stelle (z. B. mehrere auf einem Areal) und zeigt sie unter der Karte. */
const PLX_TILES = { luft: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg',
  karte: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg' };
function plxMap() {
  if (PLX.map || !window.L) return PLX.map;
  const E = S.E || {}, m = PLX.map = L.map('plxK', { zoomControl: true, attributionControl: false });
  if (window.FWKarte) FWKarte.wisch(m);   // iPad: ein Finger scrollt die Seite
  let base = 'luft'; const tl = L.tileLayer(PLX_TILES.luft, { maxZoom: 20, maxNativeZoom: 20 }).addTo(m);
  const Base = L.Control.extend({ onAdd: () => { const b = L.DomUtil.create('button', 'plxBase'); b.type = 'button'; b.textContent = 'Karte';
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener('click', () => { base = base === 'luft' ? 'karte' : 'luft'; tl.setUrl(PLX_TILES[base]); tl.options.maxNativeZoom = base === 'luft' ? 20 : 18; b.textContent = base === 'luft' ? 'Karte' : 'Luftbild'; });
    return b; } });
  new Base({ position: 'topright' }).addTo(m);
  PLX.lay = L.layerGroup().addTo(m);
  m.setView(E.lat != null ? [E.lat, E.lng] : (window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905]), E.lat != null ? 16 : 13);
  m.on('click', ev => plxHit(ev.latlng));
  return m;
}
function plxDraw(list, drin) {
  const m = plxMap(); if (!m) return; PLX.list = list; PLX.lay.clearLayers();
  const sel = new Set(PLX.hit || []), st = o => ({ color: sel.has(o.id) ? '#ffd23f' : drin.has(o.id) ? '#2ecc71' : '#fff', weight: sel.has(o.id) ? 4 : 2.5, interactive: false });
  for (const o of list) {
    const c = st(o);
    if (o.geo === 'linie' && o.pts.length > 1) { L.polyline(o.pts, { ...c, color: '#16181a', weight: c.weight + 3, opacity: .45 }).addTo(PLX.lay); L.polyline(o.pts, c).addTo(PLX.lay); }
    else if (o.geo === 'flaeche' && o.pts.length > 2) L.polygon(o.pts, { ...c, fillOpacity: sel.has(o.id) ? .3 : .15 }).addTo(PLX.lay);
    else if (o.lat != null) { L.circle([o.lat, o.lng], { ...c, weight: 1.5, dashArray: '4 4', fillOpacity: .06, radius: window.FWPlattform ? FWPlattform.planR(o) : (o.radius || 50) }).addTo(PLX.lay);
      L.circleMarker([o.lat, o.lng], { ...c, color: '#16181a', weight: 2, fillColor: c.color, fillOpacity: 1, radius: sel.has(o.id) ? 9 : 7 }).addTo(PLX.lay); }
  }
  const E = S.E || {};
  if (E.lat != null) L.marker([E.lat, E.lng], { interactive: false, icon: L.divIcon({ className: '', html: '<div style="width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>', iconSize: [24, 24], iconAnchor: [12, 24] }) }).addTo(PLX.lay);
}
function plxHit(ll) {
  const m = PLX.map, P = m.latLngToContainerPoint(ll), px = a => m.latLngToContainerPoint(L.latLng(a[0], a[1])), out = [];
  const seg = Q => { let d = Infinity; for (let i = 0; i < Q.length - 1; i++) d = Math.min(d, L.LineUtil.pointToSegmentDistance(P, Q[i], Q[i + 1])); return d; };
  const inPoly = Q => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i].y > P.y) !== (Q[j].y > P.y) && P.x < (Q[j].x - Q[i].x) * (P.y - Q[i].y) / (Q[j].y - Q[i].y) + Q[i].x) c = !c; return c; };
  for (const o of PLX.list || []) {
    let d = Infinity;
    if (o.geo === 'linie' && o.pts.length > 1) d = seg(o.pts.map(px));
    else if (o.geo === 'flaeche' && o.pts.length > 2) { const Q = o.pts.map(px); d = inPoly(Q) ? 21 : seg([...Q, Q[0]]); }   // innen: nach Punkten und Linien an der Stelle
    else if (o.lat != null) { d = P.distanceTo(px([o.lat, o.lng])); const r = window.FWPlattform ? FWPlattform.planR(o) : (o.radius || 50);
      if (d > 22 && m.distance(ll, [o.lat, o.lng]) <= r) d = 20; }   // im Umkreis zählt auch, aber nach dem Punkt selbst
    if (d <= 22) out.push({ id: o.id, d });
  }
  PLX.hit = out.length ? out.sort((a, b) => a.d - b.d).map(x => x.id) : null; PLX.id = null;
  if (PLX.hit && PLX.hit.length === 1) { const o = PLX.list.find(x => x.id === PLX.hit[0]); if ((o.docs || []).length > 1) { PLX.id = o.id; PLX.sel = new Set(o.docs.map((_, k) => k).filter(k => isFav(o, k))); } }
  plxList();
}
function plxModus(karte) {
  PLX.karte = karte; PLX.hit = null; PLX.id = null; const b = $('#plxM');
  b.setAttribute('aria-pressed', karte); b.title = karte ? 'Zurück zur Liste' : 'Pläne auf der Karte zeigen'; b.setAttribute('aria-label', b.title);
  b.innerHTML = karte ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>'
    : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></svg>';
  $('#plxK').hidden = !karte; $('#dPlx').classList.toggle('karte', karte);
  if (karte) { plxMap(); setTimeout(() => { if (!PLX.map) return; PLX.map.invalidateSize(); const E = S.E || {}; if (E.lat != null) PLX.map.setView([E.lat, E.lng], 16); }, 60); }
  plxList();
}
$('#plxM').addEventListener('click', () => plxModus(!PLX.karte));
$('#docAdd').addEventListener('click', e => { PLX.id = null; e.stopPropagation(); e.preventDefault(); if (!S.E) return; if (S.E.closed) return msg('Einsatz ist abgeschlossen');
  $('#plxQ').value = ''; plxModus(false); $('#dPlx').showModal(); setTimeout(() => $('#plxQ').focus(), 50); });
$('#plxQ').addEventListener('input', () => { PLX.hit = null; plxList();
  // Karte: auf die gefundenen Pläne zoomen (wenige Treffer), damit sie sichtbar sind
  clearTimeout(PLX.ft); PLX.ft = setTimeout(() => { const m = PLX.map, Lx = PLX.list || []; if (!PLX.karte || !m || !$('#plxQ').value.trim() || !Lx.length || Lx.length > 15) return;
    const pts = []; Lx.forEach(o => { if (o.pts && o.pts.length > 1 && o.geo !== 'punkt') pts.push(...o.pts); else if (o.lat != null) pts.push([o.lat, o.lng]); });
    if (pts.length) m.fitBounds(pts, { padding: [40, 40], maxZoom: 17 }); }, 500); });
// Objekt mit mehreren PDF (z. B. grosses Firmenareal): zuerst die wichtigen PDF wählen, sie bekommen einen Stern
$('#plxL').addEventListener('click', e => {
  const dd = e.target.closest('[data-plxd]'); if (dd) { const k = +dd.dataset.plxd; PLX.sel.has(k) ? PLX.sel.delete(k) : PLX.sel.add(k); return plxList(); }
  const b = e.target.closest('[data-plx]'), ok = e.target.closest('[data-plxok]'); if (!b && !ok) return;
  const id = ok ? PLX.id : b.dataset.plx, o = (S.plans || []).find(x => x.id === id); if (!o) return;
  if (b && (o.docs || []).length > 1 && PLX.id !== id) { PLX.id = id; PLX.sel = new Set((o.docs || []).map((_, k) => k).filter(k => isFav(o, k))); plxList();
    const w = $('#plxL .plxw'); if (w) w.scrollIntoView({ block: 'nearest' }); return; }
  if (b && PLX.id === id && !(PLX.hit && PLX.hit.length === 1)) { PLX.id = null; return plxList(); }   // zuklappen (ausser einziger Treffer auf der Karte)
  const drin = new Set(curPlans().map(x => x.id));
  if (!drin.has(id)) { if ((S.E.plaus || {})[id]) plSet('plaus', id, false); else plSet('plx', id, true); }
  if (ok) (o.docs || []).forEach((_, k) => { if (PLX.sel.has(k) !== isFav(o, k)) favSet(o, k); });
  msg(drin.has(id) ? 'Sterne gesetzt' : 'Plan in den Einsatz geholt'); PLX.id = null; $('#dPlx').close(); });
const PV_UP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg>', PV_DN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>';
function renderDocs() {
  if (!S.E) return; const hits = curPlans(), el = $('#docs');
  // Zuletzt angeschauter Plan dieses Einsatzes: Seite verkleinert im Feld (Bastian 2026-12-22)
  const pv = docPrev(), po = pv && (S.plans || []).find(o => o.id === pv.id && o.pdfm);
  if (po) {
    // Favoriten auch direkt im Feld (Bastian 2026-12-24: «ich sehe die Favoriten nicht»): Stern des PDF + «Nur Favoriten»
    const nd = (po.docs || []).length, nf = nd > 1 ? favN(po) : 0, fv = isFav(po, pv.d || 0), nur = nf && favNur(), zu = !(S.E && S.E.closed);
    const key = [po.id, pv.d || 0, pv.page, po.upd, fv, nf, nur].join('|');
    if (el.dataset.pv !== key) {
      el.dataset.pv = key;
      el.innerHTML = `<div class="pvw"><div class="pvh"><b>${esc(po.name)}${(po.docs || []).length > 1 && po.docs[pv.d || 0] ? ' · ' + esc(po.docs[pv.d || 0].titel || po.docs[pv.d || 0].name) : ''}</b>${nd > 1 ? `<span class="pvg"><button type="button" class="pvnb" data-pv="dprev" aria-label="Voriges PDF">‹</button><small id="pvSd">PDF</small><button type="button" class="pvnb" data-pv="dnext" aria-label="Nächstes PDF">›</button></span>` : ''}<span class="pvg" id="pvGp" hidden><button type="button" class="pvnb" data-pv="prev" aria-label="Seite zurück">${PV_UP}</button><small id="pvS">Seite ${pv.page}</small><button type="button" class="pvnb" data-pv="next" aria-label="Seite vor">${PV_DN}</button></span>${zu || fv ? `<button type="button" class="pvnb pvfs${fv ? ' on' : ''}" data-pv="fav" aria-pressed="${fv}" title="${fv ? 'Favorit für diesen Einsatz – antippen entfernt den Stern' : 'Als Favorit markieren (nur für diesen Einsatz)'}" aria-label="${fv ? 'Stern entfernen' : 'Als Favorit markieren'}">${STAR(fv)}</button>` : ''}${nf ? `<button type="button" class="pvfil${nur ? ' on' : ''}" data-pv="fil" aria-pressed="${!!nur}" title="${nur ? 'Alle PDF zeigen' : 'Nur die Favoriten durchblättern'}">${nur ? `Alle (${nd})` : `★ Favoriten (${nf})`}</button>` : ''}<button type="button" data-pv="x" title="Vorschau schliessen, zurück zur Liste der Pläne">✕ Liste</button></div>
        <button type="button" class="pvc" data-pv="open" title="Plan gross öffnen"><canvas id="pvC" aria-label="Seite ${pv.page} von ${esc(po.name)}"></canvas><span class="pvl" id="pvL">Seite wird geladen …</span></button></div>`;
      el.classList.add('haspv'); pvDraw();
    }
    return;
  }
  delete el.dataset.pv; el.classList.remove('haspv');
  const fz = o => favN(o) ? 0 : 1, ord = hits.map((o, i) => [o, i]).sort((a, b) => fz(a[0]) - fz(b[0]) || a[1] - b[1]).map(x => x[0]);
  const nAus = Object.keys((S.E && S.E.plaus) || {}).length, zu = !(S.E && S.E.closed);
  el.innerHTML = ord.map(o => `<div class="docr"><a class="doc" href="../plaene/#o=${encodeURIComponent(o.id)}"${o.pdfm ? ` data-plan="${esc(o.id)}"` : ''}><span class="pdf">${o.pdf === false ? '–' : 'PDF'}</span><span><b>${favN(o) ? '<i class="favm" title="Favorit in diesem Einsatz">★</i> ' : ''}${esc(o.name)}</b><small>${o.man ? `<span class="man">${esc(o.why)}</span>` : esc(o.why)}${o.tags && o.tags.length ? ' · ' + esc(o.tags.slice(0, 3).join(' · ')) : ''}</small></span></a>${zu ? `<button type="button" class="docx" data-weg="${esc(o.id)}" data-man="${o.man ? 1 : ''}" title="${o.man ? 'Aus diesem Einsatz entfernen' : 'Für diesen Einsatz ausblenden'}" aria-label="${o.man ? 'Aus diesem Einsatz entfernen' : 'Für diesen Einsatz ausblenden'}">✕</button>` : ''}</div>${(o.docs || []).length > 1 ? `<div class="docd">${favOrder(o, true).map(k => { const d = o.docs[k]; return `<button type="button" data-plan="${esc(o.id)}" data-d="${k}"${isFav(o, k) ? ' class="fav"' : ''}>${isFav(o, k) ? '★ ' : ''}${esc(d.titel || d.name)}</button>`; }).join('')}</div>` : ''}`).join('')
    || '<p class="empty">Keine Einsatzpläne für diesen Ort oder dieses Stichwort. Mit «＋» einen Plan von Hand holen.</p>';
  if (nAus) el.insertAdjacentHTML('beforeend', `<div class="docaus">${nAus === 1 ? '1 Plan' : nAus + ' Pläne'} für diesen Einsatz ausgeblendet${zu ? ' <button type="button" data-zeig>Wieder zeigen</button>' : ''}</div>`);
}
const pvKey = () => 'doc-' + S.key;
function docPrev() { try { const v = JSON.parse(LP.get(pvKey())); return v && v.id ? v : null; } catch (e) { return null; } }
$('#docs').addEventListener('click', e => {
  const a = e.target.closest('[data-plan]'); if (a && S.plans) { e.preventDefault(); return pvOpen(a.dataset.plan, 1, +(a.dataset.d || 0)); }
  const w = e.target.closest('[data-weg]'); if (w) { e.preventDefault(); return w.dataset.man ? plSet('plx', w.dataset.weg, false) : plSet('plaus', w.dataset.weg, true); }
  if (e.target.closest('[data-zeig]') && S.E && S.key) { S.E.plaus = {}; F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), 'plaus', F.deleteField(), 'upd', Date.now()).catch(fail); return renderDocs(); }
  const b = e.target.closest('[data-pv]'); if (!b) return; const pv = docPrev();
  if (b.dataset.pv === 'x') { LP.set(pvKey(), null); renderDocs(); }
  const po = pv && (S.plans || []).find(o => o.id === pv.id);
  if (b.dataset.pv === 'fav' && po) favSet(po, pv.d || 0);
  if (b.dataset.pv === 'fil' && po) { LP.set('favnur', favNur() ? null : '1'); const ord = favOrder(po);
    if (!ord.includes(pv.d || 0)) LP.set(pvKey(), JSON.stringify({ id: po.id, d: ord[0], page: 1, t: Date.now() }));   // aktuelles PDF ausgeblendet: erster Favorit
    if (V.o) { delete $('#pvR').dataset.o; pvStrip(V.o); } renderDocs(); }
  if (b.dataset.pv === 'open' && pv) pvOpen(pv.id, pv.page, pv.d || 0);
  if (b.dataset.pv === 'prev' || b.dataset.pv === 'next') fieldPage(b.dataset.pv === 'next' ? 1 : -1);
  if (b.dataset.pv === 'dprev' || b.dataset.pv === 'dnext') fieldPdf(b.dataset.pv === 'dnext' ? 1 : -1);
});
/* Im Feld blättern (Meldung Tester 2026-12-31, Bastian 2027-01-01): Knöpfe hoch/runter = Seiten im PDF, ‹ › = anderes PDF des Objekts.
   Wischen links/rechts (Bastian 2027-01-01 abends): Seite für Seite, nach der letzten Seite das nächste PDF, rückwärts auf die letzte Seite
   des vorigen PDF (bei «Nur Favoriten» nur durch die Favoriten). Hoch/runter wischen scrollt die Seite wie gewohnt. */
async function fieldStep(dir) {
  const pv = docPrev(), o = pv && (S.plans || []).find(x => x.id === pv.id); if (!o) return;
  const di = pv.d || 0, page = (pv.page || 1) + dir; let doc;
  try { doc = await pdfDoc(o, di); } catch (e) { return; }
  if (page >= 1 && page <= doc.numPages) { LP.set(pvKey(), JSON.stringify({ id: o.id, d: di, page, t: Date.now() })); return renderDocs(); }
  const ord = favOrder(o), j = ord.indexOf(di), d = ord[j + dir]; if (j < 0 || d == null) return;
  let p = 1; if (dir < 0) try { p = (await pdfDoc(o, d)).numPages; } catch (e) {}
  LP.set(pvKey(), JSON.stringify({ id: o.id, d, page: p, t: Date.now() })); renderDocs();
}
async function fieldPage(dir) {
  const pv = docPrev(), o = pv && (S.plans || []).find(x => x.id === pv.id); if (!o) return;
  let page = (pv.page || 1) + dir;
  try { const doc = await pdfDoc(o, pv.d || 0); if (page > doc.numPages || page < 1) return; } catch (e) { return; }
  LP.set(pvKey(), JSON.stringify({ id: o.id, d: pv.d || 0, page, t: Date.now() })); renderDocs();
}
function fieldPdf(dir) {
  const pv = docPrev(), o = pv && (S.plans || []).find(x => x.id === pv.id); if (!o) return;
  const ord = favOrder(o), j = ord.indexOf(pv.d || 0), d = ord[j + dir]; if (d == null || j < 0) return;
  LP.set(pvKey(), JSON.stringify({ id: o.id, d, page: 1, t: Date.now() })); renderDocs();
}
{ let sx = 0, sy = 0, on = false;
  $('#docs').addEventListener('touchstart', e => { on = e.touches.length === 1 && !!e.target.closest('.pvc'); if (on) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  $('#docs').addEventListener('touchend', e => { if (!on || e.touches.length) return; on = false; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) { e.preventDefault(); fieldStep(dx < 0 ? 1 : -1); } }); }

/* PDF lesen: zuerst vom Gerät (Offlinemodus), dann Zwischenspeicher, dann Server – wie die App Einsatzpläne */
const PJ = '../vendor/pdfjs/';
const pdfLib = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PJ + 'pdf.min.js'; sc.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PJ + 'pdf.worker.min.js'; res(); }; sc.onerror = () => rej(new Error('PDF-Leser konnte nicht geladen werden')); document.head.appendChild(sc); });
const docOf = (o, di) => (o.docs && o.docs[di || 0]) || o.pdfm;   // mehrere PDF pro Plan (App Einsatzpläne 1.9)
async function planBytes(o, dm, fromCache) {
  const C = F.collection(fs, 'pl_objekte', o.id, 'chunks'), get = fromCache ? F.getDocsFromCache : F.getDocs;
  const q = await get(dm.v ? F.query(C, F.where('v', '==', dm.v)) : F.query(C, F.orderBy(F.documentId())));
  if (q.size < (dm.n || 1)) throw new Error('unvollständig');
  const bin = atob([...q.docs].sort((a, b) => a.id < b.id ? -1 : 1).map(d => d.data().d).join('')), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
const pdfCache = {};
function pdfDoc(o, di) {
  const dm = docOf(o, di), k = o.id + '|' + (di || 0) + '|' + ((dm && dm.v) || o.upd);
  if (!pdfCache[k]) pdfCache[k] = (async () => {
    await pdfLib(); let data = null;
    if (window.FWOffline) { const b = await FWOffline.planPdf({ id: o.id, pdf: o.pdfm, upd: o.upd }, dm); if (b) data = new Uint8Array(await b.arrayBuffer()); }
    if (!data) try { data = await planBytes(o, dm, true); } catch (e) { data = await planBytes(o, dm, false); }
    return pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  })().catch(e => { delete pdfCache[k]; throw e; });
  return pdfCache[k];
}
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
let pvT = null;
async function pvDraw() {
  const pv = docPrev(), o = pv && (S.plans || []).find(x => x.id === pv.id), cv = $('#pvC'); if (!o || !cv) return;
  const box = cv.parentElement, w = box.clientWidth - 4, h = box.clientHeight - 4; if (w < 20 || h < 20) return;
  try { const doc = await pdfDoc(o, pv.d || 0), n = Math.min(Math.max(1, pv.page), doc.numPages);
    await pageTo(doc, n, cv, w, h); const l = $('#pvL'); if (l) l.remove();
    const st = $('#pvS'), sd = $('#pvSd'), gp = $('#pvGp'), nd = (o.docs || []).length, ord = favOrder(o), j = ord.indexOf(pv.d || 0);
    if (sd) { sd.textContent = ord.length < nd ? `★ ${j + 1} von ${ord.length}` : `PDF ${j + 1} von ${nd}`;
      const a = $('#docs [data-pv="dprev"]'), z = $('#docs [data-pv="dnext"]'); if (a) a.disabled = j < 1; if (z) z.disabled = j < 0 || j >= ord.length - 1; }
    if (gp) gp.hidden = doc.numPages < 2; if (st) st.textContent = `Seite ${n} von ${doc.numPages}`;
    const a = $('#docs [data-pv="prev"]'), z = $('#docs [data-pv="next"]'); if (a) a.disabled = n < 2; if (z) z.disabled = n >= doc.numPages;
  } catch (e) { const l = $('#pvL'); if (l) l.textContent = navigator.onLine ? 'Plan konnte nicht geladen werden – antippen' : 'Plan ist offline nicht auf diesem Gerät'; }
}
// Feld grösser / kleiner oder iPad gedreht: Seite neu einpassen
if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(pvT); pvT = setTimeout(pvDraw, 150); }).observe($('#docs'));

/* Plan gross ansehen (eigenes Fenster im Einsatzleiter): alle Seiten untereinander, − / + zum Vergrössern.
   «Verkleinern» bringt zurück zum Einsatzleiter; die Seite bleibt dort im Feld «Einsatzdokumente». */
const V = { o: null, doc: null, zoom: 1, page: 1, io: null };
async function pvOpen(id, page, di) {
  const o = (S.plans || []).find(x => x.id === id); if (!o || !o.pdfm) return;
  V.o = o; V.di = di || 0; V.nd = Math.max(1, (o.docs || []).length); V.doc = null; V.page = page || 1; V.zoom = 1;
  pvStrip(o); pvFavBtn();
  $('#pvT').textContent = o.name + ((o.docs || []).length > 1 && o.docs[V.di] ? ' · ' + (o.docs[V.di].titel || o.docs[V.di].name) : ''); $('#pvA').href = '../plaene/#o=' + encodeURIComponent(o.id); $('#pvP').textContent = 'wird geladen …';
  $('#pvB').innerHTML = '<p class="empty">Plan wird geladen …</p>'; if (!$('#dPv').open) $('#dPv').showModal();
  try { V.doc = await pdfDoc(o, V.di); } catch (e) { $('#pvB').innerHTML = `<p class="empty">${navigator.onLine ? 'Plan konnte nicht geladen werden.' : 'Plan ist auf diesem Gerät noch nicht offline verfügbar.'}</p>`; return; }
  if (V.o !== o || V.di !== (di || 0)) return; pvBuild(page === -1 ? V.doc.numPages : V.page);
}
/* Zeile mit kleinen Vorschaubildern aller PDF des Objekts; Bilder erst laden, wenn sichtbar */
const TH = new Map(); let thIO = null, thRun = 0; const thQ = [];
function pvStrip(o) {
  const st = $('#pvR'), D = o.docs || []; st.hidden = D.length < 2; if (D.length < 2) return;
  if (st.dataset.o !== o.id + '|' + o.upd) { st.dataset.o = o.id + '|' + o.upd;
    const nf = favN(o), nur = nf && favNur();
    st.innerHTML = (nf ? `<button type="button" class="stfil${nur ? ' on' : ''}" data-fil aria-pressed="${!!nur}" title="${nur ? 'Alle PDF zeigen' : 'Nur die Favoriten zeigen'}">${STAR(true)}<span>${nur ? `Alle zeigen (${D.length})` : `Nur Favoriten (${nf})`}</span></button>` : '')
      + favOrder(o).map(i => { const x = D[i], k = o.id + '|' + i + '|' + (x.v || o.upd), u = TH.get(k), f = isFav(o, i); return `<button type="button" class="st${f ? ' fav' : ''}" data-st="${i}" data-k="${esc(k)}" title="${esc(x.titel || x.name)}"><span class="thi">${u ? `<img alt="" src="${u}">` : 'PDF'}</span><span class="stf" data-fav="${i}" role="button" aria-label="${f ? 'Stern entfernen' : 'Als Favorit markieren'}">${STAR(f)}</span><span class="stn">${esc(x.titel || x.name || 'Plan')}</span></button>`; }).join('');
    if (!thIO) thIO = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; thIO.unobserve(e.target); thQ.push({ o: V.o, i: +e.target.dataset.st, k: e.target.dataset.k }); thNext(); }), { rootMargin: '100px' });
    setTimeout(() => st.querySelectorAll('.st').forEach(b => { if (!TH.has(b.dataset.k)) thIO.observe(b); }), 50); }
  st.querySelectorAll('.st').forEach(b => b.classList.toggle('on', +b.dataset.st === V.di));
  const cur = st.querySelector('.st.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
}
async function thNext() {
  if (thRun >= 2 || !thQ.length) return; const j = thQ.shift(); if (!j.o || TH.has(j.k)) return thNext(); thRun++;
  try { const doc = await pdfDoc(j.o, j.i), pg = await doc.getPage(1), v = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(180 / v.width, 120 / v.height) });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise; const u = cv.toDataURL('image/jpeg', .8); cv.width = cv.height = 0; TH.set(j.k, u);
    document.querySelectorAll('#pvR [data-k]').forEach(b => { if (b.dataset.k === j.k) b.querySelector('.thi').innerHTML = `<img alt="" src="${u}">`; });
  } catch (e) {}
  thRun--; thNext();
}
$('#pvR').addEventListener('click', e => { if (!V.o) return;
  const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); return favSet(V.o, +f.dataset.fav); }
  if (e.target.closest('[data-fil]')) { LP.set('favnur', favNur() ? null : '1'); delete $('#pvR').dataset.o; pvStrip(V.o); if (V.doc) pvLabel();
    if (!favOrder(V.o).includes(V.di)) pvOpen(V.o.id, 1, favOrder(V.o)[0]); return; }   // aktuelles PDF ausgeblendet: erster Favorit
  const b = e.target.closest('[data-st]'); if (b) pvOpen(V.o.id, 1, +b.dataset.st); });
{ let sx = 0, sy = 0, one = false;
  $('#pvB').addEventListener('touchstart', e => { one = e.touches.length === 1; if (one) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  $('#pvB').addEventListener('touchend', e => { if (!one || e.touches.length || V.zoom > 1 || !V.doc) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) pvStep(dx < 0 ? 1 : -1); }, { passive: true }); }   // links/rechts = Seite, am Ende anderes PDF (vergrössert: verschieben)
$('#dPv').addEventListener('keydown', e => { if (!V.doc || e.target.closest('input,textarea,select') || e.altKey || e.ctrlKey || e.metaKey) return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && V.zoom <= 1) { e.preventDefault(); pvPdf(e.key === 'ArrowRight' ? 1 : -1); }
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown') && V.zoom <= 1) { e.preventDefault(); pvGo(V.page + (/Down/.test(e.key) ? 1 : -1), true); } });
// Wischen im grossen Plan: Seite für Seite, nach der letzten Seite nächstes PDF (Seite 1), rückwärts voriges PDF (letzte Seite)
function pvStep(dir) { if (!V.o || !V.doc) return; const n = V.page + dir;
  if (n >= 1 && n <= V.doc.numPages) return pvGo(n, true);
  const ord = favOrder(V.o), j = ord.indexOf(V.di), d = ord[j + dir]; if (j >= 0 && d != null) pvOpen(V.o.id, dir < 0 ? -1 : 1, d); }
function pvPdf(dir) { if (!V.o) return; const ord = favOrder(V.o), j = ord.indexOf(V.di), d = ord[j + dir]; if (j >= 0 && d != null) pvOpen(V.o.id, 1, d); }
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
  n = Math.min(Math.max(1, n), V.doc.numPages); const d = $(`#pvB .pvpg[data-n="${n}"]`);
  if (d) d.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }); V.page = n; pvLabel();
}
const pvSave = () => { if (V.o && V.doc && S.key) LP.set(pvKey(), JSON.stringify({ id: V.o.id, d: V.di || 0, page: V.page, t: Date.now() })); };
// Seite gleich merken (auch wenn man über «In Einsatzpläne» weggeht)
const pvNr = () => { const ord = favOrder(V.o), j = ord.indexOf(V.di); return ord.length < V.nd ? `★ ${j + 1} von ${ord.length}` : `PDF ${j + 1} von ${V.nd}`; };   // bei «Nur Favoriten»: Stelle unter den Favoriten
/* Leiste: «‹ PDF 1 von 3 ›» (Knöpfe/Pfeiltasten links/rechts = anderes PDF) und «˄ Seite 2 von 5 ˅» (hoch/runter = Seite); Wischen siehe pvStep */
const pvLabel = () => { const np = V.doc ? V.doc.numPages : 0, ord = V.o ? favOrder(V.o) : [], j = ord.indexOf(V.di), q = a => $(`#dPv [data-v="${a}"]`);
  $('#pvD').textContent = V.doc && V.nd > 1 ? pvNr() : ''; $('#pvNd').hidden = !V.doc || V.nd < 2;
  $('#pvP').textContent = V.doc ? `Seite ${V.page} von ${np}` : ''; $('#pvNp').hidden = !V.doc || np < 2;
  q('dprev').disabled = j < 1; q('dnext').disabled = j < 0 || j >= ord.length - 1; q('prev').disabled = V.page < 2; q('next').disabled = V.page >= np;
  pvSave(); };
// Aktuelle Seite = die Seite, die die Mitte des Fensters füllt
$('#pvB').addEventListener('scroll', () => {
  const B = $('#pvB'), r = B.getBoundingClientRect(), y = r.top + r.height / 3; let n = V.page;
  for (const d of B.querySelectorAll('.pvpg')) { const q = d.getBoundingClientRect(); if (q.top <= y && q.bottom >= y) { n = +d.dataset.n; break; } }
  if (n !== V.page) { V.page = n; pvLabel(); }
}, { passive: true });
$('#dPv').addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b) return; const a = b.dataset.v;
  if (a === 'prev') pvGo(V.page - 1, true); if (a === 'next') pvGo(V.page + 1, true);
  if (a === 'dprev' || a === 'dnext') pvPdf(a === 'dnext' ? 1 : -1);
  if (a === 'zin' || a === 'zout') pvZoomBtn(a === 'zin' ? 1.5 : 1 / 1.5);
  if (a === 'klein') $('#dPv').close();
  if (a === 'fav' && V.o) favSet(V.o, V.di);
});
$('#dPv').addEventListener('close', () => {
  if (V.io) V.io.disconnect(); $('#pvB').innerHTML = '';
  if (V.o && V.doc && S.key) { pvSave(); delete $('#docs').dataset.pv; renderDocs(); }
  V.o = null; V.doc = null; delete $('#pvR').dataset.o;
});

/* ---------- Bilder (App «Einsatzbilder») – Bastian 2026-12-22: Bilder im Einsatzleiter durchblättern ----------
   Ein Bild aufs Mal, ◀ ▶ oder wischen; antippen = Vollbild. Steht man auf dem neusten Bild, rückt es bei neuen Bildern mit.
   Im Feld zuerst das kleine Vorschaubild, das grosse Bild nur, wenn das Feld grösser ist oder im Vollbild. */
const BIL = { eid: null, fotos: [], i: -1, full: new Map(), lb: false, v: (() => { try { return localStorage.getItem('el-bi-ansicht') === 'raster' ? 'raster' : 'gross'; } catch (e) { return 'gross'; } })() };
/* Ansicht im Feld «Bilder» (Bastian 2026-12-23 «mehr Bilder anzeigen»): «Gross» = ein Bild, «Übersicht» = Kacheln, neustes zuerst */
const BI_SVG = { raster: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>',
  gross: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 17 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.6" fill="currentColor" stroke="none"/></svg>' };
const CAM_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.6l1.6-2.2h6.6L16.9 7h2.6A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/></svg>';
const VID_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="m15.5 10.5 6-3.5v10l-6-3.5z"/></svg>';
const QR_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M3 3h8v8H3V3zm2 2v4h4V5H5zm8-2h8v8h-8V3zm2 2v4h4V5h-4zM3 13h8v8H3v-8zm2 2v4h4v-4H5zm8-2h2v2h-2v-2zm4 0h4v2h-4v-2zm-4 4h4v4h-4v-4zm6 0h2v4h-4v-2h2v-2z"/></svg>';
function biVBtn() { const b = $('#biV'); if (!b) return; const z = BIL.v === 'raster' ? 'gross' : 'raster'; b.innerHTML = BI_SVG[z]; b.title = z === 'raster' ? 'Übersicht: mehrere Bilder' : 'Ein Bild gross'; b.setAttribute('aria-label', b.title); }
{ const h = document.querySelector('[data-feld="bilder"] > h2'), a = h && h.querySelector('a.btn');
  if (h && !$('#biV')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn biV'; b.id = 'biV'; h.insertBefore(b, a); }
  if (h && !$('#biQ')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn biV'; b.id = 'biQ'; b.innerHTML = QR_SVG; b.title = 'QR-Code: AdF laden Fotos per Handy hoch'; b.setAttribute('aria-label', b.title); h.insertBefore(b, $('#biV')); }
  if (h && !$('#biC')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn biV'; b.id = 'biC'; b.innerHTML = CAM_SVG; b.title = 'Foto aufnehmen: Kamera öffnen'; b.setAttribute('aria-label', b.title); h.insertBefore(b, $('#biQ')); }
  if (h && !$('#biVd')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn biV'; b.id = 'biVd'; b.innerHTML = VID_SVG; b.title = 'Video aufnehmen: Kamera öffnen'; b.setAttribute('aria-label', b.title); h.insertBefore(b, $('#biQ')); }
  if (!$('#biVf')) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*'; i.setAttribute('capture', 'environment'); i.id = 'biVf'; i.hidden = true; document.body.appendChild(i); }
  if (!$('#biCf')) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment'); i.id = 'biCf'; i.hidden = true; document.body.appendChild(i); }
  biVBtn();
  $('#biV').addEventListener('click', e => { e.stopPropagation(); BIL.v = BIL.v === 'raster' ? 'gross' : 'raster'; try { localStorage.setItem('el-bi-ansicht', BIL.v); } catch (x) {} biVBtn(); delete $('#bi').dataset.cur; renderBilder(); }); }
const biImg = d => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(d || '')) ? String(d) : '';
/* QR-Code zum Hochladen direkt im Feld «Bilder» (Bastian 2026-12-23): wie in der App «Einsatzbilder».
   Antippen öffnet das Hochladen (offen:true + Namensliste aus den Grunddaten, nur Vorname Name) und zeigt den Code gross.
   Gibt es zum Einsatz noch keine Einsatzbilder, wird der Bilder-Einsatz dabei angelegt (gleiche Felder wie in der App). */
const biKey = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
async function biNamen() {
  let d = null;
  try { const x = await F.getDoc(F.doc(fs, 'config', 'stammdaten')); d = x.exists() ? x.data() : null; } catch (e) {}
  if (!d || !d.init) { try { d = JSON.parse(localStorage.getItem('fw-stammdaten') || 'null'); } catch (e) {} }
  const l = d && d.init && Array.isArray(d.personen) ? d.personen.map(p => [p.vorname, p.name].filter(Boolean).join(' ').trim().slice(0, 60)).filter(Boolean) : [];
  return [...new Set(l)].slice(0, 500);
}
const biUp = id => new URL('../bilder/upload.html?e=' + encodeURIComponent(id), location.href).href;
function biQrDlg() {
  let d = $('#dBiQ'); if (d) return d;
  d = document.createElement('dialog'); d.id = 'dBiQ'; d.className = 'biqd'; d.setAttribute('aria-label', 'QR-Code Bilder hochladen');
  d.innerHTML = `<h3>Fotos hochladen per QR-Code</h3><div class="biqc" id="biQc"></div>
    <p class="mute" id="biQt">AdF scannen den Code mit dem Handy, geben einmal ihren Namen ein und können dann fotografieren oder Bilder aus der Galerie hochladen. Alles landet bei diesem Einsatz.</p>
    <div class="bt"><button type="button" data-q="stop">Hochladen beenden</button><button type="button" data-q="copy">Link kopieren</button><button type="button" class="pri" data-q="x">Schliessen</button></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', async e => { const b = e.target.closest('[data-q]'); if (e.target === d) return d.close(); if (!b) return;
    if (b.dataset.q === 'x') d.close();
    if (b.dataset.q === 'copy') { try { await navigator.clipboard.writeText(biUp(d.dataset.e)); msg('Link kopiert'); } catch (x) { msg(biUp(d.dataset.e)); } }
    if (b.dataset.q === 'stop') { F.updateDoc(F.doc(fs, 'bi_einsaetze', d.dataset.e), { offen: false, namen: [] }).then(() => msg('QR-Hochladen beendet')).catch(soft); d.close(); } });
  return d;
}
/* Bilder-Einsatz zum laufenden Einsatz holen oder anlegen (gleiche Felder wie in der App «Einsatzbilder»).
   offen = true: QR-Hochladen für die AdF öffnen (mit Namensliste). */
async function biEnsure(offen) {
  let id = BIL.eid || BIL.pend;
  const namen = offen ? await biNamen() : [];
  if (!id) { id = biKey(); BIL.pend = id; await F.setDoc(F.doc(fs, 'bi_einsaetze', id), { title: S.E.bez || 'Einsatz', ort: S.E.adr || '', el: S.E.el || '', fw: S.E.fw || 'fw-' + S.E.t, created: S.E.t || Date.now(), closed: false, offen: !!offen, namen }); }
  else if (offen) await F.updateDoc(F.doc(fs, 'bi_einsaetze', id), { offen: true, namen });
  return id;
}
/* Kamera-Knopf im Feld «Bilder» (Bastian 2026-12-24): ein Tipp öffnet direkt die Kamera des iPhones/iPads.
   Das Foto wird verkleinert und sofort zu den Einsatzbildern dieses Einsatzes gespeichert (wie in der App «Einsatzbilder»). */
async function biCam(files) {
  if (!files.length || !S.E || !S.user) return; if (!window.BI) return msg('Bildmodul nicht geladen');
  let id; try { id = await biEnsure(false); } catch (e) { return msg(navigator.onLine ? 'Foto konnte nicht gespeichert werden' : 'Offline – Einsatzbilder nicht erreichbar'); }
  let ok = 0;
  for (const f of files) {
    if (!/^image\//.test(f.type || 'image/')) { msg('Nur Fotos möglich'); continue; }
    try {
      msg('Foto wird gespeichert …');
      const im = await BI.prepare(f), parts = BI.parts(im.full), fid = BI.uid(), t = Date.now(), b = F.writeBatch(fs);
      b.set(F.doc(fs, 'bi_einsaetze', id, 'fotos', fid), { name: 'Bild ' + BI.stamp(t).replace('_', ' '), t, by: who(), w: im.w, h: im.h, n: parts.length, size: im.full.length, thumb: im.thumb, src: 'kp', uid: S.user.uid });
      parts.forEach((d, k) => b.set(F.doc(fs, 'bi_einsaetze', id, 'fotos', fid, 'chunks', String(k).padStart(3, '0')), { d }));
      b.commit().catch(soft); ok++;
    } catch (e) { msg('Foto konnte nicht gelesen werden'); }
  }
  if (ok) { msg(navigator.onLine ? '✓ Foto gespeichert' : 'Foto gespeichert – wird hochgeladen, sobald Internet da ist');
    jEntry(BI.jText(ok, 'mit der Kamera aufgenommen'), 'bilder'); }   // ins Journal (Bastian 2026-12-25), ein Eintrag pro Aufnahme
}
$('#biC').addEventListener('click', e => { e.stopPropagation();
  if (!S.E) return msg('Kein Einsatz geöffnet'); if (S.E.closed) return msg('Einsatz ist beendet – keine Fotos mehr');
  $('#biCf').click(); });
$('#biCf').addEventListener('change', e => { const fl = [...e.target.files]; e.target.value = ''; biCam(fl); });
/* Video-Knopf (Bastian 2026-12-24): ein Tipp öffnet die Kamera im Videomodus. Videos liegen im Firebase-Dateispeicher (Storage).
   Ist der noch nicht eingeschaltet, kommt nur die Meldung «im Aufbau» und die Kamera bleibt zu. */
function biInfo(titel, text, knoepfe) {
  let d = $('#dBiV'); if (!d) { d = document.createElement('dialog'); d.id = 'dBiV'; d.className = 'biqd'; document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d) d.close(); const b = e.target.closest('[data-v]'); if (!b) return; const f = d._k && d._k[+b.dataset.v]; d.close(); if (f && f.fn) f.fn(); }); }
  d._k = knoepfe || [{ t: 'OK', pri: true }];
  d.innerHTML = `<h3>${esc(titel)}</h3><p>${text}</p><div class="bt">${d._k.map((k, i) => `<button type="button" data-v="${i}"${k.pri ? ' class="pri"' : ''}>${esc(k.t)}</button>`).join('')}</div>`;
  d.showModal();
}
/* Baustellen-Zeichen 🚧 am Video-Knopf, solange Videos noch nicht freigeschaltet sind (Bastian 2026-12-25) */
function biVdMark() { const b = $('#biVd'); if (!b) return; const on = !!(window.BI && BI.VIDEO_FREI && BI._on === true); b.classList.toggle('bau', !on);
  b.innerHTML = VID_SVG + (on ? '' : '<span class="bauz" aria-hidden="true">🚧</span>');
  b.title = on ? 'Video aufnehmen: Kamera öffnen' : 'Video – im Aufbau'; b.setAttribute('aria-label', b.title); }
biVdMark();
$('#biVd').addEventListener('click', e => { e.stopPropagation();
  if (!S.E) return msg('Kein Einsatz geöffnet'); if (S.E.closed) return msg('Einsatz ist beendet – keine Videos mehr');
  if (window.BI && BI.VIDEO_FREI && BI._on === true) return $('#biVf').click();
  if (window.BI && BI.VIDEO_FREI && BI._on == null && navigator.onLine) { BI.vidOn(FAPP).then(biVdMark, biVdMark); return msg('Videospeicher wird geprüft – gleich nochmals tippen'); }
  biInfo('🚧 Video – im Aufbau', 'Videos aufnehmen ist vorbereitet, aber noch nicht eingeschaltet. Dafür braucht es zuerst den Dateispeicher bei Firebase. Bis dahin bitte Fotos machen (Kamera-Knopf daneben).');
});
$('#biVf').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) biVideo(f); });
async function biVideo(f) {
  if (!S.E || !S.user || !window.BI) return;
  const sichern = async () => { try { if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: 'Einsatzvideo' }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name || 'Einsatzvideo.mov'; a.click(); } } catch (x) {} };
  if (f.size > BI.VMAX) return biInfo('Video zu gross', `Das Video hat ${Math.round(f.size / 1048576)} MB, erlaubt sind höchstens ${Math.round(BI.VMAX / 1048576)} MB (etwa 3–5 Minuten). Bitte kürzer aufnehmen. Du kannst dieses Video auf dem Gerät sichern.`, [{ t: 'Auf dem Gerät sichern', fn: sichern }, { t: 'Schliessen', pri: true }]);
  let id; try { id = await biEnsure(false); } catch (x) { return biInfo('Video nicht gespeichert', 'Die Einsatzbilder sind gerade nicht erreichbar. Sichere das Video auf dem Gerät, damit es nicht verloren geht.', [{ t: 'Auf dem Gerät sichern', fn: sichern, pri: true }, { t: 'Nochmals versuchen', fn: () => biVideo(f) }]); }
  const fid = BI.uid(), t = Date.now(); let last = -1;
  try {
    msg('Video wird vorbereitet …');
    const th = await BI.vidThumb(f);
    const up = await BI.vidUpload(FAPP, id, fid, f, x => { const pc = Math.floor(x * 100); if (pc !== last) { last = pc; msg(`Video wird hochgeladen … ${pc} % – App offen lassen`); } });
    await F.setDoc(F.doc(fs, 'bi_einsaetze', id, 'fotos', fid), { name: 'Video ' + BI.stamp(t).replace('_', ' '), t, by: who(), w: th.w, h: th.h, n: 0, size: f.size, thumb: th.thumb, src: 'kp', uid: S.user.uid, typ: 'video', pfad: up.pfad, url: up.url, dauer: th.dauer, mime: f.type || '' });
    msg('✓ Video gespeichert'); jEntry('Video aufgenommen' + (th.dauer ? ' (' + BI.dauer(th.dauer) + ')' : ''), 'bilder');
  } catch (x) {
    biInfo('Video nicht hochgeladen', (navigator.onLine ? 'Das Hochladen hat nicht geklappt.' : 'Kein Internet.') + ' Sichere das Video auf dem Gerät, damit es nicht verloren geht, oder versuche es nochmals.', [{ t: 'Auf dem Gerät sichern', fn: sichern, pri: true }, { t: 'Nochmals versuchen', fn: () => biVideo(f) }]);
  }
}
async function biQr() {
  if (!S.E) return; if (S.E.closed) return msg('Einsatz ist beendet – kein Hochladen mehr');
  if (!window.qrcode) return msg('QR-Modul nicht geladen');
  let id;
  try { id = await biEnsure(true); } catch (e) { return msg('QR-Code konnte nicht geöffnet werden'); }
  const d = biQrDlg(), q = qrcode(0, 'M'); q.addData(biUp(id)); q.make();
  d.dataset.e = id; $('#biQc').innerHTML = q.createSvgTag(7, 2); d.showModal();
}
$('#biQ').addEventListener('click', e => { e.stopPropagation(); biQr(); });
function biSet(list) {
  const last = BIL.i < 0 || BIL.i >= BIL.fotos.length - 1, cur = BIL.fotos[BIL.i] && BIL.fotos[BIL.i].id;
  BIL.fotos = list;
  const k = cur ? list.findIndex(x => x.id === cur) : -1;
  BIL.i = !list.length ? -1 : (last || k < 0) ? list.length - 1 : k;   // auf dem neusten: mitrücken
  renderBilder(); if (BIL.lb) biLb();
  renderElwz();
  if (window.FWFelder) FWFelder.mark('bilder', list.length ? list[list.length - 1].id + '|' + list.length : '');
}
async function biFull(p) {
  if (BIL.full.has(p.id)) return BIL.full.get(p.id);
  const pr = (async () => { const C = F.collection(fs, 'bi_einsaetze', BIL.eid, 'fotos', p.id, 'chunks');
    let q; try { q = await F.getDocsFromCache(C); if (q.size < (p.n || 1)) throw 0; } catch (e) { q = await F.getDocs(C); }
    const b64 = [...q.docs].sort((a, b) => a.id.localeCompare(b.id)).map(d => d.data().d).join('');
    if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) throw new Error('leer'); return 'data:image/jpeg;base64,' + b64; })();
  BIL.full.set(p.id, pr); pr.catch(() => BIL.full.delete(p.id)); return pr;
}
const BI_isV = p => !!p && p.typ === 'video';
const biCap = p => `${BIL.i + 1} / ${BIL.fotos.length} · ${hm(p.t)}${BI_isV(p) ? ' · ▶ Video' + (p.dauer && window.BI ? ' ' + BI.dauer(p.dauer) : '') : ''}${p.by ? ' · ' + esc(p.by) : ''}`;
function renderBilder() {
  const el = $('#bi'); if (!el) return; const n = BIL.fotos.length; $('#biN').textContent = n ? '(' + n + ')' : '';
  if (!n && S.lade.has('bi')) { if (el.dataset.cur !== 'lade') { el.dataset.cur = 'lade'; el.innerHTML = '<p class="empty">Bilder werden geladen …</p>'; } return; }
  if (!n) { delete el.dataset.cur; el.innerHTML = `<p class="empty">Noch keine Bilder zu diesem Einsatz.<br><a class="btn" href="../bilder/" style="margin-top:8px">Bild hinzufügen</a></p>`; return; }
  el.classList.toggle('raster', BIL.v === 'raster');
  if (BIL.v === 'raster') {   // Kacheln: nur kleine Vorschaubilder, gross erst beim Antippen
    const sig = 'R|' + BIL.fotos.map(x => x.id).join(',');
    if (el.dataset.cur !== sig) { el.dataset.cur = sig;
      el.innerHTML = `<div class="bigr">${BIL.fotos.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => `<button type="button" class="bik" data-bk="${i}" title="${esc(x.name || 'Bild')}"><img alt="" src="${esc(biImg(x.thumb))}"><span>${hm(x.t)}</span></button>`).join('')}</div>`; }
    return;
  }
  const p = BIL.fotos[BIL.i];
  if (el.dataset.cur !== p.id + '|' + n) {
    el.dataset.cur = p.id + '|' + n;
    el.innerHTML = `<button type="button" class="bist" data-b="lb" title="Gross anzeigen"><img id="biImg" alt="${esc(p.name || 'Bild')}" src="${esc(biImg(p.thumb))}"></button>
      <button type="button" class="bia l" data-b="prev" aria-label="Bild zurück"${BIL.i <= 0 ? ' disabled' : ''}>‹</button><button type="button" class="bia r" data-b="next" aria-label="Bild vor"${BIL.i >= n - 1 ? ' disabled' : ''}>›</button>
      <div class="bicap"><b>${esc(p.name || '')}</b><small>${biCap(p)}</small></div>`;
  }
  const box = el.querySelector('.bist');
  if (box && !BI_isV(p) && (box.clientWidth > 340 || box.clientHeight > 340)) biFull(p).then(u => { const im = $('#biImg'); if (im && BIL.fotos[BIL.i] === p) im.src = u; }).catch(() => {});
}
function biGo(d) { const n = BIL.fotos.length; if (!n) return; const j = Math.min(n - 1, Math.max(0, BIL.i + d)); if (j === BIL.i) return; BIL.i = j; renderBilder(); if (BIL.lb) biLb(); }
$('#bi').addEventListener('click', e => { const k = e.target.closest('[data-bk]'); if (k) { BIL.i = +k.dataset.bk; BIL.lb = true; $('#dBi').showModal(); biLb(); return; } const b = e.target.closest('[data-b]'); if (!b || b.disabled) return;
  if (b.dataset.b === 'prev') biGo(-1); if (b.dataset.b === 'next') biGo(1); if (b.dataset.b === 'lb' && BIL.i >= 0) { BIL.lb = true; $('#dBi').showModal(); biLb(); } });
// wischen (Finger): nach links = nächstes Bild
function biSwipe(el) {
  let x0 = null, y0 = 0;
  el.addEventListener('pointerdown', e => { el._sw = false; if ((window.FWFelder && FWFelder.editing) || el.classList.contains('raster')) return; x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { biGo(dx < 0 ? 1 : -1); el._sw = true; } });
  el.addEventListener('click', e => { if (el._sw) { el._sw = false; e.stopPropagation(); e.preventDefault(); } }, true);   // Wischen ist kein Antippen
}
biSwipe($('#bi')); biSwipe($('#biLbS'));
if (window.ResizeObserver) { let t = null; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(renderBilder, 200); }).observe($('#bi')); }
async function biLb() {
  const p = BIL.fotos[BIL.i]; if (!p) return $('#dBi').close();
  $('#biLbT').innerHTML = `${esc(p.name || 'Bild')}<small>${hm(p.t)}${p.by ? ' · ' + esc(p.by) : ''}</small>`; $('#biLbC').textContent = `Bild ${BIL.i + 1}/${BIL.fotos.length}`;
  $('#biLbP').disabled = $('#biLbP2').disabled = BIL.i <= 0; $('#biLbN').disabled = $('#biLbN2').disabled = BIL.i >= BIL.fotos.length - 1;
  biStrip();
  const im = $('#biLbI'), vv = $('#biLbV'); vv.pause(); vv.hidden = !BI_isV(p); im.hidden = BI_isV(p);
  if (BI_isV(p)) { const u = window.BI ? BI.vidUrl(p) : ''; vv.poster = biImg(p.thumb); if (vv.dataset.id !== p.id) { vv.dataset.id = p.id; u ? vv.src = u : vv.removeAttribute('src'); }
    $('#biLbL').hidden = !!u; $('#biLbL').textContent = 'Video nicht verfügbar'; return; }
  im.src = biImg(p.thumb); $('#biLbL').hidden = false; $('#biLbL').textContent = 'Grosses Bild wird geladen …';
  try { const u = await biFull(p); if (BIL.fotos[BIL.i] === p) { im.src = u; $('#biLbL').hidden = true; } } catch (e) { $('#biLbL').textContent = navigator.onLine ? 'Grosses Bild nicht verfügbar' : 'Offline – nur Vorschau'; }
  const nx = BIL.fotos[BIL.i + 1]; if (nx && !BI_isV(nx)) biFull(nx).catch(() => {});   // nächstes schon holen
}
$('#biLbP').onclick = $('#biLbP2').onclick = () => biGo(-1); $('#biLbN').onclick = $('#biLbN2').onclick = () => biGo(1);
/* Zeile mit allen Vorschaubildern (wie bei den Plänen); aktuelles weiss umrandet, antippen = dieses Bild */
function biStrip() {
  const st = $('#biR'), sig = BIL.fotos.map(x => x.id).join(',');
  if (st.dataset.s !== sig) { st.dataset.s = sig;
    st.innerHTML = BIL.fotos.map((x, i) => `<button type="button" class="st" data-bi="${i}" title="${esc(x.name || 'Bild')}"><span class="thi"><img class="ph" alt="" src="${esc(biImg(x.thumb))}"></span><span>${i + 1} · ${hm(x.t)}</span></button>`).join(''); }
  st.querySelectorAll('.st').forEach(b => b.classList.toggle('on', +b.dataset.bi === BIL.i));
  const cur = st.querySelector('.st.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
}
$('#biR').addEventListener('click', e => { const b = e.target.closest('[data-bi]'); if (b) { BIL.i = +b.dataset.bi; renderBilder(); biLb(); } });
$('#dBi').addEventListener('close', () => { BIL.lb = false; $('#biLbI').removeAttribute('src'); const v = $('#biLbV'); v.pause(); v.removeAttribute('src'); v.load(); delete v.dataset.id; });
addEventListener('keydown', e => { if (!BIL.lb) return; if (e.key === 'ArrowLeft') biGo(-1); if (e.key === 'ArrowRight') biGo(1); });

/* ---------- Mittel ----------
   Läuft ein Mehrfachereignis: dessen Stand (Status pro Fahrzeug, AdF verfügbar/im Einsatz).
   Sonst: Mittelübersicht aus dem Einsatzjournal (shared/fwmittel.js) – Fahrzeuge abgehakt + eingerückte AdF. */
// Zahlen neben dem Titel, sichtbar wenn das Feld zugeklappt ist; «–» = eingerückte AdF noch nicht erfasst
function miZahl(adf, fz) { const n = $('#miN'); if (!n) return; n.hidden = false; n.innerHTML = `<i>${adf == null ? '–' : adf} AdF /</i> <i>${fz} ${fz === 1 ? 'Fahrzeug' : 'Fahrzeuge'}</i>`; }
function renderMittel() {
  const el = $('#mittel'); if (!S.E) return;
  $('#aMf').hidden = !S.mf; $('#bMi').hidden = false;   // Partner & Externe bleiben auch bei Mehrfachereignis erfassbar
  if (!S.mf) {
    if (!window.FWMittel) { el.innerHTML = '<p class="empty">Mittelübersicht nicht verfügbar.</p>'; return; }
    const m = S.jm || {}, L = FWMittel.liste(m), s = FWMittel.sum(m); miZahl(s.adf, s.n);
    el.innerHTML = `<button type="button" class="mib" id="miOpen" title="Antippen: Fahrzeuge abhaken, eingerückte AdF eintragen"><div class="sums"><div><span>AdF eingerückt</span><b>${s.adf == null ? '–' : s.adf}</b></div><div><span>Fahrzeuge im Einsatz</span><b>${s.n}${s.total ? '/' + s.total : ''}</b></div></div>
      <div class="mtl">${L.length ? L.map(f => `<span class="${f.ein ? 'ein' : 'frei'}" title="${f.ein ? 'im Einsatz' : 'nicht im Einsatz'}${f.st ? ' · Status vom Maschinisten' : ''}">${f.ein ? '✓ ' : ''}${esc(f.name)}${f.st && FWMittel.stLab && (f.ein || f.st === 'bereit') ? ` · ${esc(FWMittel.stLab(f.st))} ${hm(f.stT)}` : ''}</span>`).join('') : '<span class="frei">Keine Fahrzeuge in den Einstellungen erfasst</span>'}</div>${miEx(s)}</button>`;
    FWMittel.render();
    return;
  }
  const ms = S.stamm ? FWStamm.mfMittel(S.stamm) : Array.isArray(S.mfSet.mittel) ? S.mfSet.mittel : [], ps = Array.isArray(S.mfSet.personal) ? S.mfSet.personal : [];
  const r = id => S.mfRes.find(x => x.id === id) || { status: 'verfuegbar' };
  const pc = s => S.mfRes.filter(x => x.kind === 'p' && x.status === s).length;
  const lab = x => x.status === 'verfuegbar' && x.unterwegs ? 'rueck' : x.status;
  miZahl(pc('einsatz'), ms.filter(m => r(m.id).status === 'einsatz').length);
  el.innerHTML = `<p class="mute" style="margin:0 0 6px">${esc(S.mf.name || 'Mehrfachereignis')}</p><div class="sums"><div><span>AdF verfügbar</span><b>${pc('verfuegbar')}</b></div><div><span>Im Einsatz</span><b>${pc('einsatz')}</b></div><div><span>Fahrzeuge frei</span><b>${ms.filter(m => r(m.id).status === 'verfuegbar').length}/${ms.length}</b></div></div>
    <div class="mtl">${ms.map(m => { const x = r(m.id); return `<span class="${lab(x)}" title="${esc({ verfuegbar: 'verfügbar', einsatz: 'im Einsatz', rueck: 'Rückfahrt', belassen: 'vor Ort belassen', ausser: 'ausser Betrieb' }[lab(x)] || x.status)}">${esc(m.name)}</span>`; }).join('')}</div>${window.FWMittel ? miEx(FWMittel.sum(S.jm || {})) : ''}${mfVor()}`;
  $('#aMf').href = '../mehrfach/';
  if (window.FWMittel) FWMittel.render();
  void ps;
}
/* Partner & Externe (Nachbarwehren, Rettung, Polizei …) – auch bei laufendem Mehrfachereignis aus der Mittelübersicht */
function miEx(s) {
  if (!s || !s.exN) return '';
  return `<p class="mute" style="margin:8px 0 4px;font-size:12px;font-weight:700;letter-spacing:.05em">PARTNER &amp; EXTERNE</p><div class="mtl">${s.ex.map(x => `<span class="ein">✓ ${esc(FWMittel.exTxt(x))}</span>`).join('')}</div>`;
}
/* Vor dem Mehrfachereignis im Journal abgehakt (bleibt gespeichert, gilt wieder nach Abschluss des Mehrfachereignisses) */
function mfVor() {
  if (!window.FWMittel || !S.jm) return '';
  const s = FWMittel.sum(S.jm), t = [s.n ? s.fz.join(', ') : '', s.adf != null ? s.adf + ' AdF' : ''].filter(Boolean).join(' · ');
  return t ? `<p class="mute" style="margin:6px 0 0;font-size:13px">Vor dem Mehrfachereignis im Journal: ${esc(t)}</p>` : '';
}
function miOpen() {
  if (!S.E || !S.key || !window.FWMittel) return;
  const key = S.key;
  FWMittel.open({ mittel: () => (S.key === key && S.jm) || {}, who,
    put: p => { jEnsure(); F.setDoc(F.doc(fs, 'journale', key), { mittel: p }, { merge: true }).catch(fail); },
    mf: () => S.mf ? FWMittel.mfStand(S.mf, S.mfRes, S.stamm, S.mfSet) : null,
    may: () => FWMittel.darf(), closed: () => !!(S.E && S.E.closed), msg });
}
$('#bMi').onclick = miOpen;
addEventListener('fw-mittel', e => { if (S.E && window.FWMittel) { e.preventDefault(); miOpen(); } });   // Schnellwahl «Mittel»
$('#mittel').addEventListener('click', e => { if (e.target.closest('#miOpen')) miOpen(); });

/* ---------- Alarmstufe / Nachaufgebot (shared/fwnach.js) ----------
   Gleiche Daten wie App «Alarmstufe» und Einsatzjournal: journale/{key}.nach, Aufgebot im Journal, Wehr als «aufgeboten» bei den Mitteln. */
function renderNach() {
  const el = $('#nach'); if (!S.E || !el || !window.FWNach) return;
  const s = FWNach.sum(S.jn || {}), L = s.L.filter(x => x.st !== 'ab');
  el.innerHTML = `<button type="button" class="mib" id="naOpen" title="Antippen: Alarmstufe erhöhen oder einzeln nachalarmieren"><div class="sums"><div><span class="sr">Alarmstufe</span><b class="nast">${esc(s.alle || 'Keine Erhöhung')}</b></div><div><span>nachalarmiert</span><b>${s.n}</b></div></div>
    <div class="mtl">${L.map(x => `<span class="${x.st === 'vor' ? 'ein' : 'auf'}">${x.st === 'vor' ? '✓ ' : ''}${esc(x.name)} · ${x.st === 'vor' ? 'vor Ort' : 'aufgeboten ' + hm(x.t)}</span>`).join('') || '<span class="frei">Noch niemand nachalarmiert</span>'}</div><span class="naGo">${S.E.closed ? 'Ansehen' : 'Erhöhen / Nachalarmieren'} →</span></button>`;
  const nn = $('#naN'); if (nn) { nn.hidden = false; nn.innerHTML = `<i class="${s.alle ? 'hoch' : ''}">${esc(s.alle || 'Keine Erhöhung')}</i>${s.n ? ` <i>· ${s.n} nachalarmiert</i>` : ''}`; }   // auch zugeklappt sichtbar (Meldung Tester 2026-12-31)
  if (window.FWFelder) FWFelder.mark('alarm', s.stufe + '|' + s.L.map(x => x.st).join(''));
  FWNach.render();
}
function naOpen() {
  if (!S.E || !S.key || !window.FWNach) return;
  const key = S.key;
  FWNach.open({ nach: () => (S.key === key && S.jn) || {}, mittel: () => (S.key === key && S.jm) || {}, who,
    put: p => { jEnsure(); F.setDoc(F.doc(fs, 'journale', key), p, { merge: true }).catch(fail); },
    entry: (text, prio) => jEntry(text, 'alarmstufe', prio),
    info: () => ({ bez: [S.E.bez, S.E.stufe].filter(Boolean).join(' · '), adr: S.E.adr || '', el: S.E.el || '' }),
    may: () => FWNach.darf(), closed: () => !!(S.E && S.E.closed), msg,
    teilen: name => { location.href = FWNach.teilenHref(name); } });
}
/* Rückmeldungen auf «Einsatzdaten teilen» (shared/fwrueck.js): Auftrag erhalten, gemeldete Fahrzeuge → Mittel + Journal */
function rueckStart() {
  if (!window.FWRueck || !S.key || !S.E) return;
  const key = S.key;
  FWRueck.start({ F, fs, fw: S.E.fw || 'fw-' + key.slice(2), mittel: () => (S.key === key && S.jm) || {},
    putMittel: p => { jEnsure(); return F.setDoc(F.doc(fs, 'journale', key), { mittel: p }, { merge: true }).catch(soft); },
    entry: (id, t, text, wer) => { jEnsure(); return F.setDoc(F.doc(fs, 'journale', key, 'eintraege', id), { id, t, text, src: 'teilen', who: wer || 'Einsatzdaten teilen', dev: NAME, created: t }); },
    may: () => !(S.E && S.E.closed) && (!window.FWMittel || FWMittel.darf()) });
}
if (window.FWRueck) FWRueck.onChange(() => { renderMittel(); renderNach(); });
$('#nach').addEventListener('click', e => { if (e.target.closest('#naOpen')) naOpen(); });

/* ---------- Lage-Karte ---------- */
/* Schild unten links: «● Live» (grün, verbunden) oder «● Offline · Stand hh:mm» (grau). Ob das zeichnende Gerät verbunden ist,
   weiss der Einsatzleiter nicht – grün heisst nur: dieses Gerät bekommt Änderungen sofort (Bastian 2026-12-22). */
function lkInfoRender() {
  if (!lkInfo) return;
  const live = S.lkLive && navigator.onLine;
  lkInfo.innerHTML = '<i class="dot' + (live ? ' on' : '') + '"></i>' + (live ? 'Live' : 'Offline') + (S.lk ? (live ? '' : ' · Stand ' + hm(S.lk.t)) : ' · noch keine Lageskizze');
  lkInfo.classList.toggle('live', live); lkInfo.title = S.lk ? 'Lageskizze, zuletzt geändert ' + hm(S.lk.t) : '';
}
addEventListener('online', () => lkInfoRender()); addEventListener('offline', () => { S.lkLive = false; lkInfoRender(); });
let map = null, lay = null, mapReset = false, lkFit = false, lkInfo = null;
// Namensschild der Pläne nur mit Maus (auf iPad/iPhone stand es beim Antippen im Weg, wie in Einsatzpläne PR #197)
const HOVER = matchMedia('(hover: hover) and (pointer: fine)').matches;
const tipP = (l, o) => HOVER ? l.bindTooltip(o.name) : l;
/* Wind: gezeichneter Pfeil in der Kartenecke (statt Zeichen auf der Skizze, das auf iPhone/iPad wie ein Emoji aussah).
   Pfeil zeigt, wohin der Wind weht (wie der Pfeil im roten Kopf). */
let windEl = null;
function windBox() {
  if (!windEl) return; if (!S.wx) { windEl.hidden = true; return; } windEl.hidden = false;
  const d = DIRS[Math.round(S.wx.dir / 45) % 8];
  windEl.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="transform:rotate(${Math.round(S.wx.dir)}deg)"><path d="M12 3v15" stroke="#1557c0" stroke-width="3" stroke-linecap="round"/><path d="M6 13l6 7 6-7" fill="none" stroke="#1557c0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span><b>Wind</b> ${Math.round(S.wx.v)} km/h aus ${d}</span>`;
  windEl.title = `Wind aus ${d}, Böen ${Math.round(S.wx.g)} km/h`;
}
function drawMap() {
  if (!S.E || !window.L) return;
  if (!map) { map = L.map('map', { zoomControl: true, attributionControl: false }).setView((window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905]), window.FWPlattform ? FWPlattform.zoom(14) : 14);
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20 }).addTo(map); // Luftbild (Bastian 2026-12-22)
    lay = L.layerGroup().addTo(map);
    if (window.FWKarte) FWKarte.wisch(map);   // iPad: ein Finger scrollt die Seite, zwei Finger bewegen die Lage (Bastian 2026-12-25)
    // Werkleitungen (Wasser / Hydranten, Gas) vom Geoportal, einzeln einblendbar, nur anzeigen (shared/fwwerk.js)
    if (window.FWWerk) FWWerk.control(map, { app: FU ? 'fu' : ASO ? 'aso' : 'einsatzleiter',
      klick: ev => !(ev.originalEvent && ev.originalEvent.target && ev.originalEvent.target.closest && ev.originalEvent.target.closest('path,.leaflet-marker-icon,.leaflet-control')) });
    if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize()).observe($('#map'));   // Feld grösser / kleiner
    map.on('zoomend', () => { if (S.lk || S.ap) drawMap(); });   // Symbole der Skizze wachsen mit dem Zoom
    const Info = L.Control.extend({ onAdd: () => { lkInfo = L.DomUtil.create('div', 'lkInfo'); return lkInfo; } });
    new Info({ position: 'bottomleft' }).addTo(map);
    const Wind = L.Control.extend({ onAdd: () => { windEl = L.DomUtil.create('div', 'lkWind'); windEl.hidden = true; return windEl; } });
    new Wind({ position: 'topright' }).addTo(map); }
  lay.clearLayers();
  for (const o of curPlans()) {
    if (o.geo === 'linie' && o.pts.length > 1) tipP(L.polyline(o.pts, { color: '#fff', weight: 5, opacity: .85 }), o).addTo(lay);
    else if (o.geo === 'flaeche' && o.pts.length > 2) tipP(L.polygon(o.pts, { color: '#fff', weight: 2, fillOpacity: .08 }), o).addTo(lay);
    else if (o.lat != null) tipP(L.circle([o.lat, o.lng], { radius: window.FWPlattform ? FWPlattform.planR(o) : (o.radius || 100), color: '#fff', weight: 2, fillOpacity: .08 }), o).addTo(lay);
  }
  windBox();
  const LT = window.LAGE_TYPEN, sk = lkDraw();
  if (sk && LT) LT.drawReadOnly(L, map, lay, sk, { noPin: S.E.lat != null });
  lkInfoRender();
  if (sk && LT && lkFit) { const b = LT.bounds(sk); if (b) { if (S.E.lat != null) { b[0] = [Math.min(b[0][0], S.E.lat), Math.min(b[0][1], S.E.lng)]; b[1] = [Math.max(b[1][0], S.E.lat), Math.max(b[1][1], S.E.lng)]; }
    map.fitBounds(b, { padding: [24, 24], maxZoom: 18 }); lkFit = false; mapReset = false; } }
  const pz = sk ? 18 : 26;   // mit Skizze kleiner, damit sie sichtbar bleibt
  if (S.E.lat != null) {
    L.marker([S.E.lat, S.E.lng], { icon: L.divIcon({ className: '', html: `<div style="width:${pz}px;height:${pz}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:${sk ? 2 : 3}px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>`, iconSize: [pz, pz], iconAnchor: [pz / 2, pz] }) }).addTo(lay);
    if (mapReset) { map.setView([S.E.lat, S.E.lng], 16); mapReset = false; }
  }
  setTimeout(() => map.invalidateSize(), 50);
}

/* ---------- Absprachepunkte (Bastian 2026-12-22) ----------
   Feld mit den 6 Absprachepunkten nach FKS: Symbol, Bezeichnung, Adresse oder «noch nicht gesetzt».
   Antippen öffnet eine Karte, auf der man NUR diese 6 Punkte setzen, verschieben oder entfernen kann.
   Es sind dieselben Punkte wie in der Lageskizze der Lagekarte: Der Einsatzleiter schreibt seine Änderung nach
   «journale/{id}/lage/ap», die Lagekarte übernimmt sie in die Skizze (LAGE_TYPEN.applyAP) und sendet die Skizze zurück.
   Bis dahin zeigt der Einsatzleiter seine Änderung selbst an (gleiche Regel). Pro Art zählt der erste Punkt der Skizze. */
const AP_FLD = 'ap';
/* Skizze + Absprachepunkte aus dem Einsatzleiter zusammen (oder null, wenn beides fehlt) */
function lkDraw(pend) {
  const LT = window.LAGE_TYPEN; if (!LT) return S.lk && S.lk.dr;
  if (!S.lk && !S.ap && !pend) return null;
  const d = JSON.parse(JSON.stringify(S.lk && S.lk.dr ? { symbols: S.lk.dr.symbols || [], lines: S.lk.dr.lines || [], circles: S.lk.dr.circles || [], measures: S.lk.dr.measures || [], pin: S.lk.dr.pin || null } : { symbols: [], lines: [] }));
  const apT = Object.assign({}, S.lk && S.lk.apT);
  if (S.ap) LT.applyAP(d, S.ap, apT);
  if (pend) LT.applyAP(d, pend, {});
  return d;
}
/* Stand pro Art: { id, nr, name, ll:[lat,lng] | pts:[[lat,lng]…], adr, von, bis } */
function apStand(pend) {
  const LT = window.LAGE_TYPEN; if (!LT) return [];
  const d = lkDraw(pend) || { symbols: [], lines: [] }, apT = (S.lk && S.lk.apT) || {};
  return LT.SYMBOL_TYPES.map(t => {
    const r = { id: t.id, nr: t.nr, name: t.name, t };
    const e = (pend && pend[t.id]) || (S.ap && S.ap[t.id] && S.ap[t.id].t > (apT[t.id] || 0) ? S.ap[t.id] : null);   // Angabe des Einsatzleiters gilt noch
    if (t.id === 'rettungsachse') {
      const l = d.lines.find(x => x.typeId === 'rettungsachse');
      if (l && l.points.length > 1) { r.pts = l.points.map(q => [q.latitude, q.longitude]); if (e && !e.del) { r.von = e.von; r.bis = e.bis; } }
    } else {
      const s = d.symbols.find(x => x.typeId === t.id);
      if (s && s.coordinate) { r.ll = [s.coordinate.latitude, s.coordinate.longitude]; if (e && !e.del && e.lat === r.ll[0] && e.lng === r.ll[1]) r.adr = e.adr; }
    }
    r.n = t.id === 'rettungsachse' ? d.lines.filter(x => x.typeId === 'rettungsachse').length : d.symbols.filter(x => x.typeId === t.id).length;
    return r;
  });
}
/* Adressen: einmal pro Ort fragen (swisstopo), Ergebnis merken */
const apAdr = {};
const llKey = ll => ll[0].toFixed(5) + ',' + ll[1].toFixed(5);
function adrOf(ll, cb) {
  if (!ll || !window.LAGE_TYPEN) return null;
  const k = llKey(ll); if (k in apAdr) return apAdr[k];
  LAGE_TYPEN.addressAt(ll[0], ll[1]).then(a => { if (a) { apAdr[k] = a; cb && cb(); } else if (cb) { apAdr[k] = ''; cb(); setTimeout(() => { if (apAdr[k] === '') delete apAdr[k]; }, 60000); } });
  return undefined;   // wird gesucht
}
const coordTxt = ll => ll[0].toFixed(5) + ', ' + ll[1].toFixed(5);
function adrTxt(ll, known, cb) {
  if (known) return known;
  const a = adrOf(ll, cb);
  return a === undefined ? 'Adresse wird gesucht …' : (a || 'Koordinaten ' + coordTxt(ll));
}
const apIcon = (t, px) => `<span class="apI">${LAGE_TYPEN.svgDoc(t, px)}</span>`;
let apRT = 0;
function renderAp() {
  const box = $('#ap'); if (!box || !S.E || !window.LAGE_TYPEN) return;
  const st = apStand(), zu = !!S.E.closed, re = () => { clearTimeout(apRT); apRT = setTimeout(renderAp, 50); };
  const n = st.filter(r => r.ll || r.pts).length;
  $('#apN').textContent = n + '/6'; $('#apN').title = n + ' von 6 gesetzt';
  // Fehlt noch etwas: «Auf Karte setzen»; alle 6 gesetzt oder Einsatz beendet: «Auf Karte ansehen» (Bastian 2026-12-22)
  const ans = zu || n === 6; $('#apSet').textContent = ans ? 'Auf Karte ansehen' : 'Auf Karte setzen'; $('#apSet').dataset.v = ans ? '1' : '';
  box.innerHTML = st.map(r => {
    let info, cls = '';
    if (r.pts) {
      const a = r.pts[0], b = r.pts[r.pts.length - 1];
      info = `<span class="apA"><em>Von</em> ${esc(adrTxt(a, r.von, re))}</span><span class="apA"><em>Bis</em> ${esc(adrTxt(b, r.bis, re))}</span>`;
    } else if (r.ll) info = `<span class="apA">${esc(adrTxt(r.ll, r.adr, re))}</span>`;
    else { info = `<span class="apA apNo">noch nicht gesetzt</span>`; cls = ' leer'; }
    const mehr = r.n > 1 ? ` <small class="apM">${r.n}× in der Skizze</small>` : '';
    const gesetzt = !!(r.ll || r.pts);
    return `<div class="apR${cls}" role="button" tabindex="0" data-ap="${r.id}"${gesetzt ? ' data-v="1"' : ''}${zu && !gesetzt ? ' aria-disabled="true"' : ''}>${apIcon(r.t, 30)}<span class="apT"><b>${r.nr} ${esc(r.name)}${mehr}</b>${info}</span>${zu ? '' : `<button type="button" class="apGo" data-go="${r.id}">${gesetzt ? 'Ändern' : 'Setzen'}</button>`}</div>`;
  }).join('');
  if (window.FWFelder) FWFelder.mark(AP_FLD, st.map(r => r.ll ? llKey(r.ll) : r.pts ? r.pts.length + llKey(r.pts[0]) : '-').join('|'));
}
// «Setzen»/«Ändern» = Karte zum Bearbeiten; Zeile eines gesetzten Punkts antippen = Punkt auf der Karte ansehen
function apRowTap(e) {
  const g = e.target.closest('[data-go]'); if (g) return apOpen(g.dataset.go);
  const b = e.target.closest('[data-ap]'); if (!b || b.getAttribute('aria-disabled')) return;
  if (b.dataset.v) apOpen(b.dataset.ap, true, true); else if (!(S.E && S.E.closed)) apOpen(b.dataset.ap);
}
$('#ap').addEventListener('click', apRowTap);
$('#ap').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-ap]')) { e.preventDefault(); apRowTap(e); } });
// Schnellansicht «Schadenplatzorganisation» (Bild aus dem Wiki, gleiche wie in der Lagekarte; Bastian 2027-01-01)
if ($('#apHb')) $('#apHb').addEventListener('click', () => { if (window.FWHilfsbild) FWHilfsbild.oeffnen({ F, fs, angemeldet: !!(S.user && !S.user.isAnonymous), titel: FWHilfsbild.TITEL, wiki: '../wiki/' }); });
$('#apSet').addEventListener('click', () => { const st = apStand(), f = st.find(r => !r.ll && !r.pts);
  if ($('#apSet').dataset.v) apOpen(st[0] && st[0].id, true); else apOpen(f ? f.id : st[0] && st[0].id); });

/* Karte zum Setzen: nur die 6 Absprachepunkte. Antippen setzt bzw. verschiebt den gewählten Punkt (Symbol ziehen geht auch),
   bei der Rettungsachse fügt jedes Antippen einen Punkt an. «Speichern» schreibt alles auf einmal. */
const AE = { map: null, lay: null, sel: null, pend: {}, axNew: false, key: null, view: false };
/* view = nur ansehen (Antippen verschiebt nichts, «Ändern» wechselt bewusst ins Bearbeiten); nah = auf diesen Punkt zoomen */
function apOpen(id, view, nah) {
  if (!S.E || !window.L || !window.LAGE_TYPEN) return;
  if (S.E.closed) view = true;
  AE.sel = id; AE.pend = {}; AE.axNew = false; AE.key = S.key; AE.view = !!view;
  const dlg = $('#dAp'); dlg.showModal();
  if (!AE.map) {
    AE.map = L.map('apMap', { zoomControl: true, attributionControl: false, doubleClickZoom: false });
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20 }).addTo(AE.map);
    AE.lay = L.layerGroup().addTo(AE.map);
    if (window.FWKarte) FWKarte.wisch(AE.map);
    AE.map.on('click', e => { if (!AE.view) apTap(e.latlng); });
    AE.map.on('zoomend', apDraw);
  }
  AE.map.invalidateSize();
  // Ausschnitt: beim Ansehen die 6 Punkte (oder der angetippte), sonst Einsatzort ganz nah bzw. alle Einträge
  const st0 = apStand(), cur0 = st0.find(r => r.id === id);
  const apB = () => { const p = []; st0.forEach(r => { if (r.ll) p.push(r.ll); if (r.pts) p.push(...r.pts); }); if (S.E.lat != null) p.push([S.E.lat, S.E.lng]);
    return p.length ? [[Math.min(...p.map(x => x[0])), Math.min(...p.map(x => x[1]))], [Math.max(...p.map(x => x[0])), Math.max(...p.map(x => x[1]))]] : null; };
  const d = lkDraw(), b = d && LAGE_TYPEN.bounds(d);
  if (view && nah && cur0 && (cur0.ll || cur0.pts)) { if (cur0.ll) AE.map.setView(cur0.ll, 18); else AE.map.fitBounds(cur0.pts, { padding: [50, 50], maxZoom: 18 }); }
  else if (view && apB()) AE.map.fitBounds(apB(), { padding: [50, 50], maxZoom: 18 });
  else if (S.E.lat != null) {
    if (b) { b[0] = [Math.min(b[0][0], S.E.lat), Math.min(b[0][1], S.E.lng)]; b[1] = [Math.max(b[1][0], S.E.lat), Math.max(b[1][1], S.E.lng)]; AE.map.fitBounds(b, { padding: [40, 40], maxZoom: 18 }); }
    else AE.map.setView([S.E.lat, S.E.lng], 18);
  } else if (b) AE.map.fitBounds(b, { padding: [40, 40], maxZoom: 18 });
  else AE.map.setView(window.FWPlattform ? FWPlattform.home([47.4655, 9.5905]) : [47.4655, 9.5905], 16);
  setTimeout(() => AE.map.invalidateSize(), 60);
  apUi();
}
const apCur = () => apStand(AE.pend).find(r => r.id === AE.sel);
function apTap(ll) {
  if (!AE.sel) return;
  const e = { t: Date.now(), by: who(), del: false };
  if (AE.sel === 'rettungsachse') {
    const cur = AE.pend.rettungsachse && !AE.pend.rettungsachse.del ? AE.pend.rettungsachse.pts || [] : [];
    const pts = (AE.axNew ? cur : []).concat([[ll.lat, ll.lng]]); AE.axNew = true;   // erster Tipp beginnt eine neue Achse
    AE.pend.rettungsachse = { ...e, pts };
  } else AE.pend[AE.sel] = { ...e, lat: ll.lat, lng: ll.lng, z: Math.round(AE.map.getZoom()) };
  apUi();
}
function apDraw() {
  if (!AE.map) return; const LT = LAGE_TYPEN; AE.lay.clearLayers();
  // übrige Skizze nur zur Orientierung (ohne die 6 Punkte)
  const d = lkDraw(AE.pend) || { symbols: [], lines: [] };
  const rest = { symbols: d.symbols.filter(s => !LT.AP_IDS.includes(s.typeId)), lines: d.lines.filter(l => l.typeId !== 'rettungsachse'), circles: d.circles, measures: d.measures, pin: d.pin };
  LT.drawReadOnly(L, AE.map, AE.lay, rest, { noPin: S.E.lat != null });
  if (S.E.lat != null) L.marker([S.E.lat, S.E.lng], { interactive: false, icon: L.divIcon({ className: '', html: '<div style="width:20px;height:20px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>', iconSize: [20, 20], iconAnchor: [10, 20] }) }).addTo(AE.lay);
  apStand(AE.pend).forEach(r => {
    const on = r.id === AE.sel;
    if (r.pts) {
      L.polyline(r.pts, { interactive: false, color: '#fff', weight: 11, lineCap: 'round', lineJoin: 'round' }).addTo(AE.lay);
      L.polyline(r.pts, { interactive: false, color: LT.RA_GREEN, weight: 6, dashArray: '14 10', lineCap: 'round', lineJoin: 'round' }).addTo(AE.lay);
      LT.axisDecor(L, AE.map, AE.lay, r.pts, LT.RA_GREEN);   // R und Pfeile: Richtung zum letzten Punkt
      if (on) r.pts.forEach((q, i) => L.circleMarker(q, { interactive: false, radius: 7, color: '#fff', weight: 2, fillColor: i === r.pts.length - 1 ? '#f2b705' : LT.RA_GREEN, fillOpacity: 1 }).addTo(AE.lay));
      const m = r.pts[Math.floor((r.pts.length - 1) / 2)];
      L.marker(m, { interactive: !on, icon: L.divIcon({ className: '', html: `<div class="apMk${on ? ' on' : ''}">${LT.svgDoc(r.t, 30)}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] }) })
        .on('click', () => { AE.sel = r.id; AE.axNew = false; apUi(); }).addTo(AE.lay);
    } else if (on && AE.pend.rettungsachse && AE.pend.rettungsachse.pts && AE.pend.rettungsachse.pts.length === 1) {
      L.circleMarker(AE.pend.rettungsachse.pts[0], { interactive: false, radius: 8, color: '#fff', weight: 2, fillColor: '#f2b705', fillOpacity: 1 }).addTo(AE.lay);
    }
    if (!r.ll) return;
    const mk = L.marker(r.ll, { draggable: !AE.view, autoPan: true, zIndexOffset: on ? 1000 : 0, icon: L.divIcon({ className: '', html: `<div class="apMk${on ? ' on' : ''}">${LT.svgDoc(r.t, 30)}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] }) });
    mk.on('click', () => { AE.sel = r.id; apUi(); });
    mk.on('dragend', () => { AE.sel = r.id; const p = mk.getLatLng(); AE.pend[r.id] = { t: Date.now(), by: who(), del: false, lat: p.lat, lng: p.lng, z: Math.round(AE.map.getZoom()) }; apUi(); });
    mk.addTo(AE.lay);
  });
}
function apUi() {
  const LT = LAGE_TYPEN, st = apStand(AE.pend), r = st.find(x => x.id === AE.sel), ax = AE.sel === 'rettungsachse';
  $('#apChips').innerHTML = st.map(x => `<button type="button" data-s="${x.id}" class="${x.id === AE.sel ? 'on' : ''}${x.ll || x.pts ? ' ok' : ''}" title="${esc(x.name)}">${apIcon(x.t, 26)}<span>${x.nr}<i> ${esc(x.name)}</i></span></button>`).join('');
  const nP = ax && AE.pend.rettungsachse && !AE.pend.rettungsachse.del ? (AE.pend.rettungsachse.pts || []).length : 0;
  let hint;
  if (ax) hint = AE.axNew ? (nP < 2 ? 'Nächsten Punkt der Rettungsachse antippen (mindestens 2).' : `${nP} Punkte · weitere antippen oder «Speichern».`) : (r && r.pts ? 'Antippen beginnt eine neue Rettungsachse (Punkt für Punkt, von der Strasse zum Einsatzort).' : 'Rettungsachse Punkt für Punkt antippen, von der Strasse zum Einsatzort.');
  else hint = r && r.ll ? `Antippen oder Symbol ziehen verschiebt «${r.name}».` : `Auf die Karte tippen, um «${r ? r.name : ''}» zu setzen.`;
  if (AE.view) hint = S.E && S.E.closed ? 'Einsatz beendet – nur ansehen.' : 'Nur ansehen. Zum Setzen oder Verschieben «Ändern» antippen.';
  $('#apHint').textContent = hint;
  $('#apTitle').textContent = AE.view ? 'Absprachepunkte' : 'Absprachepunkte setzen';
  $('#apEdit').hidden = !AE.view || !!(S.E && S.E.closed); $('#apSave').hidden = AE.view; $('#apCancel').textContent = ZURUECK;
  const re = () => { clearTimeout(apUi.t); apUi.t = setTimeout(() => { if ($('#dAp').open) apUiAdr(); }, 30); };
  apUi.re = re; apUiAdr();
  $('#apUndo').hidden = AE.view || !(ax && AE.axNew && nP > 0);
  $('#apDel').hidden = AE.view || !(r && (r.ll || r.pts));
  if (Object.keys(AE.pend).length) $('#apSave').textContent = 'Speichern';
  $('#apSave').disabled = !Object.keys(AE.pend).length || (AE.pend.rettungsachse && !AE.pend.rettungsachse.del && (AE.pend.rettungsachse.pts || []).length < 2 && Object.keys(AE.pend).length === 1);
  apDraw();
}
function apUiAdr() {
  const r = apCur(), re = apUi.re; let t = '';
  if (r && r.pts) t = 'Von ' + adrTxt(r.pts[0], r.von, re) + ' · Bis ' + adrTxt(r.pts[r.pts.length - 1], r.bis, re);
  else if (r && r.ll) t = adrTxt(r.ll, r.adr, re);
  $('#apAdr').textContent = t ? (r.nr + ' ' + r.name + ': ' + t) : '';
}
$('#apChips').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; AE.sel = b.dataset.s; AE.axNew = AE.sel === 'rettungsachse' && !!(AE.pend.rettungsachse && !AE.pend.rettungsachse.del && AE.pend.rettungsachse.pts); apUi();
  if (AE.view) { const r = apCur(); if (r && r.ll) AE.map.setView(r.ll, Math.max(AE.map.getZoom(), 17)); else if (r && r.pts) AE.map.fitBounds(r.pts, { padding: [50, 50], maxZoom: 18 }); } });
$('#apUndo').onclick = () => { const p = AE.pend.rettungsachse; if (!p || !p.pts) return; p.pts = p.pts.slice(0, -1); p.t = Date.now(); if (!p.pts.length) { delete AE.pend.rettungsachse; AE.axNew = false; } apUi(); };
$('#apDel').onclick = () => { if (!AE.sel) return; AE.pend[AE.sel] = { t: Date.now(), by: who(), del: true }; AE.axNew = false; apUi(); };
// «Zurück zum Einsatzleiter»: Ist noch etwas nicht gespeichert, zuerst nachfragen (Bastian 2026-12-23)
function apZurueck() {
  if (Object.keys(AE.pend).length && !confirm('Es gibt noch nicht gespeicherte Absprachepunkte.\n\nOK = verwerfen und ' + (NEBEN ? 'zurück zur Übersicht' : 'zurück zum Einsatzleiter') + '\nAbbrechen = hier bleiben (dann «Speichern» antippen)')) return;
  $('#dAp').close();
}
$('#apCancel').onclick = apZurueck;
$('#dAp').addEventListener('cancel', e => { e.preventDefault(); apZurueck(); });   // Esc-Taste
$('#apEdit').onclick = () => { if (S.E && S.E.closed) return; AE.view = false; apUi(); };
$('#dAp').addEventListener('close', () => { AE.pend = {}; });
$('#apSave').onclick = async () => {
  const key = AE.key, pend = AE.pend; if (!key || key !== S.key || !Object.keys(pend).length) return;
  const LT = LAGE_TYPEN, btn = $('#apSave'); btn.disabled = true; btn.textContent = 'Speichert …';
  try {
  const out = {}, log = [];
  for (const id of Object.keys(pend)) {
    const e = { ...pend[id] }, t = LT.SYMBOL_TYPES.find(x => x.id === id);
    if (id === 'rettungsachse' && !e.del) {
      if (!e.pts || e.pts.length < 2) continue;
      const [a, b] = await Promise.all([LT.addressAt(e.pts[0][0], e.pts[0][1]), LT.addressAt(e.pts[e.pts.length - 1][0], e.pts[e.pts.length - 1][1])]);
      e.von = a || ''; e.bis = b || '';
      log.push(`${t.name}: von ${a || coordTxt(e.pts[0])} bis ${b || coordTxt(e.pts[e.pts.length - 1])}`);
      e.pts = e.pts.map(q => ({ la: q[0], lo: q[1] }));   // Firestore: keine Listen in Listen (sonst bricht das Speichern ab)
    } else if (!e.del) {
      e.adr = (await LT.addressAt(e.lat, e.lng)) || '';
      log.push(`${t.name}: ${e.adr || coordTxt([e.lat, e.lng])}`);
    } else log.push(`${t.name} entfernt`);
    out[id] = e;
  }
  const ids = Object.keys(out);
  if (ids.length) {
    // mergeFields: jeder Punkt wird als Ganzes ersetzt, die anderen bleiben unberührt (zwei Geräte gleichzeitig)
    const t = Date.now(); S.ap = { ...(S.ap || {}), ...out };
    F.setDoc(F.doc(fs, 'journale', key, 'lage', 'ap'), { p: out, t }, { mergeFields: ids.map(id => 'p.' + id).concat('t') }).catch(fail);
    log.forEach(x => jEntry('Absprachepunkt ' + x));
    msg(ids.length === 1 ? 'Absprachepunkt gespeichert' : ids.length + ' Absprachepunkte gespeichert');
  }
  } catch (err) {
    console.error('Absprachepunkte speichern', err);
    btn.textContent = 'Speichern'; btn.disabled = false;
    $('#apHint').textContent = 'Speichern hat nicht geklappt – bitte nochmals «Speichern» antippen.'; return;
  }
  // Fenster bleibt offen (Bastian 2026-12-23: weiter setzen ohne neu öffnen); zurück nur mit «Zurück zum Einsatzleiter»
  AE.pend = {}; AE.axNew = false; btn.textContent = 'Speichern';
  renderAp(); drawMap(); apUi();
  $('#apHint').textContent = '✓ Gespeichert. Weitere Punkte setzen oder «' + ZURUECK + '».';
  btn.textContent = '✓ Gespeichert'; clearTimeout(apUi.ok); apUi.ok = setTimeout(() => { if (btn.textContent === '✓ Gespeichert') btn.textContent = 'Speichern'; }, 2500);
};

/* ---------- Wind und Wetter (Open-Meteo, ohne Schlüssel) ---------- */
const DIRS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
async function wetter() {
  if (!S.E) return; const la = S.E.lat ?? 47.4667, lo = S.E.lng ?? 9.5667;
  try {
    const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation&timezone=Europe%2FZurich`).then(r => { if (!r.ok) throw 0; return r.json(); });
    const c = w.current; S.wx = { dir: c.wind_direction_10m, v: c.wind_speed_10m, g: c.wind_gusts_10m, t: c.temperature_2m };
    $('#wxA').style.transform = `rotate(${c.wind_direction_10m}deg)`; $('#wxA').textContent = '↓';
    $('#wxV').textContent = `${Math.round(c.wind_speed_10m)} km/h aus ${DIRS[Math.round(c.wind_direction_10m / 45) % 8]}`;
    $('#wxD').textContent = `Böen ${Math.round(c.wind_gusts_10m)} km/h · ${Math.round(c.temperature_2m)} °C${c.precipitation > 0 ? ' · Niederschlag' : ''}`;
    $('#wx').hidden = false; drawMap();
  } catch (e) { /* ohne Wetter weiter */ }
}
setInterval(wetter, 10 * 60000);

/* ---------- Führungsrhythmus ---------- */
const RH = [5, 10, 15, 20, 30];
/* Standard-Intervall für neue Einsätze: Einstellungen › Apps › Einsatzleiter › Führungsrhythmus (config/einsatzleiter { rh }), ohne Eintrag 10 Min.
   Auf dem Gerät gemerkt (el-rhdef), damit es auch offline beim Eröffnen stimmt. Laufende Einsätze behalten ihr Intervall. */
function rhDef() { const v = LP.get('rhdef'); return v !== null && [...RH, 0].includes(+v) ? +v : 10; }
function rhTick() {
  if (!S.E) return; const r = S.E.rh || { int: rhDef(), last: S.E.t }, b = $('#bRh');
  if (!r.int) { b.classList.remove('due'); $('#rhT').textContent = 'aus'; return; }
  const left = Math.round(((r.last || S.E.t) + r.int * 60000 - Date.now()) / 1000), a = Math.abs(left);
  $('#rhT').textContent = (left < 0 ? '+' : '') + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
  b.firstElementChild.textContent = left < 0 ? 'Lage fällig' : 'Lage in'; b.classList.toggle('due', left < 0 && !S.E.closed);
}
setInterval(rhTick, 1000);
let rhInt = 10;
const renderRhInt = () => { $('#rhInt').innerHTML = [...RH, 0].map(n => `<button type="button" data-n="${n}" class="${rhInt === n ? 'on' : ''}">${n ? n + ' Min.' : 'Aus'}</button>`).join(''); };
$('#bRh').onclick = () => { if (!S.E) return; rhInt = (S.E.rh || {}).int ?? rhDef(); renderRhInt(); $('#dRh').querySelector('form').reset(); $('#dRh').showModal(); };
$('#rhInt').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { rhInt = +b.dataset.n; renderRhInt(); } });
$('#dRh').addEventListener('close', () => {
  if ($('#dRh').returnValue !== 'ok' || !S.E) return; const t = $('#dRh').querySelector('[name=txt]').value.trim();
  upd({ rh: { int: rhInt, last: Date.now() } }); jEntry('Lagebeurteilung' + (t ? ': ' + t : ' erfolgt') + (rhInt ? ` (nächste in ${rhInt} Min.)` : ''), 'text');
});

/* ---------- Rapporte (Bastian 2026-12-23): Abspracherapport, 1. Lagerapport, 2. Lagerapport … mit Uhrzeit ----------
   Gespeichert im Einsatz: el_einsaetze.rap = [{ id, art, t (Zeitpunkt in ms), ort, by, j (schon im Journal) }].
   Kein Abhaken: Ist die Uhrzeit erreicht, kommt der Rapport von selbst ins Journal (feste ID «rap-<id>», also nur einmal,
   auch bei mehreren offenen Geräten; war zur Uhrzeit kein Gerät offen, wird er beim nächsten Öffnen nachgetragen).
   Findet er nicht statt: vorher löschen (kein Journaleintrag). Wird er erst nachher gelöscht, steht «hat nicht stattgefunden» im Journal.
   Der nächste Rapport steht im roten Kopf (feste Uhrzeit, weisser Rahmen) und auf dem ELW-Bildschirm.
   Getrennt vom Führungsrhythmus («Lage in» = Countdown bis zur nächsten Lagebeurteilung des Einsatzleiters). */
const RP_BALD = 5 * 60000, RP_LAUF = 15 * 60000;
const rapList = () => (S.E && Array.isArray(S.E.rap) ? S.E.rap : []).filter(r => r && r.id && r.t).slice().sort((a, b) => a.t - b.t);
const rpNext = () => { const now = Date.now(); return rapList().find(r => r.t + RP_LAUF > now) || null; };
const rpZu = r => { const now = Date.now(); return r.t <= now ? (r.t + RP_LAUF > now ? 'lauf' : 'vorbei') : r.t - now <= RP_BALD ? 'bald' : ''; };
const rpWann = r => { const z = rpZu(r), m = Math.ceil((r.t - Date.now()) / 60000);
  return z === 'lauf' ? 'läuft' : z === 'vorbei' ? '✓ im Journal' : m < 60 ? 'in ' + m + ' Min.' : 'in ' + Math.floor(m / 60) + ' h ' + pad(m % 60); };
const rpJText = r => `${r.art} ${hm(r.t)}${r.ort ? ' · ' + r.ort : ''}`;
function renderRap() {
  if (!S.E) return; const L = rapList();
  const rows = L.length ? `<div class="rpl">${L.map(r => { const z = rpZu(r);
    return `<button type="button" class="rpr ${z}" data-rp="${esc(r.id)}"><time>${hm(r.t)}${tagD(r.t) ? `<small>${tagD(r.t)}</small>` : ''}</time><span class="tx">${esc(r.art)}${r.ort ? `<small>${esc(r.ort)}</small>` : ''}</span><span class="st">${rpWann(r)}</span></button>`; }).join('')}</div>`
    : '<p class="empty">Noch kein Rapport geplant.</p>';
  $('#rp').innerHTML = rows; $('#rpL').innerHTML = rows;
  const ro = !!S.E.closed; $('#rpAdd').hidden = ro; $('#rpAdd2').hidden = ro;
  const n = rpNext(), b = $('#bRp');
  // ohne geplanten Rapport bleibt der Knopf als «Rapport +» (so kann auch der Einsatzleiter ohne Feld einen planen)
  b.hidden = !n && ro; b.className = 'rp' + (n ? ' ' + rpZu(n) : ' leer');
  if (n) { $('#rpHL').textContent = n.art; $('#rpHT').textContent = rpZu(n) === 'lauf' ? 'jetzt' : hm(n.t); b.title = 'Nächster Rapport: ' + rpJText(n) + ' (' + rpWann(n) + ')'; }
  else { $('#rpHL').textContent = 'Rapport'; $('#rpHT').textContent = '+'; b.title = 'Rapport planen'; }
  if (window.FWFelder && FWFelder.kurz) FWFelder.kurz('rapporte', n ? kz(rpZu(n) === 'lauf' ? 'jetzt' : hm(n.t), n.art + ' · ' + rpWann(n), rpZu(n) === 'lauf') : '');
  rpJournal();
}
// Erreichte Rapporte ins Journal (Zeit = geplante Uhrzeit). Nur einmal: feste ID + Merker j im Einsatz.
// Autor (Bastian 2026-12-29): wer auf «Rapport starten» tippt (rpStartJ, Merker js). Startet ihn niemand von Hand,
// kommt der Eintrag zur Uhrzeit von selbst mit «System»; ein späterer Start von Hand ersetzt ihn (gleiche ID).
function rpJournal() {
  if (!S.E || S.E.closed || !S.key) return;
  const now = Date.now(), faellig = rapList().filter(r => r.t <= now && !r.j && !r.js); if (!faellig.length) return;
  jEnsure();
  faellig.forEach(r => F.setDoc(F.doc(fs, 'journale', S.key, 'eintraege', 'rap-' + r.id), { id: 'rap-' + r.id, t: r.t, text: 'Rapport: ' + rpJText(r), src: 'rapport', who: 'System', dev: NAME, created: r.t }).catch(soft));
  const ids = new Set(faellig.map(r => r.id));
  upd({ rap: (S.E.rap || []).map(r => r && ids.has(r.id) ? { ...r, j: true } : r) });
}
setInterval(() => { if (S.E) renderRap(); }, 15000);

/* ---------- Feld «ELW-Bildschirm»: zentrale Steuerung (Bastian 2026-12-23) ----------
   «Ich will als FU entweder den Rapport darauf starten, die Standardanzeige aufzeigen oder auch nur einzelne Felder wie Lageskizze, Bilder.»
   Standard = kein elwz; ein Feld gross = el_einsaetze.elwz { art:'feld', feld, bild, upd, by }; Rapport = rplive (wie App «Rapporte», gleicher Zustand dort).
   Welche Felder es gibt und wie der Bildschirm sie zeigt: shared/fwelw.js (ZFELDER) und elw/anzeige.js. */
let ezSig = '';
const ezDarf = () => { try { return !window.FWZugriff || FWZugriff.allows(FWZugriff.read(), 'elw'); } catch (e) { return true; } };
const ezRp = () => { try { return !window.FWZugriff || FWZugriff.darf('rapport', 'zeigen'); } catch (e) { return true; } };
const ezFolien = id => { const f = S.E && S.E.rpf && S.E.rpf[id] && S.E.rpf[id].folien; return window.FWRapport ? FWRapport.sichtbar(f || []) : []; };
let ezWahl = '';
function renderElwz() {
  const el = $('#elwz'); if (!el || !S.E || !window.FWElw) return;
  const E = S.E, ro = !!E.closed, lv = E.rplive && E.rplive.id ? E.rplive : null, z = !lv && FWElw.zeigt(E), L = rapList();
  const rap = lv && L.find(r => r.id === lv.id), nF = lv ? ezFolien(lv.id).length : 0;
  const fotos = BIL.fotos || [], bi = z && z.feld === 'bilder' ? (z.bild ? fotos.findIndex(x => x.id === z.bild) : -1) : -1, biI = bi >= 0 ? bi : fotos.length - 1;
  const cfg = S.elwCfg, fest = cfg && cfg.einsatz && cfg.einsatz !== 'auto' && cfg.einsatz !== S.key, kein = cfg && !cfg.key;
  if (!L.some(r => r.id === ezWahl)) ezWahl = (rpNext() || L[L.length - 1] || {}).id || '';
  const sig = JSON.stringify([E.rplive, E.elwz, ro, L.map(r => [r.id, r.art, r.t]), nF, fotos.length, fotos[biI] && fotos[biI].id, fest, kein, ezWahl]);
  if (sig === ezSig) return; ezSig = sig;
  const zf = z && FWElw.ZFELDER.find(f => f.id === z.feld);
  const jetzt = lv ? `Rapport «${esc(rap ? rap.art : 'Rapport')}» · Folie ${Math.min(nF, (lv.idx || 0) + 1)}/${nF}` : zf ? 'Nur ' + esc(zf.name) + (z.feld === 'bilder' && fotos.length ? ` · Bild ${biI + 1}/${fotos.length}${z.bild ? '' : ' (immer das neuste)'}` : '') : 'Standardanzeige';
  const may = ezDarf() && !ro, mrp = may && ezRp();
  const chip = (id, name, on) => `<button type="button" class="ezc${on ? ' on' : ''}" data-ez="${id}"${may ? '' : ' disabled'}>${esc(name)}</button>`;
  el.innerHTML = `<div class="ezs${lv || zf ? ' an' : ''}"><span>Zeigt jetzt</span><b>${jetzt}</b></div>
    ${kein ? '<p class="ezh">Für den Bildschirm ist noch kein Link erstellt (Kachel «Einsatzdisplay ELW»).</p>' : fest ? '<p class="ezh">Der Bildschirm ist in «Einsatzdisplay ELW» fest auf einen anderen Einsatz eingestellt.</p>' : ''}
    <div class="ezl">${chip('std', 'Standard', !lv && !zf)}${FWElw.ZFELDER.map(f => chip(f.id, f.name, zf && zf.id === f.id)).join('')}</div>
    ${z && z.feld === 'bilder' && fotos.length ? `<div class="ezr"><button type="button" class="btn" data-ezb="-1"${biI <= 0 ? ' disabled' : ''} aria-label="Bild zurück">‹</button><span>Bild ${biI + 1} / ${fotos.length}</span><button type="button" class="btn" data-ezb="1"${biI >= fotos.length - 1 ? ' disabled' : ''} aria-label="Bild weiter">›</button><button type="button" class="btn${z.bild ? '' : ' on'}" data-ezb="neu">Immer das neuste</button></div>` : ''}
    <div class="ezr rp">${lv ? `<button type="button" class="btn" data-ezr="-1"${!mrp || (lv.idx || 0) <= 0 ? ' disabled' : ''}>◀</button><span>Folie ${Math.min(nF, (lv.idx || 0) + 1)} / ${nF}</span><button type="button" class="btn" data-ezr="1"${!mrp || (lv.idx || 0) >= nF - 1 ? ' disabled' : ''}>▶</button><button type="button" class="btn" data-ezr="ende"${mrp ? '' : ' disabled'}>Rapport beenden</button>`
      : L.length ? `<select id="ezSel" aria-label="Rapport wählen"${mrp ? '' : ' disabled'}>${L.map(r => `<option value="${esc(r.id)}"${r.id === ezWahl ? ' selected' : ''}>${hm(r.t)} ${esc(r.art)}</option>`).join('')}</select><button type="button" class="btn" data-ezr="start"${mrp ? '' : ' disabled'}>Rapport zeigen</button>`
      : '<span class="mute">Kein Rapport geplant.</span>'}<a class="btn" href="../rapport/${lv ? '#r=' + encodeURIComponent(lv.id) : ''}">Folien</a></div>`;
  if (window.FWFelder && FWFelder.kurz) FWFelder.kurz('elwz', kz('ELW', jetzt.replace(/<[^>]+>/g, ''), !!(lv || zf)));
}
// Schnellwahl «ELW» (fu/#elw): Feld einblenden, aufklappen und hinscrollen
function ezHash() { if (location.hash !== '#elw' || !window.FWFelder || !FWFelder.zeige) return; FWFelder.zeige('elwz'); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
addEventListener('hashchange', ezHash); setTimeout(ezHash, 800);
function ezSet(args) { if (!S.key || !ezDarf()) return; F.updateDoc(F.doc(fs, 'el_einsaetze', S.key), ...args, 'upd', Date.now()).catch(fail); }
$('#elwz') && $('#elwz').addEventListener('change', e => { if (e.target.id === 'ezSel') { ezWahl = e.target.value; } });
$('#elwz') && $('#elwz').addEventListener('click', e => {
  const c = e.target.closest('[data-ez],[data-ezb],[data-ezr]'); if (!c || c.disabled || !S.E || S.E.closed) return;
  const now = Date.now(), z = FWElw.zeigt(S.E), lv = S.E.rplive && S.E.rplive.id ? S.E.rplive : null;
  if (c.dataset.ez) {
    if (c.dataset.ez === 'std') return ezSet(['elwz', F.deleteField(), 'rplive', F.deleteField()]);
    return ezSet(['elwz', { art: 'feld', feld: c.dataset.ez, bild: null, upd: now, by: who() }, 'rplive', F.deleteField()]);
  }
  if (c.dataset.ezb && z) {
    const L = BIL.fotos || []; if (c.dataset.ezb === 'neu') return ezSet(['elwz', { ...z, bild: null, upd: now }]);
    const i = z.bild ? L.findIndex(x => x.id === z.bild) : L.length - 1, j = Math.max(0, Math.min(L.length - 1, (i < 0 ? L.length - 1 : i) + +c.dataset.ezb));
    return L[j] && ezSet(['elwz', { ...z, bild: j === L.length - 1 && !z.bild ? null : L[j].id, upd: now }]);
  }
  const r = c.dataset.ezr; if (!r || !ezRp()) return;
  if (r === 'start') {
    const R = rapList().find(x => x.id === (ezWahl || ($('#ezSel') || {}).value)); if (!R) return;
    const args = ['rplive', { id: R.id, idx: 0, start: now, by: who(), upd: now }, 'elwz', F.deleteField()];
    // Erster Start von Hand: Journaleintrag mit dem Namen dieser Person (ersetzt einen schon gekommenen «System»-Eintrag)
    if (!R.js) { jEnsure(); F.setDoc(F.doc(fs, 'journale', S.key, 'eintraege', 'rap-' + R.id), { id: 'rap-' + R.id, t: now, text: 'Rapport: ' + rpJText(R), src: 'rapport', who: who(), dev: NAME, created: now }).catch(soft);
      args.push('rap', (S.E.rap || []).map(x => x && x.id === R.id ? { ...x, j: true, js: true } : x)); }
    // Noch keine Folien vorbereitet: Vorschlag aus der Vorlage (wie in der App «Rapporte»)
    if (!ezFolien(R.id).length && window.FWRapport) args.push(new F.FieldPath('rpf', R.id), { folien: FWRapport.neu(R.art), upd: now, by: who() });
    return ezSet(args);
  }
  if (!lv) return;
  if (r === 'ende') return ezSet(['rplive', F.deleteField()]);
  const n = ezFolien(lv.id).length, i = Math.max(0, Math.min(n - 1, (lv.idx || 0) + +r));
  if (i !== (lv.idx || 0)) ezSet(['rplive', { ...lv, idx: i, upd: now }]);
});

const RP = { id: null, art: '' };
function rpArtChips() {
  const nr = rapList().filter(r => /lagerapport/i.test(r.art)).length + 1, cur = $('#dRp [name=art]').value;
  const arts = ['Abspracherapport', nr + '. Lagerapport', 'Schlussrapport'];
  $('#rpArt').innerHTML = arts.map(a => `<button type="button" data-a="${esc(a)}" class="${cur === a ? 'on' : ''}">${esc(a)}</button>`).join('');
}
function rpOpen(id) {
  if (!S.E) return; const r = id ? rapList().find(x => x.id === id) : null, f = $('#dRp').querySelector('form');
  if (!r && S.E.closed) return;
  f.reset(); RP.id = r ? r.id : null;
  const vorbei = !!r && r.t <= Date.now(), ro = !!S.E.closed;
  $('#rpDT').textContent = r ? (vorbei ? 'Rapport ' + hm(r.t) : 'Rapport ändern') : 'Rapport planen';
  if (r) { f.art.value = r.art; f.zeit.value = hm(r.t); f.ort.value = r.ort || ''; }
  else { const nr = rapList().filter(x => /lagerapport/i.test(x.art)).length; f.art.value = nr || rapList().some(x => /absprache/i.test(x.art)) ? (nr + 1) + '. Lagerapport' : 'Abspracherapport';
    const d = new Date(Date.now() + 30 * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); f.zeit.value = hm(d); }
  [f.art, f.zeit, f.ort].forEach(i => { i.disabled = vorbei || ro; });
  $('#rpArt').hidden = vorbei || ro; rpArtChips();
  $('#rpOk').hidden = vorbei || ro; $('#rpDel').hidden = !r || ro;
  // Folien vorbereiten / präsentieren in der App «Rapporte» (gleicher Rapport)
  const fol = $('#rpFol'), zOk = (() => { try { return !window.FWZugriff || FWZugriff.allows(FWZugriff.read(), 'rapport'); } catch (e) { return true; } })();
  fol.hidden = !r || !zOk; if (r) fol.href = '../rapport/#r=' + encodeURIComponent(r.id);
  $('#rpDH').textContent = ro ? 'Einsatz beendet – nur ansehen.' : vorbei ? 'Dieser Rapport steht schon im Journal. Hat er nicht stattgefunden: «Löschen» – das wird im Journal vermerkt.' : 'Zur Uhrzeit kommt der Rapport automatisch ins Journal. Findet er nicht statt: vorher löschen.';
  if ($('#dRpL').open) $('#dRpL').close();
  $('#dRp').showModal();
}
// Uhrzeit → Zeitpunkt: heute, oder morgen, wenn die Zeit mehr als eine Stunde zurückliegt (Rapport nach Mitternacht)
function rpZeit(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); if (!m) return null;
  const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); let t = d.getTime();
  if (t < Date.now() - 3600000) { d.setDate(d.getDate() + 1); t = d.getTime(); }
  return t;
}
$('#rpArt').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; $('#dRp [name=art]').value = b.dataset.a; rpArtChips(); });
$('#dRp [name=art]').addEventListener('input', rpArtChips);
['#rp', '#rpL'].forEach(s => $(s).addEventListener('click', e => { const b = e.target.closest('[data-rp]'); if (b) rpOpen(b.dataset.rp); }));
$('#rpAdd').onclick = () => rpOpen(null); $('#rpAdd2').onclick = () => rpOpen(null);
$('#bRp').onclick = () => { if (!S.E) return; if (!rapList().length) return rpOpen(null); renderRap(); $('#dRpL').showModal(); };
$('#dRp').querySelector('form').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value !== 'ok') return;
  const f = e.target, art = f.art.value.trim().slice(0, 60), t = rpZeit(f.zeit.value), ort = f.ort.value.trim().slice(0, 60);
  if (!S.E || !art || !t) { e.preventDefault(); return; }
  if (t <= Date.now() && !confirm(`${hm(t)} ist schon vorbei. Den Rapport trotzdem eintragen? Er kommt dann sofort ins Journal.`)) { e.preventDefault(); return; }
  const L = (S.E.rap || []).filter(r => r && r.id), alt = RP.id && L.find(r => r.id === RP.id);
  if (alt && alt.t <= Date.now()) { e.preventDefault(); return; }   // schon vorbei: nicht mehr verschieben
  const neu = { id: alt ? alt.id : uid(), art, t, ort, by: who(), ...(alt && alt.js ? { j: true, js: true } : {}) };   // schon von Hand gestartet: bleibt so (kein zweiter Journaleintrag)
  upd({ rap: alt ? L.map(r => r.id === alt.id ? neu : r) : [...L, neu] });
  msg(alt ? 'Rapport geändert ✓' : 'Rapport geplant ✓');
});
$('#rpDel').onclick = () => {
  const L = (S.E && S.E.rap || []).filter(r => r && r.id), r = L.find(x => x.id === RP.id); if (!r) return;
  const vorbei = r.t <= Date.now();
  if (!confirm(vorbei ? `«${r.art} ${hm(r.t)}» löschen? Im Journal wird vermerkt, dass er nicht stattgefunden hat.` : `«${r.art} ${hm(r.t)}» löschen? Er kommt dann nicht ins Journal.`)) return;
  if (vorbei) { jEnsure(); F.setDoc(F.doc(fs, 'journale', S.key, 'eintraege', 'rapx-' + r.id), { id: 'rapx-' + r.id, t: Date.now(), text: `${r.art} ${hm(r.t)} hat nicht stattgefunden`, src: 'rapport', who: who(), dev: NAME, created: Date.now() }).catch(fail); }
  upd({ rap: L.filter(x => x.id !== r.id) }); $('#dRp').close(); msg('Rapport gelöscht');
};

/* ---------- Kleine Felder: nur das Wichtigste (Bastian 2026-12-23 «je kleiner das Widget, um so wichtiger») ----------
   Kurzfassung aus dem, was das Feld schon anzeigt; felder.js zeigt sie, wenn das Feld die Höhe 1 hat. Alarme stehen immer zuoberst. */
const tx = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
const kz = (n, t, rot) => `<div class="kz${rot ? ' r' : ''}"><b>${esc(n)}</b><span>${esc(t)}</span></div>`;
const kLi = li => { if (!li || li.classList.contains('empty')) return ''; const sp = li.querySelector('span'), wh = sp && sp.querySelector('small'), t = sp ? [...sp.childNodes].filter(n => n !== wh).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim() : '';
  return `<div class="kt${li.classList.contains('prio') ? ' prio' + [...li.classList].filter(c => c.startsWith('pa-')).map(c => ' ' + c).join('') : ''}"><time>${esc(tx(li.querySelector('time')).slice(0, 5))}</time>${esc(t)}${wh ? ` <small>· ${esc(tx(wh).replace(/^·\s*/, ''))}</small>` : ''}</div>`; };
const sumsOf = sel => { const x = $(sel + ' .sums'); return x ? `<div class="sums">${x.innerHTML}</div>` : ''; };
function kurzAll() {
  const K = window.FWFelder && FWFelder.kurz; if (!K || !S.E) return;
  // Checklisten: Liste, erledigt/gesamt; offene Pflichtpunkte rot
  const cks = [...document.querySelectorAll('#cls details.ck')];
  K('checklisten', cks.length ? `<div class="kc">${cks.slice(0, 4).map(d => `<span class="${d.classList.contains('pfo') ? 'r' : ''}">${esc(tx(d.querySelector('summary b')))} ${esc(tx(d.querySelector('summary small')))}</span>`).join('')}</div>${cks.some(d => d.classList.contains('pfo')) ? kz('!', 'Pflichtpunkte offen', true) : ''}` : '');
  // Atemschutz: Zahlen + tiefster Druck
  { const v = S.teams.filter(t => !t.hidden && (t.status === 'innen' || t.status === 'rueckzug')); let lo = null;
    v.forEach(T => (T.members || []).forEach(m => { const r = m.readings && m.readings[m.readings.length - 1]; if (r && r.p != null && (!lo || r.p < lo.p)) lo = { p: r.p, nr: T.nr }; }));
    K('bau', S.asue ? sumsOf('#bau') + (lo ? kz(lo.p + ' bar', 'tiefster Druck · Trupp ' + lo.nr, lo.p < 100) : '') : ''); }
  // Absprachepunkte: wie viele gesetzt, was fehlt
  { const leer = [...document.querySelectorAll('#ap .apR.leer .apT b')].map(tx); K('ap', $('#apN') && $('#apN').textContent ? kz($('#apN').textContent, leer.length ? 'fehlt: ' + leer.map(x => x.replace(/^\d+\s*/, '')).join(', ') : 'alle gesetzt', false) : ''); }
  // Bilder: neustes Bild klein
  { const p = BIL.fotos[BIL.fotos.length - 1]; K('bilder', p ? `<div class="ki"><img alt="" src="${esc(biImg(p.thumb))}"><div>${kz(BIL.fotos.length, BIL.fotos.length === 1 ? 'Bild' : 'Bilder')}<div class="kt"><small>neustes ${hm(p.t)}${p.by ? ' · ' + esc(p.by) : ''}</small></div></div></div>` : ''); }
  { const d = [...document.querySelectorAll('#docs .doc b')].map(tx); K('docs', d.length ? kz(d.length, d.length === 1 ? 'Plan · ' + d[0] : 'Pläne · ' + d[0] + ' …') : ''); }
  K('mittel', sumsOf('#mittel'));
  // Alarmstufe klein (Bastian 2026-12-25): wer nachalarmiert ist, mit Status und Zeit, neustes zuerst. Auf der kleinsten Höhe
  // hat nur eine Zeile Platz: dann ersetzt diese Zeile (mit erhöhter Stufe vorne) die Zahlenreihe.
  { let x = ''; if (window.FWNach && S.E) { const sm = FWNach.sum(S.jn || {}), L = sm.L.filter(y => y.st !== 'ab').sort((a, b) => (b.t || 0) - (a.t || 0));
      if (L.length) x = `<div class="mtl">${sm.alle ? `<b class="nast" style="font-size:16px !important;align-self:center">${esc(sm.alle)}</b>` : ''}${L.slice(0, 2).map(y => `<span class="${y.st === 'vor' ? 'ein' : 'auf'}">${y.st === 'vor' ? '✓ ' : ''}${esc(y.name)} · ${y.st === 'vor' ? 'vor Ort' : 'aufgeboten ' + hm(y.t)}</span>`).join('')}${L.length > 2 ? `<span class="frei">+${L.length - 2}</span>` : ''}</div>`; }
    K('alarm', x || sumsOf('#nach')); }
  K('vermisst', '');   // Vermisste Personen: kleine Fassung macht shared/fwverm.js selbst (Status + Orte, antippen = Fenster)
  { const n = $('#pzN'), r = document.querySelector('#pz .fwpz-r:not(.ok)'); K('pendenzen', n && !n.hidden ? kz(tx(n).replace(/\D.*$/, '') || '0', tx(n).replace(/^\d+\s*/, '') + (r ? ' · ' + tx(r.querySelector('.x span')) : ''), n.classList.contains('rot')) : $('#pz') ? kz('0', 'offen · keine Pendenzen') : ''); }
  { const t = $('.ntx') ? $('.ntx').value.trim() : ''; K('notizen', t ? `<div class="kt">${esc(t.split('\n').filter(Boolean).slice(0, 2).join(' · '))}</div>` : ''); }
  K('journal', kLi($('#jLog li')));
  { const w = BW && BW.kurz(); K('wache', w ? kz(w.n, w.t, w.rot) : ''); }
  K('fkt', fkInfo.alle ? kz(fkInfo.offen ? fkInfo.offen : '✓', fkInfo.text, fkInfo.offen > 0) : '');
}
setInterval(kurzAll, 1500); addEventListener('el-felder', () => setTimeout(kurzAll, 50));

/* ---------- Felder anordnen (felder.js) ---------- */
// «Felder anordnen»: kleines Symbol unten links auf der Seite (felder.js), nicht mehr im Menü «Einsatz» (Bastian 2026-12-26)
// Höhe des roten Kopfs: Leiste «Felder anordnen» klebt direkt darunter
if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--el-top', ($('.top').offsetHeight + 8) + 'px')).observe($('.top'));
// Anordnung pro Konto: config/el_felder_<E-Mail> (kommt so auf ein anderes iPad mit); ohne Zugriff bleibt sie auf dem Gerät
let felderSub = false;
function felderCloud() {
  if (felderSub || !S.user || !S.user.email || !window.FWFelder) return; felderSub = true;
  const ref = F.doc(fs, 'config', (FU ? 'fu_felder_' : ASO ? 'aso_felder_' : 'el_felder_') + S.user.email.toLowerCase());
  F.onSnapshot(ref, d => { if (d.exists()) { try { FWFelder.remote(JSON.parse(d.data().d)); } catch (e) {} } }, soft);
  let t = null;
  FWFelder.cloud({ save: L => { clearTimeout(t); t = setTimeout(() => F.setDoc(ref, { d: JSON.stringify(L), t: L.t }).catch(soft), 800); } });
}

/* ---------- Übergabe / Ende ---------- */
$('#bEin').onclick = () => $('#dEin').showModal();
// Knöpfe im Einsatz-Fenster: Fenster zuerst schliessen, dann wie bisher (Beenden fragt weiterhin nach)
['#bSw', '#bEnd'].forEach(id => $(id) && $(id).addEventListener('click', () => { if ($('#dEin').open) $('#dEin').close(); }, true));
/* «Übergabe Einsatzleitung» entfernt (Bastian 2026-12-26): Den Namen des EL gibt die FU im Feld «Namen zu Funktionen» (Standardlogin),
   bei persönlichen Logins kommt er aus dem Konto. Ein Wechsel steht mit Uhrzeit im Journal. */
/* Rückfragen beim Beenden (Bastian 2026-12-26): Trupps im Gebäude und vermisste Personen = rote Warnung, die man eigens bestätigt;
   offene Pflichtpunkte und Pendenzen nur zur Info. → true = beenden */
function endeFrage({ tr, vm, pf, pz }) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'endeD';
    d.style.cssText = 'max-width:520px;width:calc(100% - 32px);border:0;border-radius:14px;padding:18px;font:16px Barlow,system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.35)';
    const rot = (id, titel, l, chk) => `<div style="border:2px solid #c8102e;border-radius:10px;padding:10px 12px;margin:0 0 10px;background:rgba(200,16,46,.07)">
      <b style="color:#c8102e">${esc(titel)}</b><ul style="margin:4px 0 8px;padding-left:20px">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" data-c="${id}" style="width:22px;height:22px;accent-color:#c8102e">${esc(chk)}</label></div>`;
    const info = (titel, l) => `<div style="border:1px solid #ccc;border-radius:10px;padding:8px 12px;margin:0 0 10px"><b>${esc(titel)}</b><ul style="margin:4px 0 0;padding-left:20px;font-size:14.5px">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    d.innerHTML = `<h2 style="margin:0 0 6px;font-size:22px">Einsatz beenden?</h2>
      <p style="margin:0 0 12px;color:#6b7178;font-size:14.5px">${zentral() ? `Der Einsatz wird in <b>allen Apps auf allen Geräten</b> geschlossen (Journal, Atemschutz, Mehrfachereignis, Bilder, Teilen-Links, TV). Danach nur noch ansehen. Wieder eröffnen im Einsatzarchiv während ${FWStatus.fristStd()} Std.` : 'Der Einsatz gilt danach beim Einsatzleiter und bei der FU als beendet.'}</p>
      ${tr.length ? rot('tr', `Noch ${tr.length === 1 ? '1 Trupp' : tr.length + ' Trupps'} im Gebäude`, tr, 'Geprüft – trotzdem beenden') : ''}
      ${vm.length ? rot('vm', 'Noch vermisste Personen', vm, 'Geprüft – trotzdem beenden') : ''}
      ${pf.length ? info('Offene Pflichtpunkte', pf) : ''}${pz.length ? info('Offene Pendenzen', pz) : ''}
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px"><button type="button" data-x style="min-height:46px;padding:0 16px">Abbrechen</button>
      <button type="button" data-ok class="danger" style="min-height:46px;padding:0 16px">Einsatz beenden</button></div>`;
    const ok = d.querySelector('[data-ok]'), chk = () => { ok.disabled = [...d.querySelectorAll('[data-c]')].some(c => !c.checked); ok.style.opacity = ok.disabled ? '.45' : '1'; };
    d.addEventListener('change', chk); chk();
    const zu = v => { d.close(); d.remove(); res(v); };
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) zu(false); if ('ok' in b.dataset && !b.disabled) zu(true); });
    d.addEventListener('cancel', e => { e.preventDefault(); zu(false); });
    document.body.appendChild(d); d.showModal();
  });
}
// Zentral schliessen (shared/fwstatus.js, Bastian 2026-12-27): mit dem Recht «Einsatz schliessen und wieder eröffnen» schliesst «Einsatz beenden» alle Apps
const fwKeyOf = () => S.E && /^fw-\d+$/.test(S.E.fw || '') ? S.E.fw : /^fw\d+$/.test(S.key || '') ? 'fw-' + S.key.slice(2) : '';
const zentral = () => !!(window.FWArchiv && window.FWStatus && fwKeyOf() && FWStatus.darfSchliessen() && !(window.FWDemo && FWDemo.on));
async function zentralSchliessen() {
  const key = fwKeyOf(); if (!zentral()) return;
  try {
    FWArchiv.setFB({ F, fs, user: S.user });
    const D = await FWArchiv.collect(null, key, () => {}); D.el = { ...S.E, id: S.key, closed: false };
    // Titelblatt (shared/fwtitel.js): Zusammenfassung und fehlende Ankunftszeiten, freiwillig; «Überspringen» schliesst trotzdem
    if (FWArchiv.titelFrage) await FWArchiv.titelFrage(D, { bez: S.E.bez || '', adr: S.E.adr || '', t: S.E.t, uebung: S.E.uebung === true }, { titel: 'Titelblatt', knopf: 'Speichern', abbrechen: 'Überspringen' });
    const err = await FWArchiv.closeAll(D, { bez: S.E.bez || '' }, { src: S.modus === 'fu' || document.documentElement.dataset.modus === 'fu' ? 'FU' : 'Einsatzleiter' });
    msg(err ? `${err} Teil(e) konnten nicht geschlossen werden – im Einsatzarchiv nochmals schliessen.` : '✓ Einsatz in allen Apps geschlossen');
  } catch (e) { msg('Andere Apps nicht geschlossen (' + (e && (e.code || e.message)) + ') – im Einsatzarchiv nochmals schliessen.'); }
}
$('#bEnd').onclick = async () => {
  if (!S.E) return;
  // Wer nicht zentral schliessen darf, beendet gar nicht (sonst bliebe ein halb geschlossener Einsatz, Bastian 2026-12-27)
  if (window.FWStatus && fwKeyOf() && !FWStatus.darfSchliessen() && !(window.FWDemo && FWDemo.on)) return alert('Deine Rolle darf Einsätze nicht schliessen. Das Recht «Einsatz beenden = zentral schliessen» kreuzt der Administrator in Einstellungen › Rollen an (Einsatzleiter oder Führungsunterstützung).');
  // Zuerst: alle Funktionen im Einsatz haben einen Namen (sonst nacheinander fragen, «Unbekannt» möglich)
  if (FK && FK.vorAbschluss && !(await FK.vorAbschluss())) return;
  const pf = shownCl().flatMap(({ c }) => FWCL.items(c.text).filter(i => i.pflicht && !(S.E.ticks || {})[tkey(c.id, i.id)]).map(i => c.name + ': ' + i.text));
  const pz = pzText(), vm = VM ? VM.text() : [];
  // Trupps noch im Gebäude (auch für die FU sichtbar, die Atemschutz-Daten liest jedes Konto)
  const tr = (S.teams || []).filter(t => !t.hidden && (t.status === 'innen' || t.status === 'rueckzug')).map(t => 'Trupp ' + t.nr);
  if (!(await endeFrage({ tr, vm, pf, pz }))) return;
  upd({ closed: true, end: Date.now() }); S.E.closed = true; jEntry('Einsatzleiter-Übersicht beendet' + (tr.length ? ` (noch im Gebäude: ${tr.join(', ')})` : '') + (pf.length ? ` (offen: ${pf.join('; ')})` : '') + (pz.length ? ` (offene Pendenzen: ${pz.join('; ')})` : '') + (vm.length ? ` (noch vermisst: ${vm.join('; ')})` : ''), 'auto');
  if ($('#dEin').open) $('#dEin').close();
  if (zentral()) await zentralSchliessen();
  beendetWeg();
};

const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
window.EL_TEST = { S, BIL, pz: () => PZ, render, renderBau, renderDocs, renderMittel, drawMap, wetter };
window.EL_VERSION = VERSION;
