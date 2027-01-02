/* Einstellungen – in Ebenen aufgebaut: 1 Plattform (Feuerwehr, Name, Logo, Startort) → 2 Grunddaten (Personen, Fahrzeuge, Geräte)
   → 3 Zugriffe (Rollen, Benutzer) → 4 Apps (was nur eine App betrifft, gleiche Reihenfolge und Namen wie die Kacheln der Startseite)
   → 5 Muster / Demo: alle Musterdaten, Demo, Login-Vorschau (nur hier, nicht mehr in den Apps) → 6 Dieses Gerät (Offlinemodus).
   Firestore: config/plattform (siehe shared/fwplattform.js), config/stammdaten (shared/fwstamm.js), rollen/, benutzer/ (shared/fwzugriff.js). */
const VERSION = '1.70.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
$('#grade').innerHTML = FWStamm.GRADE.map(g => `<option value="${g}">`).join('');

let F, fs, A, AM, auth, D, DP;
const EMPTY = () => ({ init: true, org: CFG.feuerwehr || '', personen: [], fahrzeuge: [], geraete: [], partner: [] });
const S = { pf: window.FWPlattform ? FWPlattform.get() : {}, logo: window.FWPlattform ? FWPlattform.logo() : '', d: FWStamm.read() || EMPTY(), user: null, err: '', tab: 'personen', q: '', edit: null, rollen: [], benutzer: [], zErr: '', paNeu: {} };
// Technische Sammelrolle fürs iPad-Konto (siehe stdSync)
const STD = (window.FWZugriff && FWZugriff.STD_ROLLE) || 'standardlogin';
try { S.tab = localStorage.getItem('es-tab') || 'personen'; } catch (e) {}
// Direkt-Links: #offline (Startseite), #alarmstufen (App «Alarmstufe»), #worte (Einsatzjournal), #el, #plaene, #teilen, #wiki …
{ const h = location.hash.slice(1); if (/^[a-z]+$/.test(h) && document.querySelector(`#tabs [data-t="${h}"]`)) S.tab = h; }
if (!document.querySelector(`#tabs [data-t="${S.tab}"]`)) S.tab = 'personen';

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – mit dem richtigen Konto anmelden' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

function bootFail(e) {
  console.error('Firebase-Start fehlgeschlagen', e);
  const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
  msg(navigator.onLine ? 'Firebase lädt nicht (' + ((e && (e.code || e.message)) || 'unbekannt') + '). Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.');
}
addEventListener('online', () => { if (!F) location.reload(); });
async function boot() {
  render();
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au; AM = appM;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    auth.languageCode = 'de';   // Passwort-Mail von Firebase und die Seite zum Passwort setzen auf Deutsch (Bastian 2027-01-01)
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    if (window.FWDiktat) { FWDiktat.connect(F, fs); addEventListener('fwdiktat', () => render()); }
    D = F.doc(fs, 'config', 'stammdaten'); DP = F.doc(fs, 'config', 'plattform');
  } catch (e) { bootFail(e); return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

let started = false, migrating = false;
function start() {
  if (started) return; started = true;
  F.onSnapshot(D, { includeMetadataChanges: true }, d => {
    const v = d.exists() ? d.data() : null;
    // Erstes Öffnen: bestehende Listen aus ASÜ und Mehrfachereignissen einmalig übernehmen
    if (!d.metadata.fromCache) { S.srv = true; setTimeout(musterTel, 0); } // Grunddaten wirklich vom Server geladen → erst jetzt darf gespeichert werden
    if ((!v || !v.init) && !d.metadata.fromCache && !migrating) { migrating = true; migrate(v); return; }
    if (!v || !v.init) return;
    S.d = { ...EMPTY(), ...v }; S.err = ''; FWStamm.write(S.d); sync(); render();
  }, fail);
  // Plattform (Name, Logo, Startort)
  F.onSnapshot(DP, { includeMetadataChanges: true }, d => {
    if (!d.metadata.fromCache) S.pfSrv = true;
    const v = d.exists() ? d.data() : null;
    if (window.FWPlattform) { FWPlattform.write(v || {}); S.pf = FWPlattform.get(); S.logo = FWPlattform.logo(); }
    // Hintergrundbild der Anmeldeseite: nicht im Zwischenspeicher fw-plattform (zu gross), darum hier separat
    S.bild = v && FWPlattform.okBild(v.anmeldebild) ? v.anmeldebild : ''; S.bildUpd = S.bild && typeof v.bildUpd === 'number' ? v.bildUpd : 0;
    if (!d.metadata.fromCache) FWPlattform.setBild(S.bildUpd, S.bild);
    S.pfUpd = v && v.upd; S.pfBy = v && v.by; render();
  }, e => console.warn('config/plattform', e));
  // Werkleitungen: Anmeldung fürs Geoportal (config/werkleitungen, shared/fwwerk.js)
  F.onSnapshot(F.doc(fs, 'config', 'werkleitungen'), { includeMetadataChanges: true }, d => { if (!d.exists() && d.metadata.fromCache) return; S.wk = d.exists() ? d.data() : {}; S.wkErr = ''; if (!S.wkDirty) S.wkE = null; if (S.tab === 'werk') renderWerk(); },
    e => { S.wk = null; S.wkErr = e && e.code === 'permission-denied' ? 'Kein Recht, die Anmeldung zu lesen.' : 'Lädt nicht: ' + (e && (e.code || e.message)); if (S.tab === 'werk') renderWerk(); });
  // Lagekarte: Kartenart, Grösse, Rubriken, Signaturen, eigene Signaturen, Hilfsbilder (config/lagekarte, shared/fwlagecfg.js)
  if (window.FWLageCfg) F.onSnapshot(F.doc(fs, 'config', 'lagekarte'), { includeMetadataChanges: true }, d => {
    if (!d.exists() && d.metadata.fromCache) return;
    S.lk = FWLageCfg.norm(d.exists() ? d.data() : null); S.lkSrv = !d.metadata.fromCache; FWLageCfg.write(S.lk);
    if (!S.lkDirty) S.lkE = null; if (S.tab === 'lage') renderLk(); lkBlinken();
  }, e => { S.lkErr = 'Lädt nicht: ' + (e && e.code === 'permission-denied' ? 'kein Recht dazu.' : (e && (e.code || e.message))); if (S.tab === 'lage') renderLk(); });
  // Standard-Distanz der Einsatzpläne (gleicher Wert wie App Einsatzpläne › Einstellungen)
  F.onSnapshot(F.doc(fs, 'config', 'plaene'), d => {
    if (!d.exists() && d.metadata.fromCache) return;
    if (window.FWPlattform) FWPlattform.setPlanDef(d.exists() ? d.data().radius : null);
    S.planDirty = false; renderPlanR();
  }, e => console.warn('config/plaene', e));
  // Telefonnummern der Personen (config/telefone, shared/fwtel.js)
  F.onSnapshot(F.doc(fs, 'config', 'telefone'), { includeMetadataChanges: true }, d => { if (!d.exists() && d.metadata.fromCache) return; S.tel = (d.exists() && d.data().nr) || {}; S.telSrv = !d.metadata.fromCache; musterTel(); if (S.tab === 'personen') render(); }, e => console.warn('config/telefone', e));
  F.onSnapshot(F.doc(fs, 'config', 'schicht'), { includeMetadataChanges: true }, d => { if (!d.exists() && d.metadata.fromCache) return; S.spSrv = d.exists() ? d.data() : {}; if (S.tab === 'schicht') renderSchicht(); },
    e => { $('#spErr').textContent = 'Lädt nicht: ' + (e && e.code === 'permission-denied' ? 'kein Recht dazu.' : (e && (e.code || e.message))); });
  // Schadenmeldung: Empfänger pro Rubrik (config/schaden { mail: { fz, al, pa } })
  F.onSnapshot(F.doc(fs, 'config', 'schaden'), { includeMetadataChanges: true }, d => { if (!d.exists() && d.metadata.fromCache) return; S.smSrv = (d.exists() && d.data().mail) || {}; if (S.tab === 'schaden') renderSchaden(); },
    e => { console.warn('config/schaden', e); $('#smErr').textContent = 'Adressen laden nicht: ' + (e && e.code === 'permission-denied' ? 'kein Recht dazu.' : (e && (e.code || e.message))); });
  // Maschinist: Umkreis und «nur ein Eintrag» (config/maschinist.auto)
  F.onSnapshot(F.doc(fs, 'ad_state', 'ma-cfg'), d => { if (!d.exists() && d.metadata.fromCache) return; S.okSrv = d.exists() ? d.data() : {}; if (!S.okDirty) renderOk(); }, e => console.warn('ad_state/ma-cfg', e));
  F.onSnapshot(F.doc(fs, 'ad_state', 'ortung_status'), d => { S.okStat = d.exists() ? d.data() : null; renderOkSt(); }, () => {});
  setInterval(renderOkSt, 60000);
  F.onSnapshot(F.doc(fs, 'config', 'maschinist'), d => { if (!d.exists() && d.metadata.fromCache) return; S.maSrv = d.exists() ? d.data().auto || {} : {}; if (!S.maDirty) renderMa(); }, e => console.warn('config/maschinist', e));
  // Führungsrhythmus: Standard-Intervall (config/einsatzleiter { rh })
  F.onSnapshot(F.doc(fs, 'config', 'einsatzleiter'), d => {
    if (!d.exists() && d.metadata.fromCache) return;
    const v = d.exists() ? d.data().rh : null; S.rhStd = RH_W.includes(v) ? v : 10; S.rhSrv = true; if (!S.rhDirty) S.rhSel = S.rhStd; renderRh();
    S.voSrv = d.exists() ? d.data().vorOrt || {} : {}; if (!S.voDirty) renderVo();
    const fj = k => { try { const j = d.exists() ? d.data()[k] : null; return typeof j === 'string' ? JSON.parse(j) : null; } catch (e) { return null; } };
    S.flSrv = { el: fj('felder'), fu: fj('felderFu'), cw: fj('felderCw') }; if (!S.flDirty) S.flE = null; if (S.tab === 'el') renderFl();
  }, e => console.warn('config/einsatzleiter', e));
  // Atemschutzüberwachung: Mayday-Checkliste (config/settings Feld «mayday», shared/fwmayday.js)
  F.onSnapshot(F.doc(fs, 'config', 'settings'), d => {
    if (!d.exists() && d.metadata.fromCache) return;
    S.mdSrv = d.exists() ? d.data().mayday || null : null; if (!S.mdDirty) S.mdE = null; S.auSrv = d.exists() ? d.data() : {}; if (S.tab === 'asue') { renderMd(); renderAu(); }
  }, e => console.warn('config/settings', e));
  // Rapporte: Standard-Folien pro Rapportart (config/rapport, shared/fwrapport.js)
  if (window.FWRapport) FWRapport.watch(F, fs, () => { if (!S.rpDirty) S.rpE = null; renderRap(); });
  // Einsatzdaten teilen: Standard-Auswahl (config/teilen)
  if (window.FWTeilen) FWTeilen.watch(F, fs, () => { S.tDirty = false; renderTeilen(); });
  // Alarmstufen + Notrufzentrale (config/alarmstufen, shared/fwnach.js)
  if (window.FWNach) FWNach.watch(F, fs, () => { S.aSrv = true; render(); });
  // Rollen und Benutzer (App-Zugriff)
  const zFail = e => { S.zErr = e && e.code === 'permission-denied'
    ? 'Rollen und Benutzer brauchen die neuen Firebase-Regeln. Bitte zuerst die Regeln in der Firebase-Konsole veröffentlichen (Anleitung von Claude).'
    : 'Rollen/Benutzer: Sync-Fehler ' + (e && (e.code || e.message)); render(); };
  // rollen/standardlogin (auto) = technische Sammelrolle fürs iPad-Login: nie in Listen zeigen, wird automatisch nachgeführt (stdSync)
  F.onSnapshot(F.collection(fs, 'rollen'), q => { const all = q.docs.map(x => ({ id: x.id, ...x.data() }));
    S.autoR = all.filter(istAuto); S.rollen = all.filter(x => !istAuto(x)).sort((a, b) => cmp(a.name || '', b.name || '')); S.zErr = ''; if (!q.metadata.fromCache) S.rolOk = true; render(); stdSync(); }, zFail);
  // Musterpläne (App Einsatzpläne): nur Einträge mit muster == true
  F.onSnapshot(F.query(F.collection(fs, 'pl_objekte'), F.where('muster', '==', true)), q => { S.plMuster = q.docs.map(x => x.id); render(); }, e => console.warn('pl_objekte', e));
  // Checklisten (App Checklisten, cl_vorlagen): alle Vorlagen, Muster = muster == true
  if (window.FWFunk) FWFunk.watch(F, fs, (d, srv) => { S.funk = d; S.funkSrv = S.funkSrv || srv; render(); }, e => console.warn('funk', e));
  F.onSnapshot(F.collection(fs, 'cl_vorlagen'), { includeMetadataChanges: true }, q => { S.cl = q.docs.map(x => ({ id: x.id, ...x.data() })); S.clSrv = S.clSrv || !q.metadata.fromCache; render(); }, e => console.warn('cl_vorlagen', e));
  // Muster-Artikel im Wiki: nur Einträge mit muster == true (bearbeitete sind keine Muster mehr)
  F.onSnapshot(F.query(F.collection(fs, 'wiki_artikel'), F.where('muster', '==', true)), q => { S.wiMuster = q.docs.map(x => x.id); render(); }, e => console.warn('wiki_artikel', e));
  if (window.FWOffline && !(window.FWDemo && FWDemo.on)) FWOffline.auto({ F, fs });   // Offlinemodus: Vorrat alle 12 Std. nachladen
  // Funktionen fürs Standardlogin (config/funktionen, shared/fwzugriff.js)
  F.onSnapshot(F.doc(fs, 'config', 'funktionen'), d => { S.fkSrv = d.exists() ? d.data() : null; if (!S.fkDirty) S.fkE = null; if (!d.metadata.fromCache) S.fkOk = true; render(); stdSync(); }, e => console.warn('funktionen', e));
  F.onSnapshot(F.collection(fs, 'benutzer'), q => { S.benutzer = q.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => cmp(a.name || a.id, b.name || b.id)); S.zErr = ''; if (!q.metadata.fromCache) S.benOk = true; render(); stdSync(); }, zFail);
}

/* ---------- Übernahme aus den Apps ---------- */
const FZ_RE = /\b(tlf|hlf|mtf?|kdo|elw|rw|adl|pio|pionier|fz|bus|unimog|anh|anhänger|fahrzeug|auto|wagen|lkw|pw)\b|fahrzeug/i;
async function collect(base) {
  const d = { ...EMPTY(), org: '', ...(base || {}), init: true };
  d.personen = [...(d.personen || [])]; d.fahrzeuge = [...(d.fahrzeuge || [])]; d.geraete = [...(d.geraete || [])]; d.partner = [...(d.partner || [])];
  let asue = {}, mf = {};
  try { const x = await F.getDoc(F.doc(fs, 'config', 'settings')); if (x.exists()) asue = x.data(); } catch (e) {}
  try { const x = await F.getDoc(F.doc(fs, 'config', 'mf_settings')); if (x.exists()) mf = x.data(); } catch (e) {}
  const key = p => norm(p.vorname) + '|' + norm(p.name);
  const byKey = new Map(d.personen.map(p => [key(p), p])); let nP = 0, nM = 0;
  // Mehrfach zuerst (IDs bleiben gleich, damit laufende Ereignisse ihre Zuteilungen behalten)
  for (const p of (Array.isArray(mf.personal) ? mf.personal : [])) {
    if (p.muster || p.gast || !p.name) continue; const k = key(p), have = byKey.get(k);
    if (have) { if (!have.fkt && p.fkt) have.fkt = p.fkt; if (!have.grad && p.rang) have.grad = p.rang; continue; }
    const n = { id: p.id || uid('p'), vorname: p.vorname || '', name: p.name, grad: p.rang || '', fkt: p.fkt || '', nr: '' };
    d.personen.push(n); byKey.set(k, n); nP++;
  }
  for (const p of (Array.isArray(asue.personal) ? asue.personal : [])) {
    if (p.muster || !p.name) continue; const k = key(p), have = byKey.get(k);
    if (have) { if (!have.nr && p.nr) have.nr = p.nr; if (p.rang && (!have.grad || /^(soldat|uof|of)$/i.test(have.grad))) have.grad = p.rang; continue; }
    const n = { id: p.id || uid('p'), vorname: p.vorname || '', name: p.name, grad: p.rang || '', fkt: '', nr: p.nr || '' };
    d.personen.push(n); byKey.set(k, n); nP++;
  }
  const haveM = new Set([...d.fahrzeuge, ...d.geraete].map(m => norm(m.name)));
  for (const m of (Array.isArray(mf.mittel) ? mf.mittel : [])) {
    if (m.muster || !m.name || haveM.has(norm(m.name))) continue; haveM.add(norm(m.name));
    const n = { id: m.id || uid('m'), name: m.name, typ: m.gattung || '', info: m.info || '' };
    (FZ_RE.test(m.name + ' ' + (m.gattung || '') + ' ' + (m.info || '')) ? d.fahrzeuge : d.geraete).push(n); nM++;
  }
  for (const n of (Array.isArray(CFG.fahrzeuge) ? CFG.fahrzeuge : [])) if (!haveM.has(norm(n))) { haveM.add(norm(n)); d.fahrzeuge.push({ id: uid('m'), name: n, typ: '', info: '' }); nM++; }
  if (!d.org) d.org = mf.org || asue.org || CFG.feuerwehr || '';
  sortAll(d);
  return { d, nP, nM };
}
async function migrate(v) {
  const { d, nP, nM } = await collect(v);
  save(d, nP || nM ? `Übernommen: ${nP} Personen, ${nM} Fahrzeuge/Geräte aus den Apps` : '');
}
$('#bImp').onclick = async () => {
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  const { d, nP, nM } = await collect(S.d);
  if (!nP && !nM) return msg('Nichts Neues gefunden – alles ist schon hier.');
  save(d, `Übernommen: ${nP} Personen, ${nM} Fahrzeuge/Geräte`);
};

/* ---------- Speichern ---------- */
const cmp = (a, b) => a.localeCompare(b, 'de', { numeric: true });
function sortAll(d) {
  d.personen.sort((a, b) => cmp(a.name + ' ' + a.vorname, b.name + ' ' + b.vorname));
  d.fahrzeuge.sort((a, b) => cmp(a.name, b.name)); d.geraete.sort((a, b) => cmp(a.name, b.name));
  d.partner = (d.partner || []).sort((a, b) => cmp((GI(a.typ)) + a.name, (GI(b.typ)) + b.name));
}
// Weitere Mittel nach Gruppe sortieren (Reihenfolge wie FWStamm.GRUPPEN)
const GI = g => { const i = FWStamm.GRUPPEN.indexOf(g); return String(i < 0 ? 9 : i); };
function save(d, ok) {
  // Nie speichern, bevor der aktuelle Stand vom Server da ist (sonst könnte ein alter Gerätestand die zentralen Daten überschreiben)
  if (!S.srv) { msg('Bitte warten, die Grunddaten werden noch geladen …'); return false; }
  sortAll(d); d.init = true; d.upd = Date.now(); d.by = S.user ? S.user.email : '';
  S.d = d; FWStamm.write(d); render();
  F.setDoc(D, JSON.parse(JSON.stringify(d))).then(() => { if (S.err) { S.err = ''; sync(); } }, fail);
  if (ok) msg(ok);
}

/* ---------- Anzeige ---------- */
const TAB = {
  personen: { t: 'Personen', one: 'Person', info: 'Name, Grad und Funktion. Bitte keine Adressen. Die Telefonnummer braucht nur die App «Wach-/Zeitplan». Die Atemschutz-Nr. braucht die Atemschutzüberwachung für den QR-Code.' },
  fahrzeuge: { t: 'Fahrzeuge', one: 'Fahrzeug', info: 'Erscheinen bei den Mehrfachereignissen als Mittel, beim Einsatzleiter und als Vorschlag in der Schadenmeldung.' },
  geraete: { t: 'Geräte', one: 'Gerät', info: 'Z. B. Wassersauger, Tauchpumpe, Motorsäge, Notstromaggregat.' },
  partner: { t: 'Partner & Externe', one: 'Eintrag', info: 'Nachbarwehren (z. B. «Feuerwehr XY»), Blaulicht (Rettung, Polizei), Spezialisten, Behörden und Partner. Erscheinen in der Mittelübersicht (Einsatzjournal, Einsatzleiter) zum Abhaken. Gruppe: Nachbarwehr, Blaulicht, Spezialisten, Behörden oder Partner.' }
};
function render() {
  const d = S.d;
  $('#cP').textContent = d.personen.length; $('#cF').textContent = d.fahrzeuge.length; $('#cG').textContent = d.geraete.length; $('#cX').textContent = (d.partner || []).length;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.t === S.tab);
  $('#cR').textContent = S.rollen.length || ''; $('#cB').textContent = S.benutzer.length || '';
  lkBlinken();
  $('#pAllg').hidden = S.tab !== 'allg'; $('#pWerk').hidden = S.tab !== 'werk'; $('#pStart').hidden = S.tab !== 'start'; $('#pHg').hidden = S.tab !== 'hg'; $('#pRollen').hidden = S.tab !== 'rollen'; $('#pBenutzer').hidden = S.tab !== 'benutzer';
  $('#pWorte').hidden = S.tab !== 'worte'; if (window.FWDiktat) $('#cW').textContent = FWDiktat.parseList(FWDiktat.words()).length || '';
  $('#pPlaene').hidden = S.tab !== 'plaene'; $('#pFb').hidden = S.tab !== 'fahrtenbuch'; $('#pTeilen').hidden = S.tab !== 'teilen'; $('#pWiki').hidden = S.tab !== 'wiki'; $('#pSchaden').hidden = S.tab !== 'schaden'; $('#pSchicht').hidden = S.tab !== 'schicht'; $('#pEL').hidden = S.tab !== 'el'; $('#pLage').hidden = S.tab !== 'lage'; $('#pMa').hidden = S.tab !== 'maschinist'; $('#pRap').hidden = S.tab !== 'rapport'; $('#pAsue').hidden = S.tab !== 'asue';
  $('#pAlarm').hidden = S.tab !== 'alarmstufen'; $('#cA').textContent = window.FWNach ? FWNach.cfg().stufen.length || '' : '';
  $('#pList').hidden = !TAB[S.tab]; $('#pStammMehr').hidden = !TAB[S.tab]; $('#pMuster').hidden = S.tab !== 'muster'; $('#pOffline').hidden = S.tab !== 'offline';
  if (window.FWOffline) { const o = FWOffline.get(); $('#cOff').textContent = o.on ? 'an' : ''; }
  const nM = ['personen', 'fahrzeuge', 'geraete', 'partner'].reduce((n, k) => n + (d[k] || []).filter(x => x.muster).length, 0) + (S.plMuster ? S.plMuster.length : 0) + muAnz('alarmstufen') + muAnz('checklisten');
  $('#cMu').textContent = nM || '';
  if (S.tab === 'muster') return renderMuster();
  if (S.tab === 'werk') return renderWerk();
  if (S.tab === 'offline') return renderOffline();
  if (S.tab === 'rollen') return renderRollen();
  if (S.tab === 'alarmstufen') return renderAlarm();
  if (S.tab === 'worte') return renderWorte();
  if (S.tab === 'benutzer') return renderBenutzer();
  if (S.tab === 'fahrtenbuch') { if (!fbEd && window.FWFbFragen && fs) fbEd = FWFbFragen.editor($('#fbEd2'), { F, fs, darf: true, who: () => (S.user && S.user.email) || '', msg }); return; }
  if (S.tab === 'plaene') return renderPlanR();
  if (S.tab === 'teilen') return renderTeilen();
  if (S.tab === 'wiki') return renderWiki();
  if (S.tab === 'schaden') return renderSchaden();
  if (S.tab === 'schicht') return renderSchicht();
  if (S.tab === 'el') { renderFl(); renderVo(); return renderRh(); }
  if (S.tab === 'lage') return renderLk();
  if (S.tab === 'maschinist') { renderMa(); if (!S.okDirty) renderOk(); return; }
  if (S.tab === 'rapport') return renderRap();
  if (S.tab === 'asue') { renderAu(); return renderMd(); }
  if (S.tab === 'start') return renderKs();
  if (S.tab === 'hg') { renderHg(); renderBild(); return; }
  if (S.tab === 'allg') {
    const f = $('#fOrg'), P = S.pf || {};
    if (!S.orgDirty) {
      f.elements.org.value = P.name || d.org || ''; f.elements.kurz.value = P.kurz || '';
      $('#qOrt').value = P.ort || ''; S.ortGewaehlt = P.ort || '';
      f.elements.lat.value = P.lat != null ? P.lat : ''; f.elements.lng.value = P.lng != null ? P.lng : ''; f.elements.zoom.value = P.zoom || '';
      S.logoNeu = undefined;
    }
    const lg = S.logoNeu !== undefined ? S.logoNeu : S.logo; $('#logoPrev').src = lg || 'logo.png'; $('#bLogoDel').disabled = !lg;
    const upd = S.pfUpd || d.upd, by = S.pfUpd ? S.pfBy : d.by;
    $('#meta').textContent = `Version ${VERSION}` + (upd ? ` · zuletzt geändert ${dt(upd)}${by ? ' von ' + by : ''}` : '') + (S.user ? ` · angemeldet als ${S.user.email}` : '');
    renderPrio(); renderKarte(); renderBild(); renderFrist();
    return;
  }
  const T = TAB[S.tab], l = d[S.tab] || [];
  $('#lTitle').textContent = T.t; $('#lInfo').textContent = T.info; $('#qBar').hidden = l.length < 8; $('#bPImp').hidden = S.tab !== 'personen'; renderGr(); renderAs();
  /* Geräte werden in der Materialverwaltung geführt (Bastian 2026-12-23); hier nur der Link dorthin. Gleiche Liste (config/stammdaten.geraete). */
  const GE = S.tab === 'geraete';
  $('#geLink').hidden = !GE; $('#list').hidden = GE; $('#bAdd').hidden = GE; if (GE) { $('#qBar').hidden = true; $('#geN').textContent = l.length ? `${l.length} Gerät${l.length === 1 ? '' : 'e'} erfasst. Hinzufügen, ändern und löschen dort.` : 'Noch keine Geräte erfasst. Hinzufügen dort.'; return; }
  const q = norm(S.q);
  const hit = x => !q || norm(Object.values(x).join(' ')).includes(q);
  const grF = x => S.tab !== 'personen' || !S.gr || (S.gr === '-' ? !gruppen().some(g => inGr(x, g)) : inGr(x, S.gr));
  const rows = l.filter(x => hit(x) && grF(x)).map(x => S.tab === 'personen'
    ? `<li><span class="gr">${esc(x.grad || '')}</span><span class="tx"><b>${esc(x.name)} ${esc(x.vorname)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}${x.fkt || x.nr || (S.tel && S.tel[x.id]) ? `<small>${esc([x.fkt, x.nr ? 'Atemschutz-Nr. ' + x.nr : '', S.tel && S.tel[x.id] ? '☎ ' + FWTel.fmt(S.tel[x.id]) : ''].filter(Boolean).join(' · '))}</small>` : ''}</span><button type="button" data-e="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-d="${esc(x.id)}" aria-label="Löschen">✕</button></li>`
    : S.tab === 'fahrzeuge'
    ? `<li>${x.bild ? `<img class="fzt" data-fzt="${esc(x.id)}" alt="">` : ''}<span class="tx"><b>${esc(x.name)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}${x.typ || x.info || x.fz ? `<small>${esc([x.typ, x.info].filter(Boolean).join(' · '))}</small>` : ''}${x.fz && FWStamm.fzKurz(x) ? `<small>${esc(FWStamm.fzKurz(x))}</small>` : ''}</span><button type="button" data-e="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-d="${esc(x.id)}" aria-label="Löschen">✕</button></li>`
    : `<li><span class="tx"><b>${esc(x.name)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}${x.typ || x.info || x.mail ? `<small>${esc([x.typ, x.info, x.mail ? '✉ ' + x.mail : ''].filter(Boolean).join(' · '))}</small>` : ''}</span><button type="button" data-e="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-d="${esc(x.id)}" aria-label="Löschen">✕</button></li>`);
  $('#list').innerHTML = rows.join('') || `<li class="empty" style="justify-content:center">${l.length ? 'Nichts gefunden.' : `Noch keine ${T.t}. Mit «+ Hinzufügen» erfassen.`}</li>`;
  if (S.tab === 'fahrzeuge') for (const im of document.querySelectorAll('#list [data-fzt]')) fzBildHolen(im.dataset.fzt, (l.find(y => y.id === im.dataset.fzt) || {}).bild).then(d => { if (d) im.src = d; else im.remove(); });
}
/* ---------- Fahrzeuge: Seitenbild (ad_state/fzb-<id>) ---------- */
S.fzImg = {};
async function fzBildHolen(id, u) {
  const c = S.fzImg[id]; if (c && c.u === u) return c.d;
  if (!fs || !S.user) return '';
  const d = await FWStamm.fzBild(F, fs, id); S.fzImg[id] = { u, d }; return d;
}
const FZB_MAX = 900000;
/* Bild einlesen: leere (durchsichtige) Ränder abschneiden, verkleinern, als PNG (behält den durchsichtigen Hintergrund) */
async function fzBildLesen(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const W = img.naturalWidth, H = img.naturalHeight; if (!W || !H) throw new Error('leer');
  const k0 = Math.min(1, 2400 / Math.max(W, H)), w0 = Math.round(W * k0), h0 = Math.round(H * k0);
  const c0 = document.createElement('canvas'); c0.width = w0; c0.height = h0; const g0 = c0.getContext('2d'); g0.drawImage(img, 0, 0, w0, h0);
  const px = g0.getImageData(0, 0, w0, h0).data;
  let x1 = w0, y1 = h0, x2 = -1, y2 = -1, durch = 0;
  for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) { const a = px[(y * w0 + x) * 4 + 3]; if (a < 250) durch++; if (a > 12) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; } }
  if (x2 < 0) throw new Error('leer');
  const tw = x2 - x1 + 1, th = y2 - y1 + 1, frei = durch > w0 * h0 * 0.02;
  for (const M of [1400, 1100, 900, 700, 500]) {
    const k = Math.min(1, M / tw, (M * 0.5) / th), w = Math.max(1, Math.round(tw * k)), h = Math.max(1, Math.round(th * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c0, x1, y1, tw, th, 0, 0, w, h);
    const d = c.toDataURL('image/png'); if (d.length <= FZB_MAX) return { d, frei };
  }
  throw new Error('gross');
}
function fzPrev() {
  const E = S.edit || {}, d = E.bildNeu !== undefined ? E.bildNeu : E.bildAlt, box = $('#fzPrev');
  box.innerHTML = d ? `<img alt="Seitenbild" src="${d}">` : `<span>${E.bildLaedt ? 'Bild wird geladen …' : 'Noch kein Bild'}</span>`;
  $('#fzDel').disabled = $('#fzFlip').disabled = !d;
}
$('#fzFile').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file || !S.edit) return;
  const el = $('#edErr'); el.style.color = ''; el.textContent = 'Bild wird vorbereitet …';
  try {
    const r = await fzBildLesen(file); S.edit.bildNeu = r.d; fzPrev();
    el.textContent = r.frei ? '' : 'Hinweis: Das Bild hat noch einen Hintergrund. Es wird trotzdem übernommen – besser ist ein PNG mit entferntem Hintergrund.';
    if (!r.frei) el.style.color = 'var(--old)';
  } catch (x) { el.textContent = x && x.message === 'gross' ? 'Das Bild ist zu gross. Bitte ein kleineres Bild wählen.' : 'Dieses Bild lässt sich nicht öffnen (PNG, WebP oder JPG wählen).'; }
});
$('#fzDel').onclick = () => { if (!S.edit) return; S.edit.bildNeu = ''; fzPrev(); };
$('#fzFlip').onclick = async () => {
  const E = S.edit, d = E && (E.bildNeu !== undefined ? E.bildNeu : E.bildAlt); if (!d) return;
  const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = d; }).catch(() => {});
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; if (!c.width) return;
  const g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0);
  E.bildNeu = c.toDataURL('image/png'); fzPrev();
};
const FZN = ['l', 'b', 'h', 't'], FZI = ['s', 'w', 'sm', 'j'], FZT = ['kz', 'fa', 'rn', 'bem'];
function fzLesen(f) {
  const z = {}, bad = [];
  for (const k of FZN) { const v = f['fz_' + k].value.trim(); if (!v) continue; const n = parseFloat(v.replace(',', '.')); if (!isFinite(n) || n <= 0 || n > 100) bad.push(k); else z[k] = Math.round(n * 100) / 100; }
  for (const k of FZI) { const v = f['fz_' + k].value.trim(); if (!v) continue; const n = parseInt(v, 10); if (!/^\d+$/.test(v) || (k === 's' && n > 99) || (k === 'j' && (n < 1900 || n > 2100))) bad.push(k); else z[k] = n; }
  for (const k of FZT) { const v = f['fz_' + k].value.trim(); if (v) z[k] = v.slice(0, k === 'bem' ? 500 : 40); }
  return { z, bad };
}
/* ---------- Fahrzeuge: Beladeplan (Bastian 2026-12-28) ----------
   fahrzeuge[].bp = [{ id, name, items: [Text], bild?: Zeitpunkt }], Foto pro Fach in ad_state/bp-<Fahrzeug>-<Fach> (FWStamm.bpBild).
   Im Dialog: S.edit.bp = Kopie, bildNeu = neues Foto (data-URL) oder '' = entfernen, bildAlt = geladenes Foto. */
