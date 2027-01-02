/* Atemschutzüberwachung – Feuerwehr RTL
   Offline-fähige Web-App mit optionaler Synchronisation über Firebase. */
(function () {
'use strict';
const VERSION = '3.32.0';
const CFG = window.ASUE_CONFIG || {};
const FB_VERSION = '10.12.2';

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const tagD = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };  // Datum nur, wenn nicht von heute
const hms = t => { const d = new Date(t); return hm(t) + ':' + pad(d.getSeconds()); };
const dur = ms => { const neg = ms < 0; const s = Math.floor(Math.abs(ms) / 1000); return (neg ? '−' : '') + pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
const durH = ms => { const s = Math.floor(ms / 1000); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
const dt = t => t ? new Date(t).toLocaleDateString('de-CH') + ' ' + hm(t) : '-';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const set = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== String(v)) e.textContent = v; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));

/* Geräte-Einstellungen (nur dieses Gerät) */
const LP = (() => {
  let o = {}; try { o = JSON.parse(localStorage.getItem('asue-prefs')) || {}; } catch (e) {}
  return { get: k => o[k], set: (k, v) => { o[k] = v; try { localStorage.setItem('asue-prefs', JSON.stringify(o)); } catch (e) {} } };
})();
/* Ton ist bei jedem Öffnen der App wieder AN (Bastian 2026-12-26: «Ton standard an»): ein vergessenes «Aus» geht nie in den nächsten Einsatz mit. */
if (LP.get('mute')) LP.set('mute', false);

const DEF = { interval: 10, rzMode: 'half', rzFixed: 150, reserve: 50, pfeife: 55, defRate: 8, defP0: 300, kanaele: '3, 4, 6, 8, 12', personal: [{v:'Hans',n:'Meier',r:'Kpl',nr:'101'},{v:'Lukas',n:'Keller',r:'Sdt',nr:'102'},{v:'Sandra',n:'Huber',r:'Gfr',nr:'103'},{v:'Marco',n:'Graf',r:'Wm',nr:'104'},{v:'Reto',n:'Brunner',r:'Sdt',nr:'105'},{v:'Nadine',n:'Frei',r:'Lt',nr:'106'},{v:'Daniel',n:'Lenz',r:'Gfr',nr:'107'},{v:'Patrick',n:'Koch',r:'Fw',nr:'108'},{v:'Simon',n:'Weber',r:'Sdt',nr:'109'},{v:'Michael',n:'Schmid',r:'Oblt',nr:'110'}].map(p => ({ id: 'm' + p.nr, vorname: p.v, name: p.n, rang: p.r, nr: p.nr, muster: true })), kanalStd: '6', auftraege: 'Absuchen, Brandbekämpfung, Rettung', floors: 'UG -1, EG, 1. OG, 2. OG, 3. OG, Dach', org: CFG.feuerwehr || 'Feuerwehr Rheineck-Thal-Lutzenberg' };
const S = { settings: { ...DEF }, eid: null, meta: {}, teams: [], log: [], list: [] };
const SY = { mode: 'local', pending: false, error: '', user: null };
let BE = null;

/* ---------- Rechte der Rolle (Einstellungen › Rollen › Atemschutzüberwachung) ----------
   Bereich «trupps» mit ':sehen' / ':bearbeiten' (Bearbeiten umfasst auch Stockwerke im Gebäude, Ansehen auch das PDF),
   dazu 'gebaeude' (Gebäudeansicht nur ansehen, auch allein z. B. für die FU), 'einsatz', 'einstellungen'.
   Einsätze löschen gibt es nicht mehr: nur abschliessen und archivieren.
   Ohne Anmeldung, als Administrator oder solange die Rolle noch nicht geladen ist: alles erlaubt.
   So sperrt eine fehlende oder langsame Abfrage nie eine laufende Überwachung.
   Den Atemschutznotfall (Rettungstrupp) kann jeder auslösen, der Trupps bearbeiten darf – es gibt kein eigenes Recht dafür. */
const may0 = r => { try { return !window.FWZugriff || FWZugriff.darf('asue', r); } catch (e) { return true; } };
// abgeleitete Rechte: Gebäude sieht, wer die Gebäudeansicht oder die Trupps sieht; Gebäude ändern und Export gehören zu den Trupps
const may = r => r === 'gebaeude:sehen' ? may0('gebaeude') || may0('trupps:sehen') : r === 'gebaeude:bearbeiten' ? may0('trupps:bearbeiten') : r === 'export' ? may0('trupps:sehen') : may0(r);
const RECHTE = ['trupps:sehen', 'trupps:bearbeiten', 'gebaeude:sehen', 'gebaeude:bearbeiten', 'einsatz', 'export', 'einstellungen'];
function nope(r) {
  const b = document.getElementById('banner'); if (!b) return false;
  b.textContent = 'Deine Rolle darf das nicht' + (r ? ' (' + r + ')' : '') + '.'; b.hidden = false;
  clearTimeout(nope.t); nope.t = setTimeout(() => { b.hidden = true; }, 3500); return false;
}
const need = (r, label) => may(r) || nope(label);
function applyRechte() {
  const b = document.body; if (!b) return;
  RECHTE.forEach(r => b.classList.toggle('no-' + r.replace(':', '-'), !may(r)));
  const ro = !may('trupps:bearbeiten'); document.querySelectorAll('#meta [data-m]').forEach(i => { i.readOnly = ro; });
  const adm = document.getElementById('bAdmin'); if (adm && !may('einstellungen')) adm.hidden = true;
}
setInterval(applyRechte, 5000);

/* ================= Speicher: nur lokal ================= */
function LocalBackend() {
  const KEY = 'asue-db-v1';
  let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!db || !db.einsaetze) db = { einsaetze: {}, settings: {} };
  let cur = null, curCb = null, listCb = null, setCb = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { SY.error = 'Speicher voll oder gesperrt'; } };
  const emitList = () => listCb && listCb(Object.entries(db.einsaetze).map(([id, e]) => ({ id, ...clone(e.meta) })).sort((a, b) => b.created - a.created));
  const emitCur = () => { if (!curCb) return; const e = db.einsaetze[cur]; if (!e) return curCb({ meta: {}, teams: [], log: [] });
    curCb({ meta: clone(e.meta), teams: clone(Object.values(e.teams)), log: clone(Object.values(e.log)).sort((a, b) => a.t - b.t) }); };
  const ch = () => { persist(); emitCur(); emitList(); };
  return {
    mode: 'local',
    has: eid => !!db.einsaetze[eid],
    watchSettings(cb) { setCb = cb; cb(clone(db.settings || {})); },
    watchStamm(cb) { cb(null); },
    putSettings(s) { db.settings = clone(s); persist(); setCb && setCb(clone(s)); },
    watchList(cb) { listCb = cb; emitList(); },
    open(eid, cb) { cur = eid; curCb = cb; emitCur(); },
    create(meta) { const id = uid(); db.einsaetze[id] = { meta: clone(meta), teams: {}, log: {} }; persist(); emitList(); return id; },
    putMeta(eid, meta) { if (!db.einsaetze[eid]) return; db.einsaetze[eid].meta = clone(meta); ch(); },
    putTeam(eid, T) { if (!db.einsaetze[eid]) return; db.einsaetze[eid].teams[T.id] = clone(T); ch(); },
    delTeam(eid, id) { if (!db.einsaetze[eid]) return; delete db.einsaetze[eid].teams[id]; ch(); },
    addLog(eid, id, e) { if (!db.einsaetze[eid]) return; db.einsaetze[eid].log[id] = clone(e); ch(); },
    delEinsatz(eid) { delete db.einsaetze[eid]; persist(); emitList(); },
    async teamsOf(eid) { const e = db.einsaetze[eid]; return e ? clone(Object.values(e.teams)) : []; },
    exportAll() { return clone(db); },
    importAll(o) { let n = 0; for (const [id, e] of Object.entries(o.einsaetze || {})) { if (!e || !e.meta) continue; const cur = db.einsaetze[id];
      if (!cur) { db.einsaetze[id] = e; n++; } else { Object.assign(cur.teams, e.teams || {}); Object.assign(cur.log, e.log || {}); cur.meta = { ...e.meta, ...cur.meta }; n++; } }
      if (o.settings && !Object.keys(db.settings || {}).length) db.settings = o.settings; persist(); emitCur(); emitList(); setCb && setCb(clone(db.settings)); return n; }
  };
}

/* ================= Speicher: Firebase (offline + Sync) ================= */
async function CloudBackend(fbConfig) {
  const B = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
  const [appM, A, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
  const app = appM.initializeApp(fbConfig);
  const auth = A.getAuth(app);
  await A.setPersistence(auth, A.indexedDBLocalPersistence).catch(() => {});
  let fs;
  try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); }
  catch (e) { fs = F.getFirestore(app); }
  if (window.FWDiktat) FWDiktat.connect(F, fs);
  const E = F.collection(fs, 'einsaetze');
  const fail = e => { SY.error = syErr(e); renderSync(); };
  SY.open = 0;
  const w = p => { SY.open++; return p.then(() => { SY.open--; SY.lastOk = Date.now(); if (SY.error) { SY.error = ''; renderSync(); } }, e => { SY.open--; fail(e); }); };
  const seen = md => { if (!md.fromCache && !md.hasPendingWrites) SY.lastOk = Date.now(); };
  let subs = []; const lastT = {}, lastM = {};
  // iOS trennt die Verbindung im Hintergrund; Firestore wartet danach teils bis zu einer Minute.
  // Beim Zurückkehren in die App bzw. wenn das Netz wieder da ist: sofort neu verbinden.
  let rc = 0;
  const reconnect = () => { if (document.hidden || !navigator.onLine || Date.now() - rc < 5000) return; rc = Date.now();
    F.disableNetwork(fs).then(() => F.enableNetwork(fs)).catch(() => {}); };
  document.addEventListener('visibilitychange', reconnect); addEventListener('online', reconnect); addEventListener('pageshow', reconnect);
  return {
    mode: 'cloud',
    onUser: cb => A.onAuthStateChanged(auth, cb),
    login: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    logout: () => window.FWZugriff && !(window.FWDemo && FWDemo.on) ? FWZugriff.logout() : A.signOut(auth),   // Abmelden gilt in allen Apps
    watchSettings(cb) { F.onSnapshot(F.doc(fs, 'config', 'settings'), d => cb(d.exists() ? d.data() : {}), fail); },
    /* Grunddaten aus der Kachel «Einstellungen» */
    watchStamm(cb) { window.FWStamm ? FWStamm.watch(F, fs, cb) : cb(null); },
    putSettings(s) { w(F.setDoc(F.doc(fs, 'config', 'settings'), clone(s))); },
    watchList(cb) { F.onSnapshot(F.query(E, F.orderBy('created', 'desc'), F.limit(60)), { includeMetadataChanges: true }, q => cb(q.docs.map(d => ({ id: d.id, ...d.data() })), q.metadata.fromCache), fail); },
    open(eid, cb) {
      subs.forEach(u => u()); subs = [];
      let meta = {}, teams = [], log = []; const p = { m: false, t: false, l: false };
      const emit = () => { SY.pending = p.m || p.t || p.l; if (SY.error && !SY.pending) SY.error = ''; cb({ meta, teams, log }); renderSync(); };
      const o = { includeMetadataChanges: true };
      subs.push(F.onSnapshot(F.doc(E, eid), o, d => { meta = d.exists() ? d.data() : {}; if (d.exists()) lastM[eid] = clone(meta); p.m = d.metadata.hasPendingWrites; seen(d.metadata); emit(); }, fail));
      subs.push(F.onSnapshot(F.collection(E, eid, 'teams'), o, q => { teams = q.docs.map(d => d.data()); q.docs.forEach(d => { lastT[d.id] = d.data(); }); p.t = q.metadata.hasPendingWrites; seen(q.metadata); emit(); }, fail));
      subs.push(F.onSnapshot(F.query(F.collection(E, eid, 'log'), F.orderBy('t')), o, q => { log = q.docs.map(d => d.data()); p.l = q.metadata.hasPendingWrites; seen(q.metadata); emit(); }, fail));
    },
    // «Jetzt synchronisieren»: Verbindung neu aufbauen und warten, bis der Server alle Änderungen bestätigt hat
    async forceSync() {
      await F.disableNetwork(fs); await F.enableNetwork(fs);
      await Promise.race([F.waitForPendingWrites(fs), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);
      SY.lastOk = Date.now();
    },
    create(meta) { const id = uid(); w(F.setDoc(F.doc(E, id), clone(meta))); return id; },
    // nur die geänderten Felder: zwei Geräte überschreiben sich nicht
    putMeta(eid, meta) { const prev = lastM[eid], cur = clone(meta); lastM[eid] = cur; w(window.FWMerge ? FWMerge.schreib(F, F.doc(E, eid), prev, cur) : F.setDoc(F.doc(E, eid), cur)); },
    /* Was ohne Synchronisation nur auf diesem Gerät entstanden ist, nachträglich hochladen */
    async uebernehmen(eid, e) {
      if ((await F.getDoc(F.doc(E, eid))).exists()) return false;
      // Gibt es für den gleichen Einsatz der Startseite schon eine Überwachung, kommen Trupps und Protokoll dort hinein (kein Doppel)
      let ziel = eid, schon = false;
      if (e.meta.fw) { const q = await F.getDocs(F.query(E, F.where('fw', '==', e.meta.fw))); if (q.docs[0]) { ziel = q.docs[0].id; schon = true; } }
      for (const [k, t] of Object.entries(e.teams || {})) await F.setDoc(F.doc(E, ziel, 'teams', k), clone(t));
      for (const [k, l] of Object.entries(e.log || {})) await F.setDoc(F.doc(E, ziel, 'log', k), clone(l));
      if (!schon) await F.setDoc(F.doc(E, eid), clone(e.meta));   // zuletzt: erst dann gilt der Upload als vollständig
      return true;
    },
    // Nur die geänderten Felder schreiben: ändert Gerät A den Auftrag und Gerät B gleichzeitig den Druck, bleiben beide Änderungen erhalten
    putTeam(eid, T) {
      const ref = F.doc(E, eid, 'teams', T.id), prev = lastT[T.id], cur = clone(T);
      if (!prev || !F.deleteField) { w(F.setDoc(ref, cur)); return; }
      const diff = {}; for (const k of new Set([...Object.keys(prev), ...Object.keys(cur)])) if (JSON.stringify(prev[k]) !== JSON.stringify(cur[k])) diff[k] = k in cur ? cur[k] : F.deleteField();
      if (Object.keys(diff).length) w(F.updateDoc(ref, diff));
    },
    delTeam(eid, id) { w(F.deleteDoc(F.doc(E, eid, 'teams', id))); },
    async teamsOf(eid) { const q = await F.getDocs(F.collection(E, eid, 'teams')); return q.docs.map(d => d.data()); },
    addLog(eid, id, e) { w(F.setDoc(F.doc(E, eid, 'log', id), clone(e))); },
    // Prio-Eintrag ins Einsatzjournal des aktiven Einsatzes (legt das Journal an, falls es noch fehlt)
    async putJournal(jid, meta, e) {
      const J = F.doc(fs, 'journale', jid);
      try { const d = await F.getDoc(J); if (!d.exists()) await F.setDoc(J, meta); } catch (x) {}
      w(F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', e.id), clone(e)));
    },
    // Namen aus «Namen zu Funktionen» (Einsatzleiter/FU) im Journal des Einsatzes
    async journal(jid) { try { const d = await F.getDoc(F.doc(fs, 'journale', jid)); return d.exists() ? d.data() : null; } catch (e) { return null; } },
    // geteilte Lage: Fehler hier stören die normale Synchronisation nicht
    putPublic(k, d) { return F.setDoc(F.doc(fs, 'asue_public', k), clone(d)).catch(() => {}); },
    delPublic(k) { F.deleteDoc(F.doc(fs, 'asue_public', k)).catch(() => {}); },
    async delEinsatz(eid) {
      for (const sub of ['teams', 'log']) { const q = await F.getDocs(F.collection(E, eid, sub)); await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); }
      await F.deleteDoc(F.doc(E, eid));
    }
  };
}

/* ---------- Einsatz-Verwaltung ---------- */
function openE(eid) {
  S.eid = eid; LP.set('eid', eid);
  BE.open(eid, st => { S.meta = st.meta || {}; S.teams = st.teams || []; S.log = st.log || []; render(); });
}
function newMeta() { return { created: Date.now(), start: null, end: null, closed: false, ereignis: '', ort: '', asue: '', aso: '', el: '' }; }
function ensureE() { if (!S.eid) openE(BE.create(newMeta())); return S.eid; }
function saveTeam(T) { BE.putTeam(ensureE(), T); }
// Neuer Einsatz zu einem Einsatz der Startseite: Atemschutzüberwacher/-offizier aus «Namen zu Funktionen» übernehmen, falls dort schon zugeordnet
async function atemNamen(eid, fw) {
  if (!fw || !BE.journal) return; const j = await BE.journal(String(fw).replace(/^fw-/, 'fw')); const nm = j && j.fktNamen; if (!nm || S.eid !== eid) return;
  const last = id => { const a = Array.isArray(nm[id]) ? nm[id].filter(x => x && x.n) : []; return a.length ? String(a[a.length - 1].n).slice(0, 60) : ''; };
  let neu = false;
  for (const [k, id] of [['asue', 'x_asue'], ['aso', 'x_aso']]) { const n = last(id); if (n && !String(S.meta[k] || '').trim()) { S.meta[k] = n; neu = true; } }
  if (neu) { saveMeta(); render(); }
}
function saveMeta() { const m = { ...newMeta(), ...S.meta }; const id = ensureE(); S.meta = m; BE.putMeta(id, m); }
// Wer schreibt: kommt aus der angemeldeten Rolle (Einstellungen → Benutzer/Rollen), nicht mehr frei wählbar
function who() {
  let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  const alt = LP.get('dev') || ''; // früher im Gerät gewählter Name – nur noch Rückfall, bis die Rollenwahl nach dem Login aktiv ist
  if (!z) return alt;
  const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim();
  return (name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle) || alt;
}
// Wem gehört ein Trupp: Konto + gewählte Person am Gerät (zwei Überwacher können dasselbe Konto nutzen); ohne Anmeldung: dieses Gerät
function myKey() {
  let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (z && (z.email || z.name)) return (z.email || '') + '|' + (z.name || '').trim().toLowerCase();
  let d = LP.get('did'); if (!d) { d = 'g-' + uid(); LP.set('did', d); } return d;
}
const mine = T => !T.by || T.by.k === myKey();
const ownerName = T => T.by ? (T.by.n || 'ohne Namen') : '';
const ownerShort = T => { const n = ownerName(T), m = n.match(/\(([^)]+)\)\s*$/); return m ? m[1] : n; }; // «Atemschutzüberwacher (Ruedi)» → «Ruedi»
function log(text, id, prio) { BE.addLog(ensureE(), id || uid(), { t: Date.now(), text, dev: who() || '', ...(prio ? { prio: true } : {}) }); }
const team = id => S.teams.find(t => t.id === id);