const BP_MAX = 900000;
async function bpFotoLesen(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const W = img.naturalWidth, H = img.naturalHeight; if (!W || !H) throw new Error('leer');
  for (const [M, q] of [[1600, .78], [1280, .72], [1024, .68], [800, .62]]) {
    const k = Math.min(1, M / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL('image/jpeg', q); if (d.length <= BP_MAX) return d;
  }
  throw new Error('gross');
}
function bpLesenAusFeldern() {
  const E = S.edit; if (!E || !E.bp) return;
  for (const box of document.querySelectorAll('#bpList [data-bp]')) {
    const x = E.bp.find(y => y.id === box.dataset.bp); if (!x) continue;
    x.name = box.querySelector('[name=bpn]').value.slice(0, 40);
    x.items = box.querySelector('[name=bpi]').value.split('\n').map(t => t.trim().slice(0, 80)).filter(Boolean).slice(0, 80);
  }
}
function bpRender() {
  const E = S.edit; if (!E || !E.bp) return;
  $('#bpList').innerHTML = E.bp.map((x, i) => { const d = x.bildNeu !== undefined ? x.bildNeu : x.bildAlt;
    return `<div class="bpf" data-bp="${esc(x.id)}"><div class="bpk"><label>Fach<input name="bpn" maxlength="40" value="${esc(x.name)}" placeholder="z. B. G1 links vorne"></label>
      <button type="button" data-bpa="up" aria-label="Nach oben"${i ? '' : ' disabled'}>▲</button><button type="button" data-bpa="dn" aria-label="Nach unten"${i < E.bp.length - 1 ? '' : ' disabled'}>▼</button><button type="button" class="danger" data-bpa="weg">Fach entfernen</button></div>
      <label style="margin:6px 0 0">Gegenstände (einer pro Zeile)<textarea name="bpi" maxlength="5000" placeholder="z. B.&#10;Hebekissen&#10;Rettungsschere">${esc((x.items || []).join('\n'))}</textarea></label>
      <div class="bpb">${d ? `<img alt="Foto ${esc(x.name)}" src="${d}">` : `<span>${x.bild && x.bildAlt === undefined ? 'Foto wird geladen …' : 'Noch kein Foto'}</span>`}
      <label class="btn" style="margin:0">Foto wählen …<input type="file" accept="image/*" data-bpa="foto" hidden></label>${d ? '<button type="button" class="danger" data-bpa="fotoweg">Foto entfernen</button>' : ''}</div></div>`; }).join('')
    || '<p class="help">Noch keine Fächer.</p>';
}
function bpOpen(x) {
  S.edit.bp = (Array.isArray(x && x.bp) ? x.bp : []).map(f => ({ id: f.id, name: f.name || '', items: Array.isArray(f.items) ? f.items.slice() : [], bild: f.bild }));
  for (const k of ['bpL', 'bpR', 'bpM']) $('#' + k).value = ''; for (const k of ['bpD', 'bpH', 'bpK']) $('#' + k).checked = false;
  bpRender();
  if (x) for (const f of S.edit.bp) if (f.bild) FWStamm.bpBild(F, fs, x.id, f.id).then(d => { if (!S.edit || S.edit.id !== x.id) return; f.bildAlt = d; bpLesenAusFeldern(); bpRender(); });
}
$('#bpAdd').onclick = () => {
  const E = S.edit; if (!E || !E.bp) return; bpLesenAusFeldern();
  const n = k => Math.max(0, Math.min(12, parseInt($('#' + k).value, 10) || 0)), have = new Set(E.bp.map(f => f.name.trim().toLowerCase()));
  const neu = [];
  for (let i = 1; i <= n('bpL'); i++) neu.push('Links ' + i);
  for (let i = 1; i <= n('bpR'); i++) neu.push('Rechts ' + i);
  for (let i = 1; i <= n('bpM'); i++) neu.push('Modul ' + i);
  if ($('#bpD').checked) neu.push('Dach'); if ($('#bpH').checked) neu.push('Heck'); if ($('#bpK').checked) neu.push('Kabine');
  const add = neu.filter(t => !have.has(t.toLowerCase()));
  if (!neu.length) return msg('Zuerst Anzahl Seitenkästen oder Module angeben, oder Dach / Heck / Kabine ankreuzen.');
  for (const t of add) E.bp.push({ id: uid('f'), name: t, items: [] });
  bpRender(); msg(add.length ? add.length + (add.length === 1 ? ' Fach angelegt.' : ' Fächer angelegt.') : 'Diese Fächer gibt es schon.');
};
$('#bpFrei').onclick = () => { const E = S.edit; if (!E || !E.bp) return; bpLesenAusFeldern(); E.bp.push({ id: uid('f'), name: '', items: [] }); bpRender(); const l = document.querySelectorAll('#bpList [name=bpn]'); if (l.length) l[l.length - 1].focus(); };
$('#bpList').addEventListener('click', e => {
  const b = e.target.closest('[data-bpa]'), box = e.target.closest('[data-bp]'), E = S.edit; if (!b || !box || !E || b.dataset.bpa === 'foto') return;
  bpLesenAusFeldern(); const i = E.bp.findIndex(f => f.id === box.dataset.bp); if (i < 0) return;
  const a = b.dataset.bpa;
  if (a === 'up' && i) [E.bp[i - 1], E.bp[i]] = [E.bp[i], E.bp[i - 1]];
  if (a === 'dn' && i < E.bp.length - 1) [E.bp[i + 1], E.bp[i]] = [E.bp[i], E.bp[i + 1]];
  if (a === 'weg') { (E.bpWeg = E.bpWeg || []).push(E.bp[i]); E.bp.splice(i, 1); }
  if (a === 'fotoweg') E.bp[i].bildNeu = '';
  bpRender();
});
$('#bpList').addEventListener('change', async e => {
  const inp = e.target; if (inp.dataset.bpa !== 'foto') return;
  const file = inp.files && inp.files[0], box = inp.closest('[data-bp]'), E = S.edit; inp.value = ''; if (!file || !box || !E) return;
  bpLesenAusFeldern(); const x = E.bp.find(f => f.id === box.dataset.bp); if (!x) return;
  const el = $('#edErr'); el.style.color = ''; el.textContent = 'Foto wird vorbereitet …';
  try { x.bildNeu = await bpFotoLesen(file); el.textContent = ''; bpRender(); }
  catch (err) { el.textContent = err && err.message === 'gross' ? 'Das Foto ist zu gross.' : 'Dieses Foto lässt sich nicht öffnen.'; }
});
/* Fächer für die Grunddaten (ohne Fotos) und ob Fotos gespeichert/gelöscht werden müssen */
function bpFertig(E) {
  bpLesenAusFeldern();
  const bp = (E.bp || []).map(f => ({ ...f, name: f.name.trim() || 'Fach' }));
  const fotos = bp.some(f => f.bildNeu !== undefined) || (E.bpWeg || []).some(f => f.bild);
  return { bp, fotos };
}
async function bpFotosSpeichern(id, bp, weg) {
  for (const f of bp) {
    if (f.bildNeu) { const u = Date.now(); await F.setDoc(F.doc(fs, 'ad_state', FWStamm.bpBildDoc(id, f.id)), { d: f.bildNeu, u, by: S.user.email }); f.bild = u; }
    else if (f.bildNeu === '') { await F.deleteDoc(F.doc(fs, 'ad_state', FWStamm.bpBildDoc(id, f.id))).catch(() => {}); delete f.bild; }
  }
  for (const f of weg || []) if (f.bild) await F.deleteDoc(F.doc(fs, 'ad_state', FWStamm.bpBildDoc(id, f.id))).catch(() => {});
}
const bpSauber = bp => bp.map(f => { const o = { id: f.id, name: f.name.slice(0, 40), items: (f.items || []).slice(0, 80) }; if (f.bild) o.bild = f.bild; return o; });
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; S.tab = b.dataset.t; S.q = ''; $('#q').value = ''; try { localStorage.setItem('es-tab', S.tab); } catch (x) {} render(); });
$('#q').addEventListener('input', e => { S.q = e.target.value; render(); });
/* ---------- Ebene 1: Plattform ---------- */
const fOrg = $('#fOrg');
fOrg.addEventListener('input', () => { S.orgDirty = true; });
const numIn = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const ortLabel = a => String(a && a.label || '').replace(/<[^>]*>/g, '').trim();
async function suche(q) {
  const r = await fetch('https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&sr=4326&limit=6&searchText=' + encodeURIComponent(q));
  const j = await r.json(); return (j.results || []).map(x => x.attrs).filter(a => a && isFinite(a.lat) && isFinite(a.lon));
}
function orgStatus(t, ok) { const el = $('#orgErr'); el.textContent = t; el.style.color = ok ? 'var(--ok)' : ''; }
fOrg.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.elements; orgStatus('');
  if (!fs || !S.user) { orgStatus('Nicht gespeichert: bitte zuerst anmelden.'); return; }
  if (!S.pfSrv || !S.srv) { orgStatus('Nicht gespeichert: die Daten werden noch vom Server geladen. Bitte in ein paar Sekunden nochmals «Speichern».'); return; }
  const name = f.org.value.trim(); if (!name) { orgStatus('Nicht gespeichert: bitte den Namen der Feuerwehr eingeben.'); return; }
  // Adresse eingetippt, aber keinen Treffer gewählt → ersten Treffer der Suche nehmen
  const q = $('#qOrt').value.trim();
  if (q && q !== S.ortGewaehlt) {
    orgStatus('Adresse wird gesucht …', true);
    let a; try { a = (await suche(q))[0]; } catch (x) {}
    if (!a) { orgStatus('Nicht gespeichert: Adresse «' + q + '» nicht gefunden. Bitte anders schreiben oder einen Treffer aus der Liste wählen.'); return; }
    setOrt(a.lat, a.lon, 14); S.ortGewaehlt = ortLabel(a); $('#qOrt').value = S.ortGewaehlt;
  }
  const lat = numIn(f.lat.value), lng = numIn(f.lng.value), zoom = numIn(f.zoom.value);
  if ((lat == null) !== (lng == null) || (lat != null && (Math.abs(lat) > 90 || Math.abs(lng) > 180))) { orgStatus('Nicht gespeichert: beim Startort bitte Breite und Länge zusammen angeben (oder eine Adresse suchen).'); return; }
  if (zoom != null && (zoom < 5 || zoom > 19)) { orgStatus('Nicht gespeichert: Zoomstufe zwischen 5 und 19.'); return; }
  const logo = S.logoNeu !== undefined ? S.logoNeu : S.logo;
  const v = { name, kurz: f.kurz.value.trim(), logo: logo || '', upd: Date.now(), by: S.user.email };
  if (S.pf && S.pf.wiki) v.wiki = S.pf.wiki;   // Name des Wikis behalten (wird unter Apps › Wiki geändert)
  if (lat != null) { v.lat = lat; v.lng = lng; v.ort = $('#qOrt').value.trim() || (S.pf && S.pf.ort) || ''; }
  if (zoom != null) v.zoom = Math.round(zoom);
  if (S.pf && typeof S.pf.muster === 'boolean') v.muster = S.pf.muster; // Schalter «Muster-Knöpfe» (Muster / Demo) behalten
  if (S.pf && S.pf.prio) v.prio = S.pf.prio; // Farbe der Prio-Meldungen behalten
  if (S.pf && S.pf.prioVerm) v.prioVerm = S.pf.prioVerm; if (S.pf && S.pf.prioGef) v.prioGef = S.pf.prioGef; // Farben vermisst / gefunden behalten
  if (S.pf && S.pf.startkarte && S.pf.startkarte !== 'karte') v.startkarte = S.pf.startkarte; // Kartenart der Startseite behalten
  if (S.pf && S.pf.kacheln) v.kacheln = S.pf.kacheln; // Gruppen der Startseite behalten (Plattform › Startseite)
  if (S.pf && S.pf.hg) v.hg = S.pf.hg; // Hintergründe behalten (Plattform › Hintergründe)
  if (S.pf && S.pf.wiederStd) v.wiederStd = S.pf.wiederStd; // Frist «Einsatz wieder eröffnen» behalten
  if (S.bild) { v.anmeldebild = S.bild; v.bildUpd = S.bildUpd || Date.now(); } // Hintergrund der Anmeldeseite behalten
  if (JSON.stringify(v).length > 900000) { orgStatus('Nicht gespeichert: das Logo ist zu gross. Bitte ein kleineres Bild wählen.'); return; }
  orgStatus('Speichert …', true);
  try { await F.setDoc(DP, v); }
  catch (x) { orgStatus('Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen und nochmals versuchen.')); return; }
  if (window.FWPlattform) { FWPlattform.write(v); S.pf = FWPlattform.get(); S.logo = FWPlattform.logo(); }
  S.orgDirty = false; S.logoNeu = undefined; S.pfUpd = v.upd; S.pfBy = v.by;
  // Name auch in den Grunddaten nachführen (ältere Apps lesen ihn dort)
  if (S.d.org !== name) save({ ...S.d, org: name }); render();
  orgStatus('✓ Gespeichert' + (v.lat != null ? ` · Startort ${v.ort ? v.ort + ' ' : ''}(${v.lat.toFixed(4)}, ${v.lng.toFixed(4)})` : ''), true); msg('Gespeichert');
});
$('#bLogo').onclick = () => $('#iLogo').click();
$('#bLogoDel').onclick = () => { S.logoNeu = ''; S.orgDirty = true; render(); msg('Standard-Logo gewählt – mit «Speichern» übernehmen.'); };
$('#iLogo').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const k = Math.min(N / img.naturalWidth, N / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    c.getContext('2d').drawImage(img, (N - w) / 2, (N - h) / 2, w, h); URL.revokeObjectURL(url);
    let d = c.toDataURL('image/png'); if (d.length > 200000) d = c.toDataURL('image/webp', .9);
    if (!/^data:image\/(png|webp)/.test(d)) d = c.toDataURL('image/jpeg', .9);
    S.logoNeu = d; S.orgDirty = true; render(); msg('Logo geladen – mit «Speichern» übernehmen.');
  } catch (x) { msg('Dieses Bild lässt sich nicht öffnen.'); }
});
/* Prio-Meldungen: Farbe (config/plattform { prio }), gilt für alle Apps, das Einsatzdisplay und alle PDFs. Nur der Administrator. */
function prioSel() { return S.prioNeu || (S.pf && S.pf.prio) || 'gelb'; }
function renderPrio() {
  const box = $('#prioWahl'); if (!box || !window.FWPlattform) return;
  const sel = prioSel(), F0 = FWPlattform.PRIO_FARBEN, f = F0.find(x => x.k === sel) || F0[0];
  box.innerHTML = F0.map(x => `<button type="button" role="radio" aria-checked="${x.k === sel}" data-pk="${x.k}" class="${x.k === sel ? 'on' : ''}"${S.user ? '' : ' disabled'}><i style="background:${x.bg};color:${x.ink}">!</i>${esc(x.l)}${x.k === 'gelb' ? ' <small class="mute">(Standard)</small>' : ''}</button>`).join('');
  const hl = $('#prioVTx'); hl.style.background = f.bg; hl.style.color = f.ink;
  // Vermisste Personen / Personen gefunden (Bastian 2026-12-30): eigene Farbe oder «wie Prio-Meldungen»
  for (const [pa, id, std] of [['verm', '#prioWahlV', 'rot'], ['gef', '#prioWahlG', 'gruen']]) {
    const b = $(id); if (!b) continue; const w = paSel(pa), g = w === 'prio' ? f : (F0.find(x => x.k === w) || f);
    b.innerHTML = `<button type="button" role="radio" aria-checked="${w === 'prio'}" data-pa="${pa}" data-pk="prio" class="${w === 'prio' ? 'on' : ''}"${S.user ? '' : ' disabled'}><i style="background:${f.bg};color:${f.ink}">!</i>Wie Prio-Meldungen</button>`
      + F0.map(x => `<button type="button" role="radio" aria-checked="${x.k === w}" data-pa="${pa}" data-pk="${x.k}" class="${x.k === w ? 'on' : ''}"${S.user ? '' : ' disabled'}><i style="background:${x.bg};color:${x.ink}">!</i>${esc(x.l)}${x.k === std ? ' <small class="mute">(Standard)</small>' : ''}</button>`).join('');
    const t = $(pa === 'verm' ? '#prioVTxV' : '#prioVTxG'); if (t) { t.style.background = g.bg; t.style.color = g.ink; }
  }
  $('#bPrio').disabled = !S.user;
}

function paSel(pa) { const k = pa === 'verm' ? 'prioVerm' : 'prioGef'; return S.paNeu[pa] || (S.pf && S.pf[k]) || (pa === 'verm' ? 'rot' : 'gruen'); }
['#prioWahlV', '#prioWahlG'].forEach(id => { const b = $(id); if (b) b.addEventListener('click', e => { const x = e.target.closest('[data-pa]'); if (!x) return; S.paNeu[x.dataset.pa] = x.dataset.pk; $('#prioErr').textContent = ''; renderPrio(); }); });
$('#prioWahl').addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return; S.prioNeu = b.dataset.pk; $('#prioErr').textContent = ''; renderPrio(); });
$('#fPrio').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#prioErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const k = prioSel(), f = FWPlattform.PRIO_FARBEN.find(x => x.k === k); el.textContent = 'Speichert …';
  const pv = paSel('verm'), pg = paSel('gef');
  try { await F.setDoc(DP, { prio: k, prioVerm: pv, prioGef: pg, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  FWPlattform.write({ ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), prio: k, prioVerm: pv, prioGef: pg }); S.pf = FWPlattform.get(); S.prioNeu = null; S.paNeu = {}; renderPrio();
  el.textContent = `✓ Gespeichert: Prio-Meldungen sind jetzt ${f ? f.l : k} hinterlegt, vermisst ${pv === 'prio' ? 'gleich' : (FWPlattform.PRIO_FARBEN.find(x => x.k === pv) || {}).l}, gefunden ${pg === 'prio' ? 'gleich' : (FWPlattform.PRIO_FARBEN.find(x => x.k === pg) || {}).l} (die anderen Geräte übernehmen es innert ca. 10 Minuten oder beim nächsten Öffnen)`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Kartenart der Karte im Einsatz-Kasten der Startseite (config/plattform { startkarte: 'karte' | 'luftbild' }). Nur der Administrator. */
const KARTEN_ART = [{ k: 'karte', l: 'Karte (Landeskarte)' }, { k: 'luftbild', l: 'Luftbild' }];
function karteSel() { return S.karteNeu || (S.pf && S.pf.startkarte) || 'karte'; }
function renderKarte() {
  const box = $('#karteWahl'); if (!box) return; const sel = karteSel();
  box.innerHTML = KARTEN_ART.map(x => `<button type="button" role="radio" aria-checked="${x.k === sel}" data-kk="${x.k}" class="${x.k === sel ? 'on' : ''}"${S.user ? '' : ' disabled'}>${esc(x.l)}${x.k === 'karte' ? ' <small>(Standard)</small>' : ''}</button>`).join('');
  $('#bKarte').disabled = !S.user;
}
$('#karteWahl').addEventListener('click', e => { const b = e.target.closest('[data-kk]'); if (!b) return; S.karteNeu = b.dataset.kk; $('#karteErr').textContent = ''; renderKarte(); });
$('#fKarte').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#karteErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const k = karteSel(), x = KARTEN_ART.find(a => a.k === k); el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { startkarte: k, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (y) { el.textContent = 'Nicht gespeichert: ' + (y && y.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (y && (y.code || y.message)) + '. Bitte Internet prüfen.'); return; }
  FWPlattform.write({ ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), startkarte: k }); S.pf = FWPlattform.get(); S.karteNeu = null; renderKarte();
  el.textContent = `✓ Gespeichert: die Startseite zeigt zuerst «${x ? x.l : k}» (Geräte, auf denen schon von Hand umgeschaltet wurde, behalten ihre Wahl)`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Frist zum Wiedereröffnen geschlossener Einsätze (config/plattform { wiederStd }, Standard 24, shared/fwstatus.js). Nur der Administrator. */
function renderFrist() {
  const f = $('#fFrist'); if (!f) return;
  if (document.activeElement !== f.elements.std) f.elements.std.value = (S.pf && S.pf.wiederStd) || 24;
  f.elements.std.disabled = !S.user; $('#bFrist').disabled = !S.user;
}
$('#fFrist').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#fristErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const n = Math.round(+e.target.elements.std.value);
  if (!(n >= 1 && n <= 720)) { el.textContent = 'Bitte eine Zahl von 1 bis 720 Stunden eingeben.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { wiederStd: n, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (y) { el.textContent = 'Nicht gespeichert: ' + (y && y.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (y && (y.code || y.message)) + '. Bitte Internet prüfen.'); return; }
  FWPlattform.write({ ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), wiederStd: n }); S.pf = FWPlattform.get(); renderFrist();
  el.textContent = `✓ Gespeichert: geschlossene Einsätze lassen sich ${n} Std. lang wieder eröffnen`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Hintergrund der Anmeldeseite (config/plattform { anmeldebild: data:-URL (JPEG), bildUpd }). Öffentlich sichtbar. Nur der Administrator.
   Wird beim Wählen verkleinert (längste Seite höchstens 1920 px, JPEG), damit die Anmeldeseite schnell bleibt. */
const BILD_MAX = 420000; // Zeichen der data:-URL (≈ 310 KB Bild)
function renderBild() {
  const p = $('#bildPrev'); if (!p) return;
  const b = S.bildNeu !== undefined ? S.bildNeu : (S.bild || '');
  p.style.backgroundImage = b ? `url("${b}")` : '';
  $('#bBildDel').disabled = !S.user || !b; $('#bBildWahl').disabled = !S.user; $('#bBild').disabled = !S.user || S.bildNeu === undefined;
}
async function bildKlein(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  for (const [N, q] of [[1920, .8], [1600, .75], [1280, .7], [1024, .65]]) {
    const k = Math.min(1, N / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#c8102e'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL('image/jpeg', q); if (d.length <= BILD_MAX) return d;
  }
  return null;
}
$('#bBildWahl').onclick = () => $('#iBild').click();
$('#bBildDel').onclick = () => { S.bildNeu = ''; $('#bildErr').textContent = 'Roter Standard gewählt – mit «Hintergrund speichern» übernehmen.'; $('#bildErr').style.color = ''; renderBild(); };
$('#iBild').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
  const el = $('#bildErr'); el.style.color = ''; el.textContent = 'Bild wird verkleinert …';
  let d = null; try { d = await bildKlein(file); } catch (x) { el.textContent = 'Dieses Bild lässt sich nicht öffnen.'; return; }
  if (!d) { el.textContent = 'Das Bild ist zu gross. Bitte ein anderes wählen.'; return; }
  S.bildNeu = d; renderBild(); el.textContent = `Bild geladen (${Math.round(d.length * .75 / 1024)} KB) – mit «Hintergrund speichern» übernehmen.`;
});
$('#fBild').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#bildErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  if (S.bildNeu === undefined) return;
  const b = S.bildNeu, u = b ? Date.now() : 0;
  if (b.length + (S.logo || '').length > 900000) { el.textContent = 'Nicht gespeichert: Bild und Logo zusammen sind zu gross. Bitte ein kleineres Bild wählen.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { anmeldebild: b, bildUpd: u, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.bild = b; S.bildUpd = u; S.bildNeu = undefined; FWPlattform.setBild(u, b);
  const neu = { ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), bildUpd: u }; if (!u) delete neu.bildUpd;
  FWPlattform.write(neu); S.pf = FWPlattform.get(); renderBild();
  el.textContent = b ? '✓ Gespeichert: die Anmeldeseite zeigt jetzt dieses Bild (die anderen Geräte übernehmen es innert ca. 10 Minuten oder beim nächsten Öffnen)' : '✓ Gespeichert: die Anmeldeseite ist wieder rot'; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Startseite (Plattform › Startseite): welche App in welcher Gruppe (gross / Einsatz / Verwaltung) und in welcher Reihenfolge.
   Feld «kacheln» in config/plattform (JSON-Text { gross: [ids], einsatz: [ids], verwaltung: [ids] }), Auswertung in shared/fwplattform.js kacheln().
   Die Apps (Name, Symbol, Farbe, Standardgruppe) liest diese Seite direkt aus der Startseite, damit neue Kacheln von selbst hier erscheinen. */
const KS_GR = [{ k: 'gross', l: 'Erstangriff (gross)', b: 'Erstangriff' }, { k: 'einsatz', l: 'Einsatz', b: 'Einsatz' }, { k: 'fu', l: 'Führungsunterstützung', b: 'FU' }, { k: 'verwaltung', l: 'Verwaltung', b: 'Verwaltung' }];
async function ksLaden() {
  if (S.ksApps) return S.ksApps;
  const r = await fetch('../start/index.html', { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html'), apps = {}, std = {};
  const idOf = h => { h = h.replace(/^\.\.\//, ''); return h === '#druck' ? 'kartendruck' : h.replace(/[#/].*$/, '') || 'lagekarte'; };
  const box = { gross: '#gGross', einsatz: '#gEinsatz', fu: '#gFu', verwaltung: '#gVerwaltung' };
  for (const g in box) std[g] = [...doc.querySelectorAll(box[g] + ' > a.tile')].map(a => {
    const id = idOf(a.getAttribute('href') || ''), h = a.querySelector('h2'), sym = a.querySelector('img.sym');
    const hc = h && h.cloneNode(true); if (hc) for (const x of hc.querySelectorAll('small, .tag')) x.remove();
    const w = hc && hc.querySelector('[data-fw-wiki]'); if (w && window.FWPlattform) w.textContent = FWPlattform.wiki();
    const n = hc ? hc.textContent.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim() : id;
    apps[id] = { n: n || id, sym: sym ? sym.getAttribute('src') : '', c: (/--c:\s*(#[0-9a-f]{3,8})/i.exec(a.getAttribute('style') || '') || [])[1] || '#5b6166' };
    return id;
  });
  if (!std.gross.length) throw new Error('keine Kacheln gefunden');
  return (S.ksApps = { apps, std });
}
const ksSrv = () => { try { return JSON.parse((S.pf && S.pf.kacheln) || 'null'); } catch (e) { return null; } };
function ksAkt() { const A = S.ksApps; return S.ksE || FWPlattform.kacheln(A.std, ksSrv()); }
async function renderKs() {
  const box = $('#ksList'); $('#ksSave').disabled = $('#ksStd').disabled = !S.user;
  if (!S.ksApps) { try { await ksLaden(); } catch (x) { box.innerHTML = '<p class="err">Die Apps der Startseite lassen sich gerade nicht laden. Bitte Internet prüfen und die Seite neu öffnen.</p>'; return; } }
  const A = S.ksApps, o = ksAkt(), dis = S.user ? '' : ' disabled', fest = FWPlattform.KACHELN_FEST || [], nf = o.gross.filter(id => fest.includes(id)).length;
  box.innerHTML = KS_GR.map(g => `<div class="ksg"><div class="sec">${esc(g.l.toUpperCase())} · ${o[g.k].length}</div><ul class="lst ksl" data-g="${g.k}">`
    + (o[g.k].length ? o[g.k].map((id, i) => { const a = A.apps[id], fi = fest.indexOf(id);
      if (fi >= 0) return `<li data-id="${esc(id)}" class="ksfest"><span class="ki" style="--kc:${esc(a.c)}">${a.sym ? `<img src="${esc(a.sym)}" alt="">` : ''}</span><span class="kn">${esc(a.n)}</span><span class="mute">immer Platz ${fi + 1}</span></li>`;
      return `<li data-id="${esc(id)}"><span class="ki" style="--kc:${esc(a.c)}">${a.sym ? `<img src="${esc(a.sym)}" alt="">` : ''}</span><span class="kn">${esc(a.n)}</span>`
        + `<span class="kp"><button type="button" data-a="auf" aria-label="${esc(a.n)} nach oben"${i > (g.k === 'gross' ? nf : 0) ? dis : ' disabled'}>▲</button><button type="button" data-a="ab" aria-label="${esc(a.n)} nach unten"${i < o[g.k].length - 1 ? dis : ' disabled'}>▼</button></span>`
        + `<span class="kw" role="radiogroup" aria-label="Gruppe von ${esc(a.n)}">${KS_GR.map(x => `<button type="button" role="radio" data-zu="${x.k}" aria-checked="${x.k === g.k}" class="${x.k === g.k ? 'on' : ''}"${dis}>${x.b}</button>`).join('')}</span></li>`; }).join('')
      : '<li class="mute">Keine App in dieser Gruppe – die Gruppe ist auf der Startseite ausgeblendet.</li>') + '</ul></div>').join('');
}
$('#ksList').addEventListener('click', e => {
  const b = e.target.closest('button'), li = b && b.closest('li[data-id]'); if (!li || b.disabled) return;
  const o = S.ksE = JSON.parse(JSON.stringify(ksAkt())), id = li.dataset.id, g = li.closest('ul').dataset.g, l = o[g], i = l.indexOf(id);
  if (b.dataset.a === 'auf' && i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]];
  else if (b.dataset.a === 'ab' && i < l.length - 1) [l[i + 1], l[i]] = [l[i], l[i + 1]];
  else if (b.dataset.zu && b.dataset.zu !== g) { l.splice(i, 1); o[b.dataset.zu].push(id); }
  else return;
  S.ksE = FWPlattform.kacheln(S.ksApps.std, S.ksE);
  $('#ksErr').textContent = 'Noch nicht gespeichert.'; $('#ksErr').style.color = ''; renderKs();
});
async function ksSpeichern(o, okText) {
  const el = $('#ksErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const kacheln = JSON.stringify(o); el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { kacheln, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  FWPlattform.write({ ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), kacheln }); S.pf = FWPlattform.get(); S.ksE = null; renderKs();
  el.textContent = okText; el.style.color = 'var(--ok)'; msg('Gespeichert');
}
$('#ksSave').onclick = () => { if (S.ksApps) ksSpeichern(ksAkt(), '✓ Gespeichert (die anderen Geräte übernehmen es innert ca. 10 Minuten oder beim nächsten Öffnen)'); };
$('#ksStd').onclick = () => { if (S.ksApps) ksSpeichern({}, '✓ Standard wiederhergestellt'); };
/* Hintergründe (Plattform › Hintergründe): Feld «hg» in config/plattform (JSON-Text, Aufbau siehe shared/fwhintergrund.js einstellungen()).
   Nur eigene Bilder: config/hgbild-<id> { d: data:-URL, u } (öffentlich lesbar, nur Administrator). Keine gezeichneten Motive mehr (Bastian 29.12.2026).
   Titel mit Datum («Vorlagen», hg.v): beim Bild wählbar, von Hand änder- und löschbar. Jedes Bild und jeder Titel ist auf- und zuklappbar, jedes Bild hat eine Vorschau. */
const HG = () => window.FWHintergrund;
const hgSrv = () => { try { return JSON.parse((S.pf && S.pf.hg) || '{}') || {}; } catch (e) { return {}; } };
const hgCfg = () => S.hgE || hgSrv();
const hgEdit = () => {
  if (!S.hgE) S.hgE = JSON.parse(JSON.stringify(hgSrv()));
  const c = S.hgE; c.b = c.b || []; if (!Array.isArray(c.v)) c.v = HG().vorlagen(c); delete c.m; return c;
};
const mmtt2date = v => { const m = /^(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${new Date().getFullYear()}-${m[1]}-${m[2]}` : ''; };
const date2mmtt = v => { const m = /^\d{4}-(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${m[1]}-${m[2]}` : ''; };
const dmm = d => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tt = v => { const m = /^(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${+m[2]}.${+m[1]}.` : '?'; };
const STK = [[1, 'blass'], [2, 'mittel'], [3, 'kräftig']];
// nächstes (oder laufendes) berechnetes Datum, z. B. Ostern
function hgAuto(a) { const n = new Date(), y = n.getFullYear(), d = HG().autoDatum(a, y); return new Date(d.bis.getTime() + 864e5) > n ? d : HG().autoDatum(a, y + 1); }
const hgZeit = z => { if (!z.a) return z.von && z.bis ? (z.von === z.bis ? tt(z.von) : tt(z.von) + ' – ' + tt(z.bis)) : 'kein Datum'; const d = hgAuto(z.a); return `${tt(dmm(d.von))} – ${tt(dmm(d.bis))}${d.bis.getFullYear()} (jedes Jahr berechnet)`; };
function hgName(k, c) {
  if (!k) return 'kein Bild, Hintergrund einfarbig';
  const i = k.slice(5), b = (c.b || []).find(x => x.id === i || x.idN === i); if (!b) return 'eigenes Bild';
  return '«' + (HG().titel(b, c) || 'ohne Titel') + '»' + (b.idN ? (b.idN === i ? ', Nachtbild' : ', Tagbild') : '');
}
S.hgOpen = new Set();   // aufgeklappte Bilder und Titel
function renderHg() {
  const H = HG(), box = $('#hgBilder'); if (!box) return;
  if (!H) { box.innerHTML = '<p class="mute">Die Hintergründe konnten nicht geladen werden. Bitte Seite neu laden.</p>'; return; }
  const c = hgCfg(), B = c.b || [], V = H.vorlagen(c), ok = !!S.user, dis = ok ? '' : ' disabled', auf = k => S.hgOpen.has(k) ? ' open' : '';
  $('#hgApps').checked = c.apps !== false; $('#hgApps').disabled = !ok;
  const sz = H.sonnenzeiten(new Date()), hm = d => d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
  $('#hgHeute').innerHTML = `Jetzt: <b>${esc(hgName(H.heute(new Date(), c), c))}</b>. Heute am Startort der Plattform: Sonnenaufgang ${hm(sz.auf)}, Sonnenuntergang ${hm(sz.unter)} Uhr.`;
  $('#hgNB').textContent = B.length || 'noch keine'; $('#hgNV').textContent = V.length || 'keine';
  const dat = (z, k) => `<label>von<input type="date" data-a="von" value="${mmtt2date(z.von)}"${dis}></label><label>bis<input type="date" data-a="bis" value="${mmtt2date(z.bis)}"${dis}></label>`;
  box.innerHTML = B.length ? B.map(b => {
    const z = H.quelle(b, c), vl = z !== b, t = H.titel(b, c);
    return `<details class="hgk${b.an === false ? ' hgaus' : ''}" data-id="${esc(b.id)}" data-k="${esc(b.id)}"${auf(b.id)}><summary><div class="hgv" data-bild="${esc(b.id)}"></div>
        <span class="tx"><b>${esc(t || 'Ohne Titel')}</b><small>${esc(hgZeit(z))}${b.an === false ? ' · ausgeschaltet' : ''}${b.idN ? ' · Tag und Nacht' : ''}</small></span></summary>
      <div class="hgz"><label>Titel und Datum<select data-a="t"${dis}><option value="">Eigener Titel, eigenes Datum</option>${V.map(v => `<option value="${esc(v.id)}"${b.t === v.id ? ' selected' : ''}>${esc(v.n || 'Ohne Titel')}</option>`).join('')}</select></label>
        ${vl ? `<span class="fix">${esc(hgZeit(z))}</span>` : `<label>Titel<input data-a="n" maxlength="40" value="${esc(b.n || '')}" placeholder="z. B. Feuerwehrfest"${dis}></label>${dat(b)}`}</div>
      <div class="hgz"><label>Stärke<select data-a="s"${dis}>${STK.map(([v, l]) => `<option value="${v}"${(b.s || 1) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        ${b.idN ? `<label>Tag und Nacht<select data-a="tn"${dis}>${H.TN.map(([k, l]) => `<option value="${k}"${(b.tn || 'sonne') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
        <label class="chk"><input type="checkbox" data-a="an"${b.an === false ? '' : ' checked'}${dis}> Anzeigen</label></div>
      <div class="hgz"><button type="button" data-a="vor">Vorschau</button>
        ${b.idN ? `<button type="button" data-a="nachtdel"${dis}>Nachtbild löschen</button>` : `<button type="button" data-a="nacht"${dis}>+ Nachtbild hochladen …</button>`}
        <button type="button" class="danger" data-a="del"${dis}>Bild löschen</button></div></details>`;
  }).join('') : '<p class="mute" style="margin:6px 0">Noch keine eigenen Bilder.</p>';
  for (const b of B) hgThumb(b.id);
  $('#hgVorl').innerHTML = V.length ? V.map(v => { const n = B.filter(b => b.t === v.id).length, k = 'v:' + v.id;
    return `<details class="hgk" data-v="${esc(v.id)}" data-k="${esc(k)}"${auf(k)}><summary><span class="tx"><b>${esc(v.n || 'Ohne Titel')}</b><small>${esc(hgZeit(v))} · ${n ? n + (n === 1 ? ' Bild' : ' Bilder') : 'noch kein Bild'}</small></span></summary>
      <div class="hgz"><label>Titel<input data-a="n" maxlength="40" value="${esc(v.n || '')}" placeholder="z. B. Hauptübung"${dis}></label>
        <label>Datum<select data-a="art"${dis}><option value="">Fester Zeitraum</option>${Object.entries(H.AUTO).map(([a, l]) => `<option value="${a}"${v.a === a ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${v.a ? '' : dat(v)}</div>
      <div class="hgz"><button type="button" data-a="bild"${dis}${B.length >= 12 ? ' disabled' : ''}>+ Bild zu diesem Titel …</button><button type="button" class="danger" data-a="del"${dis}>Titel löschen</button></div></details>`; }).join('')
    : '<p class="mute" style="margin:6px 0">Keine Titel. Mit «+ Neuer Titel» anlegen.</p>';
  const zu = !B.some(b => S.hgOpen.has(b.id)); $('#hgAuf').textContent = zu ? 'Alle aufklappen' : 'Alle zuklappen'; $('#hgAuf').hidden = B.length < 2;
  $('#hgAdd').disabled = !ok || B.length >= 12; $('#hgVAdd').disabled = !ok || V.length >= 40; $('#hgSave').disabled = !ok || !S.hgE;
}
/* Eigenes Bild holen: vom Gerät, sonst einmal aus der Datenbank (angemeldet) */
async function hgBild(id) {
  if (S.hgImg && S.hgImg[id]) return S.hgImg[id];
  const c = HG() && HG().bildCache(id); if (c) return c.d;
  if (!fs) return '';
  try { const x = await F.getDoc(F.doc(fs, 'config', 'hgbild-' + id)), d = x.exists() && x.data().d; if (HG().okBild(d)) { (S.hgImg = S.hgImg || {})[id] = d; return d; } } catch (e) {}
  return '';
}
async function hgThumb(id) { const d = await hgBild(id), el = document.querySelector(`.hgv[data-bild="${id}"]`); if (el && d) el.style.backgroundImage = `url("${d}")`; }
/* Vorschau: so wirkt das Bild mit der eingestellten Stärke (auch vor dem Speichern) */
const V0 = { b: null, app: false, nacht: false, hoch: false };
async function hgVorschau() {
  const c = hgCfg(), b = (c.b || []).find(x => x.id === V0.b); if (!b) return; const id = V0.nacht && b.idN ? b.idN : b.id, aus = V0.app && c.apps === false;
  $('#vT').textContent = 'Vorschau: ' + (HG().titel(b, c) || 'Ohne Titel');
  const ch = (k, v, l) => `<button type="button" data-k="${k}" data-w="${v ? 1 : ''}" class="${V0[k] === v ? 'on' : ''}" aria-pressed="${V0[k] === v}">${l}</button>`;
  $('#vWahl').innerHTML = ch('app', false, 'Startseite') + ch('app', true, 'In den Apps') + ch('hoch', false, 'Quer') + ch('hoch', true, 'Hoch (Handy)') + (b.idN ? ch('nacht', false, 'Tagbild') + ch('nacht', true, 'Nachtbild') : '');
  $('#vFl').classList.toggle('hoch', V0.hoch);
  const el = $('#vFl .vb'); el.style.opacity = aus ? 0 : HG().deckung(b.s, !V0.app);
  $('#vInfo').textContent = aus ? 'In den Apps ist der Hintergrund ausgeschaltet (Häkchen «Auch in den Apps zeigen»).' : `Stärke: ${(STK.find(x => x[0] === (b.s || 1)) || STK[0])[1]}${V0.app ? ', in den Apps blasser, damit der Text lesbar bleibt' : ''}. Zeitraum: ${hgZeit(HG().quelle(b, c))}`;
  $('#vEcht').href = '../start/?hg=bild:' + encodeURIComponent(id);
  const my = V0.seq = (V0.seq || 0) + 1, d = await hgBild(id); if (my !== V0.seq) return;
  el.style.backgroundImage = d ? `url("${d}")` : ''; if (!d) $('#vInfo').textContent = 'Das Bild konnte nicht geladen werden (kein Internet?).';
}
$('#vWahl').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { V0[b.dataset.k] = !!b.dataset.w; hgVorschau(); } });
function hgDirty(t) { $('#hgSave').disabled = !S.user; const el = $('#hgErr'); el.style.color = ''; el.textContent = t || 'Geändert – mit «Hintergründe speichern» übernehmen.'; }
$('#hgApps').addEventListener('change', e => { const c = hgEdit(); if (e.target.checked) delete c.apps; else c.apps = false; hgDirty(); renderHg(); });
// Auf-/zugeklappt merken (sonst klappt beim Neuzeichnen alles wieder zu)
for (const id of ['#hgBilder', '#hgVorl']) $(id).addEventListener('toggle', e => { const d = e.target; if (!d.dataset || !d.dataset.k || !d.isConnected) return; S.hgOpen[d.open ? 'add' : 'delete'](d.dataset.k);
  if (id === '#hgBilder') $('#hgAuf').textContent = (hgCfg().b || []).some(b => S.hgOpen.has(b.id)) ? 'Alle zuklappen' : 'Alle aufklappen'; }, true);
$('#hgAuf').onclick = () => { const B = hgCfg().b || [], zu = B.some(b => S.hgOpen.has(b.id)); for (const b of B) S.hgOpen[zu ? 'delete' : 'add'](b.id); renderHg(); };
{ let o = {}; try { o = JSON.parse(localStorage.getItem('es-hgs')) || {}; } catch (e) {}
  for (const d of document.querySelectorAll('.hgs')) { if (d.dataset.s in o) d.open = !!o[d.dataset.s]; d.addEventListener('toggle', e => { if (e.target !== d) return; o[d.dataset.s] = d.open; try { localStorage.setItem('es-hgs', JSON.stringify(o)); } catch (x) {} }); } }
$('#hgBilder').addEventListener('change', e => {
  const li = e.target.closest('[data-id]'), a = e.target.dataset.a; if (!li || !a) return;
  const c = hgEdit(), b = c.b.find(x => x.id === li.dataset.id); if (!b) return;
  if (a === 'an') { if (e.target.checked) delete b.an; else b.an = false; }
  if (a === 't') { if (e.target.value) b.t = e.target.value; else { hgAbgleich(c); delete b.t; } }
  if (a === 'n') b.n = e.target.value.trim().slice(0, 40);
  if (a === 'von' || a === 'bis') { const v = date2mmtt(e.target.value); if (v) b[a] = v; }
  if (a === 's') b.s = +e.target.value || 1;
  if (a === 'tn') { if (e.target.value === 'sonne') delete b.tn; else b.tn = e.target.value; }
  hgDirty(); if (a === 'n' || a === 'von' || a === 'bis') hgKopf(li, b, c); else renderHg();
});
// Nur die Kopfzeile nachführen, damit das nächste Feld den Cursor behält
function hgKopf(li, z, c) { li.querySelector('summary b').textContent = z.n || 'Ohne Titel'; const sm = li.querySelector('summary small'), r = sm.textContent.split(' · ').slice(1); sm.textContent = [hgZeit(z), ...r].join(' · '); $('#hgSave').disabled = !S.user; }
$('#hgBilder').addEventListener('click', e => {
  const btn = e.target.closest('button[data-a]'); if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id, a = btn.dataset.a;
  if (a === 'vor') { Object.assign(V0, { b: id, nacht: false }); hgVorschau(); $('#dV').showModal(); return; }
  const b = hgEdit().b.find(x => x.id === id); if (!b) return; const name = HG().titel(b, hgCfg()) || 'Bild';
  if (a === 'nacht') { S.hgZiel = id; S.hgVor = null; $('#hgFile').click(); return; }
  if (a === 'nachtdel') return confirmBox('Nachtbild löschen?', `Bei «${name}» kommt dann Tag und Nacht das gleiche Bild.`, async () => {
    const c = hgEdit(), x = c.b.find(y => y.id === id); if (!x) return; const n = x.idN; delete x.idN; delete x.uN; delete x.tn;
    if (await hgSpeichern('✓ Nachtbild gelöscht')) { try { await F.deleteDoc(F.doc(fs, 'config', 'hgbild-' + n)); } catch (y) {} }
  }, 'Löschen');
  if (a !== 'del') return;
  confirmBox('Bild löschen?', `«${name}» wird auf allen Geräten entfernt${b.idN ? ', mit seinem Nachtbild' : ''}. Der Titel bleibt als Vorlage.`, async () => {
    const c = hgEdit(); c.b = c.b.filter(x => x.id !== id); S.hgOpen.delete(id);
    if (await hgSpeichern('✓ Bild gelöscht')) for (const i of [id, b.idN].filter(Boolean)) { try { await F.deleteDoc(F.doc(fs, 'config', 'hgbild-' + i)); } catch (x) {} }
  }, 'Löschen');
});
/* Titel mit Datum (Vorlagen) */
// Titel und Datum der Vorlage auch beim Bild ablegen: für Geräte mit älterem Stand und falls der Titel gelöscht wird
function hgAbgleich(c) { for (const b of c.b) { const v = b.t && c.v.find(x => x.id === b.t); if (!v) { delete b.t; continue; } b.n = v.n; if (v.a) { const d = hgAuto(v.a); b.von = dmm(d.von); b.bis = dmm(d.bis); } else { b.von = v.von; b.bis = v.bis; } } }
$('#hgVAdd').onclick = () => {
  const c = hgEdit(), id = uid('v'), h = dmm(new Date()); c.v.push({ id, n: '', von: h, bis: h }); S.hgOpen.add('v:' + id); hgDirty('Titel und Datum eintragen, dann speichern.'); renderHg();
  const el = document.querySelector(`#hgVorl [data-v="${id}"] input[data-a=n]`); if (el) el.focus();
};
$('#hgVorl').addEventListener('change', e => {
  const li = e.target.closest('[data-v]'), a = e.target.dataset.a; if (!li || !a) return;
  const c = hgEdit(), v = c.v.find(x => x.id === li.dataset.v); if (!v) return;
  if (a === 'n') v.n = e.target.value.trim().slice(0, 40);
  if (a === 'von' || a === 'bis') { const d = date2mmtt(e.target.value); if (d) v[a] = d; }
  if (a === 'art') { if (e.target.value) { v.a = e.target.value; delete v.von; delete v.bis; } else { const d = hgAuto(v.a); delete v.a; v.von = dmm(d.von); v.bis = dmm(d.bis); } }
  hgDirty(); if (a === 'art') renderHg(); else hgKopf(li, v, c);
});
$('#hgVorl').addEventListener('click', e => {
  const btn = e.target.closest('button[data-a]'); if (!btn) return; const id = btn.closest('[data-v]').dataset.v;
  if (btn.dataset.a === 'bild') { S.hgZiel = null; S.hgVor = id; $('#hgFile').click(); return; }
  const v = hgEdit().v.find(x => x.id === id); if (!v) return; const n = hgCfg().b.filter(b => b.t === id).length;
  confirmBox('Titel löschen?', `«${v.n || 'Ohne Titel'}» verschwindet aus den Vorlagen.` + (n ? ` ${n === 1 ? 'Ein Bild behält' : n + ' Bilder behalten'} Titel und Datum${v.a ? ' von diesem Jahr (danach nicht mehr automatisch berechnet)' : ''}.` : ''), async () => {
    const c = hgEdit(); hgAbgleich(c); for (const b of c.b) if (b.t === id) delete b.t; c.v = c.v.filter(x => x.id !== id); S.hgOpen.delete('v:' + id);
    await hgSpeichern('✓ Titel gelöscht');
  }, 'Löschen');
});
$('#hgAdd').onclick = () => { S.hgZiel = null; S.hgVor = null; $('#hgFile').click(); };
async function hgKlein(file) {   // längste Seite höchstens 1920 px, JPEG, höchstens ~600 KB
  const url = URL.createObjectURL(file), img = new Image();
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  for (const [N, q] of [[1920, .78], [1600, .72], [1280, .68], [1024, .62]]) {
    const k = Math.min(1, N / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = cv.getContext('2d'); g.fillStyle = '#efedea'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    const d = cv.toDataURL('image/jpeg', q); if (d.length <= 800000) return d;
  }
  return null;
}
$('#hgFile').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
  const el = $('#hgErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  el.textContent = 'Bild wird verkleinert …';
  let d = null; try { d = await hgKlein(file); } catch (x) { el.textContent = 'Dieses Bild lässt sich nicht öffnen.'; return; }
  if (!d) { el.textContent = 'Das Bild ist zu gross. Bitte ein anderes wählen.'; return; }
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4), u = Date.now();
  el.textContent = `Lädt hoch (${Math.round(d.length * .75 / 1024)} KB) …`;
  try { await F.setDoc(F.doc(fs, 'config', 'hgbild-' + id), { d, u, by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht hochgeladen: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  (S.hgImg = S.hgImg || {})[id] = d;
  const ziel = S.hgZiel && hgEdit().b.find(x => x.id === S.hgZiel); S.hgZiel = null;
  if (ziel) {   // Nachtbild zu einem vorhandenen Bild
    const alt = ziel.idN; ziel.idN = id; ziel.uN = u;
    if (await hgSpeichern('✓ Nachtbild hochgeladen. Standard: Tag von Sonnenaufgang bis Sonnenuntergang – beim Bild änderbar.') && alt) { try { await F.deleteDoc(F.doc(fs, 'config', 'hgbild-' + alt)); } catch (x) {} }
    return;
  }
  const c = hgEdit(), t = new Date(), vor = S.hgVor && c.v.find(x => x.id === S.hgVor); S.hgVor = null;
  c.b.push(vor ? { id, t: vor.id, s: 1, u } : { id, n: (file.name || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 40), von: dmm(t), bis: dmm(new Date(t.getTime() + 6 * 864e5)), s: 1, u });
  S.hgOpen.add(id); document.querySelector('.hgs[data-s=b]').open = true;
  await hgSpeichern(vor ? `✓ Bild hochgeladen zu «${vor.n}»` : '✓ Bild hochgeladen. Es läuft ab heute eine Woche lang – beim Bild einen Titel wählen oder das Datum anpassen und speichern.');
});
async function hgSpeichern(okText) {
  const el = $('#hgErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return false; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return false; }
  const c = hgEdit(), leer = c.v.find(v => !v.n); if (leer) { el.textContent = 'Nicht gespeichert: Bei den Vorlagen fehlt ein Titel.'; S.hgOpen.add('v:' + leer.id); document.querySelector('.hgs[data-s=v]').open = true; renderHg(); return false; }
  hgAbgleich(c); for (const b of c.b) if (!b.von || !b.bis) { el.textContent = 'Bitte bei jedem Bild «von» und «bis» angeben.'; return false; }
  const hg = JSON.stringify(c); el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { hg, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf die Plattform ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); S.hgE = null; renderHg(); return false; }
  FWPlattform.write({ ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), hg }); S.pf = FWPlattform.get(); S.hgE = null;
  if (HG()) HG().zeichnen();
  renderHg(); el.textContent = okText || '✓ Gespeichert (die anderen Geräte übernehmen es innert ca. 10 Minuten oder beim nächsten Öffnen)'; el.style.color = 'var(--ok)'; msg('Gespeichert');
  return true;
}
$('#hgSave').onclick = () => hgSpeichern();
/* Wiki: eigener Name (Firestore config/plattform.wiki; leer = Standard «RTL Wiki» bzw. «Wiki») */
function renderWiki() {
  const f = $('#fWiki').elements;
  if (!S.wikiDirty) f.wiki.value = (S.pf && S.pf.wiki) || '';
  f.wiki.placeholder = 'Ohne Eintrag: ' + (window.FWPlattform ? FWPlattform.wiki() : 'RTL Wiki');
  $('#bWiki').disabled = !S.user;
}
$('#fWiki').addEventListener('input', () => { S.wikiDirty = true; $('#wikiErr').textContent = ''; });
$('#fWiki').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#wikiErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.pfSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const wiki = e.target.elements.wiki.value.trim().slice(0, 18); el.textContent = 'Speichert …';
  try { await F.setDoc(DP, { wiki, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator darf das ändern).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  const neu = { ...FWPlattform.get(), ...(S.pf || {}), logo: FWPlattform.logo(), wiki }; if (!wiki) delete neu.wiki;
  FWPlattform.write(neu); S.pf = FWPlattform.get(); S.wikiDirty = false; renderWiki();
  el.textContent = '✓ Gespeichert: das Wiki heisst jetzt «' + FWPlattform.wiki() + '» (die anderen Geräte übernehmen es innert ca. 10 Minuten oder beim nächsten Öffnen)'; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Brandwache (früher «Schichtplanung»): Standard für neue Brandwachen (Bastian 2026-12-29: «Wer darf sich melden sollen die Standards in den Einstellungen gewählt und
   eingerichtet werden können»). Firestore config/schicht { fkt: [{ f, n }], adf, upd, by }; gelesen von schicht/app.js. */
function renderSchicht() {
  const el = $('#fSchicht').elements, c = S.spSrv || {}, n = {}; if (!S.spDirty) { S.spN = null; el.adf.value = c.adf || 2; }
  (S.spN || (Array.isArray(c.fkt) ? c.fkt : [])).forEach(r => { n[norm(r.f)] = +r.n || 0; }); S.spL = gruppen().map(f => ({ f, n: n[norm(f)] || 0 }));   // Gruppen gespiegelt aus Einstellungen › Personen
  const L = S.spL, sum = L.reduce((a, r) => a + r.n, 0), adf = +el.adf.value || 0, st = 'min-width:44px;min-height:44px;margin:0';
  $('#spFkt').innerHTML = L.map((r, i) => `<div class="bar" data-i="${i}" style="align-items:center;flex-wrap:nowrap"><b style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(r.f)}</b>
    <button type="button" data-a="-" style="${st}" aria-label="${esc(r.f)} weniger"${r.n ? '' : ' disabled'}>−</button><b style="min-width:22px;text-align:center">${r.n}</b><button type="button" data-a="+" style="${st}" aria-label="${esc(r.f)} mehr"${sum < adf ? '' : ' disabled'}>+</button></div>`).join('') || '<p class="mute">Noch keine Gruppen: Alle AdF dürfen sich melden.</p>';
  const T = L.filter(r => r.n).map(r => r.n + ' × ' + r.f); $('#spInfo').textContent = sum > adf ? `${sum - adf} zu viel: Anzahl AdF erhöhen oder Gruppen senken.` : !sum ? 'Ohne Vorgabe dürfen sich alle AdF melden.' : `Pro Schicht: ${T.concat(adf > sum ? [`${adf - sum} × ohne Anforderung`] : []).join(', ')}.`;
}
const spAend = () => { S.spDirty = true; S.spN = S.spL; $('#spErr').textContent = ''; renderSchicht(); };
$('#spFkt').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const r = S.spL[+b.closest('[data-i]').dataset.i]; r.n = Math.max(0, r.n + (b.dataset.a === '+' ? 1 : -1)); spAend(); });
$('#fSchicht').elements.adf.addEventListener('input', spAend);
$('#spGr').onclick = () => { S.tab = 'personen'; S.q = ''; render(); $('#grBox').open = true; $('#grBox').scrollIntoView({ block: 'center' }); };
$('#fSchicht').addEventListener('submit', async e => {
  e.preventDefault(); const er = $('#spErr'), adf = Math.round(+e.target.elements.adf.value) || 0; er.style.color = '';
  if (adf < 1 || adf > 20) { er.textContent = 'AdF pro Schicht: 1 bis 20.'; return; }
  if (S.spL.reduce((a, r) => a + r.n, 0) > adf) { er.textContent = 'Mehr Plätze verteilt als AdF pro Schicht.'; return; }
  try { await F.setDoc(F.doc(fs, 'config', 'schicht'), { fkt: S.spL, adf, upd: Date.now(), by: S.user.email }); }
  catch (x) { er.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : (x && (x.code || x.message))); return; }
  S.spDirty = false; er.style.color = 'var(--ok,#1d7a46)'; er.textContent = '✓ Gespeichert';
});

/* Schadenmeldung: Empfänger pro Rubrik (Bastian 2026-12-29). Firestore config/schaden { mail: { fz, al, pa }, upd, by }, nur für angemeldete Konten lesbar.
   Bestehende Regel «config», keine Änderung nötig. Die App Schadenmeldung liest es beim Öffnen. */
const SM_RUB = { fz: 'Fahrzeug', al: 'Allgemein', pa: 'Persönliche Ausrüstung', tel: 'Neue Telefonnummer' };
function renderSchaden() {
  const f = $('#fSchaden').elements;
  if (!S.smDirty) for (const k of Object.keys(SM_RUB)) f[k].value = (S.smSrv && S.smSrv[k]) || '';
  $('#bSchaden').disabled = !S.user || !S.smSrv;
}
$('#fSchaden').addEventListener('input', () => { S.smDirty = true; $('#smErr').textContent = ''; });
$('#fSchaden').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#smErr'), f = e.target.elements, mail = {}; el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.smSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  if (!navigator.onLine) { el.textContent = 'Nicht gespeichert: keine Internetverbindung.'; return; }
  for (const [k, t] of Object.entries(SM_RUB)) {
    const l = f[k].value.split(/[,;\s]+/).filter(Boolean), falsch = l.find(a => !/^[^@<>"'?&]+@[^@<>"'?&]+\.[a-z]{2,}$/i.test(a));
    if (falsch) { el.textContent = `«${t}»: «${falsch}» ist keine gültige E-Mail-Adresse.`; f[k].focus(); return; }
    mail[k] = l.join(',');
  }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'schaden'), { mail, upd: Date.now(), by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.smSrv = mail; S.smDirty = false; renderSchaden();
  const leer = Object.keys(SM_RUB).filter(k => !mail[k]).map(k => SM_RUB[k]);
  el.textContent = '✓ Gespeichert' + (leer.length ? '. Noch ohne Empfänger: ' + leer.join(', ') : ''); el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Einsatzpläne: Standard-Distanz (Firestore config/plaene, Recht «Einsatzpläne › Pläne hinzufügen und bearbeiten») */
let fbEd = null;   // Fahrtenbuch: Fragen + Grenzen (shared/fwfbfragen.js), einmal erstellt, bleibt live
const planMay = () => !window.FWZugriff || FWZugriff.darf('plaene', 'bearbeiten');
function renderPlanR() {
  const n = $('#planR'); if (!n) return; const ok = !!S.user && planMay();
  if (!S.planDirty) n.value = window.FWPlattform ? FWPlattform.planDef() : 50;
  $('#planRV').textContent = n.value + ' m'; n.disabled = !ok; $('#bPlanR').disabled = !ok;
  if (!ok && S.user) $('#planRErr').textContent = 'Nur wer Einsatzpläne bearbeiten darf, kann die Distanz ändern.';
}
$('#planR').addEventListener('input', () => { S.planDirty = true; $('#planRV').textContent = $('#planR').value + ' m'; $('#planRErr').textContent = ''; });
$('#fPlanR').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#planRErr'); el.style.color = '';
  if (!S.user || !planMay()) { el.textContent = 'Nur wer Einsatzpläne bearbeiten darf, kann die Distanz ändern.'; return; }
  const r = Math.round(+$('#planR').value); if (!(r >= 20 && r <= 500)) { el.textContent = 'Bitte 20 bis 500 m wählen.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'plaene'), { radius: r, upd: Date.now(), by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  if (window.FWPlattform) FWPlattform.setPlanDef(r); S.planDirty = false; renderPlanR();
  el.textContent = `✓ Gespeichert: Pläne ohne eigenen Radius gelten bis ${r} m`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
addEventListener('fw-zugriff', renderPlanR);
/* Werkleitungen und Karten (Bastian 2026-12-29): Liste von Kartendiensten (WMS) in config/werkleitungen { dienste, upd, by }
   (shared/fwwerk.js). Pro Dienst Name, Adresse, Benutzer, Passwort und die angehakten Ebenen. «Ebenen laden» holt die Liste
   des Dienstes. Das Passwort wird nie ins Feld zurückgeschrieben; leer lassen = gespeichertes behalten. Ändern nur der Administrator. */
const wkNeuId = () => 'd' + Date.now().toString(36);
S.wkOpen = new Set();   // geöffnete Felder (nur auf diesem Bildschirm)
function wkStart() {   // Bearbeitungs-Kopie aus dem Server-Stand
  S.wkE = (window.FWWerk ? FWWerk.dienste(S.wk && (S.wk.dienste || S.wk.url) ? S.wk : null) : []).map(d => ({ ...d, pwNeu: '', hatPw: !!d.pw, verf: null, alt: d.ebenen.slice(), info: '' }));
  S.wkDirty = false;
}
function renderWerk() {
  const box = $('#wkList'); if (!box) return; const ok = !!S.user && !!F;
  if (S.wkErr) { box.innerHTML = `<p class="err">${esc(S.wkErr)}</p>`; return; }
  if (S.wk === undefined) { box.innerHTML = '<p class="mute">Lädt …</p>'; return; }
  if (!S.wkE) wkStart();
  box.innerHTML = S.wkE.map((d, i) => {
    const gew = new Set(d.ebenen.map(e => e.layer));
    const liste = d.verf ? d.verf : d.ebenen.map(e => ({ ...e, titel: e.t }));
    const offen = S.wkOpen.has(d.id);
    // Geschlossen: kleines Feld als Übersicht (Name, Karten, Anmeldung); antippen öffnet (Bastian 2026-12-29)
    const kopf = `<button type="button" data-wk="auf" aria-expanded="${offen}" style="display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;padding:0;text-align:left;cursor:pointer;font:inherit;color:inherit">
        <span style="flex:1;min-width:0"><b style="display:block">${esc(d.name || 'Kartendienst')}</b>
        <span style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">${d.ebenen.length ? d.ebenen.map(e => `<span style="border:2px solid ${e.farbe};color:${e.farbe};border-radius:999px;padding:1px 8px;font-size:13px;font-weight:600">${esc(e.t)}</span>`).join('') : '<span class="mute" style="font-size:13px">keine Karten angehakt</span>'}</span>
        <span class="mute" style="display:block;font-size:12.5px;margin-top:4px">${d.user ? 'mit Anmeldung' : 'ohne Anmeldung'} · ${esc((d.url || '').replace(/^https:\/\//, ''))}</span></span>
        <span aria-hidden="true" style="font-size:20px;color:#44546a">${offen ? '▾' : '▸'}</span></button>`;
    if (!offen) return `<div class="wkD" data-wi="${i}" style="border:2px solid #44546a;border-radius:12px;padding:10px 12px;margin-bottom:10px">${kopf}</div>`;
    return `<div class="wkD" data-wi="${i}" style="border:2px solid #44546a;border-radius:12px;padding:12px;margin-bottom:12px">
      ${kopf}<div class="bar" style="margin:10px 0 6px;justify-content:flex-end"><button type="button" class="danger" data-wk="del">Entfernen</button></div>
      <label>Name<input data-wf="name" value="${esc(d.name)}" maxlength="60"></label>
      <label>Adresse (WMS)<input data-wf="url" type="url" inputmode="url" spellcheck="false" autocapitalize="off" value="${esc(d.url)}" maxlength="400"></label>
      <label>Benutzer<input data-wf="user" autocomplete="off" spellcheck="false" autocapitalize="off" value="${esc(d.user)}" maxlength="120"></label>
      <label>Passwort<input data-wf="pwNeu" type="password" autocomplete="new-password" maxlength="200" value="${esc(d.pwNeu || '')}" placeholder="${d.hatPw ? 'gespeichert – leer lassen = behalten' : 'ohne Anmeldung leer lassen'}"></label>
      <div class="bar" style="margin:8px 0 4px"><button type="button" class="btn" data-wk="laden">Ebenen laden</button><span class="mute" style="font-size:14px">${esc(d.info)}</span></div>
      ${liste.length ? `<div class="sec" style="margin-top:6px">EBENEN (angehakt = in den Apps wählbar)</div>` + liste.map(e => `<label class="chk"><input type="checkbox" data-wl="${esc(e.layer)}"${gew.has(e.layer) ? ' checked' : ''}> <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${e.farbe};margin-right:4px"></span>${esc(e.t)}${e.titel && e.titel !== e.t ? ` <small class="mute">(${esc(e.titel)})</small>` : ''}</label>`).join('') : '<p class="mute" style="font-size:14px;margin:4px 0">Noch keine Ebenen. «Ebenen laden» antippen.</p>'}
    </div>`;
  }).join('') || '<p class="mute">Noch kein Kartendienst. «＋ Kartendienst» antippen.</p>';
  for (const el of box.querySelectorAll('input,button')) el.disabled = !ok;
  $('#bWkAdd').disabled = !ok || S.wkE.length >= 10; $('#bWkSave').disabled = !ok; $('#bWkUndo').hidden = !S.wkDirty;
}
$('#wkList').addEventListener('input', e => {
  const c = e.target.closest('.wkD'); if (!c) return; const d = S.wkE[+c.dataset.wi]; S.wkDirty = true; $('#bWkUndo').hidden = false; $('#wkErr').textContent = '';
  if (e.target.dataset.wf) d[e.target.dataset.wf] = e.target.value;
  if (e.target.dataset.wf === 'user' && e.target.value.trim() !== (FWWerk.dienste(S.wk).find(x => x.id === d.id) || {}).user) d.hatPw = false;
});
$('#wkList').addEventListener('change', e => {
  const c = e.target.closest('.wkD'), l = e.target.dataset.wl; if (!c || l == null) return; const d = S.wkE[+c.dataset.wi]; S.wkDirty = true; $('#bWkUndo').hidden = false;
  if (e.target.checked) { const v = (d.verf || d.alt || []).find(x => x.layer === l); if (v && !d.ebenen.some(x => x.layer === l)) d.ebenen.push({ layer: v.layer, t: v.t, farbe: v.farbe }); }
  else d.ebenen = d.ebenen.filter(x => x.layer !== l);
});
const wkPw = d => d.pwNeu || (d.hatPw ? (FWWerk.dienste(S.wk).find(x => x.id === d.id) || {}).pw || '' : '');
$('#wkList').addEventListener('click', async e => {
  const b = e.target.closest('[data-wk]'); if (!b) return; const c = b.closest('.wkD'), i = +c.dataset.wi, d = S.wkE[i];
  if (b.dataset.wk === 'auf') { if (S.wkOpen.has(d.id)) S.wkOpen.delete(d.id); else S.wkOpen.add(d.id); renderWerk(); return; }
  if (b.dataset.wk === 'del') { S.wkE.splice(i, 1); S.wkDirty = true; renderWerk(); return; }
  if (!FWWerk.okUrl(d.url)) { d.info = 'Die Adresse muss mit https:// beginnen.'; renderWerk(); return; }
  d.info = 'Lädt …'; renderWerk();
  try {
    const l = await FWWerk.ebenenLaden({ url: d.url, user: (d.user || '').trim(), pw: wkPw(d) });
    // Reihenfolge: zuerst die schon angehakten, dann der Rest wie im Dienst
    d.verf = l; d.info = l.length ? `✓ ${l.length} Ebenen gefunden` + ((d.user || '').trim() ? ' (mit Anmeldung)' : '') : 'Dienst antwortet, aber ohne Ebenen.';
    if (!(d.name || '').trim() || d.name === 'Kartendienst') d.name = 'Kartendienst ' + (i + 1);
  } catch (x) { d.info = x && x.status === 401 ? 'Abgelehnt: Benutzer oder Passwort falsch.' : 'Keine Antwort (' + ((x && x.message) || 'Fehler') + '). Adresse und Internet prüfen.'; }
  renderWerk();
});
$('#bWkAdd').addEventListener('click', () => { if (!S.wkE) wkStart(); const nid = wkNeuId(); S.wkOpen.add(nid); S.wkE.push({ id: nid, name: 'Kartendienst', url: '', user: '', pw: '', pwNeu: '', hatPw: false, ebenen: [], verf: null, info: '' }); S.wkDirty = true; renderWerk(); });
$('#bWkUndo').addEventListener('click', () => { wkStart(); $('#wkErr').textContent = ''; renderWerk(); });
$('#bWkSave').addEventListener('click', async () => {
  const el = $('#wkErr'); el.style.color = ''; if (!S.user || !S.wkE) return;
  const out = [];
  for (const d of S.wkE) {
    const url = (d.url || '').trim(), user = (d.user || '').trim(), pw = user ? wkPw(d) : '';
    if (!FWWerk.okUrl(url)) { el.textContent = `«${d.name}»: Die Adresse muss mit https:// beginnen.`; return; }
    if (user && !pw) { el.textContent = `«${d.name}»: Bitte auch das Passwort eingeben.`; return; }
    out.push({ id: d.id, name: (d.name || 'Kartendienst').trim().slice(0, 60), url, user, pw, ebenen: d.ebenen.slice(0, 30).map(e => ({ layer: e.layer, t: e.t, farbe: e.farbe })) });
  }
  el.textContent = 'Speichert …';
  const neu = { dienste: out, upd: Date.now(), by: S.user.email };
  try { await F.setDoc(F.doc(fs, 'config', 'werkleitungen'), neu); S.wk = neu; }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu (nur der Administrator).' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.wkE = null; el.textContent = '✓ Gespeichert. Gilt sofort auf allen angemeldeten Geräten.'; el.style.color = 'var(--ok)'; msg('Gespeichert'); renderWerk();
});
/* Führungsrhythmus: Standard-Intervall für neue Einsätze (Firestore config/einsatzleiter { rh: Minuten, 0 = aus }), ohne Dokument 10 Min.
   Bastian 2026-12-23: «fixieren welcher Wert Standard sein soll». Gelesen vom Einsatzleiter und FU-Dashboard (einsatzleiter/app.js). */
const RH_W = [5, 10, 15, 20, 30, 0];
function renderRh() {
  const box = $('#rhWahl'); if (!box) return; const sel = S.rhSel ?? 10;
  box.innerHTML = RH_W.map(n => `<button type="button" role="radio" aria-checked="${sel === n}" data-rh="${n}" class="${sel === n ? 'on' : ''}"${S.user ? '' : ' disabled'}>${n ? n + ' Min.' : 'Aus'}</button>`).join('');
  $('#bRhStd').disabled = !S.user;
}
$('#rhWahl').addEventListener('click', e => { const b = e.target.closest('[data-rh]'); if (!b) return; S.rhSel = +b.dataset.rh; S.rhDirty = true; $('#rhErr').textContent = ''; renderRh(); });
$('#fRh').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#rhErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const n = S.rhSel ?? 10; if (!RH_W.includes(n)) return; el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'einsatzleiter'), { rh: n, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.rhDirty = false; S.rhStd = n; renderRh();
  el.textContent = `✓ Gespeichert: neue Einsätze starten mit ${n ? n + ' Min.' : 'Führungsrhythmus aus'}`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Automatische Einträge «vor Ort» (Bastian 2026-12-28): Einsatzleiter config/einsatzleiter.vorOrt { an, radius },
   Maschinist config/maschinist.auto { radius, ein, min }. Gelesen von einsatzleiter/app.js und shared/fwmaort.js. */
const zahl = (v, lo, hi) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n >= lo && n <= hi ? n : null; };
function renderVo() { const f = $('#fVo'); if (!f) return; const v = S.voSrv || {}; f.an.checked = v.an !== false; f.radius.value = v.radius || 100; $('#bVo').disabled = !S.user; }
function renderMa() { const f = $('#fMa'); if (!f) return; const v = S.maSrv || {}; f.radius.value = v.radius || 100; f.ein.checked = v.ein !== false; f.min.value = String(v.min || 1).replace('.', ','); f.min.disabled = !f.ein.checked; $('#bMa').disabled = !S.user; }
$('#fVo').addEventListener('input', () => { S.voDirty = true; $('#voErr').textContent = ''; });
$('#fMa').addEventListener('input', () => { S.maDirty = true; $('#maErr').textContent = ''; $('#fMa').min.disabled = !$('#fMa').ein.checked; });
async function cfgSave(doc, feld, val, el, ok) {
  el.style.color = ''; if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return false; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', doc), { [feld]: val, upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return false; }
  el.textContent = ok; el.style.color = 'var(--ok)'; msg('Gespeichert'); return true;
}
$('#fVo').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, r = zahl(f.radius.value || 100, 20, 1000);
  if (r == null) { $('#voErr').textContent = 'Umkreis: eine Zahl zwischen 20 und 1000 Meter.'; return; }
  const v = { an: f.an.checked, radius: Math.round(r) };
  if (await cfgSave('einsatzleiter', 'vorOrt', v, $('#voErr'), v.an ? `✓ Gespeichert: «Einsatzleiter vor Ort» ab ${v.radius} m` : '✓ Gespeichert: kein automatischer Eintrag')) { S.voDirty = false; S.voSrv = v; }
});
$('#fMa').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, r = zahl(f.radius.value || 100, 20, 1000), m = zahl(f.min.value || 1, 0.5, 60);
  if (r == null) { $('#maErr').textContent = 'Umkreis: eine Zahl zwischen 20 und 1000 Meter.'; return; }
  if (m == null) { $('#maErr').textContent = 'Minuten: eine Zahl zwischen 0,5 und 60.'; return; }
  const v = { radius: Math.round(r), ein: f.ein.checked, min: m };
  if (await cfgSave('maschinist', 'auto', v, $('#maErr'), `✓ Gespeichert: am Einsatzort ab ${v.radius} m` + (v.ein ? `, ein Eintrag bei weniger als ${String(m).replace('.', ',')} Min.` : ''))) { S.maDirty = false; S.maSrv = v; }
});
/* Ortung und Karte (Bastian 2026-12-28): Ampel grün < orange < rot (Minuten) und pro Gerät, wann geortet + gezeigt wird.
   ad_state/ma-cfg { orange, rot, geraete: { <Fahrzeug-ID> | el: { immer, einsatz, uebung, demo } } } – ad_state, damit Depot- und
   ELW-Bildschirm ohne persönliches Konto lesen dürfen (nicht öffentlich). Gelesen von shared/fwmaort.js und shared/fwortkarte.js. */
const OK_SP = [['immer', 'Immer'], ['einsatz', 'Einsatz'], ['uebung', 'Übung'], ['demo', 'Demo']];
const OK_STD = { immer: false, einsatz: true, uebung: true, demo: true };
function okGeraete() { return [{ id: 'el', name: 'Einsatzleiter (iPad)' }, ...((S.d && S.d.fahrzeuge) || []).map(f => ({ id: f.id, name: f.name }))]; }
function renderOk() {
  const f = $('#fOk'); if (!f) return; const v = S.okSrv || {}, g = v.geraete || {};
  f.orange.value = v.orange || 5; f.rot.value = v.rot || 20;
  $('#okTab').innerHTML = '<tr><th>Gerät</th>' + OK_SP.map(([, n]) => `<th>${n}</th>`).join('') + '<th>Handy-Kennung</th></tr>' + okGeraete().map(x => {
    const r = { ...OK_STD, ...(g[x.id] || {}) };
    return `<tr data-g="${esc(x.id)}"><td>${esc(x.name)}</td>` + OK_SP.map(([k]) => `<td><input type="checkbox" data-k="${k}" aria-label="${esc(x.name)} ${k}"${r[k] ? ' checked' : ''}${k !== 'immer' && r.immer ? ' disabled' : ''}></td>`).join('')
      + `<td><input class="okkn" data-kn maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="–" aria-label="${esc(x.name)} Handy-Kennung" value="${esc(typeof r.kennung === 'string' ? r.kennung : '')}"></td></tr>`;
  }).join('');
  $('#bOk').disabled = !S.user;
  renderOkSt();
}
/* Handys mit der App «Traccar Client» (Bastian 2027-01-01: «Handyapps, die einfach das GPS-Signal senden»): Kennung pro Gerät.
   Die Empfangsstelle server/ortung liest ad_state/ma-cfg.traccar { <Kennung>: { id, name, sym } } und meldet sich jede Minute
   unter ad_state/ortung_status { t, version, unbekannt: { <Kennung>: Zeit }, geraete: { <Kennung>: { t, fz, name, acc, batt } } }. */
const KN_RE = /^[A-Za-z0-9_.-]{1,40}$/;
function okZeit(t) { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.floor(m / 60)} Std.` : new Date(t).toLocaleString('de-CH', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function renderOkSt() {
  const el = $('#okSt'); if (!el) return; const st = S.okStat;
  if (!st || !st.t) { el.innerHTML = 'Empfangsstelle für Handys mit «Traccar Client»: <b>noch nie gemeldet</b> (läuft noch nicht).'; return; }
  const ok = Date.now() - st.t < 3 * 60000, kn = ((S.okSrv || {}).traccar) || {};
  let h = `Empfangsstelle für Handys mit «Traccar Client»: <b style="color:${ok ? 'var(--ok)' : 'var(--red)'}">${ok ? 'meldet sich' : 'meldet sich nicht mehr'}</b> (${esc(okZeit(st.t))})`;
  for (const [k, g] of Object.entries(st.geraete || {})) h += `<br>· ${esc((g && g.name) || k)}: letzte Position ${esc(okZeit(g.t || 0))}` + (g.acc ? `, ±${Math.round(g.acc)} m` : '') + (g.batt != null ? `, Akku ${Math.round(g.batt)} %` : '');
  const unb = Object.keys(st.unbekannt || {}).filter(k => !kn[k]);
  if (unb.length) h += `<br><b>Unbekannte Kennung:</b> ${unb.map(esc).join(', ')} – beim richtigen Fahrzeug eintragen und speichern.`;
  el.innerHTML = h;
}
$('#fOk').addEventListener('input', e => {
  S.okDirty = true; $('#okErr').textContent = '';
  const c = e.target.closest('[data-k="immer"]'); if (c) for (const i of c.closest('tr').querySelectorAll('input[data-k]:not([data-k="immer"])')) i.disabled = c.checked;
});
$('#fOk').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, el = $('#okErr'); el.style.color = '';
  const o = zahl(f.orange.value || 5, 1, 600), r = zahl(f.rot.value || 20, 1, 1440);
  if (o == null || r == null || r <= o) { el.textContent = 'Minuten: ganze Zahlen, «Rot ab» grösser als «Orange ab».'; return; }
  const geraete = {};
  const traccar = {}, fzL = (S.d && S.d.fahrzeuge) || [];
  for (const tr of $('#okTab').querySelectorAll('tr[data-g]')) {
    const x = {}, id = tr.dataset.g; for (const i of tr.querySelectorAll('[data-k]')) x[i.dataset.k] = i.checked;
    const kn = ((tr.querySelector('[data-kn]') || {}).value || '').trim();
    if (kn) {
      const nm = tr.cells[0].textContent;
      if (!KN_RE.test(kn)) { el.textContent = `Handy-Kennung bei ${nm}: nur Buchstaben, Ziffern, Punkt, Strich (höchstens 40).`; return; }
      if (traccar[kn]) { el.textContent = `Die Handy-Kennung ${kn} ist zweimal eingetragen.`; return; }
      const f = fzL.find(z => z.id === id);
      x.kennung = kn; traccar[kn] = { id, name: id === 'el' ? 'Einsatzleiter' : ((f && f.name) || nm), sym: f && window.FWFzSym ? FWFzSym.vorgabe(f) : '' };
    }
    geraete[id] = x;
  }
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const v = { orange: Math.round(o), rot: Math.round(r), geraete, traccar };
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'ad_state', 'ma-cfg'), { ...v, upd: Date.now(), by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.okDirty = false; S.okSrv = v; el.textContent = `✓ Gespeichert: grün bis ${v.orange} Min., orange bis ${v.rot} Min., danach rot`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Felder: Standard der Feuerwehr (Bastian 2026-12-27 «die Anordnung der Widgets (Standard) festlegen und welche geöffnet sind, welche geschlossen»).
   Firestore config/einsatzleiter «felder» (Einsatzleiter) und «felderFu» (FU-Dashboard), je JSON { order, w, h, hide, zu, reset }.
   Gelesen von einsatzleiter/felder.js: gilt für alle, die nie selbst umgeordnet haben; mit «reset» auch für die anderen. */
S.flM = 'el';
function flStart(m) { const D = window.FWFelderDef, g = D.grund(m), o = S.flSrv && S.flSrv[m];
  if (!o || !Array.isArray(o.order)) return g;
  const order = o.order.filter((x, i, a) => g.order.includes(x) && a.indexOf(x) === i); g.order.forEach(x => { if (!order.includes(x)) order.push(x); });
  const w = {}, h = {}; for (const x of g.order) { w[x] = D.WS.includes(o.w && o.w[x]) ? o.w[x] : g.w[x]; h[x] = o.h && o.h[x] >= 1 && o.h[x] <= D.HMAX ? o.h[x] : g.h[x]; }
  return { order, w, h, hide: (o.hide || []).filter(x => g.order.includes(x)), zu: (o.zu || []).filter(x => g.order.includes(x)) }; }
function renderFl() {
  const D = window.FWFelderDef, box = $('#flList'); if (!D || !box) return;
  if (!S.flE) { S.flE = { el: flStart('el'), fu: flStart('fu'), cw: flStart('cw') }; S.flDirty = false; }
  const E = S.flE[S.flM], nm = id => (D.felder.find(f => f.id === id) || {}).name || id, dis = S.user ? '' : ' disabled';
  $('#flWahl').innerHTML = [['el', 'Einsatzleiter'], ['fu', 'FU-Dashboard'], ['cw', 'Chemiewehr']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${S.flM === k}" data-flm="${k}" class="${S.flM === k ? 'on' : ''}">${t}</button>`).join('');
  box.innerHTML = E.order.map((id, i) => { const aus = E.hide.includes(id), zu = E.zu.includes(id);
    return `<li data-fl="${esc(id)}" class="${aus ? 'aus' : ''}"><span class="nr">${i + 1}</span><b>${esc(nm(id))}</b>
      <span class="bt"><button type="button" data-fa="up" aria-label="nach oben"${i ? dis : ' disabled'}>▲</button><button type="button" data-fa="dn" aria-label="nach unten"${i < E.order.length - 1 ? dis : ' disabled'}>▼</button></span>
      <span class="op"><label><input type="checkbox" data-fa="vis"${aus ? '' : ' checked'}${dis}> Sichtbar</label>
        <label><input type="checkbox" data-fa="auf"${zu ? '' : ' checked'}${aus || !S.user ? ' disabled' : ''}> Offen</label>
        <label>Breite<select data-fa="w"${aus || !S.user ? ' disabled' : ''}>${D.WS.map(v => `<option value="${v}"${E.w[id] === v ? ' selected' : ''}>${D.WN[v]}</option>`).join('')}</select></label>
        <label>Höhe<select data-fa="h"${aus || !S.user ? ' disabled' : ''}>${Array.from({ length: D.HMAX }, (_, k) => `<option value="${k + 1}"${E.h[id] === k + 1 ? ' selected' : ''}>${k + 1}</option>`).join('')}</select></label></span></li>`; }).join('');
  // Vorschau wie auf dem iPad quer (6 Spalten), ausgeblendete fehlen, zugeklappte nur als Titelzeile
  $('#flVor').innerHTML = E.order.filter(id => !E.hide.includes(id)).map(id => { const zu = E.zu.includes(id), h = E.h[id] * 2;
    return `<span class="${zu ? 'zu' : ''}" style="grid-column:span ${E.w[id]};grid-row:span ${zu ? 1 : h}">${esc(nm(id))}</span>`; }).join('');
  $('#bFlSave').disabled = !S.user; $('#bFlGrund').disabled = !S.user; $('#flAlle').disabled = !S.user;
}
$('#flWahl').addEventListener('click', e => { const b = e.target.closest('[data-flm]'); if (!b) return; S.flM = b.dataset.flm; renderFl(); });
$('#flList').addEventListener('click', e => { const b = e.target.closest('button[data-fa]'); if (!b) return; const id = b.closest('[data-fl]').dataset.fl, E = S.flE[S.flM], i = E.order.indexOf(id), j = b.dataset.fa === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= E.order.length) return; E.order.splice(i, 1); E.order.splice(j, 0, id); S.flDirty = true; $('#flErr').textContent = ''; renderFl();
  const nb = $(`#flList [data-fl="${CSS.escape(id)}"] [data-fa="${b.dataset.fa}"]`); if (nb && !nb.disabled) nb.focus(); });
$('#flList').addEventListener('change', e => { const c = e.target.closest('[data-fa]'); if (!c) return; const id = c.closest('[data-fl]').dataset.fl, E = S.flE[S.flM], a = c.dataset.fa;
  if (a === 'vis') E.hide = c.checked ? E.hide.filter(x => x !== id) : [...E.hide, id];
  if (a === 'auf') E.zu = c.checked ? E.zu.filter(x => x !== id) : [...E.zu, id];
  if (a === 'w') E.w[id] = +c.value; if (a === 'h') E.h[id] = +c.value;
  S.flDirty = true; $('#flErr').textContent = ''; renderFl(); });
$('#bFlGrund').addEventListener('click', () => { S.flE[S.flM] = window.FWFelderDef.grund(S.flM); S.flDirty = true; renderFl();
  const el = $('#flErr'); el.style.color = ''; el.textContent = 'Eingebaute Anordnung geladen. Mit «Standard speichern» übernehmen.'; });
$('#bFlSave').addEventListener('click', async () => {
  const el = $('#flErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const m = S.flM, E = S.flE[m], alt = S.flSrv && S.flSrv[m], alle = $('#flAlle').checked;
  const o = { order: E.order, w: E.w, h: E.h, hide: E.hide, zu: E.zu, reset: alle ? Date.now() : (alt && +alt.reset) || 0 };
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'einsatzleiter'), { [m === 'fu' ? 'felderFu' : m === 'cw' ? 'felderCw' : 'felder']: JSON.stringify(o), upd: Date.now(), by: S.user.email }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.flDirty = false; $('#flAlle').checked = false;
  el.textContent = `✓ Gespeichert: Standard für ${m === 'fu' ? 'das FU-Dashboard' : m === 'cw' ? 'die Chemiewehr' : 'den Einsatzleiter'}${alle ? ', auch auf Geräten mit eigener Anordnung' : ''}`; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
/* Rapporte: Standard-Folien pro Rapportart (Firestore config/rapport { vorlagen: { absprache|lage|schluss: { folien: [{ typ, titel, text }] } } }).
   Bastian 2026-12-23: «Wo kann ich die Standardpositionen und deren Titel als Grundeinstellung tätigen?» Gelesen von der App «Rapporte». */
S.rpArt = 'absprache';
const rpLoad = () => { const R = window.FWRapport; const o = {}; for (const k of Object.keys(R.VORLAGEN)) o[k] = R.VORLAGEN[k].folien().map(f => ({ typ: f.typ, titel: f.titel || '', text: f.text || '', bau: (f.bau || []).slice() })); return o; };
function renderRap() {
  const R = window.FWRapport, box = $('#rpEList'); if (!R || !box) return;
  if (!S.rpE) { S.rpE = rpLoad(); S.rpDirty = false; }
  const L = S.rpE[S.rpArt] || [], dis = S.user ? '' : ' disabled';
  $('#rpArtW').innerHTML = Object.entries(R.VORLAGEN).map(([k, v]) => `<button type="button" role="radio" aria-checked="${k === S.rpArt}" data-ra="${k}" class="${k === S.rpArt ? 'on' : ''}">${esc(v.name)}</button>`).join('');
  box.innerHTML = L.length ? L.map((f, i) => { const T = R.TYP[f.typ], auto = f.typ !== 'text';
    return `<li data-i="${i}"><span class="nr">${i + 1}</span><span><span class="ty">${esc(auto ? 'Automatisch: ' + T.name : 'Eigene Folie')}</span><input data-k="titel" maxlength="80" value="${esc(f.titel)}" placeholder="${esc(auto ? (f.typ === 'titel' ? 'Name des Rapports' : T.name) : 'Titel')}"${dis}></span>
      <span class="bt"><button type="button" data-m="-1" title="Nach oben"${i && S.user ? '' : ' disabled'}>▲</button><button type="button" data-m="1" title="Nach unten"${i < L.length - 1 && S.user ? '' : ' disabled'}>▼</button><button type="button" data-x class="danger" title="Folie entfernen"${dis}>✕</button></span>
      <textarea data-k="text" rows="${Math.min(5, Math.max(1, (f.text || '').split('\n').length))}" maxlength="1200" placeholder="${auto ? 'Stichworte unter den Daten (freiwillig)' : 'Stichworte, eine Zeile = ein Punkt, z. B. «Polizei:»'}"${dis}>${esc(f.text)}</textarea>
      <span class="bau"><span class="ty">Dazu anzeigen:</span>${R.BAU.filter(b => b !== f.typ && !(R.BILD || []).includes(b)).map(b => { const on = (f.bau || []).includes(b); return `<button type="button" data-bau="${b}" class="${on ? 'on' : ''}" title="${esc(R.TYP[b].info)}"${S.user && (on || (f.bau || []).length < R.BAU_MAX) ? '' : ' disabled'}>${on ? '✓ ' : ''}${esc(R.TYP[b].name)}</button>`; }).join('')}</span></li>`; }).join('')
    : '<li class="mute" style="display:block">Keine Folien. Unten eine Folie hinzufügen.</li>';
  $('#rpEAdd').innerHTML = '<span class="mute" style="font-size:13px;align-self:center;font-weight:600">＋ Folie:</span>' + R.TYPEN.filter(t => !(R.BILD || []).includes(t.id)).map(t => `<button type="button" data-add="${t.id}" title="${esc(t.info)}"${dis}>${esc(t.name)}</button>`).join('');
  $('#bRpSave').disabled = $('#bRpStd').disabled = !S.user;
}
const R0 = () => window.FWRapport;
const rpSet = fn => { fn(S.rpE[S.rpArt]); S.rpDirty = true; $('#rpErr').textContent = ''; renderRap(); };
$('#rpArtW').addEventListener('click', e => { const b = e.target.closest('[data-ra]'); if (!b) return; S.rpArt = b.dataset.ra; renderRap(); });
$('#rpEList').addEventListener('input', e => { const i = e.target.closest('[data-k]'), li = e.target.closest('[data-i]'); if (!i || !li) return; S.rpE[S.rpArt][+li.dataset.i][i.dataset.k] = i.value; S.rpDirty = true; $('#rpErr').textContent = ''; });
$('#rpEList').addEventListener('click', e => {
  const li = e.target.closest('[data-i]'); if (!li) return; const i = +li.dataset.i, m = e.target.closest('[data-m]');
  if (m) return rpSet(L => { const j = i + +m.dataset.m; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; });
  if (e.target.closest('[data-x]')) return rpSet(L => { L.splice(i, 1); });
  const bb = e.target.closest('[data-bau]');
  if (bb) rpSet(L => { const f = L[i], s = new Set(f.bau || []); if (s.has(bb.dataset.bau)) s.delete(bb.dataset.bau); else if (s.size < R0().BAU_MAX) s.add(bb.dataset.bau); f.bau = [...s]; });
});
$('#rpEAdd').addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (b) rpSet(L => { L.push({ typ: b.dataset.add, titel: '', text: '' }); }); });
$('#bRpStd').onclick = () => { const R = window.FWRapport; rpSet(() => {}); S.rpE[S.rpArt] = R.STD[S.rpArt]().map(f => ({ typ: f.typ, titel: f.titel || '', text: f.text || '', bau: [] })); renderRap(); $('#rpErr').style.color = ''; $('#rpErr').textContent = 'Eingebaute Vorlage geladen – mit «Standard speichern» übernehmen.'; };
$('#bRpSave').onclick = async () => {
  const R = window.FWRapport, el = $('#rpErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const v = {}; for (const k of Object.keys(R.VORLAGEN)) v[k] = { folien: R.clean(S.rpE[k] || []).map(f => ({ typ: f.typ, titel: f.titel, text: f.text, ...(f.bau ? { bau: f.bau } : {}) })) };
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'rapport'), { vorlagen: v, upd: Date.now(), by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  R.setVorlagen({ vorlagen: v }); S.rpDirty = false; S.rpE = null; renderRap();
  el.textContent = '✓ Gespeichert: neue Rapporte bekommen diese Folien'; el.style.color = 'var(--ok)'; msg('Gespeichert');
};
/* Atemschutzüberwachung: Druck, Kontrolle, Funk, Aufträge – gespiegelt aus dem Adminbereich der ASÜ (gleiches Dokument config/settings; shared/fwasue.js) */
const auLesen = () => { const f = $('#fAsue').elements, s = { rzMode: f.rzMode.value }; for (const k of Object.keys(FWAsue.ZAHL)) s[k] = f[k].value.trim() === '' ? NaN : +f[k].value; for (const k of ['kanaele', 'kanalStd', 'auftraege']) s[k] = f[k].value.trim(); return s; };
function renderAu() {
  const f = $('#fAsue').elements; if (!S.auDirty) for (const [k, v] of Object.entries(FWAsue.STD)) f[k].value = S.auSrv && S.auSrv[k] !== undefined ? S.auSrv[k] : v;
  $('#bAsSave').disabled = !S.user || !S.auSrv; const s = auLesen(); $('#asRz').hidden = s.rzMode !== 'fixed'; const rz = Math.max(Math.round(s.rzMode === 'fixed' ? s.rzFixed : s.defP0 / 2), s.pfeife);
  $('#asInfo').textContent = Number.isFinite(rz) && Number.isFinite(s.defP0) ? `Beispiel: volle Flasche ${s.defP0}+ bar, Rückzug bei ${rz} bar.` : '';
}
$('#fAsue').addEventListener('input', () => { S.auDirty = true; $('#asErr').textContent = ''; renderAu(); });
$('#fAsue').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#asErr'), s = auLesen(); el.style.color = ''; if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; } if (!S.auSrv) { el.textContent = 'Die Einstellungen werden noch geladen.'; return; }
  if (s.rzMode !== 'fixed' && !(s.rzFixed >= 40 && s.rzFixed <= 250)) s.rzFixed = FWAsue.STD.rzFixed;
  const er = FWAsue.pruef(s); if (er) { el.textContent = er; return; } el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'settings'), s, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.auDirty = false; S.auSrv = { ...S.auSrv, ...s }; renderAu(); el.style.color = 'var(--ok)'; el.textContent = '✓ Gespeichert, gilt sofort auf allen Geräten';
});
/* Atemschutzüberwachung: Mayday-Checkliste (Firestore config/settings { mayday: [Text, …] }, gelesen von der ASÜ).
   Bastian 2026-12-23: «die Checkliste für Mayday soll in den Einstellungen angepasst werden können». */
function renderMd() {
  const box = $('#mdList'), M = window.FWMayday; if (!box || !M) return;
  if (!S.mdE) { S.mdE = M.liste({ mayday: S.mdSrv }); S.mdDirty = false; }
  const L = S.mdE, dis = S.user ? '' : ' disabled';
  box.innerHTML = '<li style="grid-template-columns:24px minmax(0,1fr)"><span class="nr">✓</span><span class="mute" style="font-size:15px">Einsatzleiter informiert <small>(automatisch, fest)</small></span></li>'
    + L.map((t, i) => `<li data-i="${i}"><span class="nr">${i + 1}</span><input data-k="t" maxlength="120" value="${esc(t)}" placeholder="z. B. Sanität bereitstellen"${dis}>
      <span class="bt"><button type="button" data-m="-1" title="Nach oben"${i && S.user ? '' : ' disabled'}>▲</button><button type="button" data-m="1" title="Nach unten"${i < L.length - 1 && S.user ? '' : ' disabled'}>▼</button><button type="button" data-x class="danger" title="Punkt entfernen"${dis}>✕</button></span></li>`).join('');
  $('#bMdAdd').disabled = !S.user || L.length >= 15; $('#bMdSave').disabled = $('#bMdStd').disabled = !S.user;
}
const mdSet = fn => { fn(S.mdE); S.mdDirty = true; $('#mdErr').style.color = ''; $('#mdErr').textContent = ''; renderMd(); };
$('#mdList').addEventListener('input', e => { const li = e.target.closest('[data-i]'); if (!li || !e.target.matches('[data-k]')) return; S.mdE[+li.dataset.i] = e.target.value; S.mdDirty = true; $('#mdErr').textContent = ''; });
$('#mdList').addEventListener('click', e => {
  const li = e.target.closest('[data-i]'); if (!li) return; const i = +li.dataset.i, m = e.target.closest('[data-m]');
  if (m) return mdSet(L => { const j = i + +m.dataset.m; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; });
  if (e.target.closest('[data-x]')) return mdSet(L => { L.splice(i, 1); });
});
$('#bMdAdd').onclick = () => { mdSet(L => { if (L.length < 15) L.push(''); }); const ins = $('#mdList').querySelectorAll('input'); if (ins.length) ins[ins.length - 1].focus(); };
$('#bMdStd').onclick = () => { mdSet(L => { L.splice(0, L.length, ...window.FWMayday.STD); }); $('#mdErr').textContent = 'Eingebaute Checkliste geladen – mit «Checkliste speichern» übernehmen.'; };
$('#bMdSave').onclick = async () => {
  const el = $('#mdErr'), M = window.FWMayday; el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const L = M.clean(S.mdE); if (!L.length) { el.textContent = 'Mindestens einen Punkt eintragen.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'settings'), { mayday: L }, { merge: true }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.mdSrv = L; S.mdDirty = false; S.mdE = null; renderMd();
  el.textContent = '✓ Gespeichert: der nächste Mayday zeigt diese Checkliste'; el.style.color = 'var(--ok)'; msg('Gespeichert');
};
/* Einsatzdaten teilen: Standard-Auswahl (Firestore config/teilen { felder }). Ohne Dokument gilt die eingebaute Auswahl. */
function renderTeilen() {
  const box = $('#tFelder'); if (!box || !window.FWTeilen) return;
  if (!S.tDirty) S.tSel = new Set(FWTeilen.standard());
  box.innerHTML = FWTeilen.FIELDS.map(([k, l]) => `<label><input type="checkbox" data-tf="${k}"${S.tSel.has(k) ? ' checked' : ''}${S.user ? '' : ' disabled'}>${esc(l)}</label>`).join('');
  $('#bTeilen').disabled = $('#bTeilenStd').disabled = !S.user;
}
$('#tFelder').addEventListener('change', e => { const k = e.target.dataset.tf; if (!k) return; S.tDirty = true; $('#tErr').textContent = '';
  if (e.target.checked) { S.tSel.add(k); if (k === 'jalle') S.tSel.delete('jprio'); if (k === 'jprio') S.tSel.delete('jalle'); } else S.tSel.delete(k); renderTeilen(); });
$('#bTeilenStd').onclick = () => { S.tSel = new Set(FWTeilen.eingebaut()); S.tDirty = true; renderTeilen(); $('#tErr').style.color = ''; $('#tErr').textContent = 'Eingebaute Auswahl gesetzt – mit «Auswahl speichern» übernehmen.'; };
$('#fTeilen').addEventListener('submit', async e => {
  e.preventDefault(); const el = $('#tErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Bitte zuerst anmelden.'; return; }
  const felder = FWTeilen.clean([...S.tSel]); if (!felder.length) { el.textContent = 'Mindestens ein Feld anhaken.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'teilen'), { felder, kennt: FWTeilen.kennt(), upd: Date.now(), by: S.user.email }); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  FWTeilen.write({ felder, kennt: FWTeilen.kennt() }); S.tDirty = false; renderTeilen();
  el.textContent = '✓ Gespeichert: neue Freigaben starten mit dieser Auswahl'; el.style.color = 'var(--ok)'; msg('Gespeichert');
});
function setOrt(lat, lng, zoom) {
  const f = fOrg.elements; f.lat.value = lat.toFixed(5); f.lng.value = lng.toFixed(5); if (zoom && !f.zoom.value) f.zoom.value = zoom;
  S.orgDirty = true; $('#ortTreffer').hidden = true;
}
let ortT, ortRes = [];
$('#qOrt').addEventListener('input', e => {
  clearTimeout(ortT); S.ortGewaehlt = ''; const q = e.target.value.trim(); if (q.length < 3) { $('#ortTreffer').hidden = true; return; }
  ortT = setTimeout(async () => {
    try {
      ortRes = await suche(q);
      $('#ortTreffer').innerHTML = ortRes.map((a, i) => `<li><span class="tx">${esc(String(a.label || '').replace(/<[^>]*>/g, ''))}</span><button type="button" data-o="${i}">Übernehmen</button></li>`).join('') || '<li class="empty">Nichts gefunden.</li>';
      $('#ortTreffer').hidden = false;
    } catch (x) { msg('Suche geht gerade nicht (Internet?).'); }
  }, 350);
});
$('#ortTreffer').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; const a = ortRes[+b.dataset.o]; setOrt(a.lat, a.lon, 14); S.ortGewaehlt = ortLabel(a); $('#qOrt').value = S.ortGewaehlt; orgStatus('Startort gewählt – jetzt «Speichern» tippen.', true); });
// Enter im Suchfeld: ersten Treffer übernehmen statt das ganze Formular abzuschicken
$('#qOrt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#ortTreffer [data-o]'); if (b && !$('#ortTreffer').hidden) b.click(); } });
$('#bGps').onclick = () => {
  if (!navigator.geolocation) return msg('Standort geht auf diesem Gerät nicht.');
  navigator.geolocation.getCurrentPosition(p => { setOrt(p.coords.latitude, p.coords.longitude, 15); $('#qOrt').value = 'Mein Standort'; S.ortGewaehlt = 'Mein Standort'; orgStatus('Standort übernommen – jetzt «Speichern» tippen.', true); }, () => msg('Standort nicht freigegeben.'), { enableHighAccuracy: true, timeout: 15000 });
};

/* ---------- Gruppen (Übertitel) ----------
   Bastian 2026-12-29: «müsste einfach Übertitel in den Einstellungen geben, wo ich vorgeben kann». Vorgabe von ihm. In den Grunddaten als gruppen: [Name].
   Eine Person gehört dazu, wenn der Name in ihrer Funktion steht (Text mit Komma, z. B. «Offiziere, Maschinisten») – so sehen ihn alle Apps ohne Änderung. */
const gruppen = () => FWStamm.adfGruppen(S.d);
const fkTeile = t => String(t || '').split(/\s*[,;]\s*/).map(x => x.trim()).filter(Boolean), inGr = (p, g) => fkTeile(p.fkt).some(x => norm(x) === norm(g));
function renderGr() {
  const an = S.tab === 'personen'; $('#grBox').hidden = $('#grF').hidden = !an; if (!an) return; const G = gruppen(), P = S.d.personen || [], n = g => P.filter(p => inGr(p, g)).length;
  $('#grN').textContent = `${G.length}`; const st = 'min-width:44px;min-height:44px;margin:0';
  if (!$('#grL').contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') $('#grL').innerHTML = G.map((g, i) => `<div class="bar" data-i="${i}" style="align-items:center;flex-wrap:nowrap;margin:4px 0"><input value="${esc(g)}" maxlength="30" aria-label="Gruppe umbenennen" style="flex:1;min-width:0;margin:0"><span class="mute" style="min-width:26px;text-align:right">${n(g)}</span><button type="button" data-a="hoch" style="${st}" aria-label="${esc(g)} nach oben"${i ? '' : ' disabled'}>↑</button><button type="button" data-a="weg" style="${st}" aria-label="${esc(g)} löschen">×</button></div>`).join('');
  const da = G.filter(n), ohne = P.filter(p => !G.some(g => inGr(p, g))).length; if (S.gr && S.gr !== '-' && !da.includes(S.gr)) S.gr = ''; if (S.gr === '-' && !ohne) S.gr = '';
  $('#grF').hidden = !da.length; $('#grF').innerHTML = [['', 'Alle', P.length], ...da.map(g => [g, g, n(g)]), ...(ohne ? [['-', 'Ohne Gruppe', ohne]] : [])].map(([v, t, z]) => `<button type="button" data-g="${esc(v)}" aria-pressed="${(S.gr || '') === v}"${(S.gr || '') === v ? ' class="pri"' : ''}>${esc(t)} ${z}</button>`).join('');
}
const grDarf = () => { if (!fs || !S.user) return 'Bitte zuerst anmelden.'; return S.srv ? '' : 'Die Grunddaten werden noch geladen.'; };
const grFehl = t => { $('#grErr').textContent = t; return true; };
const grPruef = (v, i) => !v ? 'Name fehlt.' : /[,;]/.test(v) ? 'Kein Komma und kein Strichpunkt im Namen.' : gruppen().some((g, j) => j !== i && norm(g) === norm(v)) ? `«${v}» gibt es schon.` : '';
$('#grF').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.gr = b.dataset.g; render(); } });
function grNeu() { const v = $('#grNeu').value.trim(), f = grDarf() || grPruef(v, -1); $('#grErr').textContent = f; if (f) return; $('#grNeu').value = ''; save({ ...S.d, gruppen: [...gruppen(), v] }, 'Gespeichert'); }
$('#grAdd').onclick = grNeu; $('#grNeu').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); grNeu(); } });
$('#grL').addEventListener('change', e => { const z = e.target.closest('[data-i]'); if (!z) return; const i = +z.dataset.i, G = [...gruppen()], alt = G[i], v = e.target.value.trim(); if (v === alt) return;
  const f = grDarf() || grPruef(v, i); $('#grErr').textContent = f; if (f) { e.target.value = alt; return; } G[i] = v; e.target.blur(); if (S.gr === alt) S.gr = v;
  save({ ...S.d, gruppen: G, personen: S.d.personen.map(p => inGr(p, alt) ? { ...p, fkt: fkTeile(p.fkt).map(x => norm(x) === norm(alt) ? v : x).join(', ') } : p) }, 'Umbenannt');
  const c = S.spSrv && S.spSrv.fkt; if (Array.isArray(c) && c.some(r => norm(r.f) === norm(alt))) F.setDoc(F.doc(fs, 'config', 'schicht'), { fkt: c.map(r => norm(r.f) === norm(alt) ? { ...r, f: v } : r) }, { merge: true }).catch(fail); });   // Vorgabe im Schichtplan zieht mit