/* ---------- Ton ---------- */
let AC = null;
function initAudio() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} }
function beep(n) {
  if (LP.get('mute') || !AC) return;
  try { for (let i = 0; i < n; i++) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = n > 1 ? 1040 : 780;
    const t = AC.currentTime + i * .35; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.25, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .25);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .3); } } catch (e) {}
}
document.addEventListener('pointerdown', initAudio);

/* ---------- Berechnung ---------- */
function rzOf(m) {
  const st = S.settings; let r;
  if (st.rzMode === 'fixed') r = st.rzFixed;
  else r = m.p0 / 2;
  return Math.max(Math.round(r), st.pfeife);
}
function mCalc(m, now) {
  const r = m.readings, first = r[0], last = r[r.length - 1];
  let rate = S.settings.defRate, measured = false;
  if (r.length > 1) { const d = (last.t - first.t) / 60000; if (d >= 0.5 && first.p > last.p) { rate = (first.p - last.p) / d; measured = true; } }
  const est = Math.max(0, last.p - rate * (now - last.t) / 60000);
  const rz = rzOf(m);
  return { est, rate, measured, rz, tRz: last.t + Math.max(0, last.p - rz) / rate * 60000 };
}
function tCalc(T, now) {
  const ms = T.members.map(m => mCalc(m, now));
  let low = 0; ms.forEach((x, i) => { if (x.tRz < ms[low].tRz) low = i; });
  const lastRead = Math.max(...T.members.map(m => m.readings[m.readings.length - 1].t));
  return { ms, low, tRz: ms[low].tRz, nextCheck: lastRead + S.settings.interval * 60000 };
}
const active = T => (T.status === 'innen' || T.status === 'rueckzug') && T.members.every(m => m.readings && m.readings.length);