$('#grL').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const f = grDarf(); if (f) return grFehl(f); const i = +b.closest('[data-i]').dataset.i, G = [...gruppen()], g = G[i], n = S.d.personen.filter(p => inGr(p, g)).length;
  if (b.dataset.a === 'hoch') { G.splice(i - 1, 0, G.splice(i, 1)[0]); return save({ ...S.d, gruppen: G }); }
  confirmBox('Gruppe löschen?', n ? `«${g}» wird auch bei ${n === 1 ? '1 Person' : n + ' Personen'} entfernt. Die Personen selbst bleiben.` : `«${g}» steht danach nicht mehr zur Auswahl.`, () => save({ ...S.d, gruppen: gruppen().filter(x => x !== g), personen: S.d.personen.map(p => inGr(p, g) ? { ...p, fkt: fkTeile(p.fkt).filter(x => norm(x) !== norm(g)).join(', ') } : p) }, 'Gelöscht')); });
function edGr() { const f = $('#fEd').elements.fkt; $('#edGr').innerHTML = gruppen().map(g => { const on = inGr({ fkt: f.value }, g); return `<button type="button" data-g="${esc(g)}" aria-pressed="${on}"${on ? ' class="pri"' : ''}>${esc(g)}</button>`; }).join(''); }
$('#edGr').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; const f = $('#fEd').elements.fkt, g = b.dataset.g, L = fkTeile(f.value); f.value = (inGr({ fkt: f.value }, g) ? L.filter(x => norm(x) !== norm(g)) : [...L, g]).join(', '); edGr(); });
$('#fEd').elements.fkt.addEventListener('input', edGr);