/* ---------- Darstellung ---------- */
const presets = () => String(S.settings.kanaele || '').split(/[,;]+/).map(k => k.trim()).filter(Boolean).map(k => /^\d+$/.test(k) ? 'K ' + k : k);
const auftraege = () => String(S.settings.auftraege || '').split(/[,;]+/).map(k => k.trim()).filter(Boolean);
const kanalStd = () => { const k = String(S.settings.kanalStd || '').trim(); return /^\d+$/.test(k) ? 'K ' + k : k; };
/* Auswahlliste mit «Andere…»/«Freitext…»: der Wert liegt im Textfeld daneben */
function fillSel(selName, inpName, list, val, otherLabel, emptyLabel) {
  const f = $('#fTeam'), sel = f.elements[selName], inp = f.elements[inpName];
  const inList = list.includes(val);
  sel.innerHTML = (emptyLabel != null ? `<option value="">${esc(emptyLabel)}</option>` : '') + list.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('') + `<option value="__other">${esc(otherLabel)}</option>`;
  sel.value = inList ? val : (val ? '__other' : (emptyLabel != null ? '' : (list[0] || '__other')));
  inp.value = val || (sel.value !== '__other' ? sel.value : '');
  inp.hidden = sel.value !== '__other';
}
function selChanged(selName, inpName) {
  const f = $('#fTeam'), sel = f.elements[selName], inp = f.elements[inpName];
  if (sel.value === '__other') { inp.hidden = false; inp.value = ''; inp.focus(); } else { inp.hidden = true; inp.value = sel.value; }
}
/* Sichtbare Auswahlknöpfe (Funkkanal, Stockwerk) mit «Andere …» */
function renderPick(boxId, inpName, list, otherLabel, allowNone) {
  const f = $('#fTeam'), inp = f.elements[inpName], v = inp.value.trim(), other = !!v && !list.includes(v);
  const box = document.getElementById(boxId); box.dataset.inp = inpName; box.dataset.none = allowNone ? '1' : '';
  box.innerHTML = (allowNone ? `<button type="button" data-k="" class="${!v && inp.hidden ? 'on' : ''}">${esc(allowNone === true ? 'Keins' : allowNone)}</button>` : '') + list.map(k => `<button type="button" data-k="${esc(k)}" class="${k === v ? 'on' : ''}">${esc(k)}</button>`).join('') + `<button type="button" data-k="__other" class="oth${other || (!inp.hidden && !v) ? ' on' : ''}">${esc(otherLabel)}</button>`;
  inp.hidden = !(other || box.querySelector('.oth.on'));
}
for (const id of ['kChips', 'sChips']) document.getElementById(id).addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return; const box = e.currentTarget, inp = $('#fTeam').elements[box.dataset.inp];
  box.querySelectorAll('button').forEach(x => x.classList.remove('on'));
  if (b.dataset.k === '__other') { b.classList.add('on'); inp.hidden = false; inp.value = ''; inp.focus(); return; }
  if (box.dataset.none && (b.dataset.k === '' || inp.value.trim() === b.dataset.k)) { inp.value = ''; inp.hidden = true; box.querySelector('[data-k=""]').classList.add('on'); return; }
  b.classList.add('on'); inp.value = b.dataset.k; inp.hidden = true;
});
$('#fTeam').elements.aufSel.addEventListener('change', () => selChanged('aufSel', 'auftrag'));
const RT_AUF = 'Rettungstrupp / Sicherheitstrupp';
const p0t = m => m.full !== false && m.p0 >= (S.settings.defP0 || 300) ? m.p0 + '+' : String(m.p0);
const personal = () => S.stamm ? FWStamm.asuePersonal(S.stamm) : Array.isArray(S.settings.personal) ? S.settings.personal : [];
const pName = p => `${p.name} ${p.vorname}`;
/* Persönlicher Atemschutz-Code (Materialverwaltung): «ASUE:<Nr>|<Name Vorname>» oder «ASUE:<Name Vorname>»; ältere Codes nur «<Nr>» */
function persByCode(raw) { const t = String(raw || '').trim().replace(/^(ASUE|ASÜ|AdA)\s*[:;]\s*/i, '').split('|')[0].trim(); const p = t && personal().find(p => p.nr && String(p.nr).trim() === t); return p ? pName(p) : null; }
/* VB-AS (Verantwortungsbereich Atemschutz): Führungsperson mit Atemschutz – heisst «VB-Atemschutz» statt «Trupp», eigene Farbe (violett) */
const tn = T => (T && T.vb ? 'VB-Atemschutz ' : 'Trupp ') + (T ? T.nr : '');
const aufText = T => [T.auftrag, T.zusatz].filter(Boolean).join(' – ');
function syncZusatz() { const f = $('#fTeam'), v = f.elements.aufSel.value; f.elements.zusatz.hidden = !v || v === '__other'; }
$('#fTeam').elements.aufSel.addEventListener('change', syncZusatz);
$('#fTeam').elements.vb.addEventListener('change', e => { const f = $('#fTeam'); if (e.target.checked && f.elements.rett.checked) { f.elements.rett.checked = false; f.elements.rett.dispatchEvent(new Event('change')); } vbTitle(); });
function vbTitle() { const f = $('#fTeam'), t = $('#tTitle'); if (!editId && !againId) t.textContent = f.elements.vb.checked ? 'Neuer VB-Atemschutz' : 'Neuer Trupp'; }
$('#fTeam').elements.rett.addEventListener('change', e => {
  const f = $('#fTeam'); if (e.target.checked && f.elements.vb.checked) { f.elements.vb.checked = false; vbTitle(); }
  const cur = f.elements.auftrag.value.trim();
  if (e.target.checked) fillSel('aufSel', 'auftrag', auftraege(), RT_AUF, 'Freitext …', '– Auftrag wählen –');
  else if (cur === RT_AUF) fillSel('aufSel', 'auftrag', auftraege(), '', 'Freitext …', '– Auftrag wählen –');
  syncZusatz();
});
function renderChips() {}
const SV = (d, t) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="${t}" role="img"><title>${t}</title>${d}</svg>`;
const EQUIP = [
  { k: 'wbk', l: 'Wärmebildkamera', s: 'WBK', d: '<rect x="4.5" y="2.5" width="15" height="11" rx="3"/><rect x="7.5" y="5" width="9" height="5" rx="1"/><path d="M10 13.5h4v6.5a2 2 0 0 1-4 0z"/>' },
  { k: 'haube', l: 'Fluchthaube', s: 'Haube', d: '<path d="M3.5 20v-8a6 6 0 0 1 12 0v8z"/><rect x="6" y="11" width="7" height="4" rx="1.3"/><path d="M17 12h5M19.5 9.5 22 12l-2.5 2.5"/>' },
  { k: 'leine', l: 'Führungsleine', s: 'Führungsleine', d: '<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="4"/><path d="M19 12h3.5"/>' }
];
const eqIcons = T => (T.equip || []).map(k => EQUIP.find(e => e.k === k)).filter(Boolean);
const eqHtml = T => { const l = eqIcons(T); return l.length ? `<span class="eqs">${l.map(e => SV(e.d, e.l)).join('')}</span>` : ''; };
let eqSel = [];
function renderEq() { $('#eqPick').innerHTML = EQUIP.map(e => `<button type="button" data-eq="${e.k}" class="${eqSel.includes(e.k) ? 'on' : ''}">${SV(e.d, e.l)}${e.l}</button>`).join(''); }
$('#eqPick').addEventListener('click', e => { const b = e.target.closest('[data-eq]'); if (!b) return; const k = b.dataset.eq; eqSel = eqSel.includes(k) ? eqSel.filter(x => x !== k) : [...eqSel, k]; renderEq(); });
const AXE = '<i class="axe" aria-hidden="true"></i>';
const STL = { bereit: 'Bereit', innen: 'Im Einsatz', rueckzug: 'Rückzug', draussen: 'Draussen' };
function card(T) {
  const mem = T.members.map((m, i) => `<tr id="m-${T.id}-${i}"><td>${esc(m.name)}</td><td class="n">${p0t(m)}</td><td class="n"><b id="p-${T.id}-${i}">${p0t(m)}</b></td><td class="n" id="r-${T.id}-${i}">–</td><td class="n" id="z-${T.id}-${i}">${rzOf(m)}</td></tr>`).join('');
  const B = {
    bereit: `<button data-a="in" class="pri" data-s="Eingang">Eingang – Trupp geht rein</button><button data-a="edit">Bearbeiten</button><button data-a="del" class="ghost">Entfernen</button>`,
    innen: `<button data-a="druck" class="pri" data-s="Druck">Druck erfassen</button><button data-a="rz" class="warnb">Rückzug</button><button data-a="out">Draussen</button><button data-a="edit">Bearbeiten</button>`,
    rueckzug: `<button data-a="druck" class="pri" data-s="Druck">Druck erfassen</button><button data-a="out">Draussen</button><button data-a="edit">Bearbeiten</button>`,
    draussen: `<button data-a="again" class="pri">Erneut einsetzen</button><button data-a="hide" class="ghost">Von der Tafel nehmen</button>`
  }[T.status];
  const inNot = T.inNot && (T.status === 'innen' || T.status === 'rueckzug');
  const MY = mayIs(T) ? mayM() : null;
  return `<article class="card${T.rett ? ' rett' : ''}${T.vb ? ' vb' : ''}${inNot ? ' innot' : ''}${MY ? ' may' : ''}" id="c-${T.id}" data-id="${T.id}">${MY ? `<div class="maybar"><span>⚠ MAYDAY</span><b data-may="${+MY.t}">${FWMayday.uhr(Date.now() - MY.t)}</b></div>` : ''}${inNot ? `<div class="innotbar">⚠ IN NOT – Rettungstrupp ${esc(T.inNot)} unterwegs</div>` : ''}
  <header><div class="nr">${esc(T.nr)}${window.ASUE_ICONS ? `<span class="nri">${window.ASUE_ICONS.html(aufKeys(T))}</span>` : ''}</div><div class="hd">
    <div class="auftrag">${T.rett ? `<span class="rtag" title="Rettungstrupp">${AXE}<span>Rettungstrupp</span></span> ` : ''}${T.vb ? `<span class="vtag" title="VB-Atemschutz (Führungsperson mit Atemschutz)">VB<span>-Atemschutz</span></span> ` : ''}${T.fuer && (T.status === 'innen' || T.status === 'rueckzug') ? `<span class="notf" title="Atemschutznotfall für ${/^\d/.test(T.fuer) ? 'Trupp ' : ''}${esc(T.fuer)}">NOTFALL ${/^\d/.test(T.fuer) ? 'T' + esc(T.fuer) : '?'}</span> ` : ''}${esc(aufText(T) || 'Kein Auftrag erfasst')}</div>
    <div class="row">${T.stock && T.status !== 'draussen' ? `<button type="button" class="stk" data-a="stock">${esc(T.stock)}</button>` : ''}${T.by ? (mine(T) ? `<span class="own me" title="Überwacht von ${esc(ownerName(T))} (du)">${esc(ownerShort(T))}</span>` : `<button type="button" class="own" data-a="take" title="Überwacht von ${esc(ownerName(T))} – antippen, um den Trupp selbst zu übernehmen">${esc(ownerShort(T))}</button>`) : ''}<span class="kanal"><span class="fw">Funk </span>${esc(T.kanal || '–')}</span>${T.runde > 1 ? `<span class="kanal">${T.runde}. Einsatz</span>` : ''}${eqHtml(T)}<span class="st st-${T.status}">${STL[T.status]}</span><span class="lbl d">Druckkontrolle fällig</span><span class="lbl a">RÜCKZUG!</span></div></div></header>
  <table class="mt"><thead><tr><th>Name</th><th>Start</th><th>Druck</th><th>bar/Min.</th><th>RZ-Druck</th></tr></thead><tbody>${mem}</tbody></table>
  <div class="kpis"><div><span data-s="Einsatz">Im Einsatz</span><b id="k1-${T.id}">–</b></div><div><span data-s="Kontrolle">Nächste Kontrolle</span><b id="k2-${T.id}">–</b></div><div><span id="k3l-${T.id}" data-s="${T.status === 'draussen' ? 'Raus' : 'Rückzug'}">${T.status === 'draussen' ? 'Raus um' : 'Rückzug spätestens'}</span><b><i class="k3t" id="k3t-${T.id}"></i><em id="k3-${T.id}">–</em></b></div></div>
  <div class="btns">${B}</div></article>`;
}
// dringend = muss auch unter «Meine» immer sichtbar sein (Alarm, Kontrolle fällig, bald Rückzug, Notfall)
function urgent(T, now) {
  if ((T.status === 'innen' || T.status === 'rueckzug') && (T.inNot || T.fuer || mayIs(T))) return true;
  if (!active(T)) return false;
  const n = now || Date.now(), k = tCalc(T, n);
  return n >= k.nextCheck || (T.status === 'innen' && k.tRz - n < 180000);
}
const filt = () => LP.get('filt') === 'meine' ? 'meine' : 'alle';
function render() {
  const all = S.teams.filter(t => !t.hidden), now0 = Date.now();
  const owners = new Set(all.filter(t => t.by).map(t => t.by.k)), showFlt = owners.size > 1 || (owners.size === 1 && !owners.has(myKey())) || filt() === 'meine';
  const vis = filt() === 'meine' ? all.filter(t => mine(t) || urgent(t, now0)) : all;
  const fltBar = showFlt ? `<div class="flt" role="group" aria-label="Trupps anzeigen"><button type="button" data-flt="alle" aria-pressed="${filt() === 'alle'}">Alle Trupps (${all.length})</button><button type="button" data-flt="meine" aria-pressed="${filt() === 'meine'}">Meine (${all.filter(mine).length})</button>${filt() === 'meine' && vis.length < all.length ? `<span>${all.length - vis.length} weitere bei anderen Überwachern</span>` : ''}</div>` : '';
  set('sub', [S.settings.org, S.meta.ereignis].filter(Boolean).join(' · '));
  renderFw(); if (isDash()) renderDash(); publishLage();
  for (const i of document.querySelectorAll('[data-m]')) if (document.activeElement !== i) i.value = S.meta[i.dataset.m] || '';
  const g = $('#grid'), mp = mayPanel();
  if (!vis.length && all.length) g.innerHTML = mp + fltBar + '<div class="empty" style="grid-column:1/-1"><h2>Keine eigenen Trupps</h2><p>Alle Trupps auf der Tafel gehören anderen Überwachern. «Alle Trupps» zeigt sie.</p></div>';
  else if (!vis.length) g.innerHTML = mp + `<div class="empty" style="grid-column:1/-1"><h2>Noch kein Trupp auf der Tafel</h2><p>Erfasse Trupp-Nummer, Funkkanal, Auftrag und die Namen mit Anfangsdruck. Beim Eingang startet die Überwachung.</p><div class="row"><button class="pri" data-g="add">+ Trupp erfassen</button></div></div>`;
  else { const o = { innen: 0, rueckzug: 1, bereit: 2, draussen: 3 };
    g.innerHTML = mp + fltBar + [...vis].sort((a, b) => o[a.status] - o[b.status] || String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true })).map(card).join(''); }
  $('#personen').innerHTML = personal().map(p => `<option value="${esc(pName(p))}">${esc([p.rang, p.nr ? 'Nr. ' + p.nr : ''].filter(Boolean).join(' · '))}</option>`).join('');
  $('#kanaele').innerHTML = [...new Set([...presets(), ...S.teams.map(t => t.kanal).filter(Boolean)])].map(k => `<option value="${esc(k)}">`).join('');
  const SPK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>';
  { const mi = $('#muteInd'); mi.hidden = !LP.get('mute'); mi.innerHTML = SPK + '<path d="M17 9l5 6M22 9l-5 6"/></svg>Ton aus'; }
  const vw = LP.get('view') || 'kompakt'; document.body.classList.toggle('compact', vw !== 'gross'); document.body.classList.toggle('mini', vw === 'mini');
  $('#bView').textContent = '▦ ' + ({ mini: 'Mini', kompakt: 'Kompakt', gross: 'Gross' }[vw] || 'Kompakt');
  const st = $('#eState'); st.textContent = S.eid ? (S.meta.closed ? 'Abgeschlossen' : 'Laufend') : 'Kein Einsatz'; st.className = 'tag' + (S.eid && !S.meta.closed ? ' on' : '');
  $('#bClose').hidden = !S.eid || !!S.meta.closed;
  $('#fLog').hidden = !S.eid || !!S.meta.closed || !may('trupps:bearbeiten');
  $('#log').innerHTML = S.log.length ? [...S.log].reverse().map(l => `<li${l.prio ? ' class="prio"' : ''}><time>${hms(l.t)}${tagD(l.t) ? `<small class="d">${tagD(l.t)}</small>` : ''}</time><span>${l.prio ? '! ' : ''}${esc(l.text)}${l.dev ? `<small>${esc(l.dev)}</small>` : ''}</span></li>`).join('') : '<li><span style="color:var(--mute)">Noch keine Einträge.</span></li>';
  document.body.classList.toggle('nobau', LP.get('bau') === 'aus' && may('trupps:sehen')); // nur Gebäudeansicht (z. B. FU): Gebäude immer zeigen
  renderBau(); renderList(); renderSync(); tick(); applyRechte();
}
function syErr(e) {
  const c = e && e.code;
  if (c === 'permission-denied') return 'Kein Zugriff (Konto nicht freigegeben)';
  if (c === 'resource-exhausted') return 'Tageslimit von Firebase erreicht';
  if (c === 'unavailable') return 'Server nicht erreichbar';
  return 'Sync-Fehler: ' + (e && (c || e.message));
}
/* Status antippen = jetzt synchronisieren */
function syInfo() {
  $('#syInfo').innerHTML = `<dt>Letzte Bestätigung vom Server</dt><dd>${SY.lastOk ? hms(SY.lastOk) : '–'}</dd><dt>Offene Änderungen</dt><dd>${SY.mode === 'cloud' ? (SY.open || 0) : '–'}</dd><dt>Rolle</dt><dd>${esc(who() || '–')}</dd><dt>Konto</dt><dd>${esc(SY.user ? SY.user.email : '–')}</dd>`;
}
let syBusy = false;
async function runSync() {
  const res = $('#syRes'), set = (t, c) => { res.textContent = t; res.className = c || ''; syInfo(); };
  if (SY.mode !== 'cloud') return set('Nur dieses Gerät – keine Synchronisation eingerichtet.');
  if (!SY.user) return set('Nicht angemeldet.', 'err');
  if (!navigator.onLine) return set('Kein Internet – die Änderungen werden abgeglichen, sobald wieder Netz da ist.', 'err');
  if (syBusy) return; syBusy = true; set('Synchronisiere …'); $('#syAgain').disabled = true;
  try { await BE.forceSync(); SY.error = ''; set('✓ Synchronisiert ' + hm(Date.now()), 'ok'); }
  catch (e) { set(e && e.message === 'timeout' ? 'Server antwortet nicht. Internet prüfen und nochmals versuchen.' : syErr(e), 'err'); }
  syBusy = false; $('#syAgain').disabled = false; renderSync();
}
$('#sync').onclick = () => { $('#dSync').showModal(); runSync(); };
$('#syAgain').onclick = runSync;
function renderSync() {
  const el = $('#sync'); let t, c;
  if (SY.mode === 'local') { t = 'Nur dieses Gerät'; c = ''; }
  else if (SY.error) { t = SY.error; c = 'err'; }
  else if (!SY.user) { t = 'Nicht angemeldet'; c = 'warn'; }
  else if (!navigator.onLine) { t = 'Offline – gleicht später ab'; c = 'warn'; }
  else if (SY.pending) { t = 'Synchronisiere …'; c = 'warn'; }
  else { t = 'Synchronisiert'; c = 'ok'; }
  el.textContent = t; el.className = 'sync ' + c;
}
addEventListener('online', renderSync); addEventListener('offline', renderSync);
function banner(t) { const b = $('#banner'); b.hidden = !t; b.textContent = t || ''; }

const AL = {};
function tick() {
  const now = Date.now();
  set('clock', hms(now));
  set('einsatz', S.meta.start ? durH((S.meta.end && S.meta.closed ? S.meta.end : now) - S.meta.start) : '00:00:00');
  let reRender = false;
  for (const T of S.teams) {
    const c = document.getElementById('c-' + T.id);
    if (!c && (T.hidden || T.status === 'bereit' || T.status === 'draussen')) continue;
    let cls = '';
    if (active(T)) {
      const k = tCalc(T, now);
      k.ms.forEach((x, i) => {
        set(`p-${T.id}-${i}`, (now - T.members[i].readings[T.members[i].readings.length - 1].t < 20000 ? '' : '≈') + Math.round(x.est));
        set(`r-${T.id}-${i}`, (x.measured ? '' : '~') + x.rate.toFixed(1)); set(`z-${T.id}-${i}`, x.rz);
        const tr = document.getElementById(`m-${T.id}-${i}`); if (tr) tr.classList.toggle('low', T.members.length > 1 && i === k.low);
      });
      set('k1-' + T.id, dur(now - T.tIn));
      set('k2-' + T.id, dur(k.nextCheck - now));
      set('k3t-' + T.id, T.status === 'rueckzug' ? '' : hm(k.tRz) + ' · '); set('k3-' + T.id, T.status === 'rueckzug' ? 'läuft' : dur(k.tRz - now));
      { const l = document.getElementById('k3l-' + T.id), ds = T.status === 'rueckzug' ? 'Rückzug' : 'Rückzug ' + hm(k.tRz); if (l && l.dataset.s !== ds) l.dataset.s = ds; }
      if (T.status === 'innen' && now >= k.tRz) cls = 'alarm'; else if (now >= k.nextCheck) cls = 'due'; else if (T.status === 'innen' && k.tRz - now < 180000) cls = 'soon';
      const a = AL[T.id] || (AL[T.id] = {});
      const nRead = T.members.reduce((s, m) => s + m.readings.length, 0);
      if (cls === 'alarm' && a.rz !== nRead) { a.rz = nRead; beep(3); log(`${tn(T)}: berechneter Rückzugsdruck erreicht`, `rz-${T.id}-${nRead}`); }
      if (cls === 'due' && a.check !== k.nextCheck) { a.check = k.nextCheck; beep(1); }
    } else if (T.status === 'draussen' && T.tIn) {
      T.members.forEach((m, i) => set(`p-${T.id}-${i}`, m.readings.length > 1 ? m.readings[m.readings.length - 1].p : p0t(m)));
      set('k1-' + T.id, dur(T.tOut - T.tIn)); set('k2-' + T.id, '–'); set('k3-' + T.id, hm(T.tOut));
    }
    if (!c) { if (cls || T.inNot || T.fuer) reRender = true; continue; } // unter «Meine» ausgeblendeter Trupp wird dringend → sofort zeigen
    const mz = mayIs(T) ? ' may' : '';
    const nc = 'card' + (T.rett ? ' rett' : '') + (T.vb ? ' vb' : '') + (T.inNot && (T.status === 'innen' || T.status === 'rueckzug') ? ' innot' : '') + (cls ? ' ' + cls : '') + mz; if (c.className !== nc) c.className = nc;
    const bd = document.getElementById('b-' + T.id); if (bd) { const bc = 'tbg ' + T.status + (T.rett ? ' rett' : '') + (T.vb ? ' vb' : '') + (T.inNot && (T.status === 'innen' || T.status === 'rueckzug') ? ' innot' : '') + (cls ? ' ' + cls : '') + (mz ? ' maytb' : ''); if (bd.className !== bc) bd.className = bc; }
  }
  if (window.FWMayday) document.querySelectorAll('[data-may]').forEach(x => { x.textContent = FWMayday.uhr(now - +x.dataset.may); });
  if (reRender) render();
}

/* ---------- Einsätze-Liste ---------- */
function renderList() {
  renderAdList(); renderPers(); renderDash();
  const ul = $('#elist'); if (!ul) return;
  ul.innerHTML = S.list.length ? S.list.map(e => `<li><div><b>${esc(e.ereignis || 'Ohne Bezeichnung')}</b><span>${dt(e.start || e.created)}${e.ort ? ' · ' + esc(e.ort) : ''}</span></div>
    <span class="tag${e.id === S.eid ? ' on' : ''}">${e.id === S.eid ? 'Geöffnet' : e.closed ? 'Abgeschlossen' : 'Laufend'}</span>
    ${e.id === S.eid ? '' : `<button data-open="${esc(e.id)}">Öffnen</button>`}</li>`).join('') : '<li><span>Noch keine Einsätze.</span></li>';
}
$('#elist').addEventListener('click', e => {
  const b = e.target.closest('[data-open]'); if (b) { openE(b.dataset.open); $('#dE').close(); return; }
});
// Einsätze löschen gibt es nicht mehr (Bastian 2026-12-22): nur abschliessen und archivieren.
$('#bList').onclick = () => showDash();
$('#bEClose').onclick = () => $('#dE').close();
$('#bNew').onclick = () => {
  if (!need('einsatz', 'Einsatz eröffnen und abschliessen')) return;
  const go = () => { openE(BE.create(newMeta())); $('#dE').close(); };
  if (S.teams.some(t => t.status === 'innen' || t.status === 'rueckzug')) { $('#dE').close(); confirmBox('Neuen Einsatz starten?', 'Im geöffneten Einsatz sind noch Trupps drin. Der Einsatz bleibt gespeichert und ist unter «Einsätze» weiter erreichbar.', go); }
  else go();
};
$('#bDemo').onclick = () => { if (!need('einsatz', 'Einsatz eröffnen und abschliessen')) return; demo(); $('#dE').close(); };
$('#bBackup').onclick = async () => {
  if (!BE.exportAll) return;
  const d = new Date(), data = { app: 'asue', version: VERSION, exported: Date.now(), device: who() || '', ...BE.exportAll() };
  const r = await deliver(new Blob([JSON.stringify(data)], { type: 'application/json' }), `ASUE-Datensicherung_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${who() ? '_' + clean(who()).replace(/[^A-Za-z0-9]+/g, '-') : ''}.json`);
  $('#eMsg').textContent = r === 'abgebrochen' ? '' : 'Datensicherung ' + r + '.';
};
$('#fImport').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file || !BE.importAll) return;
  try { const o = JSON.parse(await file.text()); if (o.app !== 'asue') throw new Error('keine Datensicherung der Atemschutzüberwachung');
    const n = BE.importAll(o); $('#eMsg').textContent = n + ' Einsatz/Einsätze eingelesen bzw. ergänzt.'; }
  catch (err) { $('#eMsg').textContent = 'Einlesen fehlgeschlagen: ' + err.message; }
});
$('#bClose').onclick = () => { $('#dE').close();
  if (!need('einsatz', 'Einsatz eröffnen und abschliessen')) return;
  const inside = S.teams.filter(t => t.status === 'innen' || t.status === 'rueckzug').length;
  confirmBox('Einsatz abschliessen?', inside ? `Achtung: ${inside} Trupp(s) sind noch nicht als draussen erfasst.` : 'Der Einsatz wird archiviert. Du kannst ihn unter «Einsätze» jederzeit wieder öffnen und das Journal exportieren.', () => {
    S.meta.closed = true; S.meta.end = Date.now(); saveMeta(); log('Einsatz abgeschlossen');
  });
};

/* ---------- Dialoge ---------- */
function confirmBox(title, text, ok) { $('#cTitle').textContent = title; $('#cText').textContent = text; const d = $('#dC'); d.returnValue = ''; d.onclose = () => { if (d.returnValue === 'ok') ok(); }; d.showModal(); }

let editId = null, againId = null;
// again: Trupp war draussen (z. B. nach Retablierung) und geht erneut rein → neuer Eintrag mit gleichen Leuten, neue Flaschendrücke
function openTeam(id, again) {
  const O = again && team(again); againId = O ? O.id : null;
  editId = O ? null : id || null; const f = $('#fTeam'); f.reset(); $('#tErr').textContent = '';
  const T = editId && team(editId);
  $('#tTitle').textContent = O ? `${tn(O)}: erneuter Einsatz (${(O.runde || 1) + 1}.) – Drücke neu erfassen` : T ? tn(T) + ' bearbeiten' : 'Neuer Trupp';
  f.elements.stock.value = (T && T.stock) || ''; f.elements.rett.checked = !!(T && T.rett); f.elements.vb.checked = !!(T && T.vb); eqSel = [...((T && T.equip) || [])]; renderEq();
  if (T) { f.elements.nr.value = T.nr; f.elements.kanal.value = T.kanal || ''; f.elements.auftrag.value = T.auftrag || ''; f.elements.zusatz.value = T.zusatz || ''; T.members.forEach((m, i) => { f.elements['n' + i].value = m.name; f.elements['p' + i].value = m.full === false ? m.p0 : ''; }); }
  else if (O) { f.elements.nr.value = O.nr; f.elements.kanal.value = O.kanal || ''; f.elements.auftrag.value = O.auftrag || ''; f.elements.zusatz.value = O.zusatz || ''; f.elements.rett.checked = !!O.rett; f.elements.vb.checked = !!O.vb; eqSel = [...(O.equip || [])]; renderEq(); f.elements.stock.value = ''; O.members.forEach((m, i) => { f.elements['n' + i].value = m.name; f.elements['p' + i].value = ''; }); }
  else { const max = S.teams.reduce((a, t) => Math.max(a, parseInt(t.nr) || 0), 0); f.elements.nr.value = max + 1; const last = S.teams[S.teams.length - 1]; f.elements.kanal.value = kanalStd() || presets()[0] || ''; f.elements.auftrag.value = ''; }
  for (let i = 0; i < 3; i++) { const pi = f.elements['p' + i]; pi.placeholder = O ? 'Pflicht, voll = ' + S.settings.defP0 : S.settings.defP0 + '+'; pi.parentNode.firstChild.textContent = O ? 'Anfangsdruck neu (Pflicht)' : `Anfangsdruck (leer = ${S.settings.defP0}+)`; const locked = T && T.status !== 'bereit'; f.elements['p' + i].disabled = !!locked; f.elements['n' + i].disabled = !!(locked && !T.members[i]); const qb = document.querySelector(`[data-qr="n${i}"]`); if (qb) qb.disabled = f.elements['n' + i].disabled; }
  for (let i = 0; i < 3; i++) { const inp = f.elements['n' + i], pick = personal().length > 0; inp.readOnly = pick; inp.classList.toggle('np', pick); }
  f.elements.kanal.hidden = true; renderPick('kChips', 'kanal', presets(), 'Anderer …');
  fillSel('aufSel', 'auftrag', auftraege(), f.elements.auftrag.value.trim(), 'Freitext …', '– Auftrag wählen –'); syncZusatz();
  f.elements.stock.hidden = true; renderPick('sChips', 'stock', [...floors()].reverse().concat(AUSSEN), 'Anderer Ort …', 'Bereit');
  $('#dTeam').showModal();
}
$('#fTeam').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value !== 'ok') return;
  const f = e.target, mem = [];
  for (let i = 0; i < 3; i++) { const inp = f.elements['n' + i], byNr = personal().find(p => p.nr && p.nr === inp.value.trim()); if (byNr) inp.value = pName(byNr); }
  for (let i = 0; i < 3; i++) { const n = f.elements['n' + i].value.trim(); if (n) { const v = parseInt(f.elements['p' + i].value), full = isNaN(v) || v >= S.settings.defP0; mem.push({ name: n, p0: full ? S.settings.defP0 : v, full, readings: [], pArr: null }); } }
  if (!mem.length) { e.preventDefault(); $('#tErr').textContent = 'Mindestens einen Namen erfassen.'; return; }
  // erneuter Einsatz: Druck pro Person muss bewusst neu erfasst werden (Flaschen evtl. nicht gewechselt)
  if (againId) for (let i = 0; i < 3; i++) if (f.elements['n' + i].value.trim() && isNaN(parseInt(f.elements['p' + i].value))) { e.preventDefault(); $('#tErr').textContent = `Erneuter Einsatz: Anfangsdruck für ${f.elements['n' + i].value.trim()} eingeben (volle Flasche = ${S.settings.defP0}).`; f.elements['p' + i].focus(); return; }
  { const nr = f.elements.nr.value.trim(), act = S.teams.filter(t => t.id !== editId && !t.hidden && t.status !== 'draussen');
    const norm = x => String(x || '').trim().toLowerCase();
    if (!nr) { e.preventDefault(); $('#tErr').textContent = 'Trupp-Nr. fehlt.'; return; }
    const dupT = act.find(t => norm(t.nr) === norm(nr));
    if (dupT) { e.preventDefault(); $('#tErr').textContent = `Trupp ${nr} ist bereits aktiv (${STL[dupT.status]}). Bitte eine andere Nummer wählen.`; return; }
    const names = mem.map(m => norm(m.name)), dupN = names.find((n, i) => names.indexOf(n) !== i);
    if (dupN) { e.preventDefault(); $('#tErr').textContent = `${mem.find(m => norm(m.name) === dupN).name} ist zweimal im Trupp erfasst.`; return; }
    for (const m of mem) { const t = act.find(t => t.members.some(x => norm(x.name) === norm(m.name)));
      if (t) { e.preventDefault(); $('#tErr').textContent = `${m.name} ist bereits in Trupp ${t.nr} (${STL[t.status]}).`; return; } } }
  const T0 = editId && team(editId), wasVb = !!(T0 && T0.vb), T = T0, kanal = f.elements.kanal.value.trim(), auftrag = f.elements.auftrag.value.trim(), zusatz = f.elements.zusatz.hidden ? '' : f.elements.zusatz.value.trim(), stock = f.elements.stock.value.trim(), rett = f.elements.rett.checked, vb = !rett && f.elements.vb.checked;
  if (T) {
    const ch = []; if ((T.kanal || '') !== kanal) ch.push('Funk ' + (kanal || '–')); if ((T.auftrag || '') !== auftrag || (T.zusatz || '') !== zusatz) ch.push(`Auftrag geändert von «${aufText(T) || 'kein Auftrag'}» zu «${aufText({ auftrag, zusatz }) || 'kein Auftrag'}»`); if ((T.stock || '') !== stock) ch.push(stock === AUSSEN ? 'neu im ' + AUSSEN : 'Stockwerk ' + (stock || '–')); if (!!T.rett !== rett) ch.push(rett ? 'als Rettungstrupp markiert' : 'nicht mehr Rettungstrupp'); if (!!T.vb !== vb) ch.push(vb ? 'als VB-Atemschutz markiert' : 'nicht mehr VB-Atemschutz'); { const a = (T.equip || []).slice().sort().join(), b = eqSel.slice().sort().join(); if (a !== b) ch.push('Ausrüstung: ' + (eqSel.map(k => EQUIP.find(e => e.k === k).l).join(', ') || 'keine')); }
    T.nr = f.elements.nr.value.trim(); T.kanal = kanal; T.auftrag = auftrag; T.zusatz = zusatz; T.stock = stock; T.rett = rett; if (vb) T.vb = true; else delete T.vb; T.equip = [...eqSel];
    if (T.status === 'bereit') T.members = mem; else T.members.forEach((m, i) => { const n = f.elements['n' + i].value.trim(); if (n) m.name = n; });
    saveTeam(T); if (ch.length && (T.status !== 'bereit' || ch.some(c => c.includes('Rettungstrupp') || c.includes('VB-Atemschutz') || c.startsWith('Auftrag')))) log(`${wasVb && !vb ? 'VB-Atemschutz ' + T.nr : tn(T)}: ${ch.join(', ')}`);
  } else {
    const O = againId && team(againId);
    const N = { id: uid(), nr: f.elements.nr.value.trim(), kanal, auftrag, zusatz, stock, rett, ...(vb ? { vb: true } : {}), equip: [...eqSel], status: 'bereit', members: mem, tIn: null, tOut: null, hidden: false, by: { k: myKey(), n: who() || 'ohne Anmeldung' } };
    if (O) { // erneuter Einsatz: alter Eintrag bleibt vollständig im Journal, nur von der Tafel
      N.runde = (O.runde || 1) + 1; O.hidden = true; saveTeam(O); saveTeam(N); againId = null;
      const af = aufText(O), an = aufText(N);
      log(`${tn(N)} nach Retablierung erneut bereit (${N.runde}. Einsatz, Funk ${kanal || '–'}): ${mem.map(m => m.name + ' ' + p0t(m) + ' bar').join(', ')}${af !== an ? ` – Auftrag geändert von «${af || 'kein Auftrag'}» zu «${an || 'kein Auftrag'}»` : ''}`);
      return;
    }
    saveTeam(N); log(`${rett ? 'Rettungstrupp ' + N.nr : tn(N)} erfasst (Funk ${kanal || '–'}${N.equip.length ? ', ' + N.equip.map(k => EQUIP.find(e => e.k === k).s).join('/') : ''}): ${mem.map(m => m.name + ' ' + p0t(m) + ' bar').join(', ')}`);
  }
});

/* ---------- Ziffernblock statt iPad-Tastatur ---------- */
const padHtml = nx => ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'nx'].map(k => k === 'del' ? '<button type="button" class="del" data-np="del" aria-label="Löschen">⌫</button>' : k === 'nx' ? `<button type="button" class="nx" data-np="nx">${nx}</button>` : `<button type="button" data-np="${k}">${k}</button>`).join('');
const isDigit = k => /^[0-9]$/.test(k);
let pAct = 0;
const pInputs = () => [...$('#pRows').querySelectorAll('input')];
function pSetAct(i) { const l = pInputs(); if (!l.length) return; pAct = (i + l.length) % l.length; l.forEach((x, j) => x.classList.toggle('act', j === pAct)); }
function pKey(k) {
  const l = pInputs(), inp = l[pAct]; if (!inp) return; $('#pErr').textContent = '';
  if (k === 'del') inp.value = inp.value.slice(0, -1);
  else if (k === 'nx') pSetAct(pAct + 1);
  else if (inp.value.length < 3) { inp.value += k; if (inp.value.length === 3 && pAct < l.length - 1) pSetAct(pAct + 1); }
}
$('#pPad').innerHTML = padHtml('Weiter');
$('#pPad').addEventListener('click', e => { const b = e.target.closest('[data-np]'); if (b) pKey(b.dataset.np); });
$('#pRows').addEventListener('click', e => { const i = pInputs().indexOf(e.target.closest('input')); if (i >= 0) pSetAct(i); });
// Notebook / externe Tastatur
$('#dP').addEventListener('keydown', e => {
  if (isDigit(e.key)) { e.preventDefault(); pKey(e.key); }
  else if (e.key === 'Backspace') { e.preventDefault(); pKey('del'); }
  else if (e.key === 'Tab') { e.preventDefault(); pSetAct(pAct + (e.shiftKey ? -1 : 1)); }
  else if (e.key === 'Enter') { e.preventDefault(); $('#fP').requestSubmit($('#fP .pri')); }
});
/* Einzelwert per Ziffernblock (Trupp-Nr., Anfangsdruck) */
let numCtx = null;
function numShow() { const v = $('#numV'); v.textContent = numCtx.v || numCtx.inp.placeholder || '–'; v.style.color = numCtx.v ? '' : 'var(--mute)'; }
function openNum(inp, title) { numCtx = { inp, v: inp.value }; $('#numT').textContent = title; numShow(); $('#dNum').returnValue = ''; $('#dNum').showModal(); }
function numKey(k) {
  if (k === 'del') numCtx.v = numCtx.v.slice(0, -1);
  else if (k === 'nx') { $('#fNum').requestSubmit($('#fNum .pri')); return; }
  else if (numCtx.v.length < 3) numCtx.v += k;
  numShow();
}
$('#numPad').innerHTML = padHtml('OK');
$('#numPad').addEventListener('click', e => { const b = e.target.closest('[data-np]'); if (b) numKey(b.dataset.np); });
$('#dNum').addEventListener('keydown', e => {
  if (isDigit(e.key)) { e.preventDefault(); numKey(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); numKey('del'); }
  else if (e.key === 'Enter') { e.preventDefault(); numKey('nx'); }
});
$('#fNum').addEventListener('submit', e => { if (e.submitter && e.submitter.value === 'ok' && numCtx) numCtx.inp.value = numCtx.v; });
{ const f = $('#fTeam');
  for (const [n, t] of [['nr', 'Trupp-Nr.'], ['p0', 'Anfangsdruck Name 1'], ['p1', 'Anfangsdruck Name 2'], ['p2', 'Anfangsdruck Name 3']]) {
    const inp = f.elements[n]; inp.readOnly = true; inp.classList.add('np'); inp.setAttribute('inputmode', 'none'); inp.type = 'text';
    inp.addEventListener('click', () => { if (!inp.disabled) openNum(inp, t + (n === 'nr' ? '' : ' (leer = ' + (S.settings.defP0 || 300) + '+)')); });
  } }

/* ---------- Personen-Auswahl statt Tastatur ---------- */
let psIdx = 0;
const nameInp = i => $('#fTeam').elements['n' + i];
const psSlotOk = i => !nameInp(i).disabled;
const nrm = x => String(x || '').trim().toLowerCase();
function psBusy(p) { const t = S.teams.find(t => t.id !== editId && !t.hidden && t.status !== 'draussen' && t.members.some(x => nrm(x.name) === nrm(pName(p)))); return t ? t.nr : null; }
function renderPicker() {
  const lab = ['Truppführer', 'Name 2', 'Name 3'];
  $('#psT').textContent = (lab[psIdx] || 'Person') + ' wählen';
  // Bastian 2026-12-30: gewählte Namen sofort sichtbar – besetzt = grün mit Haken, gerade am Wählen = gelb «jetzt wählen …»
  $('#psSlots').innerHTML = [0, 1, 2].filter(psSlotOk).map(i => { const v = nameInp(i).value.trim(), on = i === psIdx;
    return `<button type="button" data-slot="${i}" class="${v ? 'full' : ''}${on ? ' on' : ''}"><small>${lab[i]}</small><b>${v ? '✓ ' + esc(v) : on ? 'jetzt wählen …' : '–'}</b></button>`; }).join('');
  const chosen = [0, 1, 2].map(i => nrm(nameInp(i).value));
  const list = [...personal()].sort((a, b) => pName(a).localeCompare(pName(b), 'de'));
  const inE = new Set(S.teams.flatMap(t => t.members.map(m => nrm(m.name))));
  const btn = p => { const b = psBusy(p), sel = chosen.includes(nrm(pName(p))); return `<button type="button" data-pn="${esc(pName(p))}" class="${b ? 'busy' : ''}${sel ? ' sel' : ''}"${b ? ' disabled' : ''}><span>${esc(p.name)} ${esc(p.vorname)}</span><small>${esc([p.rang, p.nr ? 'Nr. ' + p.nr : '', b ? 'in Trupp ' + b : ''].filter(Boolean).join(' · ')) || '&nbsp;'}</small></button>`; };
  const recent = list.filter(p => inE.has(nrm(pName(p))));
  let html = recent.length ? `<h4>In diesem Einsatz</h4>${recent.map(btn).join('')}` : '', last = '';
  const letters = new Set();
  for (const p of list) { const L = (p.name || '?')[0].toUpperCase(); if (L !== last) { html += `<h4 id="ps-${esc(L)}">${esc(L)}</h4>`; last = L; letters.add(L); } html += btn(p); }
  $('#psList').innerHTML = html;
  $('#psAz').innerHTML = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(L => `<button type="button" data-az="${L}"${letters.has(L) ? '' : ' disabled'}>${L}</button>`).join('');
}
function openPicker(i) { psIdx = i; renderPicker(); $('#dPers').showModal(); $('#psList').scrollTop = 0; }
$('#psSlots').addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (b) { psIdx = +b.dataset.slot; renderPicker(); } });
$('#psAz').addEventListener('click', e => { const b = e.target.closest('[data-az]'); if (!b) return; const h = document.getElementById('ps-' + b.dataset.az); if (h) $('#psList').scrollTop = h.offsetTop - $('#psList').offsetTop; });
$('#psList').addEventListener('click', e => {
  const b = e.target.closest('[data-pn]'); if (!b || b.disabled) return;
  const name = b.dataset.pn;
  [0, 1, 2].forEach(i => { if (i !== psIdx && nrm(nameInp(i).value) === nrm(name)) nameInp(i).value = ''; });
  nameInp(psIdx).value = name;
  const next = [0, 1, 2].find(i => i > psIdx && psSlotOk(i) && !nameInp(i).value);
  if (next === undefined) { $('#dPers').close(); return; }
  psIdx = next; renderPicker();
});
$('#psClear').onclick = () => { nameInp(psIdx).value = ''; renderPicker(); };
$('#psOther').onclick = () => { const inp = nameInp(psIdx); $('#dPers').close(); inp.readOnly = false; inp.classList.remove('np'); inp.value = ''; inp.focus(); };
for (let i = 0; i < 3; i++) nameInp(i).addEventListener('click', () => { const inp = nameInp(i); if (inp.readOnly && !inp.disabled) openPicker(i); });

let pCtx = null;
function openP(id, mode) {
  const T = team(id); pCtx = { id, mode };
  $('#pTitle').textContent = { check: 'Druck erfassen', arr: 'Am Arbeitsort', out: 'Trupp draussen' }[mode] + ' – Trupp ' + T.nr;
  $('#pHint').textContent = { check: 'Aktuellen Druck pro Person in bar eingeben.', arr: 'Druck bei Ankunft am Arbeitsort. Daraus wird bei entsprechender Einstellung der Rückzugsdruck berechnet.', out: 'Enddruck eingeben (optional). Der Trupp wird als draussen erfasst.' }[mode];
  $('#pErr').textContent = '';
  $('#pRows').innerHTML = T.members.map((m, i) => `<label class="prow"><span>${esc(m.name)}</span><input name="q${i}" class="np" readonly inputmode="none" autocomplete="off" placeholder="${m.readings[m.readings.length - 1].p}"></label>`).join('');
  $('#dP').showModal(); pSetAct(0);
}
$('#fP').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value !== 'ok') return;
  const T = team(pCtx.id); if (!T) return;
  const now = Date.now(), vals = T.members.map((m, i) => parseInt(e.target.elements['q' + i].value));
  if (pCtx.mode !== 'out' && vals.every(v => isNaN(v))) { e.preventDefault(); $('#pErr').textContent = 'Mindestens einen Druck eingeben.'; return; }
  const bad = vals.find((v, i) => !isNaN(v) && (v < 0 || v > T.members[i].p0 + (T.members[i].full !== false ? 40 : 20)));
  if (bad !== undefined) { e.preventDefault(); $('#pErr').textContent = 'Druck ' + bad + ' bar ist nicht plausibel.'; return; }
  const parts = [];
  T.members.forEach((m, i) => { const v = vals[i]; if (isNaN(v)) return; m.readings.push({ t: now, p: v }); if (pCtx.mode === 'arr') m.pArr = v; parts.push(m.name + ' ' + v); });
  const txt = parts.length ? ': ' + parts.join(', ') + ' bar' : '';
  if (pCtx.mode === 'out') { T.status = 'draussen'; T.tOut = now; clearNot(T); }
  saveTeam(T);
  log({ check: `${tn(T)} Druck${txt}`, arr: `${tn(T)} am Arbeitsort${txt}`, out: `${tn(T)} draussen nach ${dur(now - T.tIn)} Min.${txt}` }[pCtx.mode]);
});

function openSettings() {
  const f = $('#fS'), st = S.settings;
  for (const k of ['org', 'kanaele', 'kanalStd', 'auftraege', 'interval', 'defP0', 'rzMode', 'rzFixed', 'pfeife', 'defRate']) f.elements[k].value = st[k];
  $('#sAdmin').hidden = true; $('#bAdmin').hidden = false; $('#sErr').textContent = '';
  f.elements.ton.value = LP.get('mute') ? 'aus' : 'an'; f.elements.bau.value = LP.get('bau') === 'aus' ? 'aus' : 'an';
  segSync();
  // Kein «Abmelden» mehr hier: Abmelden auf der Startseite gilt für alle Apps (Meldung Tester 2026-12-30, Bastian 2027-01-01)
  $('#sInfo').textContent = `Version ${VERSION} · ${SY.mode === 'cloud' ? 'Synchronisation über Firebase' + (SY.user ? ' · angemeldet als ' + SY.user.email : '') : 'Nur lokal (keine Firebase-Konfiguration)'}`;
  $('#dS').showModal();
}
$('#fS').addEventListener('submit', e => {
  const f = e.target;
  if (e.submitter && e.submitter.value !== 'ok') return;
  if ($('#sAdmin').hidden || !may('einstellungen')) { render(); return; }
  const s = { ...S.settings }; delete s.adminPin;   // alte PIN-Funktion (ausgebaut 2026-12-30)
  for (const k of ['interval', 'defP0', 'rzFixed', 'pfeife', 'defRate']) { const v = parseFloat(f.elements[k].value); if (v > 0) s[k] = v; }
  s.rzMode = f.elements.rzMode.value; s.org = f.elements.org.value.trim(); s.kanaele = f.elements.kanaele.value.trim(); s.kanalStd = f.elements.kanalStd.value.trim(); s.auftraege = f.elements.auftraege.value.trim();
  const er = window.FWAsue ? FWAsue.pruef(s) : ''; $('#sErr').textContent = er; if (er) { e.preventDefault(); $('#sErr').scrollIntoView({ block: 'center' }); return; }
  BE.putSettings(s);
});


/* ---------- QR-Code scannen (Kamera) ---------- */
let qr = null;
function stopScan() { if (!qr) return; qr.stop = true; if (qr.stream) qr.stream.getTracks().forEach(t => t.stop()); $('#qrVideo').srcObject = null; qr = null; }
function qrText(raw) { let t = String(raw || '').trim(); t = t.replace(/^(ASUE|ASÜ|AdA)\s*[:;]\s*/i, ''); const parts = t.split(/[|;\n]/).map(x => x.trim()); return (parts[1] && /^[\w-]{1,12}$/.test(parts[0]) && /\d/.test(parts[0]) ? parts[1] : parts[0]).slice(0, 60); }
async function startScan(field) {
  const hint = $('#qrHint');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { hint.textContent = 'Kamera ist hier nicht verfügbar. Die App muss über https geöffnet sein.'; $('#dQR').showModal(); return; }
  hint.textContent = 'Kamera startet …'; $('#dQR').showModal();
  qr = { field, stop: false };
  try {
    qr.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
  } catch (e) { hint.textContent = 'Kein Zugriff auf die Kamera. Bitte in den Einstellungen des Geräts erlauben.'; return; }
  if (!qr || qr.stop) { stopScan(); return; }
  const v = $('#qrVideo'); v.srcObject = qr.stream; try { await v.play(); } catch (e) {}
  hint.textContent = 'QR-Code in den Rahmen halten. Kleine Etiketten nah heranhalten (ca. 10 cm).';
  const det = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const me = qr;
  const loop = async () => {
    if (me.stop) return;
    let txt = null;
    if (v.readyState >= 2 && v.videoWidth) {
      try {
        if (det) { const r = await det.detect(v); if (r[0]) txt = r[0].rawValue; }
        else if (window.jsQR) {
          /* abwechselnd ganzes Bild (verkleinert) und Bildmitte in voller Auflösung: so liest die Kamera auch die kleinen
             Etiketten (QR 1,5 × 1,5 cm, Materialverwaltung) aus 10–15 cm Abstand. */
          const vw = v.videoWidth, vh = v.videoHeight; me.n = (me.n || 0) + 1;
          if (me.n % 2) { const sc = Math.min(1, 640 / vw); cv.width = vw * sc; cv.height = vh * sc; cx.drawImage(v, 0, 0, cv.width, cv.height); }
          else { const k = Math.min(640, vw, vh); cv.width = cv.height = k; cx.drawImage(v, (vw - k) / 2, (vh - k) / 2, k, k, 0, 0, k, k); }
          const r = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'attemptBoth' }); if (r) txt = r.data || (r.binaryData && r.binaryData.length ? String.fromCharCode(...r.binaryData) : null); }  // ältere Etiketten mit Umlauten (Latin-1)
      } catch (e) {}
    }
    const name = txt && (persByCode(txt) || qrText(txt));
    if (name) { const inp = $('#fTeam').elements[me.field]; inp.value = name; inp.dispatchEvent(new Event('input')); initAudio(); beep(1); stopScan(); $('#dQR').close(); return; }
    setTimeout(loop, 150);
  };
  loop();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-qr]'); if (b) { e.preventDefault(); startScan(b.dataset.qr); } });
$('#bQrCancel').onclick = () => $('#dQR').close();
$('#dQR').addEventListener('close', stopScan);


/* ---------- Stockwerke / Gebäude ---------- */
/* Aussenbereich (Bastian 2026-12-30): feste Zone zwischen Gebäude und «Bereit», wird wie ein Stockwerk gewählt */
const AUSSEN = 'Aussenbereich';
const floors = () => String(S.meta.floors || S.settings.floors || '').split(',').map(f => f.trim()).filter(f => f && f !== AUSSEN);
const genFloors = (og, ug) => [...Array(ug)].map((_, i) => 'UG -' + (ug - i)).concat(['EG'], [...Array(og)].map((_, i) => (i + 1) + '. OG'), ['Dach']);
const countOG = fl => fl.filter(f => /^\d+\. ?OG$/i.test(f)).length, countUG = fl => fl.filter(f => /^UG/i.test(f)).length;
const isEG = f => /^(eg|erdgeschoss|parterre)$/i.test(f.replace(/\s+/g, ''));
// Rettungstrupp behält nur seine Axt – keine Auftrags-Symbole
const aufKeys = T => window.ASUE_ICONS && !T.rett ? window.ASUE_ICONS.keys([T.auftrag, T.zusatz].filter(Boolean).join(' ')) : [];
function badge(T, extra) { return `<button type="button" class="tbg ${T.status}${T.rett ? ' rett' : ''}${T.vb ? ' vb' : ''}${T.inNot && (T.status === 'innen' || T.status === 'rueckzug') ? ' innot' : ''}${mayIs(T) ? ' maytb' : ''}" id="b-${T.id}" data-st="${esc(T.id)}" title="${T.rett ? 'Rettungstrupp ' + esc(T.nr) : esc(tn(T))}${T.stock ? ' · ' + esc(T.stock) : ''}${T.auftrag ? ' · ' + esc(T.auftrag) : ''}">${T.rett ? AXE : ''}${T.vb ? '<i class="vbi">VB</i>' : ''}${window.ASUE_ICONS ? window.ASUE_ICONS.html(aufKeys(T)) : ''}${esc(T.nr)}${extra ? `<small>${esc(extra)}</small>` : ''}</button>`; }
function renderBau() {
  const el = $('#bau'); if (!el) return;
  const fl = floors(), vis = S.teams.filter(t => !t.hidden), inside = vis.filter(t => t.status === 'innen' || t.status === 'rueckzug');
  const byNr = (a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true });
  const egI = fl.findIndex(isEG);
  const og = countOG(fl), ug = countUG(fl), opt = (n, sel, sign) => [...Array(n + 1)].map((_, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${i ? sign + i : '0'}</option>`).join('');
  const aussen = inside.filter(t => t.stock === AUSSEN).sort(byNr), other = inside.filter(t => t.stock && t.stock !== AUSSEN && !fl.includes(t.stock)).sort(byNr), none = inside.filter(t => !t.stock).sort(byNr), ready = vis.filter(t => t.status === 'bereit' && !t.rett).sort(byNr), rready = vis.filter(t => t.status === 'bereit' && t.rett).sort(byNr);
  let h = `<div class="bau-h"><b>Gebäude</b></div><div class="bau-sel"><label>OG<select id="selOG">${opt(20, og, '+')}</select></label><label>UG<select id="selUG">${opt(5, ug, '-')}</select></label></div>`;
  el.classList.toggle('many', fl.length > 10);
  // Ist das oberste Stockwerk «Dach», wird es als Dach (Dreieck) gezeichnet, sonst nur als Zierde
  const hasDach = /^dach/i.test(fl[fl.length - 1] || '');
  if (!hasDach) h += '<div class="roof"></div>';
  for (let i = fl.length - 1; i >= 0; i--) {
    const ts = inside.filter(t => t.stock === fl[i]).sort(byNr);
    if (i === fl.length - 1 && hasDach) { h += `<div class="dach${ts.length ? ' on' : ''}"><div class="fn">${esc(fl[i])}</div><div class="tm">${ts.map(t => badge(t)).join('')}</div></div>`; continue; }
    h += `<div class="fl${egI >= 0 && i < egI ? ' ug' : ''}${i === fl.length - 1 ? ' ftop' : ''}"><div class="fn">${esc(fl[i])}</div><div class="tm">${ts.map(t => badge(t)).join('')}</div></div>`;
    if (i === egI) h += '<div class="ground"></div>';
  }
  if (egI < 0) h += '<div class="ground"></div>';
  // «Anderer Ort» und «Aussenbereich» in einer Zone (Meldung Tester 2026-12-30, Bastian 2027-01-01); eigener Ort klein beim Trupp
  h += `<div class="zone aus${aussen.length || other.length ? ' on' : ''}"><span class="an">Aussenbereich / anderer Ort</span><div class="tm">${aussen.map(t => badge(t)).join('')}${other.map(t => badge(t, t.stock)).join('')}</div></div>`;
  if (rready.length) h += `<div class="zone rz">${AXE} Rettungstrupp bereit<div class="tm">${rready.map(t => badge(t)).join('')}</div></div>`;
  if (none.length) h += `<div class="zone">Ohne Stockwerk<div class="tm">${none.map(t => badge(t)).join('')}</div></div>`;
  if (ready.length) h += `<div class="zone">Bereit<div class="tm">${ready.map(t => badge(t)).join('')}</div></div>`;
  if (!inside.length && !ready.length && !rready.length) h += '<div class="zone">Noch kein Trupp im Gebäude.</div>';
  el.innerHTML = h;
  mayBtn();
}
$('#bau').addEventListener('change', e => {
  if (e.target.id !== 'selOG' && e.target.id !== 'selUG') return;
  if (!need('gebaeude:bearbeiten', 'Trupps bearbeiten')) { render(); return; }
  S.meta.floors = genFloors(+$('#selOG').value, +$('#selUG').value).join(', '); saveMeta(); render();
});
$('#bau').addEventListener('click', e => {
  if (e.target.closest('#bFl')) return need('gebaeude:bearbeiten', 'Trupps bearbeiten') && openFloors();
  const b = e.target.closest('[data-st]'); if (!b) return;
  const T = team(b.dataset.st); if (!T) return;
  const c = document.getElementById('c-' + T.id); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1500); }
  if (T.status === 'bereit' || !may('gebaeude:bearbeiten')) return;
  openStock(T.id, 'move');
});
function renderSChips() {}

function enter(T, stock) {
  const now = Date.now();
  T.status = 'innen'; T.tIn = now; T.stock = stock || ''; T.members.forEach(m => { m.readings = [{ t: now, p: m.p0 }]; m.pArr = null; });
  if (!S.meta.start) { S.meta.start = now; saveMeta(); }
  saveTeam(T);
  log(`${tn(T)} Eingang (Funk ${T.kanal || '–'}${T.stock ? ', ' + T.stock : ''}${aufText(T) ? ', ' + aufText(T) : ''}): ${T.members.map(m => m.name + ' ' + p0t(m)).join(', ')} bar`);
  if (notfallFor === T.id) { notfallFor = null; notfall(T); }
}
function eingang(T) {
  const id = T.id;
  const go = () => { if (floors().length) openStock(id, 'in'); else enter(T, T.stock || ''); };
  // Läuft ein Mayday, ist der Rettungstrupp dafür: nicht nochmals «Atemschutznotfall?» fragen
  const MY = T.rett ? mayM() : null;
  if (MY) {
    const X = MY.tid ? team(MY.tid) : null;
    if (X && (X.status === 'innen' || X.status === 'rueckzug')) { notfallFor = T.id; notfallTarget = X; enter(T, X.stock || ''); return; }
    askNotfall(T, (yes, target) => { notfallFor = T.id; notfallTarget = target || null; if (target) { mayTrupp(target); enter(T, target.stock || ''); } else go(); }, true);
    return;
  }
  if (T.rett) { askNotfall(T, (yes, target) => {
    notfallFor = yes ? T.id : null; notfallTarget = target || null;
    // Notfall für einen bekannten Trupp: Rettungstrupp geht direkt auf dessen Stockwerk – keine Stockwerk-Abfrage
    if (yes && target) enter(T, target.stock || ''); else go();
  }); return; }
  go();
}
/* ---------- Atemschutznotfall ---------- */
// Markierung «in Not» aufheben, wenn der betroffene Trupp oder sein Rettungstrupp draussen ist
function clearNot(T) {
  if (T.inNot) delete T.inNot;
  if (T.rett && T.fuer) { S.teams.filter(x => x.inNot === String(T.nr)).forEach(x => { delete x.inNot; saveTeam(x); }); }
}
let notfallFor = null, notfallTarget = null;
function askNotfall(T, cb, mayday) {
  const d = $('#dNot'), others = S.teams.filter(t => t.id !== T.id && !t.hidden && (t.status === 'innen' || t.status === 'rueckzug'))
    .sort((a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true }));
  $('#notTxt').textContent = `Rettungstrupp ${T.nr} geht in den Einsatz.`;
  $('#notS1').hidden = !!mayday; $('#notS2').hidden = !mayday;
  $('#notH').textContent = mayday ? 'Mayday: für welchen Trupp?' : 'Atemschutznotfall?'; $('#notBack').textContent = mayday ? 'Abbrechen' : 'Zurück'; $('#notBack').dataset.n = mayday ? 'cancel' : 'back';
  if (mayday) $('#notTxt').textContent = `Rettungstrupp ${T.nr} geht in den Einsatz. Ist der Trupp in Not noch nicht bekannt, «Unbekannt / Dritte» wählen.`;
  $('#notPick').innerHTML = others.map(t => `<button type="button" data-t="${esc(t.id)}">${window.ASUE_ICONS ? window.ASUE_ICONS.html(aufKeys(t)) : ''}<b>Trupp ${esc(t.nr)}</b>${t.stock ? ' · ' + esc(t.stock) : ''}${t.status === 'rueckzug' ? ' · Rückzug' : ''}</button>`).join('')
    + '<button type="button" class="unk" data-t="unk"><b>Unbekannt / Dritte</b></button>';
  d.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const n = b.dataset.n, t = b.dataset.t;
    if (n === 'cancel') { d.close(); return; }
    if (n === 'nein') { d.close(); cb(false); return; }
    if (n === 'ja') { $('#notS1').hidden = true; $('#notS2').hidden = false; return; }
    if (n === 'back') { $('#notS1').hidden = false; $('#notS2').hidden = true; return; }
    if (t) { d.close(); cb(true, t === 'unk' ? null : team(t)); }
  };
  d.showModal();
}
function notfall(T) {
  const X = notfallTarget; notfallTarget = null;
  const fuer = X ? `für Trupp ${X.nr}${X.stock ? ' (' + X.stock + ')' : ''}` : 'für Unbekannt / Dritte';
  const now = Date.now(), text = `ATEMSCHUTZNOTFALL – Rettungstrupp ${T.nr} eingesetzt ${fuer}`;
  T.fuer = X ? X.nr : 'Unbekannt / Dritte'; saveTeam(T);
  if (X) { X.inNot = String(T.nr); saveTeam(X); } // betroffenen Trupp markieren (Karte und Haus)
  BE.addLog(ensureE(), 'not-' + uid(), { t: now, text, dev: who() || '', prio: true });
  ejPrio(text, 'asue-not-');
  // laufender Mayday: Punkt «Rettungstrupp einsetzen» abhaken
  const M = mayM(); if (M) { const i = (M.cl || []).findIndex(FWMayday.istRett); if (i >= 0 && !(M.ck || {})[i]) { M.ck = { ...(M.ck || {}), [i]: now }; saveMeta(); } }
}
// Eintrag ins Einsatzjournal (Prio-Meldung), wenn der Einsatz mit der Startseite / dem Journal verknüpft ist
function ejPrio(text, pre) {
  const fw = S.meta.fw, now = Date.now();
  if (!fw || !BE.putJournal) return;
  const t0 = +fw.replace('fw-', '');
  BE.putJournal('fw' + t0, { title: S.meta.ereignis || 'Einsatz', ort: S.meta.ort || '', el: S.meta.el || '', fu: '', start: t0 || now, end: null, closed: false, createdBy: 'Atemschutzüberwachung', fw },
    { id: (pre || 'asue-may-') + uid(), t: now, text, src: 'asue', who: 'Atemschutzüberwachung' + (who() ? ' (' + who() + ')' : ''), prio: true, created: now });
}