/* ---------- Bearbeiten ---------- */
function openEd(id) {
  const P = S.tab === 'personen', l = S.d[S.tab] || [], x = l.find(y => y.id === id) || null, f = $('#fEd'); f.reset();
  S.edit = { tab: S.tab, id: x ? x.id : null };
  $('#edTitle').textContent = (x ? '' : 'Neu: ') + TAB[S.tab].one; $('#edP').hidden = !P; $('#edM').hidden = P; $('#edErr').textContent = '';
  if (x && P) for (const k of ['vorname', 'name', 'grad', 'nr', 'fkt']) f.elements[k].value = x[k] || '';
  if (P) edGr();
  if (P) { f.elements.tel.value = x && S.tel && S.tel[x.id] ? FWTel.fmt(S.tel[x.id]) : ''; f.elements.tel.disabled = !S.tel; }
  f.elements.kurz.value = (x && !P && x.kurz) || '';
  if (x && !P) { f.elements.mname.value = x.name || ''; f.elements.typ.value = x.typ || ''; f.elements.info.value = x.info || ''; f.elements.mail.value = x.mail || ''; }
  // Weitere Mittel: «Typ» = Gruppe (Vorschläge), Name z. B. «Feuerwehr Rorschach»
  const X = S.tab === 'partner'; $('#edTypL').textContent = X ? 'Gruppe' : 'Typ / Gattung';
  $('#edMailL').hidden = !X; $('#edWkL').hidden = !X;
  f.elements.wkurz.value = (x && X && x.kurz) || ''; f.elements.wkurz.placeholder = x && X && window.FWLageCfg ? 'automatisch: ' + FWLageCfg.wehrKurz({ name: x.name }) : 'z. B. FW St.M'; $('#edHelp').textContent = X ? 'Mit Mailadresse ist sie beim «Einsatzdaten teilen» › «Per Mail» schon eingesetzt.' : '«Typ» fasst Gleiches zusammen, z. B. Wassersauger 1 und 2 → Wassersauger.';
  f.elements.typ.placeholder = X ? 'z. B. Nachbarwehr' : 'z. B. Tanklöschfahrzeug'; f.elements.mname.placeholder = X ? 'z. B. Feuerwehr Rorschach' : 'z. B. TLF';
  if (X) { let dl = $('#dlGr'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dlGr'; dl.innerHTML = FWStamm.GRUPPEN.map(g => `<option value="${esc(g)}">`).join(''); document.body.appendChild(dl); } f.elements.typ.setAttribute('list', 'dlGr'); if (!x) f.elements.typ.value = 'Nachbarwehr'; } else f.elements.typ.removeAttribute('list');
  const FZ = S.tab === 'fahrzeuge'; $('#edFz').hidden = !FZ;
  if (FZ) {
    const z = (x && x.fz) || {}; for (const k of [...FZN, ...FZI, ...FZT]) f.elements['fz_' + k].value = z[k] !== undefined ? String(z[k]) : '';
    S.edit.bildAlt = ''; S.edit.bildLaedt = !!(x && x.bild); fzPrev();
    bpOpen(x); S.edit.sym = (x && x.sym) || ''; symZeigen(); kurzZeigen();
    if (x && x.bild) fzBildHolen(x.id, x.bild).then(d => { if (!S.edit || S.edit.id !== x.id) return; S.edit.bildAlt = d; S.edit.bildLaedt = false; fzPrev(); });
  }
  $('#dEd').showModal(); setTimeout(() => (P ? f.elements.vorname : f.elements.mname).focus(), 50);
}
$('#bAdd').onclick = () => openEd(null);
// Mannschaftsliste aus Excel/CSV (personenimport.js): Grunddaten und Telefonnummern je in einem Zug speichern
$('#bPImp').onclick = () => { if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  if (!S.srv) return msg('Bitte warten, die Grunddaten werden noch geladen …');
  FWPersImport.start({ personen: () => S.d.personen || [], tel: () => S.tel || null, uid: () => uid('p'), gruppen, daten: () => S.d, sichern(l, nr, text, asFrei) {
    if (!fs || !S.user) return 'Bitte zuerst anmelden.'; if (!S.srv) return 'Die Grunddaten werden noch geladen.';
    save({ ...S.d, personen: l, asFrei: asFrei || S.d.asFrei || [] }, text); telViele(nr); } }); };
/* Atemschutz-Nummern: Sperrfrist und frei gewordene Nummern (Bastian 2026-12-29: «kannst auch 1 Jahr sperren … oder ein halbes Jahr, gehört in die Einstellungen») */
const asFrei = () => Array.isArray(S.d.asFrei) ? S.d.asFrei : [], frPlus = p => p && p.nr && !p.muster ? [...asFrei().filter(x => String(x.nr) !== String(p.nr)), { nr: String(p.nr), seit: Date.now(), von: `${p.name} ${p.vorname}` }] : asFrei();
function renderAs() {
  const an = S.tab === 'personen'; $('#asBox').hidden = !an; if (!an) return; const m = FWPersImport.sperre(S.d), L = [...asFrei()].sort((a, b) => cmp(String(a.nr), String(b.nr))), P = S.d.personen.filter(p => p.nr && !p.muster).length;
  $('#asN').textContent = `${P} vergeben${L.length ? `, ${L.length} frei geworden` : ''}`; $('#asSp').value = String(m); if (document.activeElement !== $('#asSt')) $('#asSt').value = S.d.asStart || 101;
  $('#asL').innerHTML = L.map(x => { const ab = FWPersImport.freiAb(x.seit, m), zu = ab > Date.now(); return `<li><span class="tx"><b>Nr. ${esc(x.nr)}</b><small>${x.von ? 'früher ' + esc(x.von) + ' · ' : ''}${zu ? 'gesperrt bis ' + FWPersImport.datum(ab) : 'frei für neue AdF'}</small></span>${zu ? `<button type="button" data-n="${esc(x.nr)}">Jetzt freigeben</button>` : ''}</li>`; }).join('') || '<li class="empty">Keine frei gewordenen Nummern.</li>';
}
$('#asSp').addEventListener('change', e => { const f = grDarf(); if (f) { msg(f); return renderAs(); } save({ ...S.d, asSperre: +e.target.value }, 'Gespeichert'); });
$('#asSt').addEventListener('change', e => { const f = grDarf(), n = Math.round(+e.target.value); if (f || !(n >= 1 && n <= 9999)) { msg(f || 'Zahl von 1 bis 9999.'); e.target.value = S.d.asStart || 101; return; } save({ ...S.d, asStart: n }, 'Gespeichert'); });
$('#asL').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; const f = grDarf(); if (f) return msg(f); save({ ...S.d, asFrei: asFrei().map(x => String(x.nr) === b.dataset.n ? { ...x, seit: 0 } : x) }, 'Freigegeben'); });
$('#list').addEventListener('click', e => {
  const ed = e.target.closest('[data-e]'), dl = e.target.closest('[data-d]');
  if (ed) openEd(ed.dataset.e);
  if (dl) { const x = (S.d[S.tab] || []).find(y => y.id === dl.dataset.d); if (!x) return; const tab = S.tab;
    confirmBox(TAB[tab].one + ' löschen?', `«${S.tab === 'personen' ? x.name + ' ' + x.vorname : x.name}» wird in allen Apps entfernt.`, () => { save({ ...S.d, ...(tab === 'personen' ? { asFrei: frPlus(x) } : {}), [tab]: S.d[tab].filter(y => y.id !== x.id) }, 'Gelöscht'); if (tab === 'personen' && S.tel && S.tel[x.id]) telSetzen(x.id, ''); if (tab === 'fahrzeuge' && x.bild && fs) F.deleteDoc(F.doc(fs, 'ad_state', FWStamm.fzBildDoc(x.id))).catch(() => {}); if (tab === 'fahrzeuge' && fs) for (const f of x.bp || []) if (f.bild) F.deleteDoc(F.doc(fs, 'ad_state', FWStamm.bpBildDoc(x.id, f.id))).catch(() => {}); }); }
});
$('#fEd').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const f = e.target.elements, E = S.edit, P = E.tab === 'personen', l = (S.d[E.tab] || []).map(y => ({ ...y }));
  let o;
  if (P) {
    o = { vorname: f.vorname.value.trim(), name: f.name.value.trim(), grad: f.grad.value.trim(), nr: f.nr.value.trim(), fkt: f.fkt.value.trim() };
    if (!o.vorname || !o.name) { e.preventDefault(); $('#edErr').textContent = 'Vorname und Name sind nötig.'; return; }
    if (o.nr && l.some(y => y.nr === o.nr && y.id !== E.id)) { e.preventDefault(); $('#edErr').textContent = `Die Atemschutz-Nr. ${o.nr} ist schon vergeben.`; return; }
    { const alt = l.find(y => y.id === E.id), z = o.nr && (!alt || String(alt.nr) !== o.nr) ? asFrei().find(x => String(x.nr) === o.nr) : null, ab = z ? FWPersImport.freiAb(z.seit, FWPersImport.sperre(S.d)) : 0;
      if (ab > Date.now() && norm(z.von) !== norm(o.name + ' ' + o.vorname)) { e.preventDefault(); $('#edErr').textContent = `Die Atemschutz-Nr. ${o.nr} ist gesperrt bis ${FWPersImport.datum(ab)}. Freigeben unter «Atemschutz-Nummern».`; return; } }
    if (f.tel.value.trim() && !FWTel.norm(f.tel.value)) { e.preventDefault(); $('#edErr').textContent = 'Die Telefonnummer stimmt nicht (z. B. 079 123 45 67).'; return; }
  } else {
    o = { name: f.mname.value.trim(), typ: f.typ.value.trim(), info: f.info.value.trim() };
    if (!o.name) { e.preventDefault(); $('#edErr').textContent = 'Bitte einen Namen eingeben.'; return; }
    if (E.tab === 'fahrzeuge') {
      const r = fzLesen(f); if (r.bad.length) { e.preventDefault(); const N = { l: 'Länge', b: 'Breite', h: 'Höhe', t: 'Gesamtgewicht', s: 'Sitzplätze', w: 'Wassertank', sm: 'Schaummittel', j: 'Jahrgang' }; $('#edErr').style.color = ''; $('#edErr').textContent = 'Bitte prüfen: ' + r.bad.map(k => N[k]).join(', ') + ' (nur Zahlen, z. B. 3.3).'; return; }
      o.kurz = f.kurz.value.trim().slice(0, 8);
      if (!o.kurz) { e.preventDefault(); $('#edErr').style.color = ''; $('#edErr').textContent = 'Bitte die Abkürzung eintragen (steht in der Lageskizze auf dem Fahrzeug).'; f.kurz.focus(); return; }
      o.fz = r.z; o.sym = window.FWFzSym && FWFzSym.gibt(E.sym) ? E.sym : '';
      E.bpF = bpFertig(E); o.bp = bpSauber(E.bpF.bp);
    }
    if (E.tab === 'partner') { o.kurz = f.wkurz.value.trim(); o.mail = f.mail.value.trim(); if (o.mail && !(window.FWTeilen ? FWTeilen.mailOk(o.mail) : /@/.test(o.mail))) { e.preventDefault(); $('#edErr').textContent = 'Die Mailadresse stimmt nicht (z. B. name@feuerwehr.ch).'; return; } }
  }
  if (!fs || !S.user) { e.preventDefault(); $('#edErr').textContent = 'Bitte zuerst anmelden.'; return; }
  if (!S.srv) { e.preventDefault(); $('#edErr').textContent = 'Bitte kurz warten, die Grunddaten werden noch vom Server geladen.'; return; }
  if (E.tab === 'fahrzeuge' && (E.bildNeu !== undefined || E.bpF.fotos)) return fzSpeichern(e, E, l, o);
  const nid = E.id || uid(P ? 'p' : 'm');
  if (E.id) Object.assign(l.find(y => y.id === E.id) || {}, o, { muster: false }); else l.push({ id: nid, ...o });
  if (P && S.tel) telSetzen(nid, f.tel.value);
  const vor = P && E.id ? (S.d.personen || []).find(y => y.id === E.id) : null, fr = P ? (vor && vor.nr && String(vor.nr) !== o.nr ? frPlus(vor) : asFrei()).filter(x => String(x.nr) !== o.nr) : null;   // geänderte Nummer wird frei, verwendete ist nicht mehr frei
  save({ ...S.d, ...(P ? { asFrei: fr } : {}), [E.tab]: l }, 'Gespeichert');
});
// Mehrere Nummern in einem Zug
function telViele(nr) { if (!Object.keys(nr).length || !fs || !S.user) return; S.tel = { ...S.tel, ...nr }; F.setDoc(F.doc(fs, 'config', 'telefone'), { nr, upd: Date.now(), by: S.user.email }, { merge: true }).catch(fail); }
// Musterpersonen ohne Eintrag bekommen eine erfundene Nummer (Bastian 2026-12-29), zum Ausprobieren der Brandwache
function musterTel() {
  if (!S.srv || !S.tel || !S.telSrv || !fs || !S.user) return; const M = (S.d.personen || []).filter(p => p.muster), da = new Set(Object.values(S.tel)), nr = {}; let i = 1;
  M.forEach(p => { if (S.tel[p.id] !== undefined && S.tel[p.id] !== '') return; while (da.has(FWStamm.musterTel(i))) i++; nr[p.id] = FWStamm.musterTel(i); da.add(nr[p.id]); }); telViele(nr);
}
// Telefonnummer ablegen (leer = entfernt)
function telSetzen(id, v) {
  const t = FWTel.norm(v) ? FWTel.fmt(v) : ''; if (!S.tel || (S.tel[id] || '') === t) return;
  S.tel = { ...S.tel, [id]: t }; F.setDoc(F.doc(fs, 'config', 'telefone'), { nr: { [id]: t }, upd: Date.now(), by: S.user.email }, { merge: true }).catch(fail);
}
// Vorschau: so steht das Fahrzeug mit seiner Abkürzung in der Lageskizze
function kurzZeigen() {
  const w = $('#kurzPrev'), k = $('#fEd').elements.kurz.value.trim(), L = window.LAGE_TYPEN; if (!w) return;
  w.innerHTML = k && L ? lkVorschau(L.vehicle('x', k, esc(k))) : '';
}
$('#fEd').elements.kurz.addEventListener('input', kurzZeigen);
/* Symbol auf der Karte der georteten Fahrzeuge (Bastian 2026-12-28, Variante B): leer = passend zu Name/Typ (FWFzSym.vorgabe) */
function symZeigen() {
  const w = $('#symWahl'); if (!w || !window.FWFzSym || !S.edit) return;
  const f = $('#fEd').elements, auto = FWFzSym.vorgabe({ name: f.mname.value, typ: f.typ.value, info: f.info.value }), cur = S.edit.sym || '';
  const b = (id, sym, txt) => `<button type="button" role="radio" data-sym="${esc(id)}" aria-checked="${cur === id}"><span class="sk">${FWFzSym.svg(sym, '#2e7d32', 28)}</span>${esc(txt)}</button>`;
  w.innerHTML = b('', auto, 'Automatisch') + FWFzSym.LISTE.map(x => b(x.id, x.id, x.name)).join('');
}
$('#symWahl').addEventListener('click', e => { const t = e.target.closest('[data-sym]'); if (!t || !S.edit) return; S.edit.sym = t.dataset.sym; symZeigen(); });
for (const n of ['mname', 'typ', 'info']) $('#fEd').elements[n].addEventListener('input', () => { if (S.edit && S.edit.tab === 'fahrzeuge' && !S.edit.sym) symZeigen(); });
/* Fahrzeug mit neuem / entferntem Seitenbild: zuerst das Bild (ad_state/fzb-<id>), dann die Grunddaten mit bild = Zeitpunkt */
async function fzSpeichern(e, E, l, o) {
  e.preventDefault(); const el = $('#edErr'), id = E.id || uid('m'), u = Date.now(); el.style.color = ''; el.textContent = 'Speichert …'; $('#edOk').disabled = true;
  try {
    if (E.bildNeu) await F.setDoc(F.doc(fs, 'ad_state', FWStamm.fzBildDoc(id)), { d: E.bildNeu, u, by: S.user.email });
    else if (E.bildNeu === '' && E.id) await F.deleteDoc(F.doc(fs, 'ad_state', FWStamm.fzBildDoc(id)));
    if (E.bpF && E.bpF.fotos) { await bpFotosSpeichern(id, E.bpF.bp, E.bpWeg); o.bp = bpSauber(E.bpF.bp); }
  } catch (x) { $('#edOk').disabled = false; el.textContent = 'Bild nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  $('#edOk').disabled = false;
  if (E.bildNeu) { o.bild = u; S.fzImg[id] = { u, d: E.bildNeu }; } else if (E.bildNeu === '') { delete S.fzImg[id]; }
  const alt = l.find(y => y.id === id);
  if (alt) { Object.assign(alt, o, { muster: false }); if (E.bildNeu === '') delete alt.bild; } else l.push({ id, ...o });
  $('#dEd').close(); save({ ...S.d, fahrzeuge: l }, 'Gespeichert');
}
/* ---------- Musterdaten ---------- */
function musterEinfuegen(tab, bleiben) {
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  // Alte Muster ersetzen (bearbeitete sind keine Muster mehr und bleiben)
  const own = (S.d[tab] || []).filter(x => !x.muster), ids = new Set(own.map(x => x.id));
  let add;
  if (tab === 'personen') {
    const key = p => norm(p.vorname) + '|' + norm(p.name), have = new Set(own.map(key)), nrs = new Set(own.map(p => p.nr).filter(Boolean));
    add = FWStamm.musterPersonen().filter(p => !have.has(key(p))).map(p => ({ ...p, id: ids.has(p.id) ? uid('p') : p.id, nr: p.nr && nrs.has(p.nr) ? '' : p.nr }));
  } else {
    const have = new Set(own.map(m => norm(m.name)));
    add = (tab === 'fahrzeuge' ? FWStamm.musterFahrzeuge() : tab === 'partner' ? FWStamm.musterPartner() : FWStamm.musterGeraete()).filter(m => !have.has(norm(m.name))).map(m => ({ ...m, id: ids.has(m.id) ? uid('m') : m.id }));
  }
  if (!add.length) return msg('Nichts einzufügen – alles schon da.');
  save({ ...S.d, [tab]: [...own, ...add] }, `${add.length} Muster-${TAB[tab].t} eingefügt`); if (tab === 'personen') musterTel(); if (!bleiben) S.tab = tab; render();
}
/* ---------- 4 · Muster / Demo ---------- */
const MU = [
  { k: 'personen', t: 'Personen', info: n => `${n} Muster-AdF mit Grad, Funktion und Atemschutz-Nr.` },
  { k: 'fahrzeuge', t: 'Fahrzeuge', info: n => `${n} Muster-Fahrzeuge (TLF, HLF, ADL …)` },
  { k: 'geraete', t: 'Geräte', info: n => `${n} Muster-Geräte (Wassersauger, Pumpen …)` },
  { k: 'partner', t: 'Partner & Externe', info: n => `${n} Muster (Nachbarwehren, Rettung, Polizei, Spezialisten, Behörden, Partner)` },
  { k: 'alarmstufen', t: 'Alarmstufen', info: n => `${n} Muster-Stufen (Alst. 1–5, StrRe. 0.1 und 0.2) mit Muster-Partnern wie «Feuerwehr XY»` },
  { k: 'checklisten', t: 'Checklisten', info: n => `${n} Muster-Checklisten (Brand, BMA, Strassenrettung) mit Stichworten – erscheinen beim passenden Alarm im Einsatzleiter` },
  { k: 'plaene', t: 'Einsatzpläne', info: n => `${n} erfundene Pläne mit PDF in Rheineck, Thal, Lutzenberg und auf der A1 St. Gallen – St. Margrethen` },
  { k: 'funk', t: 'Funkkanäle', info: n => `${n} erfundene Kanäle (Polycom und Florian-Funk) mit «MUSTER» im Namen` },
  { k: 'wiki', t: 'Wiki-Artikel', info: n => `${n} erfundene Artikel mit PDF, je einer pro Fachthema (Strassenrettung, Funk, Chemie …). Jedes PDF hat ein Testwort für die Suche, z. B. «${window.FWMusterWiki ? FWMusterWiki.testwoerter.slice(0, 2).join('», «') : 'Zitronenfalter'}»` }
];
const muAnz = k => k === 'funk' ? (window.FWFunk ? FWFunk.alle(S.funk).filter(c => c.muster).length : 0) : k === 'checklisten' ? (S.cl || []).filter(x => x.muster === true).length : k === 'alarmstufen' ? (window.FWNach ? FWNach.cfg().stufen.filter(x => x.muster).length : 0) : k === 'plaene' ? (S.plMuster || []).length : k === 'wiki' ? (S.wiMuster || []).length : (S.d[k] || []).filter(x => x.muster).length;
const muMax = k => k === 'funk' ? (window.FWFunk ? FWFunk.musterZahl() : 0) : k === 'checklisten' ? (window.FWCL ? FWCL.DEFAULTS.length : 0) : k === 'alarmstufen' ? (window.FWNach ? FWNach.musterStufen(() => '').length : 0) : k === 'plaene' ? (window.FWMuster ? FWMuster.list.length : 0) : k === 'wiki' ? (window.FWMusterWiki ? FWMusterWiki.list.length : 0) : k === 'personen' ? FWStamm.musterPersonen().length : (k === 'fahrzeuge' ? FWStamm.musterFahrzeuge() : k === 'partner' ? FWStamm.musterPartner() : FWStamm.musterGeraete()).length;
function renderMuster() {
  $('#muList').innerHTML = MU.map(m => { const n = muAnz(m.k);
    return `<li><span class="tx"><b>${esc(m.t)}</b><small><b style="font-size:13.5px;color:${n ? 'var(--old)' : 'var(--mute)'}">${n ? 'Gespeichert: ' + n + ' Muster' : 'Keine Muster gespeichert'}</b> · ${esc(m.info(muMax(m.k)))}</small></span>`
      + `<button type="button" data-mi="${m.k}"${S.muBusy ? ' disabled' : ''}>Einfügen</button><button type="button" class="danger" data-md="${m.k}"${n && !S.muBusy ? '' : ' disabled'}>Löschen</button></li>`; }).join('');
  $('#bMuAll').disabled = S.muBusy || !MU.some(m => muAnz(m.k));
  const on = !!(window.FWDemo && FWDemo.on); $('#bDemoStart').textContent = on ? 'Demo beenden' : 'Demo starten';
}
async function planeEinfuegen() {
  if (!window.FWMuster) return msg('Musterpläne nicht geladen.');
  S.muBusy = true; render();
  try { await FWMuster.saveAll((p, d) => F.setDoc(F.doc(fs, ...p.split('/')), d), S.user.email, (n, all) => msg(`Musterplan ${n} von ${all} wird gespeichert …`)); msg(`${FWMuster.list.length} Musterpläne gespeichert`); }
  catch (e) { fail(e); }
  S.muBusy = false; render();
}
async function planeLoeschen(quiet) {
  const ids = [...(S.plMuster || [])]; if (!ids.length) return;
  S.muBusy = true; render(); let n = 0;
  try {
    for (const id of ids) {
      const ref = F.doc(fs, 'pl_objekte', id), cur = await F.getDoc(ref);
      if (!cur.exists() || cur.data().muster !== true) continue; // nur echte Muster (bearbeitete Pläne sind keine mehr)
      const ch = await F.getDocs(F.collection(fs, 'pl_objekte', id, 'chunks'));
      for (const c of ch.docs) await F.deleteDoc(c.ref);
      await F.deleteDoc(ref); n++; msg(`Musterplan ${n} von ${ids.length} gelöscht …`);
    }
    if (!quiet) msg(`${n} Musterpläne gelöscht`);
  } catch (e) { fail(e); }
  S.muBusy = false; render();
}
/* Muster-Checklisten (cl_vorlagen, muster: true). Eigene und angepasste Checklisten bleiben immer. */
const clGleich = (c, d) => c.name === d.name && (c.trig || '') === (d.trig || '') && (c.text || '') === (d.text || '') && (c.prio || 2) === (d.prio || 2);
async function clEinfuegen() {
  if (!window.FWCL) return msg('Muster-Checklisten nicht geladen.');
  if (!S.clSrv) return msg('Bitte kurz warten, die Checklisten werden noch vom Server geladen.');
  let n = 0, eigen = 0; S.muBusy = true; render();
  try {
    for (const d of FWCL.DEFAULTS) {
      const c = (S.cl || []).find(x => x.id === d.id);
      // Gleiche Liste schon da (z. B. früher automatisch angelegt) → nur als Muster markieren; angepasste bleibt eigene
      if (c && c.muster !== true && !clGleich(c, d)) { eigen++; continue; }
      await F.setDoc(F.doc(fs, 'cl_vorlagen', d.id), { ...d, muster: true, upd: Date.now(), by: S.user.email }); n++;
    }
    msg(`${n} Muster-Checklisten eingefügt` + (eigen ? ` · ${eigen} angepasste mit gleichem Namen bleiben unverändert` : ''));
  } catch (e) { fail(e); }
  S.muBusy = false; render();
}
async function clLoeschen(quiet) {
  const l = (S.cl || []).filter(x => x.muster === true); if (!l.length) return;
  S.muBusy = true; render();
  try { for (const c of l) await F.deleteDoc(F.doc(fs, 'cl_vorlagen', c.id)); if (!quiet) msg(`${l.length} Muster-Checklisten gelöscht`); }
  catch (e) { fail(e); }
  S.muBusy = false; render();
}
async function wikiEinfuegen() {
  if (!window.FWMusterWiki) return msg('Muster-Artikel nicht geladen.');
  S.muBusy = true; render();
  try { await FWMusterWiki.saveAll((p, d) => F.setDoc(F.doc(fs, ...p.split('/')), d), S.user.email, (n, all) => msg(`Wiki-Artikel ${n} von ${all} wird gespeichert …`)); msg(`${FWMusterWiki.list.length} Muster-Artikel im Wiki gespeichert`); }
  catch (e) { fail(e); }
  S.muBusy = false; render();
}
async function wikiLoeschen(quiet) {
  const ids = [...(S.wiMuster || [])]; if (!ids.length) return;
  S.muBusy = true; render(); let n = 0;
  try {
    for (const id of ids) {
      const ref = F.doc(fs, 'wiki_artikel', id), cur = await F.getDoc(ref);
      if (!cur.exists() || cur.data().muster !== true) continue;
      for (const sub of ['dateien', 'texte', 'versionen']) { const q = await F.getDocs(F.collection(fs, 'wiki_artikel', id, sub)); for (const c of q.docs) await F.deleteDoc(c.ref); }
      await F.deleteDoc(ref); n++; msg(`Wiki-Artikel ${n} von ${ids.length} gelöscht …`);
    }
    if (!quiet) msg(`${n} Muster-Artikel gelöscht`);
  } catch (e) { fail(e); }
  S.muBusy = false; render();
}
/* Muster-Funkkanäle (config/funk, muster: true). Eigene und bearbeitete Kanäle bleiben. */
async function funkMuster(weg, quiet) {
  if (!window.FWFunk) return msg('Funkkanäle nicht geladen.');
  if (!S.funkSrv) return msg('Bitte kurz warten, die Funkkanäle werden noch vom Server geladen.');
  S.muBusy = true; render();
  try {
    const n = await FWFunk.aendern(F, fs, d => {
      let c = 0;
      if (weg) { for (const N of FWFunk.NETZE) { const v = d[N.k].length; d[N.k] = d[N.k].filter(x => x.muster !== true); c += v - d[N.k].length; } return c; }
      const m = FWFunk.muster();
      for (const N of FWFunk.NETZE) { const ids = new Set(d[N.k].map(x => x.id)); for (const x of m[N.k]) if (!ids.has(x.id)) { d[N.k].push(x); c++; } }
      return c;
    }, S.user.email);
    if (!quiet) msg(weg ? `${n} Muster-Funkkanäle gelöscht` : n ? `${n} Muster-Funkkanäle eingefügt` : 'Nichts einzufügen – alles schon da.');
  } catch (e) { fail(e); }
  S.muBusy = false; render();
}
function stammLoeschen(keys, ok) { const nr = {}; if (keys.includes('personen') && S.tel) S.d.personen.forEach(p => { if (p.muster && S.tel[p.id]) nr[p.id] = ''; }); const d = { ...S.d }; for (const k of keys) d[k] = (S.d[k] || []).filter(x => !x.muster); const r = save(d, ok); if (r !== false) telViele(nr); return r; }
$('#muList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  const k = b.dataset.mi || b.dataset.md, M = MU.find(m => m.k === k); if (!M) return;
  if (b.dataset.mi && k === 'alarmstufen') return alarmMuster();
  if (b.dataset.mi && k === 'funk') return funkMuster(false);
  if (b.dataset.md && k === 'funk') return confirmBox('Muster-Funkkanäle löschen?', `${muAnz(k)} mit «Muster» markierte Funkkanäle werden entfernt. Eigene und bearbeitete Kanäle bleiben.`, () => funkMuster(true));
  if (b.dataset.mi && k === 'checklisten') return clEinfuegen();
  if (b.dataset.md && k === 'checklisten') return confirmBox('Muster-Checklisten löschen?', `${muAnz(k)} mit «Muster» markierte Checklisten werden entfernt. Eigene und bearbeitete Checklisten bleiben.`, () => clLoeschen());
  if (b.dataset.md && k === 'alarmstufen') return confirmBox('Muster-Alarmstufen löschen?', `${muAnz(k)} mit «Muster» markierte Alarmstufen werden entfernt. Eigene und bearbeitete Stufen bleiben.`, () => alarmMusterWeg('Muster-Alarmstufen gelöscht'));
  if (b.dataset.mi && k === 'wiki') return confirmBox(`${FWMusterWiki.list.length} Muster-Artikel ins Wiki einfügen?`, `Frei erfundene Artikel mit «MUSTER» im Titel und im PDF, verteilt auf die Kategorien. Testwörter für die Suche (stehen nur im PDF): ${FWMusterWiki.testwoerter.slice(0, 3).join(', ')}.${muAnz(k) ? ' Vorhandene Muster-Artikel werden ersetzt.' : ''}`, wikiEinfuegen, 'Einfügen');
  if (b.dataset.mi) { if (k === 'plaene') { const n = muAnz(k); confirmBox(`${FWMuster.list.length} Musterpläne einfügen?`, `Frei erfundene Pläne mit «MUSTER» im Namen und im PDF. Sie stehen in der App Einsatzpläne zwischen euren echten Plänen.${n ? ' Vorhandene Musterpläne werden ersetzt.' : ''}`, planeEinfuegen, 'Einfügen'); } else musterEinfuegen(k, true); return; }
  confirmBox(`Muster-${M.t} löschen?`, `${muAnz(k)} mit «Muster» markierte ${M.t} werden in allen Apps entfernt. Eigene und bearbeitete Einträge bleiben.`, () => k === 'plaene' ? planeLoeschen() : k === 'wiki' ? wikiLoeschen() : stammLoeschen([k], `Muster-${M.t} gelöscht`));
});
$('#bMuAll').onclick = () => {
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  const t = MU.filter(m => muAnz(m.k)).map(m => `${muAnz(m.k)} ${m.t}`).join(', ');
  confirmBox('Alle Muster löschen?', `Gelöscht werden nur Muster: ${t}. Eigene und bearbeitete Einträge, Einsätze und Journale bleiben.`, async () => {
    if (MU.slice(0, 4).some(m => muAnz(m.k))) stammLoeschen(['personen', 'fahrzeuge', 'geraete', 'partner']);
    if (muAnz('alarmstufen')) await alarmMusterWeg();
    if (muAnz('checklisten')) await clLoeschen(true);
    if (muAnz('funk')) await funkMuster(true, true);
    await planeLoeschen(true); await wikiLoeschen(true); msg('Alle Muster gelöscht');
  }, 'Alle löschen');
};
$('#bDemoStart').onclick = () => { if (!window.FWDemo) return; FWDemo.on ? FWDemo.askStop() : FWDemo.askStart(); };
// Demo-Einsatz bei einem Musterplan (Alarm genau dort); Geräte: Standard «Nur dieses Gerät», «Alle» von Hand (Bastian 2027-01-01); «Zufällig» = auch echte Einsatzpläne
if (window.FWMuster && FWMuster.alarm) $('#selDemoPlan').innerHTML = '<option value="">Zufällig (Muster- oder echter Einsatzplan)</option>' + FWMuster.list.map(o => { const a = FWMuster.alarm(o.id);
  return `<option value="${esc(o.id)}">${esc(o.name.replace(/^MUSTER\s+/, ''))} – ${esc(a.stw)}</option>`; }).join('');