/* ---------- Mayday (Bastian 2026-12-23) ----------
   EIN allgemeiner Knopf unter dem Haus («Der Trupp weiss ich nicht immer»), 2 s gedrückt halten. Alarm + Zeit + Prio-Eintrag sofort.
   Der Trupp in Not ist freiwillig: antippen oder er ergibt sich beim Einsetzen des Rettungstrupps → zweiter Prio-Eintrag.
   Checkliste aus Einstellungen › Apps › Atemschutzüberwachung (shared/fwmayday.js). Daten: S.meta.mayday. */
const MAY_HOLD = 2000;
const mayM = () => window.FWMayday ? FWMayday.aktiv(S.meta) : null;
const mayIs = T => { const M = mayM(); return !!(M && M.tid && T && M.tid === T.id && (T.status === 'innen' || T.status === 'rueckzug')); };
const mayIn = () => S.teams.filter(t => !t.hidden && !t.rett && (t.status === 'innen' || t.status === 'rueckzug')).sort((a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true }));
function mayDruck(T) {
  if (!active(T)) return null;
  const k = tCalc(T, Date.now()); if (!k.ms || !k.ms.length) return null;
  let lo = 0; k.ms.forEach((x, i) => { if (x.est < k.ms[lo].est) lo = i; });
  return { p: Math.round(k.ms[lo].est), name: T.members[lo] && T.members[lo].name || '' };
}
function mayStart() {
  if (mayM() || !need('trupps:bearbeiten', 'Mayday auslösen')) return;
  const now = Date.now();
  S.meta.mayday = { id: uid(), t: now, by: who() || '', tid: '', nr: '', stock: '', ck: {}, cl: FWMayday.liste(S.settings) };
  saveMeta(); FWMayday.gesehen(S.meta.mayday.id);   // dieses Gerät hat ihn ausgelöst: kein Mayday-Fenster hier
  const text = 'MAYDAY ausgelöst – Trupp noch unbekannt'; log(text, 'may-' + uid(), true); ejPrio(text);
  beep(3); render();
  const p = document.querySelector('.mp'); if (p) p.scrollIntoView({ block: 'nearest' });
}
function mayTrupp(T) {
  const M = mayM(); if (!M || !T || M.tid === T.id) return;
  const alt = M.nr; M.tid = T.id; M.nr = String(T.nr || ''); M.stock = T.stock || ''; saveMeta();
  const d = mayDruck(T);
  const text = `MAYDAY ${alt ? 'betrifft neu' : 'betrifft'} ${tn(T)} (${[T.stock, T.kanal ? 'Funk ' + T.kanal : '', d ? 'tiefster Druck ≈' + d.p + ' bar' : ''].filter(Boolean).join(', ')})`;
  log(text, 'may-' + uid(), true); ejPrio(text); render();
}
function mayPanel() {
  const M = mayM(); if (!M) return '';
  const T = M.tid ? team(M.tid) : null, d = T ? mayDruck(T) : null, ok = may('trupps:bearbeiten'), L = M.cl && M.cl.length ? M.cl : FWMayday.liste(S.settings), ck = M.ck || {};
  const rb = S.teams.filter(t => t.rett && !t.hidden && t.status === 'bereit').sort((a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true }));
  const rIn = S.teams.find(t => t.rett && t.fuer && (t.status === 'innen' || t.status === 'rueckzug') && (!M.nr || String(t.fuer) === M.nr || t.fuer === 'Unbekannt / Dritte'));
  const pick = mayIn();
  const wer = T ? `<div class="who">${esc(tn(T))}${T.stock ? ' · ' + esc(T.stock) : ''}${T.kanal ? ' · Funk ' + esc(T.kanal) : ''}</div>
      <div class="inf">${aufText(T) ? `Auftrag <b>${esc(aufText(T))}</b><br>` : ''}${d ? `Tiefster Druck <b>≈${d.p} bar</b>${d.name ? ' (' + esc(d.name) + ')' : ''}<br>` : ''}${T.tIn ? `Im Einsatz seit <b>${dur(Date.now() - T.tIn)}</b>` : ''}</div>`
    : `<div class="who">Trupp noch unbekannt</div><div class="inf">Später antippen oder beim Einsetzen des Rettungstrupps wählen.</div>`;
  const chips = ok && pick.length ? `<div class="mpick"><span>${T ? 'Anderer Trupp:' : 'Welcher Trupp?'}</span>${pick.filter(t => !T || t.id !== T.id).map(t => `<button type="button" data-mt="${esc(t.id)}">${esc(t.nr)}${t.stock ? ` <small>${esc(t.stock)}</small>` : ''}</button>`).join('')}</div>` : '';
  const li = L.map((txt, i) => { const t = ck[i], rett = FWMayday.istRett(txt);
    const act = rett && !t ? (rIn ? `<small>Rettungstrupp ${esc(rIn.nr)} im Einsatz</small>` : rb.length && ok ? rb.map(r => `<button type="button" class="mrt" data-mrt="${esc(r.id)}">Rettungstrupp ${esc(r.nr)} einsetzen</button>`).join('') : '<small>kein Rettungstrupp bereit</small>') : t ? `<small>${hm(t)}</small>` : '';
    return `<li class="${t ? 'ok' : ''}"><button type="button" class="mck" data-mck="${i}"${ok ? '' : ' disabled'} aria-pressed="${!!t}" title="${t ? 'Wieder offen' : 'Erledigt'}">${t ? '✓' : ''}</button><span class="tx">${esc(txt)}</span>${act}</li>`; }).join('');
  return `<section class="mp" aria-live="assertive"><div class="mpl">
      <h2>MAYDAY <b data-may="${+M.t}">${FWMayday.uhr(Date.now() - M.t)}</b></h2>${wer}${chips}
      <div class="since">Ausgelöst ${hms(M.t)}${M.by ? ' von ' + esc(M.by) : ''} · im Journal als Prio-Meldung</div>
      ${ok ? '<div class="end"><button type="button" data-mend>Mayday beendet</button></div>' : ''}</div>
    <div><p class="ct">Checkliste</p><ol><li class="ok"><span class="mck on">✓</span><span class="tx">Einsatzleiter informiert</span><small>automatisch ${hm(M.t)}</small></li>${li}</ol></div></section>`;
}
// Der Knopf bleibt dasselbe Element, auch wenn das Haus neu gezeichnet wird (sonst bricht das Halten ab)
function mayBtn() {
  if (!window.FWMayday) return;
  let b = document.getElementById('mdGo');
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.id = 'mdGo'; b.className = 'mdgo';
    // Der Balken füllt sich per Skript (nicht per CSS-Übergang): so läuft er auch mit «Bewegung reduzieren» (iPad/iPhone) sichtbar mit,
    // dazu zählt die Zeit rückwärts. Bastian 2026-12-25: «Das sich der Balken füllt».
    let tm = null, raf = 0, t0 = 0;
    const fill = p => { const f = b.querySelector('.fill'), sm = b.querySelector('small'); if (f) f.style.width = (p * 100).toFixed(1) + '%';
      if (sm) sm.textContent = p ? 'weiter halten … ' + Math.max(0, (1 - p) * MAY_HOLD / 1000).toFixed(1).replace('.', ',') + ' s' : '2 s gedrückt halten'; };
    const lauf = () => { const p = Math.min(1, (performance.now() - t0) / MAY_HOLD); fill(p); if (p < 1 && tm) raf = requestAnimationFrame(lauf); };
    const stop = () => { clearTimeout(tm); tm = null; cancelAnimationFrame(raf); b.classList.remove('hold'); if (!mayM()) fill(0); };
    b.addEventListener('pointerdown', e => {
      if (mayM()) return; if (!may('trupps:bearbeiten')) { need('trupps:bearbeiten', 'Mayday auslösen'); return; }
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {}
      b.classList.add('hold'); t0 = performance.now(); tm = setTimeout(() => { fill(1); stop(); mayStart(); }, MAY_HOLD); lauf();
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, stop);
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', () => { if (mayM()) { const p = document.querySelector('.mp'); if (p) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else if (!b.classList.contains('hold')) msg('Zum Auslösen 2 Sekunden gedrückt halten'); });
  }
  const M = mayM(), cl = document.body.classList, host = cl.contains('nobau') || cl.contains('no-gebaeude-sehen') ? $('.board') : $('#bau');
  b.hidden = !!S.meta.closed || (!M && !may('trupps:bearbeiten'));
  const h = M ? `<span>MAYDAY läuft</span><small data-may="${+M.t}">${FWMayday.uhr(Date.now() - M.t)}</small>` : '<i class="fill"></i><span>MAYDAY</span><small>2 s gedrückt halten</small>';
  if (b.dataset.h !== h) { b.innerHTML = h; b.dataset.h = h; }
  b.classList.toggle('on', !!M);
  if (host === $('.board')) { if (b.parentElement !== host) host.insertBefore(b, $('#grid')); }
  else if (b.parentElement !== host || host.lastElementChild !== b) host.appendChild(b);
}
$('#grid').addEventListener('click', e => {
  const M = mayM(); if (!M || !e.target.closest('.mp')) return;
  const t = e.target.closest('[data-mt]'); if (t) { if (need('trupps:bearbeiten', 'Mayday bearbeiten')) mayTrupp(team(t.dataset.mt)); return; }
  const c = e.target.closest('[data-mck]');
  if (c) { if (!need('trupps:bearbeiten', 'Mayday bearbeiten')) return; const i = +c.dataset.mck, L = M.cl && M.cl.length ? M.cl : FWMayday.liste(S.settings), ck = { ...(M.ck || {}) };
    if (ck[i]) delete ck[i]; else ck[i] = Date.now(); M.ck = ck; saveMeta(); log(`Mayday-Checkliste: «${L[i]}» ${ck[i] ? 'erledigt' : 'wieder offen'}`); render(); return; }
  const r = e.target.closest('[data-mrt]');
  if (r) { const R = team(r.dataset.mrt); if (R && R.status === 'bereit' && need('trupps:bearbeiten', 'Trupps bearbeiten')) eingang(R); else if (R) msg('Rettungstrupp ' + R.nr + ' ist nicht bereit'); return; }
  if (e.target.closest('[data-mend]')) mayEnd();
});
function mayEnd() {
  const M = mayM(); if (!M) return;
  $('#mayTitle').textContent = 'Mayday ' + (M.nr ? 'Trupp ' + M.nr + ' ' : '') + 'beenden';
  $('#mayTxt').textContent = `Dauer ${FWMayday.uhr(Date.now() - M.t)}. Wie ist es ausgegangen? Es kommt ins Journal.`;
  const d = $('#dMay'); d.returnValue = '';
  d.onclose = () => { const v = d.returnValue; if (!v || v === 'cancel') return; const N = mayM(); if (!N) return;
    const now = Date.now(); N.end = now; N.ende = v; saveMeta();
    const text = `MAYDAY beendet nach ${FWMayday.uhr(now - N.t)}${N.nr ? ' (Trupp ' + N.nr + ')' : ''}: ${v}`; log(text, 'may-' + uid(), true); ejPrio(text); render(); };
  d.showModal();
}
let stCtx = null;
function openStock(id, mode) {
  const T = team(id); if (!T) return; stCtx = { id, mode };
  $('#stTitle').textContent = mode === 'in' ? `${tn(T)}: Wohin geht der Trupp?` : `${tn(T)}: Stockwerk wechseln`;
  const fl = floors(), egI = fl.findIndex(isEG);
  const many = fl.length > 10; $('#stPick').classList.toggle('many', many);
  $('#stPick').innerHTML = fl.map((f, i) => `<button type="button" data-f="${esc(f)}" class="${f === T.stock ? 'on' : ''}">${esc(f)}</button>` + (!many && i === egI - 1 ? '<div class="gl"></div>' : '')).reverse().join('')
    + `<div class="gl"></div><button type="button" data-f="${AUSSEN}" class="aus${T.stock === AUSSEN ? ' on' : ''}">${AUSSEN}</button>`;
  $('#stOther').value = T.stock && T.stock !== AUSSEN && !fl.includes(T.stock) ? T.stock : '';
  $('#stSkip').textContent = mode === 'in' ? 'Ohne Angabe' : 'Kein Stockwerk';
  $('#dStock').showModal();
}
function applyStock(val) {
  const ctx = stCtx; $('#dStock').close(); if (!ctx) return; const T = team(ctx.id); if (!T) return;
  if (ctx.mode === 'in') return enter(T, val);
  if ((T.stock || '') === val) return;
  T.stock = val; saveTeam(T); log(`${tn(T)}: ${val === AUSSEN ? 'neu im ' + AUSSEN : 'Stockwerk ' + (val || '–')}`);
}
$('#stPick').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) applyStock(b.dataset.f); });
$('#stOk').onclick = () => applyStock($('#stOther').value.trim());
$('#stSkip').onclick = () => applyStock('');
$('#stCancel').onclick = () => { stCtx = null; $('#dStock').close(); };
function openFloors() { $('#fFl').elements.floors.value = floors().join(', '); $('#dFl').showModal(); }
$('#fFl').addEventListener('submit', e => {
  const v = e.target.elements.floors.value.split(',').map(f => f.trim()).filter(Boolean).join(', ');
  if (!e.submitter || e.submitter.value === 'cancel' || !v) return;
  if (e.submitter.value === 'std') BE.putSettings({ ...S.settings, floors: v });
  S.meta.floors = v; saveMeta();
});


/* ---------- Adminbereich ---------- */
function unlockAdmin() { $('#sAdmin').hidden = false; $('#bAdmin').hidden = true; renderAdList(); renderPers(); }
/* ---------- Personalstamm ---------- */
let pEdit = null;
function renderPers() {
  const ul = $('#pList'); if (!ul || $('#sAdmin').hidden) return;
  const l = personal(); $('#pCount').textContent = `(${l.length})`;
  $('#pList').previousElementSibling.hidden = !!S.stamm;
  if (S.stamm) { $('#pHint').innerHTML = 'Das Personal wird zentral in der Kachel <b>«Einstellungen»</b> gepflegt und gilt für alle Apps. <a href="../einstellungen/">Einstellungen öffnen →</a>';
    ul.innerHTML = l.length ? l.map(p => `<li><span class="pn"><span class="pr">${esc(p.rang || '')}</span>${esc(p.name)} ${esc(p.vorname)}<span class="pnr">${p.nr ? 'Nr. ' + esc(p.nr) : ''}</span></span></li>`).join('') : '<li><span>Noch keine Personen erfasst.</span></li>'; return; }
  $('#pHint').textContent = l.some(p => p.muster) ? 'Musterdaten – bitte durch eure Leute ersetzen. Die Liste gilt für alle Geräte.' : 'Gilt für alle Geräte. Beim Trupp erfassen werden die Namen vorgeschlagen; der QR-Code kann Name oder Nummer enthalten.';
  ul.innerHTML = l.length ? l.map(p => `<li><span class="pn"><span class="pr">${esc(p.rang || '')}</span>${esc(p.name)} ${esc(p.vorname)}<span class="pnr">${p.nr ? 'Nr. ' + esc(p.nr) : ''}</span></span><button type="button" class="ghost" data-pe="${esc(p.id)}">Bearbeiten</button><button type="button" class="ghost" data-pd="${esc(p.id)}">Löschen</button></li>`).join('') : '<li><span>Noch keine Personen erfasst.</span></li>';
  $('#pfAdd').textContent = pEdit ? 'Speichern' : 'Hinzufügen';
}
function savePers(list) { BE.putSettings({ ...S.settings, personal: list }); }
$('#pfAdd').onclick = () => {
  if (!need('einstellungen', 'Einstellungen der App')) return;
  const v = $('#pfV').value.trim(), n = $('#pfN').value.trim(), r = $('#pfR').value.trim(), nr = $('#pfNr').value.trim();
  if (!v || !n) { $('#pHint').textContent = 'Vorname und Name sind nötig.'; return; }
  const l = personal().map(p => ({ ...p }));
  if (nr && l.some(p => p.nr === nr && p.id !== pEdit)) { $('#pHint').textContent = `Die Nummer ${nr} ist schon vergeben.`; return; }
  if (pEdit) { const p = l.find(x => x.id === pEdit); Object.assign(p, { vorname: v, name: n, rang: r, nr, muster: false }); }
  else l.push({ id: uid(), vorname: v, name: n, rang: r, nr });
  l.sort((a, b) => (a.name + a.vorname).localeCompare(b.name + b.vorname, 'de'));
  pEdit = null; ['#pfV', '#pfN', '#pfR', '#pfNr'].forEach(x => $(x).value = ''); savePers(l); setTimeout(renderPers, 50);
};
$('#pList').addEventListener('click', e => {
  const ed = e.target.closest('[data-pe]'), dl = e.target.closest('[data-pd]');
  if ((ed || dl) && !need('einstellungen', 'Einstellungen der App')) return;
  if (ed) { const p = personal().find(x => x.id === ed.dataset.pe); if (!p) return; pEdit = p.id; $('#pfV').value = p.vorname; $('#pfN').value = p.name; $('#pfR').value = p.rang || ''; $('#pfNr').value = p.nr || ''; $('#pfV').focus(); renderPers(); }
  if (dl) { const p = personal().find(x => x.id === dl.dataset.pd); if (!p) return; confirmBox('Person löschen?', `${p.rang || ''} ${p.name} ${p.vorname} wird aus dem Personalstamm entfernt.`, () => { savePers(personal().filter(x => x.id !== p.id)); setTimeout(renderPers, 50); }); }
});
function renderAdList() {}
$('#bAdmin').onclick = () => !may('einstellungen') ? nope('Einstellungen der App') : unlockAdmin();


/* ---------- Namensvorschläge aus dem Personalstamm ---------- */
function persMatches(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const words = q.split(/\s+/);
  return personal().map(p => {
    const nr = String(p.nr || '').toLowerCase(), hay = `${p.vorname} ${p.name} ${p.vorname}`.toLowerCase();
    let score = -1;
    if (nr && nr === q) score = 100; else if (nr && nr.startsWith(q)) score = 80;
    else if (words.every(w => hay.split(' ').some(x => x.startsWith(w)))) score = 60;
    else if (words.every(w => hay.includes(w))) score = 40;
    return { p, score };
  }).filter(x => x.score >= 0).sort((a, b) => b.score - a.score || (b.score === 80 ? String(a.p.nr).localeCompare(String(b.p.nr), 'de', { numeric: true }) : pName(a.p).localeCompare(pName(b.p), 'de'))).slice(0, 6).map(x => x.p);
}
function showSugg(inp) {
  const box = inp.parentElement.querySelector('.sugg'); if (!box) return;
  if (inp.readOnly) { box.hidden = true; return; }
  const m = persMatches(inp.value);
  if (!m.length || m.some(p => pName(p) === inp.value.trim()) && m.length === 1) { box.hidden = true; return; }
  const busy = p => { const t = S.teams.find(t => t.id !== editId && !t.hidden && t.status !== 'draussen' && t.members.some(x => x.name.trim().toLowerCase() === pName(p).toLowerCase())); return t ? t.nr : null; };
  box.innerHTML = m.map((p, i) => { const b = busy(p); return `<button type="button" class="${i ? '' : 'first'}${b ? ' busy' : ''}" data-pn="${esc(pName(p))}"><span class="sr">${esc(p.rang || '')}</span>${esc(p.name)} ${esc(p.vorname)}${b ? `<small class="sb">in Trupp ${esc(b)}</small>` : ''}<span class="snr">${p.nr ? 'Nr. ' + esc(p.nr) : ''}</span></button>`; }).join('');
  box.hidden = false;
}
function pickSugg(inp, name) {
  inp.value = name; const box = inp.parentElement.querySelector('.sugg'); if (box) box.hidden = true;
  const idx = +inp.name.slice(1), nxt = $('#fTeam').elements['n' + (idx + 1)];
  if (nxt && !nxt.value) nxt.focus(); else inp.blur();
}
for (let i = 0; i < 3; i++) {
  const inp = $('#fTeam').elements['n' + i], box = inp.parentElement.querySelector('.sugg');
  inp.addEventListener('input', () => showSugg(inp));
  inp.addEventListener('focus', () => showSugg(inp));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !box.hidden) { const b = box.querySelector('button'); if (b) { e.preventDefault(); pickSugg(inp, b.dataset.pn); } } if (e.key === 'Escape') box.hidden = true; });
  inp.addEventListener('blur', () => setTimeout(() => {
    box.hidden = true;
    const v = inp.value.trim(), byNr = personal().find(p => p.nr && p.nr === v); if (byNr) inp.value = pName(byNr);
  }, 180));
  box.addEventListener('pointerdown', e => { const b = e.target.closest('[data-pn]'); if (b) { e.preventDefault(); pickSugg(inp, b.dataset.pn); } });
  box.addEventListener('click', e => { const b = e.target.closest('[data-pn]'); if (b) pickSugg(inp, b.dataset.pn); });
}