$('#bDemoPlan').onclick = () => {
  if (!window.FWDemo || !FWDemo.startAll || !window.FWMuster || !FWMuster.alarm) return msg('Demo nicht verfügbar.');
  const id = $('#selDemoPlan').value, a = id ? FWMuster.alarm(id) : null, lok = $('#selDemoWo').value !== 'alle';
  confirmBox('Demo-Einsatz auslösen?', `${a ? `Alarm «${a.stw}» bei «${a.plan.replace(/^MUSTER\s+/, '')}» (${a.adr}).` : 'Der Ort wird zufällig gewählt: ein Musterplan oder einer eurer echten Einsatzpläne (der Plan bleibt unverändert).'} ${lok ? 'Die Demo läuft nur auf diesem Gerät' : 'Die Demo startet auf allen angemeldeten Geräten ohne offenen Einsatz'} – kein echter Alarm, nichts geht an Handys, TV oder in eure Daten.${FWDemo.on ? ' Das laufende Demo wird dafür neu gestartet.' : ''}`,
    () => { msg('Demo wird gestartet …'); FWDemo.startAll(id ? { plan: id, lokal: lok } : { lokal: lok }).then(() => { location.href = '../start/'; }); }, 'Auslösen');
};
$('#bLoginPv').onclick = () => {
  if (!window.FWZugriff || !FWZugriff.vorschau) return;
  FWZugriff.vorschau(S.rollen, n => msg(`Vorschau beendet – gewählt wäre «${n}». Nichts gespeichert.`));
};
/* ---------- Rollen & Benutzer (App-Zugriff, shared/fwzugriff.js) ---------- */
const ZA = window.FWZugriff ? FWZugriff.APPS : [];
const appName = id => (ZA.find(a => a.id === id) || { name: id }).name;
const rolle = id => S.rollen.find(r => r.id === id);
// Rollen einer Person: neu «rollen» (Liste, max. 3), früher nur «rolle»
const rollenVon = b => Array.isArray(b.rollen) && b.rollen.length ? b.rollen : b.rolle ? [b.rolle] : [];
function warn(el) { el.hidden = !S.zErr; el.textContent = S.zErr; }
function renderRollen() {
  warn($('#rWarn'));
  const n = id => S.benutzer.filter(b => b.funktionen !== true && rollenVon(b).includes(id)).length, P = S.benutzer.filter(b => b.funktionen === true).flatMap(fkVon);
  const plz = id => { const l = [...new Set(P.filter(f => f.rolle === id).map(f => f.kurz || '?'))]; return l.length ? ' · gilt für ' + l.map(k => `<span class="plz">${esc(k)}</span>`).join('') : ''; };
  const rows = S.rollen.map(r => { const a = Array.isArray(r.apps) ? r.apps : [];
    return `<li><span class="tx"><b>${esc(r.name || 'Ohne Name')}</b><small>${a.length === ZA.length ? 'Alle Apps' : a.length ? esc(a.map(x => { const A2 = ZA.find(z => z.id === x), rr = r.rechte && r.rechte[x]; return appName(x) + (A2 && A2.rechte && A2.rechte.length ? ` (${vollZahl(A2, Array.isArray(rr) ? rr : null)}/${A2.rechte.length} Rechte)` : ''); }).join(', ')) : 'Keine App freigegeben'} · ${n(r.id)} ${n(r.id) === 1 ? 'Person' : 'Personen'}${plz(r.id)}</small></span><button type="button" data-rt="${esc(r.id)}" title="Apps so ausprobieren, wie diese Rolle sie sieht – mit Beispieldaten">Testen</button><button type="button" data-re="${esc(r.id)}">Bearbeiten</button><button type="button" class="danger" data-rd="${esc(r.id)}" aria-label="Löschen">✕</button></li>`; });
  $('#rList').innerHTML = rows.join('') || '<li class="empty" style="justify-content:center">Noch keine Rollen. Mit «+ Neue Rolle» anlegen, z. B. «Gruppenführer» oder «Atemschutz».</li>';
}
// Drei Arten von Logins (Bastian 2026-12-27): zuerst die Art wählen, dann nur diese Logins sehen
const LART = {
  person: { t: 'Persönliche Logins', neu: '+ Persönliches Login', info: 'Ein Konto für eine Person. Nach dem Anmelden ist man gleich drin, im Journal steht ihr Name.' },
  funktion: { t: 'Funktionslogins', neu: '+ Funktionslogin', info: 'Ein Konto für eine Aufgabe, nicht für eine Person, z. B. «Materialwart». Nach dem Anmelden ist man gleich drin, im Journal steht der Name des Logins.' },
  gemeinschaft: { t: 'Gemeinschaftslogins', neu: '+ Gemeinschaftslogin', info: 'Ein gemeinsames Konto für mehrere Geräte, z. B. die iPads im Einsatz. Nach dem Anmelden wählt man eine Funktion, im Journal steht die Funktion. Jede Funktion hat ihre Rolle.' }
};
const artVon = b => b.funktionen === true ? 'gemeinschaft' : b.art === 'funktion' ? 'funktion' : 'person';
function renderBenutzer() {
  warn($('#bWarn'));
  const la = S.lart = LART[S.lart] ? S.lart : 'person', L = S.benutzer.filter(b => artVon(b) === la);
  for (const b of document.querySelectorAll('#lArt [data-la]')) { b.classList.toggle('on', b.dataset.la === la); b.querySelector('small').textContent = S.benutzer.filter(x => artVon(x) === b.dataset.la).length || ''; }
  $('#laInfo').textContent = LART[la].info; $('#bBAdd').textContent = LART[la].neu;
  const knoepfe = b => `<button type="button" data-bz="${esc(b.id)}" title="PDF mit Logindaten und Anleitung erstellen und senden">📄 Zugangsblatt</button><button type="button" data-bp="${esc(b.id)}" title="Schickt eine E-Mail zum Passwort neu setzen">Passwort-Mail</button><button type="button" data-be="${esc(b.id)}">Bearbeiten</button><button type="button" class="danger" data-bd="${esc(b.id)}" aria-label="Löschen">✕</button>`;
  const gesp = b => (b.aktiv === false ? ' · <b>gesperrt</b>' : '') + (b.demozugang === true ? ' · <b>Demozugang</b>' : '');
  if (la === 'gemeinschaft') {
    const opt = v => `<option value="">Rolle wählen …</option>` + S.rollen.map(r => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(r.name || 'Ohne Name')}</option>`).join('');
    $('#bList').innerHTML = L.map(b => { const F2 = fkVon(b).map((f, i) => [f, i]).sort((x, y) => (x[0].stufe || 1) - (y[0].stufe || 1) || x[1] - y[1]), ohne = F2.filter(([f]) => !(f.rolle && rolle(f.rolle))).length;
      return `<li class="glk${b.aktiv === false ? ' off' : ''}"><div class="glh"><span class="tx"><b>${esc(b.name || b.id)}</b><small>${esc(b.id)} · ${F2.length} Funktion${F2.length === 1 ? '' : 'en'}${ohne ? ` · <span style="color:var(--red)">${ohne} ohne Rolle</span>` : ''}${gesp(b)}</small></span><button type="button" data-bv="${esc(b.id)}">Vorschau</button>${knoepfe(b)}</div>
        ${F2.map(([f, i]) => { const ok = f.rolle && rolle(f.rolle); return `<div class="glf"><b>${esc(f.kurz || '?')}</b><span>${esc(f.name || '')}</span><select data-gl="${esc(b.id)}" data-i="${i}" class="${ok ? '' : 'leer'}" aria-label="Rolle von ${esc(f.kurz)}">${opt(ok ? f.rolle : '')}</select></div>`; }).join('') || '<p class="mute" style="margin:6px 0 0">Noch keine Funktionen. Unter «Bearbeiten» hinzufügen.</p>'}</li>`; }).join('')
      || '<li class="empty" style="justify-content:center">Noch kein Gemeinschaftslogin. Mit «+ Gemeinschaftslogin» anlegen, z. B. «iPads im Einsatz».</li>';
    return;
  }
  const own = la === 'person' ? (window.FWZugriff ? FWZugriff.OWNER : []).map(e => `<li><span class="tx"><b>${esc(e)}</b><small>Administrator · immer alle Apps (kann nicht gesperrt werden)</small></span></li>`) : [];
  const rows = L.map(b => { const rs = rollenVon(b).map(rolle).filter(Boolean);
    const r = rs.length ? (rs.length > 1 ? 'Rollen «' : 'Rolle «') + esc(rs.map(x => x.name).join('», «')) + '»' : '<span style="color:var(--red)">keine Rolle</span>';
    return `<li class="${b.aktiv === false ? 'off' : ''}"><span class="tx"><b>${esc(b.name || b.id)}</b><small>${esc(b.id)} · ${r}${gesp(b)}</small></span>${knoepfe(b)}</li>`; });
  $('#bList').innerHTML = own.join('') + (rows.join('') || `<li class="empty" style="justify-content:center">Noch keine ${esc(LART[la].t)}. Mit «${esc(LART[la].neu)}» anlegen.</li>`);
}
$('#lArt').addEventListener('click', e => { const b = e.target.closest('[data-la]'); if (b) { S.lart = b.dataset.la; renderBenutzer(); } });
// Rolle einer Funktion im Gemeinschaftslogin: sofort speichern
$('#bList').addEventListener('change', async e => {
  const sel = e.target.closest('select[data-gl]'); if (!sel || !need()) return;
  const b = S.benutzer.find(x => x.id === sel.dataset.gl); if (!b) return;
  const L = fkVon(b).map(x => ({ ...x })), f = L[+sel.dataset.i]; if (!f) return;
  f.rolle = sel.value; sel.blur();
  try { await F.setDoc(F.doc(fs, 'benutzer', b.id), { fkt: fkSauber(L), upd: Date.now(), by: S.user.email }, { merge: true }); msg(f.rolle ? `${f.kurz} hat jetzt die Rolle «${rolle(f.rolle).name}»` : `${f.kurz} hat keine Rolle mehr`); }
  catch (x) { fail(x); }
});
const need = () => { if (!fs || !S.user) { msg('Bitte zuerst anmelden.'); return false; } return true; };
// Rolle bearbeiten
// Gruppen für die Übersicht (Apps, die hier fehlen, erscheinen unter «Weitere Apps»)
const GRUPPEN = [
  ['Im Einsatz', ['einsatzleiter', 'fu', 'fuehrung', 'rapport', 'lagekarte', 'journal', 'mittel', 'asue', 'mehrfach', 'checkliste', 'bilder', 'wasser', 'strasse', 'gefahrgut', 'route', 'maschinist']],
  ['Alarm', ['aufgebot', 'alarmeingang', 'alarmstufe', 'alarm', 'elw']],
  ['Planung & Wissen', ['plaene', 'funk', 'schicht', 'wiki', 'anleitungen', 'teilen', 'schaden']],
  ['Verwaltung', ['fahrtenbuch', 'material', 'archiv', 'meldungen', 'einstellungen']]
];
function gruppiert() {
  const used = new Set(GRUPPEN.flatMap(g => g[1]));
  const g = GRUPPEN.map(([t, ids]) => [t, ids.map(id => ZA.find(a => a.id === id)).filter(Boolean)]);
  const rest = ZA.filter(a => !used.has(a.id)); if (rest.length) g.push(['Weitere Apps', rest]);
  return g.filter(x => x[1].length);
}
const hasR = a => a && a.rechte && a.rechte.length;
// Wie viele Rechte einer App voll erteilt sind (Bereich mit Stufen zählt bei «Bearbeiten»). list null = Standard
function vollZahl(A2, list) {
  return A2.rechte.filter(x => x.stufen ? (list ? list.includes(x.id + ':bearbeiten') : x.standard === 'bearbeiten') : (list ? list.includes(x.id) : x.standard === true)).length;
}
// Stufe eines Bereichs aus der gespeicherten Liste ('' | 'sehen' | 'bearbeiten')
const stufeAus = (x, list) => list ? (list.includes(x.id + ':bearbeiten') ? 'bearbeiten' : list.includes(x.id + ':sehen') ? 'sehen' : '') : (x.standard || '');
// Zusammenfassung rechts neben der App
function zus(row) {
  const app = row.querySelector('input.app'), A2 = ZA.find(z => z.id === app.value), el = row.querySelector('.sum');
  row.classList.toggle('on', app.checked);
  if (A2 && A2.frei) { el.textContent = 'für alle offen'; return; }
  if (!app.checked) { el.textContent = 'kein Zugriff'; return; }
  if (!hasR(A2)) { el.textContent = 'voller Zugriff'; return; }
  const n = row.querySelectorAll('input[data-r]:checked').length + row.querySelectorAll('input[data-rs]:checked[value=bearbeiten]').length, t = A2.rechte.length;
  el.textContent = n === t ? `alle ${t} Rechte` : `${n} von ${t} Rechten` + (A2.rechte.some(x => x.stufen) ? ' voll' : '');
}
function openRolle(id) {
  if (!need()) return;
  const r = id ? rolle(id) : null, f = $('#fR'); f.reset(); S.redit = r ? r.id : null; $('#rErr').textContent = '';
  $('#rTitle').textContent = r ? 'Rolle bearbeiten' : 'Neue Rolle';
  f.elements.rname.value = r ? r.name || '' : '';
  const on = new Set(r && Array.isArray(r.apps) ? r.apps : []), rr = r && r.rechte ? r.rechte : {};
  const row = a => `<div class="arow" data-app="${esc(a.id)}">
      <div class="ahead"><label><input type="checkbox" class="app" value="${esc(a.id)}"${on.has(a.id) || a.frei ? ' checked' : ''}${a.frei ? ' disabled' : ''}><span class="nm">${esc(a.name)}<small class="sum"></small></span></label>${hasR(a) ? `<button type="button" class="tog" aria-expanded="false" aria-label="Rechte für ${esc(a.name)} zeigen">Rechte ▾</button>` : ''}</div>
      ${hasR(a) ? `<div class="rechte" hidden>${a.rechte.map(x => { const list = r && Array.isArray(rr[a.id]) ? rr[a.id] : null;
        if (x.stufen) { const v = stufeAus(x, list), nm = `rs-${a.id}-${x.id}`;
          return `<div class="stufe"><span>${esc(x.name)}</span><div class="seg3">${[['', 'Kein'], ['sehen', 'Ansehen'], ['bearbeiten', 'Bearbeiten']].map(([k, l]) => `<label><input type="radio" name="${nm}" data-rs="${esc(a.id)}" data-id="${esc(x.id)}" value="${k}"${v === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`; }
        return `<label><input type="checkbox" data-r="${esc(a.id)}" value="${esc(x.id)}"${(list ? list.includes(x.id) : x.standard !== false) ? ' checked' : ''}> ${esc(x.name)}</label>`; }).join('')}</div>` : ''}
    </div>`;
  $('#rApps').innerHTML = gruppiert().map(([t, l]) => `<div class="grp">${esc(t)}</div>${l.map(row).join('')}`).join('');
  for (const x of $('#rApps').querySelectorAll('.arow')) zus(x);
  $('#dR').showModal();
}
$('#bRAdd').onclick = () => openRolle(null);
function aufzu(row, open) {
  const d = row.querySelector('.rechte'), b = row.querySelector('.tog'); if (!d) return;
  d.hidden = !open; b.setAttribute('aria-expanded', open); b.textContent = open ? 'Rechte ▴' : 'Rechte ▾';
}
$('#rApps').addEventListener('click', e => { const b = e.target.closest('.tog'); if (!b) return; const row = b.closest('.arow'); aufzu(row, row.querySelector('.rechte').hidden); });
$('#rApps').addEventListener('change', e => {
  const c = e.target, row = c.closest('.arow'); if (!row) return;
  if (c.classList.contains('app')) { if (!c.checked) aufzu(row, false); }
  else if ((c.dataset.r || c.dataset.rs) && (c.checked && (c.dataset.r || c.value))) row.querySelector('input.app').checked = true;
  zus(row);
});
const alle = v => { for (const c of $('#rApps').querySelectorAll('input:not(:disabled)')) c.checked = v; for (const x of $('#rApps').querySelectorAll('.arow')) { aufzu(x, false); zus(x); } };
$('#rAll').onclick = () => alle(true);
$('#rNone').onclick = () => alle(false);
$('#fR').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const name = e.target.elements.rname.value.trim();
  if (!name) { e.preventDefault(); $('#rErr').textContent = 'Bitte einen Namen eingeben.'; return; }
  if (S.rollen.some(r => norm(r.name) === norm(name) && r.id !== S.redit)) { e.preventDefault(); $('#rErr').textContent = 'Diese Rolle gibt es schon.'; return; }
  const apps = [...$('#rApps').querySelectorAll('input.app:checked:not(:disabled)')].map(c => c.value);
  const id = S.redit || uid('r');
  // rechte: pro App die angehakten Einzelrechte (nur für Apps, die eine Rechte-Liste haben)
  const rechte = {};
  for (const x of apps) { const A2 = ZA.find(z => z.id === x); if (A2 && A2.rechte && A2.rechte.length) rechte[x] = [...[...$('#rApps').querySelectorAll(`input[data-r="${x}"]:checked`)].map(c => c.value), ...[...$('#rApps').querySelectorAll(`input[data-rs="${x}"]:checked`)].filter(c => c.value).map(c => c.dataset.id + ':' + c.value)]; }
  F.setDoc(F.doc(fs, 'rollen', id), { name, apps, rechte, upd: Date.now(), by: S.user.email }).then(() => msg('Rolle gespeichert'), e2 => { S.zErr = ''; fail(e2); });
});
$('#rList').addEventListener('click', e => {
  const ed = e.target.closest('[data-re]'), dl = e.target.closest('[data-rd]'), ts = e.target.closest('[data-rt]');
  if (ed) openRolle(ed.dataset.re);
  if (ts) { const r = rolle(ts.dataset.rt); if (!r || !window.FWZugriff || !window.FWDemo) return;
    confirmBox(`Rolle «${r.name}» testen?`, 'Die Apps zeigen sich so, wie diese Rolle sie sieht. Es läuft ein Mustereinsatz mit Beispieldaten auf diesem Gerät – nichts geht an echte Handys, TVs oder in eure Daten. Oben steht «Test beenden»; danach bist du wieder Administrator.', () => FWZugriff.startTest(r), 'Test starten'); }
  if (dl) { const r = rolle(dl.dataset.rd); if (!r || !need()) return;
    const n = S.benutzer.filter(b => rollenVon(b).includes(r.id)).length;
    if (n) return msg(`Die Rolle hat noch ${n} Benutzer. Zuerst diesen eine andere Rolle geben.`);
    const pl = [...new Set(S.benutzer.filter(b => b.funktionen === true).flatMap(fkVon).filter(f => f.rolle === r.id))];
    confirmBox('Rolle löschen?', `«${r.name}» wird gelöscht.` + (pl.length ? ` Die Funktionen ${pl.map(f => f.kurz).join(', ')} haben danach keine Rolle, bis du ihnen eine andere gibst.` : ''), () => F.deleteDoc(F.doc(fs, 'rollen', r.id)).then(() => msg('Gelöscht'), fail)); }
});
// Konto bearbeiten (Bastian 2026-12-26: zuerst «iPad der Feuerwehr» oder «Eine Person»; Sperren nur beim Bearbeiten)
// Funktionen eines Gemeinschaftslogins im Fenster bearbeiten (Kürzel, Name, Zeile im Organigramm); die Rolle wählt man in der Liste
function bArt(v) {
  S.bart = v; const g = v === 'gemeinschaft';
  $('#bIpadH').hidden = !g; $('#bRolleF').hidden = g; $('#bFkF').hidden = !g; $('#bDzF').hidden = g;
  $('#bNameL').textContent = g ? 'Name des Gemeinschaftslogins (z. B. «iPads im Einsatz»)' : v === 'funktion' ? 'Name des Logins (z. B. «Materialwart», steht im Journal)' : 'Name (Vorname Name)';
  // Person: Name aus den Grunddaten vorschlagen. Er steht im Journal; nach dem Login wird nicht mehr danach gefragt (Bastian 2026-12-28)
  const inp = $('#fB').elements.bname, pers = v !== 'gemeinschaft' && v !== 'funktion';
  if (!pers) inp.removeAttribute('list');
  else {
    let dl = $('#dlPers'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dlPers'; document.body.appendChild(dl); }
    dl.innerHTML = [...new Set(((S.d && S.d.personen) || []).map(p => [p.vorname, p.name].filter(Boolean).join(' ').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')).map(n => `<option value="${esc(n)}">`).join('');
    inp.setAttribute('list', 'dlPers');
  }
  $('#bNameH').hidden = false;
  $('#bNameH').textContent = g ? 'Nur zum Erkennen in der Liste. Im Journal steht die Funktion, nicht dieser Name.' : pers ? 'Aus den Personen der Grunddaten wählen oder frei eintippen. Der Name steht im Journal, nach dem Anmelden wird nicht mehr danach gefragt.' : 'Dieser Name steht im Journal, nach dem Anmelden wird nicht mehr nach einem Namen gefragt.';
}
function bFkZeichnen() {
  $('#bFk').innerHTML = S.bfk.length ? `<div class="fkrow hd"><span>Kürzel</span><span>Ausgeschrieben</span><span>Zeile</span><span></span></div>` + S.bfk.map((f, i) => `<div class="fkrow" data-i="${i}">
    <input data-k="kurz" value="${esc(f.kurz)}" maxlength="20" placeholder="FU 1" aria-label="Kürzel"><input data-k="name" value="${esc(f.name)}" maxlength="60" placeholder="z. B. Führungsunterstützung 1" aria-label="Ausgeschrieben">
    <input data-k="stufe" type="number" min="1" max="9" value="${esc(f.stufe || 1)}" aria-label="Zeile im Organigramm"><button type="button" class="danger" data-fx="${i}" aria-label="Funktion entfernen">✕</button></div>`).join('') : '<p class="mute" style="margin:0">Noch keine Funktionen.</p>';
}
$('#bFk').addEventListener('input', e => { const k = e.target.dataset.k, row = e.target.closest('[data-i]'); if (!k || !row) return; const f = S.bfk[+row.dataset.i]; if (f) f[k] = k === 'stufe' ? Math.max(1, Math.min(9, parseInt(e.target.value, 10) || 1)) : e.target.value; });
$('#bFk').addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) { S.bfk.splice(+b.dataset.fx, 1); bFkZeichnen(); } });
$('#bFkPlus').onclick = () => { S.bfk.push({ id: uid('f'), kurz: '', name: '', stufe: Math.max(1, ...S.bfk.map(f => f.stufe || 1)), rolle: '' }); bFkZeichnen(); const l = $('#bFk').querySelectorAll('input[data-k=kurz]'); if (l.length) l[l.length - 1].focus(); };
// «Keine Rolle: alle Apps» nur zeigen, solange «Demozugang» angehakt ist
function dzOhne() {
  const f = $('#fB'), l = f.querySelector('[data-dz-ohne]'); if (!l) return;
  l.hidden = !f.elements.bdz.checked; const r = l.querySelector('input');
  if (l.hidden && r.checked) r.checked = false;
}
// Häkchen neu gesetzt: «Keine Rolle» vorwählen (ohne Rolle = alle Apps, Bastian 2026-12-29)
$('#fB').elements.bdz.addEventListener('change', () => { dzOhne(); const l = $('#fB').querySelector('[data-dz-ohne] input'); if ($('#fB').elements.bdz.checked && l) l.checked = true; });
function openBenutzer(id) {
  if (!need()) return;
  const b = id ? S.benutzer.find(x => x.id === id) : null, f = $('#fB'); f.reset(); S.bedit = b ? b.id : null; $('#bErr').textContent = '';
  const art = b ? artVon(b) : S.lart || 'person', ipad = art === 'gemeinschaft', mine = b ? rollenVon(b).filter(rolle) : [], mehr = !ipad && mine.length > 1;
  $('#bTitle').textContent = (b ? '' : 'Neues ') + { person: 'Persönliches Login', funktion: 'Funktionslogin', gemeinschaft: 'Gemeinschaftslogin' }[art] + (b ? ' bearbeiten' : '');
  // neues Gemeinschaftslogin: beim ersten die bekannte Startliste (EL, FU 1 …), sonst leer
  S.bfk = (b ? fkVon(b) : S.benutzer.some(x => x.funktionen === true) ? [] : fkListe()).map(x => ({ ...x })); bFkZeichnen();
  $('#bMehr').hidden = !mehr; $('#bMehr').textContent = mehr ? `Hat heute ${mine.length} Rollen: «${mine.map(x => rolle(x).name).join('», «')}». Das bleibt so, bis du hier eine Rolle wählst.` : '';
  // Demozugang ohne Rolle = alle Apps (Bastian 2026-12-29); wählbar nur zusammen mit dem Häkchen «Demozugang»
  const ohne = !!(b && b.demozugang === true && !ipad && !rollenVon(b).filter(rolle).length);
  $('#bRollen').innerHTML = `<label class="chk" data-dz-ohne><input type="radio" name="brolle" value=""${ohne ? ' checked' : ''}> Keine Rolle: alle Apps <small class="mute">(nur mit Demozugang)</small></label>` + (S.rollen.length ? S.rollen.map(r => `<label class="chk"><input type="radio" name="brolle" value="${esc(r.id)}"${!mehr && !ipad && (mine[0] === r.id || (!b && S.rollen.length === 1)) ? ' checked' : ''}> ${esc(r.name)}</label>`).join('')
    : '<p class="mute" style="margin:0">Noch keine Rollen. Zuerst unter «Rollen» eine anlegen.</p>');
  f.elements.bdz.checked = !!(b && b.demozugang === true); dzOhne();
  f.elements.bname.value = b ? b.name || '' : ''; f.elements.bemail.value = b ? b.id : ''; f.elements.bemail.disabled = !!b;
  $('#bPwL').hidden = !!b;
  const zu = !!(b && b.aktiv === false);
  $('#bSperr').hidden = !b; $('#bSperr').textContent = zu ? 'Wieder freigeben' : 'Konto sperren';
  $('#bGesp').hidden = !zu; $('#bGesp').textContent = zu ? 'Dieses Konto ist gesperrt: Es kann keine App öffnen.' : '';
  bArt(art); $('#dB').showModal();
}
$('#bSperr').onclick = () => {
  const b = S.benutzer.find(x => x.id === S.bedit); if (!b || !need()) return;
  const sperren = b.aktiv !== false, go = () => F.setDoc(F.doc(fs, 'benutzer', b.id), { aktiv: !sperren, upd: Date.now(), by: S.user.email }, { merge: true }).then(() => msg(sperren ? 'Konto gesperrt' : 'Konto wieder freigegeben'), fail);
  $('#dB').close();
  if (!sperren) return go();
  confirmBox('Konto sperren?', `«${b.name || b.id}» kann danach keine App mehr öffnen. Mit «Wieder freigeben» geht es jederzeit rückgängig.`, go, 'Sperren');
};
$('#bBAdd').onclick = () => openBenutzer(null);
// Neues Firebase-Konto anlegen, ohne dass der Administrator dabei abgemeldet wird (zweite App-Instanz)
async function createAccount(email, pw) {
  if (window.FWDemo && (FWDemo.on || FWDemo.tester)) return 'demo';
  const app2 = AM.getApps().find(x => x.name === 'fw-konto-neu') || AM.initializeApp(CFG.firebase, 'fw-konto-neu');
  const a2 = A.getAuth(app2); await A.setPersistence(a2, A.inMemoryPersistence).catch(() => {});
  try { await A.createUserWithEmailAndPassword(a2, email, pw); return 'neu'; }
  catch (e) { if (e.code === 'auth/email-already-in-use') return 'vorhanden'; throw e; }
  finally { A.signOut(a2).catch(() => {}); }
}
$('#fB').addEventListener('submit', async e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  e.preventDefault();
  const f = e.target.elements, err = t => { $('#bErr').textContent = t; };
  const name = f.bname.value.trim(), email = String(f.bemail.value).trim().toLowerCase(), pw = f.bpw.value;
  const art = S.bart || 'person', funktionen = art === 'gemeinschaft', sel = e.target.querySelector('#bRollen input[name=brolle]:checked');
  const altB = S.bedit ? S.benutzer.find(b => b.id === S.bedit) || {} : {}, aktiv = altB.aktiv !== false;
  let rids;
  if (!S.bedit) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Bitte eine gültige E-Mail eingeben.');
    if (FWZugriff.isOwner(email)) return err('Das ist das Administrator-Konto – es hat schon alle Apps.');
    if (S.benutzer.some(b => b.id === email)) return err('Diesen Benutzer gibt es schon.');
    if (pw.length < 8) return err('Das Passwort braucht mindestens 8 Zeichen.');
  }
  if (!name) return err(funktionen ? 'Bitte einen Namen eingeben, z. B. «iPads im Einsatz».' : art === 'funktion' ? 'Bitte einen Namen eingeben, z. B. «Materialwart».' : 'Bitte Vorname und Name eingeben.');
  let fkt = null;
  if (funktionen) {
    // Gemeinschaftslogin: eigene Funktionen (benutzer.fkt); Rechte über die Sammelrolle gl_… (stdSync, aus den Rollen der Funktionen)
    fkt = fkSauber(S.bfk);
    if (fkt.some(x => !x.kurz)) return err('Jede Funktion braucht ein Kürzel (z. B. «FU 1»).');
    if (new Set(fkt.map(x => norm(x.kurz))).size !== fkt.length) return err('Zwei Funktionen haben dasselbe Kürzel.');
    rids = [glKey(S.bedit || email)];
  } else if (sel && sel.value === '') {
    if (!f.bdz.checked) return err('«Keine Rolle» geht nur mit dem Häkchen «Demozugang». Sonst bitte eine Rolle wählen.');
    rids = [];
  } else if (!sel && f.bdz.checked && !(S.bedit && rollenVon(altB).filter(rolle).length > 1)) rids = [];   // Demozugang ohne Rolle: alle Apps
  else if (sel && rolle(sel.value)) rids = [sel.value];
  else if (S.bedit && altB.funktionen !== true && rollenVon(altB).filter(rolle).length > 1) rids = rollenVon(altB).filter(rolle);   // bisherige mehreren Rollen bleiben
  else return err('Bitte eine Rolle wählen.');
  const rid = rids[0] || ''; // «rolle» = Hauptrolle (für ältere Geräte); leer = Demozugang ohne Rolle
  const id = S.bedit || email, ok = $('#bOk'); ok.disabled = true;
  try {
    let info = 'Benutzer gespeichert';
    if (!S.bedit) {
      const r = await createAccount(email, pw);
      info = funktionen ? 'Gemeinschaftslogin erstellt. Auf den Geräten mit dieser E-Mail und dem Passwort anmelden. Jetzt in der Liste jeder Funktion eine Rolle geben.' : art === 'funktion' ? 'Funktionslogin erstellt. E-Mail und Passwort weitergeben.' : 'Konto erstellt. E-Mail und Passwort der Person weitergeben.';
      // Konto gab es schon: es könnte auch jemand Fremdes mit dieser E-Mail vorab angelegt haben (Sicherheitsprüfung 2026-12-26).
      // Darum geht an die echte Adresse eine Mail zum Passwort-Setzen; mit dem neuen Passwort ist ein fremdes Passwort ungültig.
      if (r === 'vorhanden') {
        info = 'Konto gab es schon. Zur Sicherheit bekommt die Person jetzt eine E-Mail zum Passwort-Setzen – bitte damit ein neues Passwort setzen lassen.';
        try { await A.sendPasswordResetEmail(auth, email); } catch (x) { info = 'Konto gab es schon. Bitte der Person über «Passwort-Mail» ein neues Passwort setzen lassen.'; }
      }
    }
    const old = S.benutzer.find(b => b.id === id) || {};
    const { id: _i, ...keep } = old;
    await F.setDoc(F.doc(fs, 'benutzer', id), { ...keep, name, email: id, rolle: rid, rollen: rids, aktiv, funktionen, art, demozugang: !funktionen && !!f.bdz.checked, ...(fkt ? { fkt } : {}), upd: Date.now(), by: S.user.email, t: old.t || Date.now() });
    $('#dB').close(); msg(info);
    // Neues Login: gleich das Zugangsblatt anbieten, mit dem eben eingegebenen Passwort (es ist sonst nirgends gespeichert)
    if (!S.bedit && !funktionen) zugangsblatt({ id, name, art, rollen: rids, rolle: rid, demozugang: !!f.bdz.checked }, pw);
  } catch (x) {
    err(x.code === 'auth/weak-password' ? 'Das Passwort ist zu schwach.' : x.code === 'auth/invalid-email' ? 'Die E-Mail ist ungültig.' : x.code === 'auth/operation-not-allowed' ? 'In Firebase ist die Anmeldung mit E-Mail/Passwort ausgeschaltet.' : x.code === 'permission-denied' ? 'Kein Zugriff – sind die neuen Firebase-Regeln veröffentlicht?' : 'Fehler: ' + (x.code || x.message));
  } finally { ok.disabled = false; }
});
$('#bList').addEventListener('click', e => {
  const zb = e.target.closest('[data-bz]'); if (zb) { const b = S.benutzer.find(x => x.id === zb.dataset.bz); if (b) zugangsblatt({ ...b, art: artVon(b) }); return; }
  const ed = e.target.closest('[data-be]'), dl = e.target.closest('[data-bd]'), pw = e.target.closest('[data-bp]'), pv = e.target.closest('[data-bv]');
  if (ed) openBenutzer(ed.dataset.be);
  if (pv) { const b = S.benutzer.find(x => x.id === pv.dataset.bv); if (b && window.FWZugriff && FWZugriff.vorschau) FWZugriff.vorschau(S.rollen, n => msg(`Vorschau beendet – gewählt wäre «${n}». Nichts gespeichert.`), fkVon(b)); }
  if (pw && need()) { if (window.FWDemo && FWDemo.on) return msg('Im Demo wird keine E-Mail verschickt.');
    A.sendPasswordResetEmail(auth, pw.dataset.bp).then(() => msg('E-Mail zum Passwort setzen an ' + pw.dataset.bp + ' geschickt.'), x => msg('Fehler: ' + (x.code || x.message))); }
  if (dl) { const b = S.benutzer.find(x => x.id === dl.dataset.bd); if (!b || !need()) return;
    confirmBox('Benutzer löschen?', `«${b.name || b.id}» kann danach keine App mehr öffnen. (Das Konto selbst bleibt in Firebase und kann später wieder eine Rolle bekommen.)`, () => F.deleteDoc(F.doc(fs, 'benutzer', b.id)).then(() => msg('Gelöscht'), fail)); }
});
/* Zugangsblatt (shared/fwzugang.js): PDF mit Logindaten + Anleitung, per Teilen / Outlook / Mail senden (Bastian 2027-01-01) */
function zugangsblatt(b, pw) {
  if (!window.FWZugang) return msg('Zugangsblatt konnte nicht geladen werden. Seite neu laden.');
  const demo = !!(window.FWDemo && (FWDemo.on || FWDemo.tester));
  // Apps dieses Logins: Rollen (Gemeinschaftslogin: Rollen der Funktionen), Demozugang ohne Rolle = alle; dazu die für alle offenen
  const art = b.art || artVon(b), dz = b.demozugang === true, RIDS = art === 'gemeinschaft' ? fkVon(b).map(f => f.rolle) : rollenVon(b);
  const RS = RIDS.map(rolle).filter(Boolean), AP = (window.FWZugriff && FWZugriff.APPS) || [];
  const ids = dz && !RS.length ? AP.filter(a => !a.nurAdmin).map(a => a.id) : [...RS.flatMap(r => r.apps || []), ...AP.filter(a => a.frei || (dz && a.tester)).map(a => a.id)];
  FWZugang.oeffnen({ name: b.name || '', email: b.id || b.email, art, demozugang: dz, apps: FWZugang.apps(ids) },
    { pw: pw || '', admin: S.user && S.user.email, passwortMail: demo ? null : email => A.sendPasswordResetEmail(auth, email) });
}
/* ---------- Funktionen fürs Gemeinschaftslogin (config/funktionen) ---------- */
// Gespeicherte Liste, sonst die Startliste (Bastians neun Funktionen); S.fkE = Entwurf, solange nicht gespeichert
const fkListe = () => S.fkE || (S.fkSrv && Array.isArray(S.fkSrv.liste) ? S.fkSrv.liste : (window.FWZugriff && FWZugriff.FKT_START) || []).map(x => ({ ...x }));
const fkSauber = L => (L || []).map(f => ({ id: f.id || uid('f'), kurz: String(f.kurz || '').trim().slice(0, 20), name: String(f.name || '').trim().slice(0, 60) || String(f.kurz || '').trim().slice(0, 20), stufe: Math.max(1, Math.min(9, Number(f.stufe) || 1)), rolle: f.rolle && rolle(f.rolle) ? f.rolle : '' }));
// Funktionen eines Gemeinschaftslogins: eigene Liste (benutzer.fkt), bei älteren Konten die gemeinsame Liste config/funktionen
const fkVon = b => Array.isArray(b.fkt) ? b.fkt : fkListe();
/* ---------- Sammelrolle fürs iPad-Login (rollen/standardlogin) ----------
   Der Server kennt den gewählten Platz nicht. Darum bekommt das iPad-Konto eine technische Rolle mit allem, was die Rollen
   der Plätze zusammen dürfen (so reichen die bestehenden Firebase-Regeln). Auf dem iPad gilt die Rolle des gewählten Platzes.
   Läuft automatisch, wenn Rollen, Plätze oder Konten sich ändern; ältere iPad-Konten mit angekreuzten Rollen werden umgestellt. */