/* ---------- Aktionen auf der Tafel ---------- */
$('#grid').addEventListener('click', e => {
  if (e.target.closest('[data-g="add"]')) return need('trupps:bearbeiten', 'Trupps bearbeiten') && openTeam();
  const sk = e.target.closest('[data-a="stock"]'); if (sk) return need('gebaeude:bearbeiten', 'Trupps bearbeiten') && openStock(sk.closest('.card').dataset.id, 'move');
  const hd = e.target.closest('.card header');
  if (hd && !e.target.closest('[data-a="take"]') && document.body.classList.contains('compact')) { if (!may('trupps:bearbeiten')) return; const T0 = team(hd.closest('.card').dataset.id); if (T0 && T0.status !== 'draussen') openTeam(T0.id); return; }
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('.card').dataset.id, T = team(id), now = Date.now(), a = b.dataset.a;
  if (!T || !need('trupps:bearbeiten', 'Trupps bearbeiten')) return;
  if (a === 'in') eingang(T);
  else if (a === 'druck') openP(id, 'check');
  else if (a === 'arr') openP(id, 'arr');
  else if (a === 'out') confirmBox(tn(T) + ' draussen?', 'Die Überwachung für diesen Trupp wird beendet.', () => {
    const t = Date.now(); T.status = 'draussen'; T.tOut = t; clearNot(T); saveTeam(T); log(`${tn(T)} draussen nach ${dur(t - T.tIn)} Min.`); });
  else if (a === 'rz') { T.status = 'rueckzug'; saveTeam(T); log(`${tn(T)} Rückzug angetreten`); }
  else if (a === 'edit') openTeam(id);
  else if (a === 'hide') { T.hidden = true; saveTeam(T); }
  else if (a === 'take') confirmBox(`${tn(T)} übernehmen?`, `Der Trupp wird bisher von ${ownerName(T)} überwacht. Danach erscheint er unter «Meine» bei dir.`, () => {
    const alt = ownerName(T); T.by = { k: myKey(), n: who() || 'ohne Anmeldung' }; saveTeam(T); log(`${tn(T)} übernommen von ${alt} durch ${who() || 'dieses Gerät'}`); });
  else if (a === 'again') openTeam(null, id);
  else if (a === 'del') confirmBox(tn(T) + ' entfernen?', 'Der Trupp wird gelöscht, er war noch nicht im Einsatz.', () => { BE.delTeam(S.eid, id); log(`${tn(T)} gelöscht`); });
});
$('#grid').addEventListener('click', e => { const b = e.target.closest('[data-flt]'); if (!b) return; LP.set('filt', b.dataset.flt); render(); });
$('#bAdd').onclick = () => need('trupps:bearbeiten', 'Trupps bearbeiten') && openTeam();
const msg2 = t => { const m = $('#banner'); m.textContent = t; m.hidden = false; setTimeout(() => m.hidden = true, 4000); };
/* Knopf «Lage per QR-Code teilen» entfernt (Bastian 2026-12-26): Lage sehen Einsatzleiter, FU und ELW-TV direkt,
   Aussenstehende über «Einsatzdaten teilen». Schon verschickte Links (lage.html) laufen weiter, bis der Einsatz abgeschlossen ist. */
/* öffentliche Lage nachführen, nur noch für früher geteilte Links */
let lastPub = '', pubT = null;
function publishLage() {
  const k = S.meta.shareK; if (!k || !BE.putPublic || !S.eid) return;
  const d = { title: S.meta.ereignis || '', ort: S.meta.ort || '', floors: floors(), closed: !!S.meta.closed,
    teams: S.teams.filter(t => !t.hidden && t.status !== 'draussen').map(t => ({ nr: String(t.nr || ''), stock: t.stock || '', status: t.status, rett: !!t.rett, ...(t.vb ? { vb: true } : {}), ...(mayIs(t) ? { may: true } : {}), tIn: t.tIn || null, ic: aufKeys(t), not: t.inNot || null })) };
  const js = JSON.stringify(d); if (js === lastPub) return; lastPub = js;
  clearTimeout(pubT); pubT = setTimeout(() => BE.putPublic(k, { ...d, upd: Date.now() }), 400);
}
$('#bXClose').onclick = () => $('#dX').close();
$('#bView').onclick = () => { const o = ['kompakt', 'mini', 'gross'], v = LP.get('view') || 'kompakt'; LP.set('view', o[(o.indexOf(v) + 1) % 3]); render(); };
for (const k of ['bau']) $('#fS').elements[k].addEventListener('change', e => { LP.set(k, e.target.value); render(); });
$('#bSet').onclick = openSettings;
// Schnelleintrag ins Journal (Überwacher oder wer gerade am Gerät ist); Text bleibt beim Neuzeichnen erhalten, da ausserhalb von #log
// Mikrofon (Diktat) vor «!» – wie in allen Journal-Feldern
if (window.FWDiktat) FWDiktat.attach($('#logIn'), { before: $('#logPrio'), submit: $('#fLog') });
$('#fLog').addEventListener('submit', e => {
  e.preventDefault(); const i = $('#logIn'), t = i.value.trim();
  if (!t || !S.eid || S.meta.closed || !need('trupps:bearbeiten', 'Journal-Einträge schreiben')) return;
  const pb = $('#logPrio'), pr = pb.classList.contains('on'); log(t, null, pr); i.value = ''; i.focus(); pb.classList.remove('on'); pb.setAttribute('aria-pressed', 'false');
});
// «!» = Prio-Meldung (wie in allen Journal-Feldern)
$('#logPrio').addEventListener('click', e => { const b = e.currentTarget, on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); $('#logIn').focus(); });
// Journal ein-/ausblenden (Standard: ausgeblendet, Gerät merkt sich die Wahl); Einträge werden immer geschrieben
const logShow = v => { document.body.classList.toggle('logshow', v); $('#bLog').setAttribute('aria-pressed', v ? 'true' : 'false'); };
logShow(LP.get('logshow') === true || LP.get('logshow') === '1');
$('#bLog').onclick = () => { const v = !document.body.classList.contains('logshow'); LP.set('logshow', v ? '1' : ''); logShow(v); if (v) setTimeout(() => $('.logp').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
/* Logo: im Tableau → Dashboard, im Dashboard → Startseite */
$('#bHome').onclick = () => {
  if (!isDash() && !fwRead()) return showDash();   // aktiver Einsatz: kein Dashboard zum Wechseln, Logo → Startseite
  const inside = S.teams.filter(t => t.status === 'innen' || t.status === 'rueckzug').length;
  if (!inside) { location.href = '../start/'; return; }
  confirmBox('Zur Startseite wechseln?', `Achtung: ${inside} Trupp(s) sind noch drin. Die Daten bleiben gespeichert, aber solange die Atemschutzüberwachung nicht offen ist, gibt es keine Alarme für Druckkontrolle und Rückzug.`, () => { location.href = '../start/'; });
};
$('#muteInd').onclick = () => confirmBox('Ton wieder einschalten?', 'Alarme für Druckkontrolle und Rückzug sind dann wieder hörbar.', () => { LP.set('mute', false); render(); initAudio(); beep(1); });
/* Grosse Auswahlknöpfe statt Auswahlfeld (Ton, Ansicht, Gebäude): ein Tipp wählt, das versteckte select bleibt die Quelle. */
function segSync() { document.querySelectorAll('#fS .seg').forEach(g => { const v = g.previousElementSibling.value; g.querySelectorAll('button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }); }
document.querySelectorAll('#fS select.segsel').forEach(sel => {
  const g = document.createElement('div'); g.className = 'seg'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', sel.parentNode.querySelector('.segl').firstChild.textContent.trim());
  for (const o of sel.options) { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value; b.textContent = o.textContent; b.setAttribute('role', 'radio'); g.appendChild(b); }
  g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || sel.value === b.dataset.v) return; sel.value = b.dataset.v; sel.dispatchEvent(new Event('change')); segSync(); });
  sel.after(g);
});
$('#fS').elements.ton.addEventListener('change', e => {
  if (e.target.value === 'an') { LP.set('mute', false); render(); initAudio(); beep(1); return; }
  e.target.value = 'an';
  confirmBox('Ton wirklich ausschalten?', 'Alarme für fällige Druckkontrollen und den Rückzug sind dann NICHT mehr hörbar – nur noch sichtbar. Oben erscheint der Hinweis «Ton aus».', () => { LP.set('mute', true); $('#fS').elements.ton.value = 'aus'; segSync(); render(); });
});
let metaT = null;
$('#meta').addEventListener('input', e => { const i = e.target.closest('[data-m]'); if (!i) return; i.classList.remove('miss'); S.meta[i.dataset.m] = i.value; clearTimeout(metaT); metaT = setTimeout(saveMeta, 700); });

function demo() {
  const now = Date.now(), m = 60000;
  const id = BE.create({ ...newMeta(), ereignis: 'Demo / Übung', ort: 'Übungsplatz', start: now - 14 * m });
  openE(id);
  const teams = [
    { id: uid(), nr: '1', kanal: 'K 12', auftrag: 'Menschenrettung, Treppenhaus links', stock: '2. OG', status: 'innen', tIn: now - 14 * m, tOut: null, hidden: false, members: [
      { name: 'Meier', p0: 300, pArr: null, readings: [{ t: now - 14 * m, p: 300 }, { t: now - 4 * m, p: 215 }] },
      { name: 'Keller', p0: 300, pArr: null, readings: [{ t: now - 14 * m, p: 300 }, { t: now - 4 * m, p: 225 }] }] },
    { id: uid(), nr: '2', kanal: 'K 12', auftrag: 'Brandbekämpfung Keller', stock: 'UG', status: 'innen', tIn: now - 6 * m, tOut: null, hidden: false, members: [
      { name: 'Huber', p0: 300, pArr: null, readings: [{ t: now - 6 * m, p: 300 }] },
      { name: 'Graf', p0: 290, pArr: null, readings: [{ t: now - 6 * m, p: 290 }] },
      { name: 'Brunner', p0: 300, pArr: null, readings: [{ t: now - 6 * m, p: 300 }] }] },
    { id: uid(), nr: '3', kanal: 'K 14', auftrag: 'Sicherungstrupp', status: 'bereit', tIn: null, tOut: null, hidden: false, members: [
      { name: 'Frei', p0: 300, pArr: null, readings: [] }, { name: 'Lenz', p0: 300, pArr: null, readings: [] }] }];
  teams.forEach(T => BE.putTeam(id, T));
  [[14, 'Trupp 1 Eingang (Funk K 12, Menschenrettung 2. OG): Meier 300, Keller 300 bar'], [6, 'Trupp 2 Eingang (Funk K 12, Brandbekämpfung Keller): Huber 300, Graf 290, Brunner 300 bar'], [4, 'Trupp 1 Druck: Meier 215, Keller 225 bar']]
    .forEach(([ago, text]) => BE.addLog(id, uid(), { t: now - ago * m, text, dev: 'Demo' }));
}

/* ================= Protokoll-Export ================= */
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/≈/g, 'ca. ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const RED = '#c8102e', INK = '#16181a', MUTE = '#5b6166', LINE = '#cfcac3';
function wrap(R, str, w, size, bold) {
  const words = clean(str).split(/\s+/); const out = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (R.w(t, size, bold) <= w || !cur) cur = t; else { out.push(cur); cur = wd; } }
  out.push(cur); return out;
}
function layout(R, W, pageH) {
  const M = 40, CW = W - 2 * M; let y = M; const now = Date.now();
  const need = h => { if (pageH && y + h > pageH - M - 20) { R.page(); y = M; return true; } return false; };
  R.img(M, y, 52, 54);
  R.t(M + 66, y + 4, 'Atemschutzüberwachung - Journal', 17, 1, INK);
  R.t(M + 66, y + 27, S.settings.org || '', 10.5, 0, MUTE);
  R.t(M + 66, y + 41, 'Erstellt ' + dt(now) + (who() ? ' von ' + who() : ''), 9, 0, MUTE);
  y += 66; R.rect(M, y, CW, 2, RED); y += 12;
  const used = S.teams.filter(t => t.tIn);
  const tEnd = used.length && used.every(t => t.tOut) ? Math.max(...used.map(t => t.tOut)) : null;
  const meta = [['Ereignis', S.meta.ereignis], ['Einsatzort', S.meta.ort], ['Atemschutzüberwacher', S.meta.asue], ...(S.meta.aso ? [['Atemschutzoffizier', S.meta.aso]] : []), ['Einsatzleiter', S.meta.el], ['Erster Eingang', dt(S.meta.start)], ['Letzter Trupp draussen', tEnd ? dt(tEnd) : '-']];
  meta.forEach((m, i) => { const x = M + (i % 2) * CW / 2, yy = y + Math.floor(i / 2) * 30; R.t(x, yy, m[0], 8, 0, MUTE); R.t(x, yy + 10, clean(m[1] || '-'), 10.5, 1, INK); });
  y += Math.ceil(meta.length / 2) * 30 + 10;
  R.t(M, y, 'Trupps', 13, 1, RED); y += 20;
  const cols = [['Nr', 24], ['Funk', 36], ['Auftrag', 112], ['Stock', 42], ['Name', 80], ['Start', 36, 1], ['Letzter', 40, 1], ['Eingang', 44, 1], ['Ausgang', 44, 1], ['Dauer', 40, 1]];
  const sc = CW / cols.reduce((a, c) => a + c[1], 0); cols.forEach(c => c[1] *= sc);
  const head = () => { let x = M; R.rect(M, y, CW, 16, '#f1efec'); cols.forEach(c => { R.t(c[2] ? x + c[1] - 4 - R.w(c[0], 8, 1) : x + 4, y + 4, c[0], 8, 1, MUTE); x += c[1]; }); y += 18; };
  head();
  if (!used.length) { R.t(M + 4, y + 2, 'Kein Trupp im Einsatz erfasst.', 9.5, 0, MUTE); y += 18; }
  for (const T of [...used].sort((a, b) => a.tIn - b.tIn)) {
    const last = T.members.map(m => m.readings.length ? m.readings[m.readings.length - 1].p : m.p0);
    const auf = wrap(R, (T.runde > 1 ? T.runde + '. Einsatz - ' : '') + (T.vb ? 'VB-Atemschutz' + (aufText(T) ? ' - ' : '') : '') + (T.rett && !/rettungstrupp/i.test(T.auftrag || '') ? 'Rettungstrupp' + (T.auftrag ? ' - ' : '') : '') + (aufText(T) || (T.rett || T.vb ? '' : '-')) + (eqIcons(T).length ? ' [' + eqIcons(T).map(e => e.s).join(', ') + ']' : ''), cols[2][1] - 8, 9, 0);
    const rh = 13, h = Math.max(T.members.length, auf.length) * rh + 6;
    if (need(h)) head();
    const v = [clean(T.nr), clean(T.kanal || '-'), 0, wrap(R, T.stock || '-', cols[3][1] - 8, 9, 0)[0], 0, 0, 0, hm(T.tIn), T.tOut ? hm(T.tOut) : 'drin', T.tOut ? dur(T.tOut - T.tIn) : '-'];
    let x = M;
    cols.forEach((c, ci) => {
      if (ci === 2) auf.forEach((l, li) => R.t(x + 4, y + 4 + li * rh, l, 9, 0, INK));
      else if (ci === 4) T.members.forEach((m, mi) => R.t(x + 4, y + 4 + mi * rh, clean(m.name), 9, 0, INK));
      else if (ci === 5 || ci === 6) T.members.forEach((m, mi) => { const s = String(ci === 5 ? p0t(m) : (m.readings.length > 1 ? last[mi] : p0t(m))); R.t(x + c[1] - 4 - R.w(s, 9, ci === 6), y + 4 + mi * rh, s, 9, ci === 6, INK); });
      else { const s = v[ci]; R.t(c[2] ? x + c[1] - 4 - R.w(s, 9, ci === 0) : x + 4, y + 4, s, 9, ci === 0, INK); }
      x += c[1];
    });
    y += h; R.rect(M, y, CW, .7, LINE); y += 2;
  }
  y += 16; need(40); R.t(M, y, 'Chronologie', 13, 1, RED); y += 20;
  const ev = [...S.log].sort((a, b) => a.t - b.t);
  if (!ev.length) { R.t(M, y, 'Keine Einträge.', 9.5, 0, MUTE); y += 16; }
  for (const l of ev) {
    const lines = wrap(R, l.text + (l.dev ? ' (' + l.dev + ')' : ''), CW - 62, 9.5, 0); need(lines.length * 13 + 4);
    const pc = (window.FWPlattform ? FWPlattform.prio() : { bg: '#ffe600', ink: '#16181a' });   // Prio-Meldung: in der Prio-Farbe hinterlegt, fett
    if (l.prio) R.rect(M + 59, y - 1, CW - 59, lines.length * 13 + 2, pc.bg);
    R.t(M, y, hms(l.t), 9.5, 1, MUTE); lines.forEach((ln, i) => R.t(M + 62, y + i * 13, ln, 9.5, !!l.prio, l.prio ? pc.ink : INK)); y += lines.length * 13 + 4;
  }
  return y + 10 + M;
}
function logoData() {
  const img = $('#logo'); const c = document.createElement('canvas'); c.width = img.naturalWidth || 220; c.height = img.naturalHeight || 229;
  c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png');
}
function makePdf() {
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  let logo = null; try { logo = logoData(); } catch (e) {}
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const R = {
    w: (s, size, b) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); return doc.getStringUnitWidth(clean(s)) * size; },
    t: (x, y, s, size, b, col) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(col); doc.text(clean(s), x, y, { baseline: 'top' }); },
    rect: (x, y, w, h, col) => { doc.setFillColor(col); doc.rect(x, y, w, h, 'F'); },
    img: (x, y, w, h) => { if (logo) doc.addImage(logo, 'PNG', x, y, w, h); },
    page: () => doc.addPage()
  };
  layout(R, W, H);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(MUTE);
    doc.text(clean(`Atemschutzüberwachung - ${S.settings.org || ''}`), 40, H - 28); doc.text(`Seite ${i} / ${n}`, W - 40, H - 28, { align: 'right' }); }
  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}