// Pro Gemeinschaftslogin eine technische Sammelrolle rollen/gl_<E-Mail> (auto). Alte rollen/standardlogin bleibt liegen, wird nicht mehr gebraucht.
const glKey = email => 'gl_' + String(email || '').toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 100);
const istAuto = x => x.auto === true || x.id === STD || String(x.id).startsWith('gl_');
const sortiert = o => JSON.stringify(Object.keys(o || {}).sort().map(k => [k, [...(o[k] || [])].sort()]));
function stdSync() { clearTimeout(stdSync.t); stdSync.t = setTimeout(stdSyncJetzt, 1200); }
async function stdSyncJetzt() {
  if (!fs || !S.user || !S.rolOk || !S.fkOk || !S.benOk || (window.FWDemo && FWDemo.on) || !window.FWZugriff || !FWZugriff.vereinen) return;
  try {
    for (const b of S.benutzer.filter(x => x.funktionen === true)) {
      const L = fkVon(b), key = glKey(b.id), patch = {};
      if (!Array.isArray(b.fkt)) patch.fkt = fkSauber(L);   // älteres Konto: gemeinsame Liste ins eigene Login übernehmen (gleiche Kürzel und Rollen)
      const rs = [...new Set(L.map(f => f.rolle))].map(rolle).filter(Boolean);
      if (rs.length) {
        const u = FWZugriff.vereinen(rs, false), a = (S.autoR || []).find(x => x.id === key);
        if (!a || JSON.stringify([...(a.apps || [])].sort()) !== JSON.stringify(u.apps) || sortiert(a.rechte) !== sortiert(u.rechte))
          await F.setDoc(F.doc(fs, 'rollen', key), { name: 'Gemeinschaftslogin ' + (b.name || b.id) + ' (automatisch aus den Funktionen)', auto: true, apps: u.apps, rechte: u.rechte, upd: Date.now(), by: S.user.email });
        if (!(Array.isArray(b.rollen) && b.rollen.length === 1 && b.rollen[0] === key)) Object.assign(patch, { rollen: [key], rolle: key });
      }
      if (Object.keys(patch).length) await F.setDoc(F.doc(fs, 'benutzer', b.id), { ...patch, upd: Date.now(), by: S.user.email }, { merge: true });
    }
  } catch (e) { console.warn('Gemeinschaftslogin', e); }
}
/* ---------- Alarmstufen (config/alarmstufen) ---------- */
function renderAlarm() {
  const C = FWNach.cfg(), P = FWStamm.partner(S.d), f = $('#fNz');
  if (!S.nzDirty) { f.elements.nzname.value = C.nz.name === 'Notrufzentrale' && !C.upd ? '' : C.nz.name; f.elements.nztel.value = C.nz.tel; }
  $('#aList').innerHTML = C.stufen.length ? C.stufen.map((x, i) => {
    const names = x.partner.map(id => (P.find(p => p.id === id) || {}).name).filter(Boolean);
    return `<li><span class="nr">${i + 1}</span><span class="tx"><b>${esc(x.name)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}<small>${esc([names.length ? names.join(', ') : 'Noch niemand zugeordnet', x.bedarf].filter(Boolean).join(' · '))}</small></span>
      <button type="button" data-au="${i}" aria-label="Nach oben"${i ? '' : ' disabled'}>↑</button><button type="button" data-ad="${i}" aria-label="Nach unten"${i < C.stufen.length - 1 ? '' : ' disabled'}>↓</button>
      <button type="button" data-ae="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-ax="${esc(x.id)}" aria-label="Löschen">✕</button></li>`; }).join('')
    : '<li class="empty" style="justify-content:center">Noch keine Alarmstufen. Mit «+ Neue Stufe» erfassen, z. B. eure Stufen und wer dabei aufgeboten wird.</li>';
}
async function saveAlarm(patch, ok) {
  if (!fs || !S.user) { msg('Bitte zuerst anmelden.'); return false; }
  // Stand vom Server holen, falls die Live-Meldung noch fehlt (z. B. Dokument gibt es noch gar nicht)
  if (!S.aSrv) { try { const d = await F.getDocFromServer(F.doc(fs, 'config', 'alarmstufen')); FWNach.write(d.exists() ? d.data() : null); S.aSrv = true; }
    catch (x) { msg('Alarmstufen nicht gespeichert: ' + (navigator.onLine ? 'Server nicht erreichbar (' + (x && (x.code || x.message)) + ').' : 'kein Internet.')); return false; } }
  const v = FWNach.clean({ ...FWNach.cfg(), ...patch, upd: Date.now(), by: S.user.email });
  FWNach.write(v); render();
  try { await F.setDoc(F.doc(fs, 'config', 'alarmstufen'), JSON.parse(JSON.stringify(v))); if (ok) msg(ok); return true; }
  catch (x) { fail(x); return false; }
}
$('#fNz').addEventListener('input', () => { S.nzDirty = true; $('#nzErr').textContent = ''; });
$('#fNz').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.elements, tel = f.nztel.value.trim();
  if (tel && !/^[+0-9 ()/.-]{6,30}$/.test(tel)) { $('#nzErr').textContent = 'Die Telefonnummer enthält ungültige Zeichen.'; return; }
  const C = FWNach.cfg();
  if (await saveAlarm({ nz: { name: f.nzname.value.trim() || 'Notrufzentrale', tel } }, 'Gespeichert')) { S.nzDirty = false; renderAlarm(); }
  void C;
});
let aEdit = null;
function aOpen(id) {
  const C = FWNach.cfg(), x = C.stufen.find(s => s.id === id) || null, f = $('#fA'), P = FWStamm.partner(S.d).filter(p => p && p.id && p.name);
  aEdit = x ? x.id : null; f.reset(); $('#aErr').textContent = '';
  $('#aTitle').textContent = x ? 'Alarmstufe bearbeiten' : 'Neue Alarmstufe';
  f.elements.aname.value = x ? x.name : ''; f.elements.abedarf.value = x ? x.bedarf : '';
  const sel = new Set(x ? x.partner : []), grs = [...FWStamm.GRUPPEN, ...new Set(P.map(p => p.typ).filter(g => g && !FWStamm.GRUPPEN.includes(g)))];
  $('#aPartner').innerHTML = P.length ? grs.map(g => { const l = P.filter(p => (p.typ || 'Partner') === g); return l.length ? `<p class="mute" style="margin:10px 0 2px;font-size:13px;font-weight:700">${esc(FWStamm.gruppeLabel(g))}</p>` + l.map(p => `<label class="chk"><input type="checkbox" data-ap="${esc(p.id)}"${sel.has(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`).join('') : ''; }).join('')
    : '<p class="mute" style="margin:0">Noch keine Einträge unter Grunddaten › Partner &amp; Externe. Zuerst dort die Feuerwehren und Partner erfassen.</p>';
  $('#dA').showModal();
}
$('#bAAdd').onclick = () => { if (need()) aOpen(null); };
$('#fA').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  const f = e.target.elements, name = f.aname.value.trim();
  if (!name) { e.preventDefault(); $('#aErr').textContent = 'Bitte einen Namen eingeben.'; return; }
  const C = FWNach.cfg(), partner = [...document.querySelectorAll('#aPartner [data-ap]:checked')].map(c => c.dataset.ap);
  const st = { id: aEdit || uid('s'), name, bedarf: f.abedarf.value.trim(), partner };
  const stufen = aEdit ? C.stufen.map(s => s.id === aEdit ? st : s) : [...C.stufen, st];
  saveAlarm({ stufen }, 'Gespeichert');
});
$('#aList').addEventListener('click', e => {
  const C = FWNach.cfg(), L = [...C.stufen];
  const u = e.target.closest('[data-au]'), d = e.target.closest('[data-ad]'), ed = e.target.closest('[data-ae]'), x = e.target.closest('[data-ax]');
  if (u || d) { const i = +(u || d).dataset[u ? 'au' : 'ad'], j = u ? i - 1 : i + 1; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; saveAlarm({ stufen: L }); return; }
  if (ed) return aOpen(ed.dataset.ae);
  if (x) { const s = L.find(y => y.id === x.dataset.ax); if (s) confirmBox('Alarmstufe löschen?', `«${s.name}» wird entfernt. Laufende Einsätze behalten ihre Einträge im Journal.`, () => saveAlarm({ stufen: L.filter(y => y.id !== s.id) }, 'Gelöscht')); }
});
/* ---------- Wörter fürs Mikrofon (config/journal.words, shared/fwdiktat.js) ---------- */
const WL = () => FWDiktat.parseList(FWDiktat.words());
function renderWorte() {
  const l = WL(), q = norm(S.wq || ''); $('#wqBar').hidden = l.length < 8;
  const rows = l.map((x, i) => ({ x, i })).filter(({ x }) => !q || norm(x.richtig + ' ' + x.oft.join(' ')).includes(q))
    .sort((a, b) => a.x.richtig.localeCompare(b.x.richtig, 'de'))
    .map(({ x, i }) => `<li><span class="tx"><b>${esc(x.richtig)}</b><small>wird oft so verstanden: ${esc(x.oft.join(' · '))}</small></span><button type="button" data-we="${i}">Bearbeiten</button><button type="button" class="danger" data-wx="${i}" aria-label="Löschen">✕</button></li>`);
  $('#wList').innerHTML = rows.join('') || `<li class="empty" style="justify-content:center">${l.length ? 'Nichts gefunden.' : 'Noch keine Wörter. Mit «+ Neues Wort» erfassen.'}</li>`;
}
async function saveWorte(list, ok) {
  if (!fs || !S.user) { msg('Bitte zuerst anmelden.'); return false; }
  try { await FWDiktat.saveWords(FWDiktat.toText(list)); render(); if (ok) msg(ok); return true; } catch (x) { fail(x); return false; }
}
let wEdit = -1;
function wOpen(i) {
  const l = WL(), x = l[i] || null, f = $('#fW'); wEdit = x ? i : -1; f.reset(); $('#wErr').textContent = '';
  $('#wTitle').textContent = x ? 'Wort bearbeiten' : 'Neues Wort';
  f.elements.richtig.value = x ? x.richtig : ''; f.elements.oft.value = x ? x.oft.join('\n') : '';
  $('#dW').showModal(); setTimeout(() => f.elements[x ? 'oft' : 'richtig'].focus(), 50);
}
$('#bWAdd').onclick = () => { if (need()) wOpen(-1); };
$('#wq').addEventListener('input', e => { S.wq = e.target.value; renderWorte(); });
$('#fW').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  const f = e.target.elements, richtig = f.richtig.value.replace(/[|=]/g, ' ').trim();
  const oft = f.oft.value.split(/[\n,]/).map(s => s.replace(/[|=]/g, ' ').trim()).filter(Boolean);
  const err = t => { e.preventDefault(); $('#wErr').textContent = t; };
  if (!richtig) return err('Bitte das richtige Wort eingeben.');
  if (!oft.length) return err('Bitte mindestens eine Schreibweise eingeben, wie es oft verstanden wird.');
  if (oft.some(o => /\d/.test(o))) return err('Bitte keine Zahlen: die ändert das Mikrofon nie.');
  const l = WL(), other = l.findIndex((y, j) => j !== wEdit && y.richtig.toLowerCase() === richtig.toLowerCase());
  const neu = { richtig, oft: [...new Set(oft)] };
  if (other >= 0) { l[other] = { richtig, oft: [...new Set([...l[other].oft, ...oft])] }; if (wEdit >= 0) l.splice(wEdit, 1); }
  else if (wEdit >= 0) l[wEdit] = neu; else l.push(neu);
  saveWorte(l, 'Gespeichert');
});
$('#wList').addEventListener('click', e => {
  const ed = e.target.closest('[data-we]'), x = e.target.closest('[data-wx]');
  if (ed) return need() && wOpen(+ed.dataset.we);
  if (x && need()) { const l = WL(), w = l[+x.dataset.wx]; if (w) confirmBox('Wort löschen?', `«${w.richtig}» wird beim Diktieren nicht mehr so korrigiert.`, () => saveWorte(l.filter(y => y !== w), 'Gelöscht')); }
});
$('#bWDef').onclick = () => {
  if (!need()) return;
  const l = WL(), have = new Set(l.map(x => x.richtig.toLowerCase()));
  const add = FWDiktat.parseList(FWDiktat.DEF_WORDS).filter(x => !have.has(x.richtig.toLowerCase()));
  if (!add.length) return msg('Alle Standardwörter sind schon da.');
  saveWorte([...l, ...add], `${add.length} Standardwörter eingefügt`);
};
/* Muster-Alarmstufen einfügen: fehlende Muster-Partner zuerst in die Grunddaten, dann die Stufen (alte Muster-Stufen ersetzt) */
async function alarmMuster() {
  if (!window.FWNach) return;
  const P = () => FWStamm.partner(S.d), fehlt = FWNach.musterNamen().filter(n => !P().some(x => norm(x.name) === norm(n)));
  if (fehlt.length) musterEinfuegen('partner', true);
  const idVon = n => (P().find(x => norm(x.name) === norm(n)) || {}).id || '';
  const C = FWNach.cfg(), own = C.stufen.filter(x => !x.muster), have = new Set(own.map(x => norm(x.name)));
  const add = FWNach.musterStufen(idVon).filter(x => !have.has(norm(x.name))).map(x => own.some(y => y.id === x.id) ? { ...x, id: uid('s') } : x);
  if (!add.length) return msg('Nichts einzufügen – alles schon da.');
  await saveAlarm({ stufen: [...own, ...add] }, `${add.length} Muster-Alarmstufen eingefügt${fehlt.length ? ' (dazu Muster-Partner)' : ''}`);
}
const alarmMusterWeg = ok => saveAlarm({ stufen: FWNach.cfg().stufen.filter(x => !x.muster) }, ok);
function confirmBox(title, text, ok, okText) {
  $('#dC').querySelector('button[value=ok]').textContent = okText || 'Löschen'; $('#dC').querySelector('button[value=ok]').style.background = $('#dC').querySelector('button[value=ok]').style.borderColor = okText ? 'var(--c)' : 'var(--red)'; $('#cTitle').textContent = title; $('#cText').textContent = text; const d = $('#dC'); d.returnValue = ''; d.onclose = () => { if (d.returnValue === 'ok') ok(); }; d.showModal(); }

/* ---------- 5 · Dieses Gerät: Offlinemodus (shared/fwoffline.js) ---------- */
const OFF = window.FWOffline;
const mbTx = b => !b ? '' : b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
const offQ = { res: [], seq: 0, est: {}, geo: 0 };
function renderOffline() {
  if (!OFF) { $('#offBody').innerHTML = '<p class="err">Offlinemodus konnte nicht geladen werden.</p>'; return; }
  const o = OFF.get(), L = OFF.lauf(), demo = !!(window.FWDemo && FWDemo.on);
  $('#offOn').checked = o.on; $('#offBody').classList.toggle('off', !o.on);
  $('#offTeile').innerHTML = OFF.TEILE.map(t => {
    const st = o.stand[t.id], a = t.id === 'alarm' ? o.alarm : null;
    let s = '';
    if (t.id === 'alarm') s = a ? `<span class="offst ${a.ok ? 'ok' : 'warn'}">${a.ok ? '✓ ' : ''}${esc(a.txt)}</span>${a.adr ? ' · ' + esc(a.adr) : ''} · ${dt(a.t)}${a.kb ? ' · ' + mbTx(a.kb * 1000) : ''}` : 'Noch kein Einsatz';
    else if (st) s = `<span class="offst ${st.ok ? 'ok' : 'warn'}">${st.ok ? '✓ ' : ''}${esc(st.txt)}</span> · ${dt(st.t)}${st.bytes ? ' · ' + mbTx(st.bytes) : ''}`;
    else s = 'Noch nicht geladen';
    const del = ['plaene', 'karte', 'alarm'].includes(t.id) ? `<button type="button" class="danger" data-odel="${t.id}"${L ? ' disabled' : ''}>Löschen</button>` : '';
    return `<li><label class="chk"><input type="checkbox" data-ot="${t.id}"${o.teile[t.id] ? ' checked' : ''}${o.on ? '' : ' disabled'}><span class="nm"><b>${esc(t.name)}</b><span class="sum">${esc(t.info)}</span><small class="mute" style="font-size:13.5px">${s}</small></span></label>${del}</li>`;
  }).join('');
  // Fortschritt
  $('#offRun').hidden = !L;
  if (L) { const p = L.total ? Math.floor(L.done / L.total * 100) : 0; $('#offBar').style.width = p + '%';
    $('#offRunTx').textContent = (L.art === 'alarm' ? 'Einsatzort: ' : '') + (L.txt || 'Wird geladen') + ' … ' + p + ' %' + (L.total ? ` (${L.done.toLocaleString('de-CH')} von ${L.total.toLocaleString('de-CH')})` : '') + (L.voll ? ' – Speicher voll' : ''); }
  $('#offLoad').disabled = !o.on || !!L || demo; $('#offLoad').textContent = o.vorrat ? 'Jetzt alles neu laden' : 'Jetzt laden';
  $('#offLast').textContent = demo ? 'Im Demo nicht möglich.' : !navigator.onLine ? 'Kein Internet.' : o.vorrat ? 'Zuletzt komplett: ' + dt(o.vorrat) + '. Danach von selbst alle 12 Std. (ohne Karte), wenn eine App mit Konto offen ist.' : 'Dauert je nach Einsatzgebiet einige Minuten. Am besten mit WLAN und am Strom.';
  // Gemeinden
  $('#offGem').innerHTML = o.gemeinden.map(n => `<button type="button" class="on" data-ogx="${esc(n)}" title="Entfernen">${esc(n)} ✕</button>`).join('') || '<span class="mute">Keine Gemeinde gewählt.</span>';
  $('#offTreffer').hidden = !offQ.res.length;
  $('#offTreffer').innerHTML = offQ.res.map((a, i) => `<li><span class="tx"><b>${esc(a.name)}</b><small>Gemeinde</small></span><button type="button" data-oga="${i}">+ Hinzufügen</button></li>`).join('');
  // Stufen mit Schätzung (Umrisse werden einmal geholt)
  const G = OFF.gebietRingsCached();
  if (G.fehlt && navigator.onLine && offQ.geo !== o.gemeinden.join('|')) { offQ.geo = o.gemeinden.join('|'); Promise.all(o.gemeinden.map(n => OFF.umriss(n).catch(() => null))).then(() => { offQ.est = {}; renderOffline(); }); }
  const key = o.gemeinden.join('|');
  $('#offStufen').innerHTML = OFF.STUFEN.map(s => {
    let e = offQ.est[key + s.z]; if (!e && !G.fehlt) e = offQ.est[key + s.z] = OFF.schaetzung(G.rings, s.z);
    const size = G.fehlt ? (navigator.onLine ? 'Grösse wird berechnet …' : 'Grösse: braucht Internet') : e && e.mb ? 'ca. ' + mbTx(e.mb * 1e6) + ' · ' + e.n.toLocaleString('de-CH') + ' Kartenstücke' : '–';
    return `<button type="button" data-ost="${s.z}" class="${o.stufe === s.z ? 'on' : ''}"><b>${esc(s.name)}</b><small>${esc(s.hint)}</small><small>${size}</small></button>`;
  }).join('');
  // Alarm
  $('#offRad').innerHTML = OFF.RADIEN.map(r => `<button type="button" data-orad="${r}" class="${o.radius === r ? 'on' : ''}">${r >= 1000 ? r / 1000 + ' km' : r + ' m'}</button>`).join('');
  let fw = null; try { fw = JSON.parse(localStorage.getItem('fw-einsatz')); } catch (x) {}
  $('#offAlarm').innerHTML = 'Luftbild in voller Schärfe und Landeskarte im Umkreis (bei 1 km ca. 50 MB, rund 2 Minuten), danach die Einsatzpläne, die nächsten zuerst. Startet von selbst, sobald auf der Startseite ein Einsatz mit Adresse eröffnet ist oder der Einsatzleiter einen Einsatz zeigt.'
    + (fw && fw.lat != null && o.on && o.teile.alarm && !L ? ` <button type="button" id="offAlarmNow" style="margin-top:8px">Für «${esc(fw.bez)}» jetzt laden</button>` : '');
  OFF.speicher().then(m => { if (m) $('#offMem').textContent = `Alle Apps zusammen belegen ${mbTx(m.used) || '0 MB'}` + (m.quota ? `, frei sind noch etwa ${mbTx(Math.max(0, m.quota - m.used))}.` : '.') + ' Gelöschtes kann jederzeit neu geladen werden.'; });
}
if (OFF) {
  window.addEventListener('fw-offline', () => { if (S.tab === 'offline') renderOffline(); else render(); });
  $('#offOn').addEventListener('change', e => {
    OFF.set({ on: e.target.checked });
    if (e.target.checked) { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (x) {} msg('Offlinemodus ist an. Jetzt «Jetzt laden» tippen.'); }
    else { OFF.stop(); msg('Offlinemodus aus. Gespeichertes bleibt, bis du es löschst.'); }
    render();
  });
  $('#pOffline').addEventListener('change', e => { const c = e.target.closest('[data-ot]'); if (!c) return; const o = OFF.get(); o.teile[c.dataset.ot] = c.checked; OFF.set({ teile: o.teile }); });
  $('#pOffline').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'offLoad') { if (!navigator.onLine) return msg('Dafür braucht es Internet.'); OFF.vorrat(F && fs && S.user ? { F, fs } : null).then(() => msg('Offline-Vorrat fertig')); renderOffline(); return; }
    if (b.id === 'offStop') { OFF.stop(); return; }
    if (b.id === 'offAlarmNow') { let fw = null; try { fw = JSON.parse(localStorage.getItem('fw-einsatz')); } catch (x) {} if (fw) OFF.einsatz(fw, true); return; }
    if (b.dataset.odel) { const t = OFF.TEILE.find(x => x.id === b.dataset.odel);
      return confirmBox(t.name + ' löschen?', 'Nur auf diesem Gerät. Ohne Internet ist es danach nicht mehr da, bis du es neu lädst.', () => OFF.loeschen(t.id).then(() => msg('Gelöscht'))); }
    if (b.dataset.ogx) { const o = OFF.get(); OFF.set({ gemeinden: o.gemeinden.filter(n => n !== b.dataset.ogx) }); return; }
    if (b.dataset.oga) { const a = offQ.res[+b.dataset.oga]; if (!a) return; const n = OFF.gName(a.name), o = OFF.get();
      if (!o.gemeinden.includes(n)) { b.disabled = true; try { await OFF.umriss(n, a.id); OFF.set({ gemeinden: o.gemeinden.concat(n) }); } catch (x) { b.disabled = false; return msg('Umriss konnte nicht geladen werden.'); } }
      offQ.res = []; $('#offQ').value = ''; renderOffline(); return; }
    if (b.dataset.ost) { OFF.set({ stufe: +b.dataset.ost }); return; }
    if (b.dataset.orad) { OFF.set({ radius: +b.dataset.orad }); return; }
  });
  let offT;
  $('#offQ').addEventListener('input', e => {
    clearTimeout(offT); const q = e.target.value.trim();
    if (q.length < 2) { offQ.res = []; renderOffline(); return; }
    offT = setTimeout(async () => { const my = ++offQ.seq; try { const l = await OFF.suche(q); if (my === offQ.seq) { offQ.res = l; renderOffline(); } } catch (x) { if (my === offQ.seq) msg('Suche geht nicht (kein Internet?)'); } }, 300);
  });
}

boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- 4 · Apps › Lagekarte (Bastian 2027-01-01: «Rubrik in den Haupteinstellungen», Signaturen verwalten,
   Rubriken benennen und ein-/ausblenden). Speichert config/lagekarte (Aufbau: shared/fwlagecfg.js), gelesen von web/index.html.
   Nur die Feuerwehr-Lagekarte; die Polizei-/Privat-Lagekarte bleibt wie sie ist. ---------- */
const LT = () => window.LAGE_TYPEN;
const LK_KARTE = [['', 'Wie zuletzt auf dem Gerät gewählt'], ['luftbild', 'Immer Luftbild'], ['vektor', 'Immer Vektor']];
function lkStart() {
  const c = S.lk || FWLageCfg.norm(null), L = LT();
  const ord = (std, saved) => { const m = {}; saved.forEach((x, i) => { m[x.id] = { ...x, i }; });
    return std.map((x, i) => ({ id: x.id, name: (m[x.id] && m[x.id].name) || '', aus: !!(m[x.id] && m[x.id].aus), _i: m[x.id] ? m[x.id].i : 1000 + i })).sort((a, b) => a._i - b._i).map(({ _i, ...x }) => x); };
  const sigStd = (L ? L.SIGN_TYPES.filter(t => !t.fks) : []).map(t => ({ id: t.id })).concat(c.eig.map(e => ({ id: e.id })));
  S.lkE = { fzm: JSON.parse(JSON.stringify(c.fzm)), karte: c.karte, gross: c.gross, wfarbe: c.wfarbe, rub: ord(FWLageCfg.RUB_STD, c.rub), sig: ord(sigStd, c.sig), ab: c.ab.slice(), fks: c.fks.slice(), dritt: JSON.parse(JSON.stringify(c.dritt)), eig: c.eig.map(e => ({ ...e })), hilf: c.hilf.slice() };
  S.lkDirty = false;
}
// Typ (für Vorschau, Standardname, Rubrik) einer Zeile der Signaturliste
function lkTyp(id) { const L = LT(); if (!L) return null; const e = S.lkE.eig.find(x => x.id === id); return e ? L.eigen(e) : L.SIGN_TYPES.find(t => t.id === id) || null; }
function lkVorschau(t) { if (!t) return ''; const f = Math.min(48 / t.w, 34 / t.h, 1.3); return LT().svgDoc(t, Math.round(t.w * f), Math.round(t.h * f)); }
// Kleine Vorschau der 5 Leitungen in der gewählten Farbe
function lkWasserVorschau(c) {
  const L = LT(); if (!L) return '';
  return L.LINE_TYPES.filter(t => t.wasser).map(t0 => { const t = L.wasserTyp(t0, { color: c });
    return `<span style="display:inline-flex;align-items:center;gap:6px;margin:2px 12px 2px 0;font-size:13.5px"><svg width="46" height="20" viewBox="0 0 46 20"><path d="M3 10H${t.verteiler ? 32 : 43}" stroke="#ddd" stroke-width="${t.width + 5}" stroke-linecap="round"/><path d="M3 10H${t.verteiler ? 32 : 43}" stroke="${c}" stroke-width="${t.width}" stroke-linecap="round"${t.dash ? ` stroke-dasharray="${t.dash.join(' ')}"` : ''}/>${t.verteiler ? `<g transform="translate(28 0) scale(.5)">${L.verteilerSvg(c, 40, 0).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>` : ''}</svg>${esc(t.name)}</span>`; }).join('');
}
// Fahrzeuge der Grunddaten mit der (noch ungespeicherten) Zuordnung
function lkFahrzeuge() { const E = S.lkE || S.lk; return E && window.FWLageCfg ? FWLageCfg.fahrzeuge(S.d && S.d.fahrzeuge, E.fzm, E.eig) : []; }
// Reiter «Lagekarte» blinkt, solange einem Fahrzeug die Signatur fehlt
function lkBlinken() {
  const b = document.querySelector('#tabs button[data-t="lage"]'); if (!b) return;
  b.classList.toggle('fzneu', !!S.lk && lkFahrzeuge().some(f => !f.s && !f.aus));
}
const lkArt = t => (t.wasser ? 'wasser' : t.vehicle ? 'fahrzeug' : 'signatur');
const lkRubName = id => { const r = S.lkE.rub.find(x => x.id === id), s0 = FWLageCfg.RUB_STD.find(x => x.id === id); return (r && r.name) || (s0 && s0.name) || id; };
function renderLk() {
  const box = $('#lkBox'); if (!box || !window.FWLageCfg) return; const ok = !!S.user && !!F;
  if (S.lkErr) { box.innerHTML = `<p class="err">${esc(S.lkErr)}</p>`; return; }
  if (!S.lk) { box.innerHTML = '<p class="mute">Lädt …</p>'; return; }
  if (!S.lkE) lkStart();
  const E = S.lkE, updown = (i, n, nm) => `<span class="kp"><button type="button" data-lk="auf" aria-label="${esc(nm)} nach oben"${i > 0 ? '' : ' disabled'}>▲</button><button type="button" data-lk="ab" aria-label="${esc(nm)} nach unten"${i < n - 1 ? '' : ' disabled'}>▼</button></span>`;
  const chk = (aus, nm) => `<label class="chk lkc"><input type="checkbox" data-lk="an"${aus ? '' : ' checked'} aria-label="${esc(nm)} anzeigen"> anzeigen</label>`;
  const rub = E.rub.map((r, i) => { const d = (FWLageCfg.RUB_STD.find(x => x.id === r.id) || {}).name || r.id;
    return `<li data-l="rub" data-id="${esc(r.id)}" class="${r.aus ? 'aus' : ''}">${chk(r.aus, d)}<input type="text" data-lk="name" maxlength="40" value="${esc(r.name)}" placeholder="${esc(d)}" aria-label="Name der Rubrik ${esc(d)}">${updown(i, E.rub.length, d)}`
      + (r.id === 'symbol' && r.aus ? '<p class="lkm">Nur im Menü «＋ Einfügen» weg. Im Einsatzleiter und in der FU lassen sich die 6 Absprachepunkte weiter setzen und erscheinen auf der Lagekarte.</p>' : '') + '</li>'; }).join('');
  const gruppe = art => { const fz = art === 'fahrzeug', l = E.sig.filter(x => { const t = lkTyp(x.id); return t && lkArt(t) === art; });
    return l.map((x, i) => { const t = lkTyp(x.id), d = t.name, eig = !!t.eigen;
      return `<li data-l="sig" data-id="${esc(x.id)}" class="${x.aus ? 'aus' : ''}"><span class="lkp">${lkVorschau(t)}</span>${chk(x.aus, d)}<input type="text" data-lk="name" maxlength="40" value="${esc(eig ? '' : x.name)}" placeholder="${esc(eig ? d : d)}" aria-label="Name von ${esc(d)}">${updown(i, l.length, d)}`
        + (art === 'signatur' ? `<label class="chk lkc"><input type="checkbox" data-lk="ausb"${E.ab.includes(x.id) ? ' checked' : ''} aria-label="Ausbreitung und Stockwerk bei ${esc(d)}"> Ausbreitung / Stockwerk</label>` : '')
        + (eig ? `<button type="button" class="danger" data-lk="del">Entfernen</button><p class="lkm">Eigene Signatur. Schon gesetzte bleiben mit ihrem Bild auf den Skizzen, auch nach dem Entfernen.</p>` : '') + '</li>'; }).join('')
      + (art === 'wasser' ? '' : `<li><button type="button" class="btn" data-lk="neu" data-fz="${fz ? 1 : 0}">＋ Eigene ${fz ? 'Fahrzeug-Signatur' : 'Signatur'} (Bild)</button></li>`); };
  // Fahrzeuge der Grunddaten: pro Fahrzeug eine Signatur; ohne Zuordnung blinkt die Zeile
  const fzL = lkFahrzeuge();
  const fzOpt = f => [['', '– Signatur wählen –']].concat((LT() ? LT().SIGN_TYPES.filter(t => t.vehicle) : []).map(t => [t.id, 'Signatur ' + t.name]),
    E.eig.filter(x => x.fz).map(x => [x.id, 'Bild ' + x.name]), [['name', f.k ? `Abkürzung «${f.k}»` : 'Fahrzeugsymbol mit dem Namen']])
    .filter(([v]) => v || !f.s).concat(FWLageCfg.FZ_GRUND.map(g => [g.id, g.kurz && g.kurz !== g.name ? g.kurz + ' – ' + g.name : g.name])).map(([v, n]) => `<option value="${esc(v)}"${f.s === v ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const fzText = f => { const g = FWLageCfg.FZ_GRUND.find(y => y.id === f.s); return g ? g.kurz : f.s === 'name' ? f.k || f.name : ''; };
  const fzZeilen = fzL.map(f => { const x = fzText(f), z = LT() ? FWLageCfg.fzSvg(f.s, LT().SIGN_BLUE, f.k || f.name) : '';
    const t = z ? { sign: true, w: 72, h: 32, svg: z } : x && LT() ? LT().vehicle('x', x, esc(x)) : f.s ? lkTyp(f.s) : null;
    return `<li data-l="fz" data-id="${esc(f.id)}" class="${f.aus ? 'aus' : ''}${f.s || f.aus ? '' : ' fzneu'}"><span class="lkp">${t ? lkVorschau(t) : '<b aria-hidden="true">?</b>'}</span>${chk(f.aus, f.name)}<b class="fzn">${esc(f.name)}</b><select data-lk="fzs" aria-label="Signatur für ${esc(f.name)}">${fzOpt(f)}</select>`
      + (f.s ? '' : '<p class="lkm">Noch keine Signatur: beim Fahrzeug (Grunddaten) die Abkürzung eintragen oder hier wählen.</p>') + '</li>'; }).join('')
    + E.eig.filter(x => x.fz).map(x => `<li data-l="sig" data-id="${esc(x.id)}"><span class="lkp">${lkVorschau(LT() && LT().eigen(x))}</span><input type="text" data-lk="name" maxlength="40" value="${esc(x.name)}" aria-label="Name des Bildes ${esc(x.name)}"><button type="button" class="danger" data-lk="del">Bild entfernen</button></li>`).join('')
    + '<li><button type="button" class="btn" data-lk="neu" data-fz="1">＋ Eigene Fahrzeug-Signatur (Bild)</button></li>';
  const fzTeil = fzL.length
    ? `<p class="mute" style="margin:0 0 6px;font-size:14px">Die Fahrzeuge kommen aus <b>2 · Grunddaten › Fahrzeuge</b>: dort anlegen oder löschen. Hier jedem eine Signatur zuordnen. Ein blinkendes Fahrzeug hat noch keine; auf der Lagekarte steht so lange ein Fahrzeugsymbol mit seinem Namen.</p><ul class="lst lkl">${fzZeilen}</ul>`
    : `<ul class="lst lkl">${gruppe('fahrzeug')}</ul>`;
  const hilf = E.hilf.map((t, i) => `<li data-l="hilf" data-i="${i}"><input type="text" data-lk="hname" list="lkWiki" maxlength="80" value="${esc(t)}" placeholder="Titel des Wiki-Artikels" aria-label="Hilfsbild ${i + 1}">${updown(i, E.hilf.length, t)}<button type="button" class="danger" data-lk="hdel">Entfernen</button></li>`).join('')
    || '<li class="mute">Kein Hilfsbild. Im Menü Optionen der Lagekarte erscheint dann keines.</li>';
  box.innerHTML = `<div class="sec">KARTE</div>
    <div class="lkz"><label>Kartenart beim Öffnen<select data-lk="karte">${LK_KARTE.map(([v, n]) => `<option value="${v}"${E.karte === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label>Grösse neuer Signaturen, Fahrzeuge und Texte<select data-lk="gross">${FWLageCfg.GROSS.map(g => `<option value="${g}"${E.gross === g ? ' selected' : ''}>${g} %${g === 100 ? ' (Standard)' : ''}</option>`).join('')}</select></label></div>
    <p class="mute" style="margin:6px 0 0;font-size:13.5px">Umschalten zwischen Luftbild und Vektor geht in der Lagekarte weiterhin jederzeit. Die Grösse gilt, bis man auf der Skizze selbst eine andere wählt.</p>
    <div class="sec" style="margin-top:18px">${esc(lkRubName('wasser').toUpperCase())}</div>
    <div class="lkz"><label>Farbe der Leitungen<select data-lk="wfarbe">${FWLageCfg.WFARBEN.map(([v, n]) => `<option value="${v}"${E.wfarbe === v ? ' selected' : ''}>${esc(n)}${v === FWLageCfg.WFARBEN[0][0] ? ' (Standard)' : ''}</option>`).join('')}</select></label>
    <span class="lkw" aria-hidden="true">${lkWasserVorschau(E.wfarbe)}</span></div>
    <p class="mute" style="margin:6px 0 0;font-size:13.5px">Gilt für neu gezeichnete Leitungen. Schon gezeichnete behalten ihre Farbe.</p>
    <ul class="lst lkl">${gruppe('wasser')}</ul>
    <div class="sec" style="margin-top:18px">RUBRIKEN IM MENÜ «＋ EINFÜGEN»</div>
    <p class="mute" style="margin:0 0 6px;font-size:14px">Name leer lassen = Standardname. Mit ▲ ▼ die Reihenfolge ändern.</p>
    <ul class="lst lkl">${rub}</ul>
    <div class="sec" style="margin-top:18px">${esc(lkRubName('signatur').toUpperCase())}</div>
    <ul class="lst lkl">${gruppe('signatur')}</ul>
    ${lkFksTeil()}
    ${lkDrittTeil()}
    <div class="sec" style="margin-top:18px">${esc(lkRubName('fahrzeug').toUpperCase())}</div>
    ${fzTeil}
    <div class="sec" style="margin-top:18px">HILFSBILDER IM MENÜ OPTIONEN</div>
    <p class="mute" style="margin:0 0 6px;font-size:14px">Jedes Hilfsbild ist ein Artikel im <span data-fw-wiki>${esc(window.FWPlattform ? FWPlattform.wiki() : 'Wiki')}</span> mit genau diesem Titel; angezeigt wird das erste Bild (sonst PDF) des Artikels. So liegt das Bild nur einmal im System und ist nur mit Anmeldung sichtbar.</p>
    <ul class="lst lkl">${hilf}</ul>
    <div class="bar" style="margin-top:8px"><button type="button" class="btn" data-lk="hneu"${E.hilf.length >= 12 ? ' disabled' : ''}>＋ Hilfsbild</button></div>`;
  for (const el of box.querySelectorAll('input,button,select')) if (!ok) el.disabled = true;
  $('#bLkSave').disabled = !ok; $('#bLkStd').disabled = !ok; $('#bLkUndo').hidden = !S.lkDirty;
  const dd = box.querySelector('.drd'); if (dd) dd.ontoggle = () => { S.drOpen = dd.open; };
  const fd = box.querySelector('.fksd'); if (fd) { fd.ontoggle = () => { S.fksOpen = fd.open; }; lkFksSuche(); }
  lkWikiTitel();
}
// Drittfahrzeuge (Bastian 2027-01-02): Gruppen und Fahrzeuge selbst anlegen
const DR_BILD = [['', 'Rahmen mit Abkürzung'], ['std_anh', 'Anhänger'], ['std_anht', 'Anhänger mit Text'], ['std_boot', 'Boot'], ['std_kran', 'Kranwagen'], ['std_bagger', 'Bagger'], ['std_drohne', 'Drohne']];
const lkDrListe = g => { const D = S.lkE.dritt; return g === 'frei' || g === 'wehr' ? D[g] : (D.gr.find(x => x.id === g) || { fz: [] }).fz; };
function lkDrittTeil() {
  const D = S.lkE.dritt;
  const zeilen = (g, l) => `<ul class="lst lkl">${l.map((v, i) => `<li data-l="dritt" data-g="${esc(g)}" data-i="${i}" class="drz"><input type="text" data-lk="dk" maxlength="8" value="${esc(v.k)}" placeholder="Abkürzung" aria-label="Abkürzung"><select data-lk="db" aria-label="Zeichen für ${esc(v.k)}">${DR_BILD.map(([b, n]) => `<option value="${b}"${v.b === b ? ' selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="danger" data-lk="ddel" aria-label="${esc(v.k)} entfernen">✕</button></li>`).join('')}</ul>
    <button type="button" class="btn" data-lk="dneu" data-g="${esc(g)}">＋ Fahrzeug</button>`;
  return `<details class="fksd drd"${S.drOpen ? ' open' : ''}><summary>DRITTFAHRZEUGE</summary>
    <p class="mute" style="margin:6px 0;font-size:14px">Auswahl in der Lageskizze unter «${esc(lkRubName('fahrzeug'))}» › «Drittfahrzeuge». Zum Schluss unten speichern.</p>
    <div class="sec">DIREKT, OHNE GRUPPE</div>${zeilen('frei', D.frei)}
    ${D.gr.map(g => `<div class="drg"><div class="drk"><label>Name der Gruppe<input type="text" data-lk="dn" data-g="${g.id}" maxlength="30" value="${esc(g.name)}"></label><label>Schriftzug im Symbol (freiwillig)<input type="text" data-lk="dw" data-g="${g.id}" maxlength="10" value="${esc(g.wk)}" placeholder="z. B. ZS"></label><button type="button" class="danger" data-lk="dgdel" data-g="${g.id}">Gruppe entfernen</button></div>${zeilen(g.id, g.fz)}</div>`).join('')}
    <div class="bar" style="margin-top:12px"><button type="button" class="btn" data-lk="dgneu">＋ Neue Gruppe</button></div>
    <div class="sec" style="margin-top:16px">FAHRZEUGE DER NACHBARWEHREN</div>
    <p class="mute" style="margin:0 0 6px;font-size:14px">Gilt für alle Nachbarwehren. Die Wehren selbst stehen in <b>2 · Grunddaten › Partner &amp; Externe</b> (Gruppe «Nachbarwehr»).</p>${zeilen('wehr', D.wehr)}</details>`;
}
// Weitere FKS-Signaturen (Bastian 2027-01-02): hier freigeben, dann stehen sie in der Lagekarte unter «FKS Signaturen»
function lkFksTeil() {
  const L = LT(), E = S.lkE; if (!L || !L.FKS_GRUPPEN) return '';
  const alle = L.SIGN_TYPES.filter(t => t.fks);
  return `<details class="fksd"${S.fksOpen ? ' open' : ''}><summary>FKS SIGNATUREN · <span class="fksn">${E.fks.length}</span> von ${alle.length} freigegeben</summary>
    <p class="mute" style="margin:6px 0;font-size:14px">Freigegebene erscheinen in der Lagekarte bei «${esc(lkRubName('signatur'))}» unter «FKS Signaturen».</p>
    <input type="search" data-lk="fkssuche" placeholder="Suchen, z. B. Leiter" aria-label="FKS Signaturen suchen" value="${esc(S.fksQ || '')}">
    ${L.FKS_GRUPPEN.map(g => `<div class="fksg"><div class="sec" style="margin-top:12px">${esc(g.toUpperCase())}</div><ul class="lst lkl">${alle.filter(t => t.fks === g).map(t => `<li data-l="fks" data-id="${t.id}" data-n="${esc((t.name + ' ' + g).toLowerCase())}"><span class="lkp">${lkVorschau(t)}</span><b class="fzn">${esc(t.name)}</b><label class="chk lkc"><input type="checkbox" data-lk="fks"${E.fks.includes(t.id) ? ' checked' : ''} aria-label="${esc(t.name)} freigeben"> freigeben</label><label class="chk lkc"><input type="checkbox" data-lk="ausb"${E.ab.includes(t.id) ? ' checked' : ''} aria-label="Ausbreitung und Stockwerk bei ${esc(t.name)}"> Ausbreitung / Stockwerk</label></li>`).join('')}</ul></div>`).join('')}</details>`;
}
function lkFksSuche() {
  const q = String(S.fksQ || '').trim().toLowerCase();
  for (const g of document.querySelectorAll('#lkBox .fksg')) { let n = 0; for (const li of g.querySelectorAll('li')) { li.hidden = !!q && !li.dataset.n.includes(q); if (!li.hidden) n++; } g.hidden = !n; }
}
// Titel der Wiki-Artikel als Vorschläge für die Hilfsbilder (einmal pro Öffnen)
async function lkWikiTitel() {
  if (S.lkWiki || !fs || !S.user) return; S.lkWiki = true;
  try { const q = await F.getDocs(F.collection(fs, 'wiki_artikel')); $('#lkWiki').innerHTML = [...new Set(q.docs.map(d => String(d.data().titel || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')).map(t => `<option value="${esc(t)}">`).join(''); }
  catch (e) { S.lkWiki = false; }
}
const lkGeaendert = () => { S.lkDirty = true; $('#bLkUndo').hidden = false; $('#lkErr').textContent = 'Noch nicht gespeichert.'; $('#lkErr').style.color = ''; };
$('#lkBox').addEventListener('input', e => {
  const el = e.target, li = el.closest('li'), E = S.lkE; if (!E) return;
  if (el.dataset.lk === 'dk' || el.dataset.lk === 'db') { const v = lkDrListe(li.dataset.g)[+li.dataset.i]; if (!v) return; v[el.dataset.lk === 'dk' ? 'k' : 'b'] = el.value; lkGeaendert(); return; }
  if (el.dataset.lk === 'dn' || el.dataset.lk === 'dw') { const g = E.dritt.gr.find(x => x.id === el.dataset.g); if (!g) return; g[el.dataset.lk === 'dn' ? 'name' : 'wk'] = el.value; lkGeaendert(); return; }
  if (el.dataset.lk === 'fkssuche') { S.fksQ = el.value; lkFksSuche(); return; }
  if (li && el.dataset.lk === 'fks') {
    E.fks = E.fks.filter(y => y !== li.dataset.id); if (el.checked) E.fks.push(li.dataset.id); const n = $('#lkBox .fksn'); if (n) n.textContent = E.fks.length; lkGeaendert(); return;
  }
  if (el.dataset.lk === 'karte') E.karte = el.value;
  else if (el.dataset.lk === 'gross') E.gross = +el.value;
  else if (el.dataset.lk === 'wfarbe') { E.wfarbe = el.value; const v = $('#lkBox .lkw'); if (v) v.innerHTML = lkWasserVorschau(E.wfarbe); }
  else if (el.dataset.lk === 'hname' && li) E.hilf[+li.dataset.i] = el.value;
  else if (li && li.dataset.l === 'fz') {
    const x = E.fzm[li.dataset.id] || (E.fzm[li.dataset.id] = { s: '', aus: false });
    if (el.dataset.lk === 'fzs') x.s = el.value; else if (el.dataset.lk === 'an') x.aus = !el.checked; else return;
    lkGeaendert(); renderLk(); lkBlinken(); return;
  }
  else if (li && el.dataset.lk === 'ausb') {
    E.ab = E.ab.filter(y => y !== li.dataset.id); if (el.checked) E.ab.push(li.dataset.id); lkGeaendert(); return;
  } else if (li && (el.dataset.lk === 'name' || el.dataset.lk === 'an')) {
    const x = E[li.dataset.l].find(y => y.id === li.dataset.id); if (!x) return;
    if (el.dataset.lk === 'an') { x.aus = !el.checked; lkGeaendert(); renderLk(); return; }
    const t = li.dataset.l === 'sig' ? lkTyp(x.id) : null;
    if (t && t.eigen) { const eg = E.eig.find(y => y.id === x.id); if (eg) eg.name = el.value.trim() || eg.name; } else x.name = el.value.trim();
  } else return;
  lkGeaendert();
});
$('#lkBox').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const E = S.lkE, li = b.closest('li'), a = b.dataset.lk; if (!E) return;
  if (a === 'neu') { S.lkNeuFz = b.dataset.fz === '1'; $('#lkFile').value = ''; $('#lkFile').click(); return; }
  if (a === 'dneu') { const l = lkDrListe(b.dataset.g); l.push({ k: '', b: '' }); lkGeaendert(); renderLk(); const inp = $('#lkBox').querySelector(`li[data-g="${b.dataset.g}"][data-i="${l.length - 1}"] input`); if (inp) inp.focus(); return; }
  if (a === 'ddel') { lkDrListe(li.dataset.g).splice(+li.dataset.i, 1); lkGeaendert(); renderLk(); return; }
  if (a === 'dgneu') { const id = 'g' + Date.now().toString(36); E.dritt.gr.push({ id, name: '', wk: '', fz: [] }); lkGeaendert(); renderLk(); const inp = $('#lkBox').querySelector(`input[data-lk="dn"][data-g="${id}"]`); if (inp) inp.focus(); return; }
  if (a === 'dgdel') { E.dritt.gr = E.dritt.gr.filter(x => x.id !== b.dataset.g); lkGeaendert(); renderLk(); return; }
  if (a === 'hneu') { E.hilf.push(''); lkGeaendert(); renderLk(); const l = $('#lkBox').querySelectorAll('[data-lk="hname"]'); if (l.length) l[l.length - 1].focus(); return; }
  if (!li) return;
  if (a === 'hdel') { E.hilf.splice(+li.dataset.i, 1); }
  else if ((a === 'auf' || a === 'ab') && li.dataset.l === 'hilf') { const i = +li.dataset.i, j = a === 'auf' ? i - 1 : i + 1; if (j < 0 || j >= E.hilf.length) return; [E.hilf[i], E.hilf[j]] = [E.hilf[j], E.hilf[i]]; }
  else if (a === 'auf' || a === 'ab') {
    const l = E[li.dataset.l], i = l.findIndex(y => y.id === li.dataset.id); if (i < 0) return;
    // Signaturen: nur innerhalb der eigenen Gruppe (Signaturen bzw. Fahrzeuge) verschieben
    const gleich = y => li.dataset.l !== 'sig' || lkArt(lkTyp(y.id) || {}) === lkArt(lkTyp(l[i].id) || {});
    let j = i; do { j += a === 'auf' ? -1 : 1; } while (j >= 0 && j < l.length && !gleich(l[j]));
    if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]];
  } else if (a === 'del') { E.sig = E.sig.filter(y => y.id !== li.dataset.id); E.eig = E.eig.filter(y => y.id !== li.dataset.id); }
  else return;
  lkGeaendert(); renderLk();
});
// Eigene Signatur: Bild auf höchstens 128 Punkte verkleinern (PNG, bei grossen Fotos WebP/JPEG), Seitenverhältnis bleibt
$('#lkFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0], E = S.lkE; if (!f || !E) return; const err = $('#lkErr'); err.style.color = '';
  if (E.eig.length >= 40) { err.textContent = 'Höchstens 40 eigene Signaturen.'; return; }
  try {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let d = '';
    for (const max of [128, 96, 64]) {
      const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      d = cv.toDataURL('image/png'); if (d.length > 40000) { d = cv.toDataURL('image/webp', .85); if (!/^data:image\/webp/.test(d)) d = cv.toDataURL('image/jpeg', .85); }
      if (d.length <= 40000) break;
    }
    if (d.length > 40000) { err.textContent = 'Das Bild ist zu gross. Bitte ein einfacheres Bild wählen.'; return; }
    const a = img.width / img.height, L = 44, w = Math.round(a >= 1 ? L : L * a), h = Math.round(a >= 1 ? L / a : L);
    const name = (f.name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'Eigene Signatur';
    const id = 'eig_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const neu = { id, name, img: d, w: Math.max(8, w), h: Math.max(8, h), fz: !!S.lkNeuFz };
    if (!LT().eigen(neu)) { err.textContent = 'Dieses Bild geht leider nicht (PNG, JPEG oder WebP wählen).'; return; }
    E.eig.push(neu); E.sig.push({ id, name: '', aus: false }); lkGeaendert(); renderLk();
    const inp = $('#lkBox').querySelector(`li[data-id="${id}"] input[type=text]`); if (inp) { inp.focus(); inp.select(); }
  } catch (x) { err.textContent = 'Das Bild liess sich nicht lesen.'; }
});
async function lkSpeichern(neu, okText) {
  const el = $('#lkErr'); el.style.color = '';
  if (!fs || !S.user) { el.textContent = 'Nicht gespeichert: bitte zuerst anmelden.'; return; }
  if (!S.lkSrv) { el.textContent = 'Bitte kurz warten, die Daten werden noch geladen …'; return; }
  const doc = { ...neu, upd: Date.now(), by: S.user.email };
  if (JSON.stringify(doc).length > 900000) { el.textContent = 'Zu viele oder zu grosse eigene Signaturen. Bitte einige entfernen.'; return; }
  el.textContent = 'Speichert …';
  try { await F.setDoc(F.doc(fs, 'config', 'lagekarte'), doc); }
  catch (x) { el.textContent = 'Nicht gespeichert: ' + (x && x.code === 'permission-denied' ? 'kein Recht dazu.' : 'Fehler ' + (x && (x.code || x.message)) + '. Bitte Internet prüfen.'); return; }
  S.lk = FWLageCfg.norm(doc); FWLageCfg.write(S.lk); S.lkE = null; S.lkDirty = false; renderLk(); lkBlinken();
  el.textContent = okText; el.style.color = 'var(--ok)'; msg('Gespeichert');
}
$('#bLkSave').addEventListener('click', () => { const E = S.lkE; if (!E) return;
  lkSpeichern({ fzm: E.fzm, karte: E.karte, gross: E.gross, wfarbe: E.wfarbe, rub: E.rub, sig: E.sig, ab: E.ab, fks: E.fks, dritt: E.dritt, eig: E.eig, hilf: E.hilf.map(t => t.trim()).filter(Boolean) }, '✓ Gespeichert. Gilt beim nächsten Öffnen der Lagekarte, auf offenen Geräten sofort.'); });
$('#bLkUndo').addEventListener('click', () => { S.lkE = null; S.lkDirty = false; $('#lkErr').textContent = ''; renderLk(); });
// Zweimal tippen statt Rückfrage-Fenster: beim ersten Mal sagt der Knopf, was passiert
$('#bLkStd').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.dataset.sicher) { b.dataset.sicher = '1'; b.textContent = 'Nochmals tippen: alles zurücksetzen'; b.classList.add('danger');
    $('#lkErr').textContent = 'Eigene Namen, Ausblendungen und eigene Signaturen gehen verloren (schon gesetzte bleiben auf den Skizzen).'; $('#lkErr').style.color = '';
    clearTimeout(b._t); b._t = setTimeout(() => { delete b.dataset.sicher; b.textContent = 'Standard wiederherstellen'; b.classList.remove('danger'); }, 6000); return; }
  clearTimeout(b._t); delete b.dataset.sicher; b.textContent = 'Standard wiederherstellen'; b.classList.remove('danger');
  lkSpeichern({ fzm: {}, karte: '', gross: 100, wfarbe: FWLageCfg.WFARBEN[0][0], rub: [], sig: [], eig: [], hilf: FWLageCfg.HILF_STD.slice() }, '✓ Standard wiederhergestellt');
});