function makePng() {
  return new Promise(res => {
    const W = 620, SC = 2, FONT = 'Helvetica, Arial, sans-serif', logo = $('#logo');
    const mc = document.createElement('canvas').getContext('2d');
    const w = (s, size, b) => { mc.font = `${b ? 'bold ' : ''}${size}px ${FONT}`; return mc.measureText(clean(s)).width; };
    const H = Math.ceil(layout({ w, t() {}, rect() {}, img() {}, page() {} }, W, 0));
    const cv = document.createElement('canvas'); cv.width = W * SC; cv.height = H * SC; const c = cv.getContext('2d');
    c.scale(SC, SC); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.textBaseline = 'top';
    layout({ w,
      t: (x, y, s, size, b, col) => { c.font = `${b ? 'bold ' : ''}${size}px ${FONT}`; c.fillStyle = col; c.fillText(clean(s), x, y); },
      rect: (x, y, ww, h, col) => { c.fillStyle = col; c.fillRect(x, y, ww, h); },
      img: (x, y, ww, h) => { try { c.drawImage(logo, x, y, ww, h); } catch (e) {} }, page() {} }, W, 0);
    cv.toBlob(b => res(b), 'image/png');
  });
}
function fname(ext) {
  const d = new Date(S.meta.start || Date.now());
  const slug = clean(S.meta.ereignis || '').replace(/[^A-Za-z0-9äöüÄÖÜ]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return `ASUE-Journal_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${slug ? '_' + slug : ''}.${ext}`;
}
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
    try { await navigator.share({ files: [file], title: name }); return 'geteilt'; }
    catch (e) { if (e && e.name === 'AbortError') return 'abgebrochen'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return 'gespeichert';
}
function msg(t, ok) { const m = $('#msg'); m.style.color = ok ? 'var(--ok)' : ''; m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 5000); }
async function exportAs(kind) {
  if (!S.log.length && !S.teams.some(t => t.tIn)) return msg('Noch nichts zu exportieren.');
  { const req = [['ereignis', 'Ereignis'], ['ort', 'Einsatzort'], ['asue', 'Atemschutzüberwacher'], ['el', 'Einsatzleiter']];
    const miss = req.filter(([k]) => !String(S.meta[k] || '').trim());
    document.querySelectorAll('#meta [data-m]').forEach(i => i.classList.toggle('miss', miss.some(([k]) => k === i.dataset.m)));
    if (miss.length) { const first = document.querySelector(`#meta [data-m="${miss[0][0]}"]`); if (first) first.focus();
      const m = $('#msg'); m.style.color = ''; m.textContent = 'Bitte ausfüllen: ' + miss.map(x => x[1]).join(', '); return; } }
  try {
    let blob;
    if (kind === 'pdf') { if (!window.jspdf) return msg('PDF-Modul nicht geladen. App einmal mit Internet öffnen, dann klappt es auch offline.'); blob = makePdf(); }
    else blob = await makePng();
    const r = await deliver(blob, fname(kind));
    if (r !== 'abgebrochen') { msg((kind === 'pdf' ? 'PDF ' : 'Foto ') + r + '.', true); log('Journal als ' + (kind === 'pdf' ? 'PDF' : 'Foto') + ' exportiert'); }
  } catch (e) { msg('Export fehlgeschlagen: ' + (e && e.message || e)); }
}
$('#bPdf').onclick = () => need('export', 'Journal exportieren') && exportAs('pdf');



/* ================= Dashboard ================= */
const isDash = () => document.body.classList.contains('dashmode');
function showDash() { document.body.classList.add('dashmode'); renderDash(); scrollTo(0, 0); }
function showBoard() { document.body.classList.remove('dashmode'); scrollTo(0, 0); render(); }
function renderDash() {
  const FW = fwRead(), fwKey = FW && 'fw-' + FW.t;
  const run = S.list.filter(e => !e.closed).sort((a, b) => (b.fw === fwKey) - (a.fw === fwKey) || (b.start || b.created) - (a.start || a.created));
  const done = S.list.filter(e => e.closed && !(window.FWStatus && FWStatus.verborgen(e.fw)));   // archivierte nur mit Recht; laufende nie ausblenden
  const inside = S.teams.filter(t => t.status === 'innen' || t.status === 'rueckzug').length;
  $('#dRun').innerHTML = run.length ? run.map(e => `<div class="rc${fwKey && e.fw === fwKey ? ' fwe' : ''}" data-open="${esc(e.id)}">
      <small>Laufender Einsatz${fwKey && e.fw === fwKey ? ' · aktiver Einsatz' : ''}</small><b>${esc(e.ereignis || 'Ohne Bezeichnung')}</b>
      <div class="info">${[e.ort && esc(e.ort), e.el && 'EL ' + esc(e.el), 'seit ' + dt(e.start || e.created), e.id === S.eid ? (inside ? inside + ' Trupp(s) drin' : 'kein Trupp drin') : ''].filter(Boolean).join(' · ')}</div>
      <div class="bb"><button data-open="${esc(e.id)}">Zum Einsatztableau →</button><button class="sec" data-pdf="${esc(e.id)}">Einsatzdaten &amp; PDF</button><button class="sec" data-close="${esc(e.id)}">Abschliessen</button></div></div>`).join('')
    : '<div class="rcempty">Kein laufender Einsatz. Links einen neuen Einsatz eröffnen oder auf der Startseite einen Einsatz generieren.</div>';
  $('#dBackup').hidden = !(BE && BE.exportAll); $('#dImport').hidden = !(BE && BE.importAll);
  // Mit Synchronisation stehen abgeschlossene Einsätze nur noch im Einsatzarchiv (Bastian 2026-12-28). Nur auf diesem Gerät (ohne Sync): Liste bleibt.
  if (!(BE && BE.exportAll)) { $('#dList').innerHTML = '<li><span class="mute">Abgeschlossene Einsätze stehen nur noch im <a href="../archiv/">Einsatzarchiv →</a></span></li>'; $('#dListH').textContent = 'Abgeschlossene Einsätze'; return; }
  $('#dList').innerHTML = done.length ? done.map(e => `<li><div><b>${esc(e.ereignis || 'Ohne Bezeichnung')}</b><span>${dt(e.start || e.created)}${e.ort ? ' · ' + esc(e.ort) : ''}</span></div>
    <span class="tag">Abgeschlossen</span><button data-pdf="${esc(e.id)}">PDF</button><button data-open="${esc(e.id)}">Öffnen</button></li>`).join('') : '<li><span>Noch keine abgeschlossenen Einsätze.</span></li>';
}
$('#dRun').addEventListener('click', e => dashClick(e));
$('#dList').addEventListener('click', e => dashClick(e));
function dashClick(e) {
  const pd = e.target.closest('[data-pdf]');
  if (pd) { e.stopPropagation(); if (pd.dataset.pdf !== S.eid) openE(pd.dataset.pdf); $('#msg').textContent = ''; setTimeout(() => $('#dX').showModal(), 150); return; }
  const c = e.target.closest('[data-close]');
  if (c) {
    if (!need('einsatz', 'Einsatz eröffnen und abschliessen')) return;
    if (c.dataset.close === S.eid) return $('#bClose').click();
    const ein = S.list.find(x => x.id === c.dataset.close); if (!ein) return;
    const { id, ...meta } = ein;
    confirmBox('Einsatz abschliessen?', `«${ein.ereignis || 'Ohne Bezeichnung'}» vom ${dt(ein.start || ein.created)} wird archiviert. Du kannst ihn jederzeit wieder öffnen und das Journal exportieren.`, () => {
      BE.putMeta(id, { ...newMeta(), ...meta, closed: true, end: meta.end || Date.now() });
      BE.addLog(id, uid(), { t: Date.now(), text: 'Einsatz abgeschlossen', dev: who() || '' });
    });
    return;
  }
  const b = e.target.closest('[data-open]'); if (!b) return; if (b.dataset.open !== S.eid) openE(b.dataset.open); showBoard(); }
/* Neuer Einsatz: gemeinsames Fenster wie auf der Startseite (Bezeichnung, Adresse, Einsatzleiter) */
$('#dNew').onclick = async () => {
  if (!need('einsatz', 'Einsatz eröffnen und abschliessen')) return;
  const r = await window.FWForm.open({ app: 'Atemschutzüberwachung' }); if (!r) return;
  const hit = r.fw && S.list.find(e => e.fw === r.fw && !e.closed);
  if (hit) { openE(hit.id); showBoard(); return; }
  const meta = { ...newMeta(), ereignis: r.bez, ort: r.adr, el: r.el, ...(r.fw ? { fw: r.fw } : {}) };
  const go = () => { const id = BE.create(meta); openE(id); log('Einsatz eröffnet: ' + meta.ereignis); showBoard(); setTimeout(() => atemNamen(id, meta.fw), 500); };
  if (S.teams.some(t => t.status === 'innen' || t.status === 'rueckzug')) confirmBox('Neuen Einsatz starten?', 'Im geöffneten Einsatz sind noch Trupps drin. Der Einsatz bleibt gespeichert und ist im Dashboard weiter erreichbar.', go);
  else go();
};
$('#dBackup').onclick = async () => { $('#eMsg').textContent = ''; await $('#bBackup').onclick(); $('#dMsg').textContent = $('#eMsg').textContent; };
$('#dImport').onclick = () => $('#fImport').click();
$('#fImport').addEventListener('change', () => setTimeout(() => { $('#dMsg').textContent = $('#eMsg').textContent; }, 300));

/* ================= Einsatz von der Startseite ================= */
function fwRead() { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } }
let fwSynced = false;
function renderFw() {
  const el = $('#fwbar'), FW = fwRead(), on = FW && S.meta.fw === 'fw-' + FW.t;
  // nur über den roten Hinweis «Trupps noch drin» kommt man in einen anderen Einsatz: immer sichtbar zurück
  const fremd = FW && S.eid && !on && S.meta.created;
  el.classList.toggle('fremd', !!fremd);
  if (fremd) { el.hidden = false; el.innerHTML = `<span>Anderer Einsatz: <b>${esc(S.meta.ereignis || 'Ohne Bezeichnung')}</b></span> <button type="button" id="bFwBack">Zurück zu «${esc(FW.bez)}»</button>`; return; }
  el.hidden = !on; if (!on) return;
  el.innerHTML = `<b>${esc(FW.bez)}</b> · ${esc(FW.adr)} · EL ${esc(FW.el)}`;
  // Änderungen auf der Startseite übernehmen (einmal pro Start)
  if (!fwSynced && S.meta.created) { fwSynced = true;
    if (S.meta.ereignis !== FW.bez || S.meta.ort !== FW.adr || S.meta.el !== FW.el) { S.meta.ereignis = FW.bez; S.meta.ort = FW.adr; S.meta.el = FW.el; saveMeta(); } }
}

/* Neuer Einsatz auf einem anderen Gerät eröffnet → Hinweis mit «Öffnen» */
function newFromOther(add) {
  if (SY.mode !== 'cloud' || !add.length) return;
  setTimeout(() => showNewE(add), 1500); // eigene neue Einsätze sind bis dahin geöffnet und werden übersprungen
}
function showNewE(add) {
  if (fwRead()) return;   // der Einsatzleiter gibt den Einsatz vor: kein Wechseln über diesen Hinweis
  const e = add.find(x => !x.closed && x.id !== S.eid && Date.now() - (x.created || 0) < 3600000); if (!e) return;
  let b = $('#newE');
  if (!b) { b = document.createElement('div'); b.id = 'newE'; b.className = 'banner'; b.style.cssText = 'display:flex;gap:10px;align-items:center;justify-content:space-between';
    $('#banner').after(b); }
  b.innerHTML = `<span>Neuer Einsatz auf anderem Gerät: <b>${esc(e.ereignis || 'Ohne Bezeichnung')}</b></span><span><button data-o>Öffnen</button> <button data-x>✕</button></span>`;
  b.hidden = false;
  b.querySelector('[data-o]').onclick = () => { openE(e.id); b.hidden = true; showBoard(); };
  b.querySelector('[data-x]').onclick = () => { b.hidden = true; };
}

/* ================= Trupps in einem anderen Einsatz =================
   Mit aktivem Einsatz zeigt die Atemschutzüberwachung nur diesen. Sind in einem anderen offenen Einsatz noch Trupps drin
   (z. B. der Einsatzleiter hat den Einsatz gewechselt), dürfen sie nie unbemerkt verschwinden: roter Hinweis mit «Anzeigen». */
function fwEid() { const FW = fwRead(), key = FW && 'fw-' + FW.t; const e = key && (S.list || []).find(x => x.fw === key && !x.closed); return e ? e.id : null; }
async function andere() {
  const FW = fwRead(); if (!FW || !BE || !BE.teamsOf) return;
  const drin = T => T.status === 'innen' || T.status === 'rueckzug';
  const fw = fwEid(), res = [];
  // alle offenen Einsätze ausser dem angezeigten (auch der aktive, wenn gerade ein anderer angezeigt wird)
  for (const e of (S.list || []).filter(x => !x.closed && x.id !== S.eid)) {
    let n = 0; try { n = (await BE.teamsOf(e.id)).filter(drin).length; } catch (x) { continue; }
    if (n) res.push({ e, n });
  }
  let b = $('#altE');
  if (!b) { b = document.createElement('div'); b.id = 'altE'; b.className = 'banner alt'; $('#banner').after(b);
    b.addEventListener('click', ev => { const o = ev.target.closest('[data-alt]'); if (o) { openE(o.dataset.alt); showBoard(); setTimeout(andere, 300); } }); }
  const zeigen = res.filter(r => r.e.id !== S.eid);
  b.hidden = !zeigen.length;
  b.innerHTML = zeigen.map(r => `<div><span><b>Achtung:</b> Im ${r.e.id === fw ? 'aktiven ' : ''}Einsatz «${esc(r.e.ereignis || 'Ohne Bezeichnung')}» ${r.n === 1 ? 'ist noch 1 Trupp' : 'sind noch ' + r.n + ' Trupps'} drin. Alarme für Druckkontrolle und Rückzug gibt es nur, solange dieser Einsatz angezeigt wird.</span><button type="button" data-alt="${esc(r.e.id)}">Anzeigen</button></div>`).join('');
}
$('#fwbar').addEventListener('click', e => { if (!e.target.closest('#bFwBack')) return; const id = fwEid(); if (id) { openE(id); showBoard(); setTimeout(andere, 300); } });

/* ================= Start ================= */
let started = false;
// Aus Einstellungen › Muster / Demo: ?muster=demo legt einmal einen Demo-Einsatz an
const muDemo = new URLSearchParams(location.search).get('muster') === 'demo';
if (muDemo) try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
function start() {
  if (started) return; started = true;
  if (muDemo) setTimeout(() => { if (need('einsatz', 'Einsatz eröffnen und abschliessen')) { demo(); msg('Demo-Einsatz angelegt'); } }, 1200);
  BE.watchSettings(s => { S.settings = { ...DEF, ...s }; render(); });
  BE.watchStamm(d => { S.stamm = d; render(); renderPers(); });
  const FW = fwRead(), key = FW && 'fw-' + FW.t;
  let linked = !FW;
  if (FW) showBoard(); else showDash();
  $('#bList').hidden = !!FW;   // der Einsatzleiter gibt den Einsatz vor (Bastian 2026-12-23): mit aktivem Einsatz kein Dashboard zum Wechseln
  if (FW) { setTimeout(andere, 4000); setInterval(andere, 30000); }
  // Einsatz von der Startseite: passenden ASÜ-Einsatz öffnen oder einmalig anlegen
  const link = (l, final) => {
    if (linked) return;
    const hit = l.find(e => e.fw === key);
    if (hit) { linked = true; if (S.eid !== hit.id) openE(hit.id); return; }
    if (final) { linked = true; const id = BE.create({ ...newMeta(), ereignis: FW.bez, ort: FW.adr, el: FW.el, fw: key }); openE(id); log('Einsatz von der Startseite übernommen'); setTimeout(() => atemNamen(id, key), 500); }
  };
  let known = null;
  BE.watchList((l, fromCache) => {
    S.list = l; renderList(); if (FW && !fromCache) { clearTimeout(andere.t); andere.t = setTimeout(andere, 2000); }
    if (!fromCache) { if (known) newFromOther(l.filter(e => !known.has(e.id))); known = new Set(l.map(e => e.id)); }
    if (FW) { link(l, SY.mode === 'local' || !fromCache); return; }
    if (!S.eid && !muDemo) { const want = LP.get('eid'); const hit = l.find(e => e.id === want && !e.closed) || l.find(e => !e.closed); if (hit) openE(hit.id); }

  });
  // ohne Antwort vom Server: offline nach 2.5 s lokal anlegen, online bis 15 s auf die Einsatzliste warten (sonst entstehen doppelte Einsätze)
  if (FW) { setTimeout(() => { if (!navigator.onLine) link(S.list || [], true); }, 2500); setTimeout(() => link(S.list || [], true), 15000); }
  render();
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await BE.login(f.elements.email.value.trim(), f.elements.pw.value); }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung – für die erste Anmeldung braucht es Internet.' : 'Anmeldung fehlgeschlagen (E-Mail oder Passwort falsch).'; }
});
// Einsätze, die ohne Synchronisation nur auf diesem Gerät entstanden sind (letzte 14 Tage), hochladen
async function nachreichen() {
  if (SY.mode !== 'cloud' || !BE.uebernehmen || (window.FWDemo && (FWDemo.on || FWDemo.mods))) return;
  let db = null; try { db = JSON.parse(localStorage.getItem('asue-db-v1')); } catch (e) {}
  if (!db || !db.einsaetze) return;
  for (const [id, e] of Object.entries(db.einsaetze)) {
    if (!e || !e.meta || Date.now() - (e.meta.created || 0) > 14 * 86400000) continue;
    try { if (await BE.uebernehmen(id, e)) banner('Ein Einsatz, der nur auf diesem Gerät lag, wurde nachträglich abgeglichen.'); delete db.einsaetze[id]; localStorage.setItem('asue-db-v1', JSON.stringify(db)); } catch (x) {}
  }
}
async function boot() {
  render(); setInterval(tick, 1000);
  const fb = CFG.firebase;
  if (fb && fb.apiKey) {
    try {
      BE = await CloudBackend(fb); SY.mode = 'cloud';
      BE.onUser(u => { SY.user = u; $('#login').classList.toggle('show', !u); renderSync(); if (u) { start(); nachreichen(); } else if (started) location.reload(); });
      return;
    } catch (e) {
      banner('Synchronisation nicht verfügbar (App wurde auf diesem Gerät noch nie mit Internet geöffnet). Vorerst nur auf diesem Gerät – bei Internet die App neu öffnen, dann wird alles nachgereicht.');
    }
  }
  BE = LocalBackend(); SY.mode = 'local'; start();
}
boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
