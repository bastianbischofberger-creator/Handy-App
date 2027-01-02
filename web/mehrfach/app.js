/* Mehrfachereignisse – Feuerwehr RTL
   Offline-fähige Web-App (Vorbild: Atemschutzüberwachung) mit optionaler Synchronisation über Firebase. */
(function () {
'use strict';
const VERSION = '0.33.0';
const CFG = window.MF_CONFIG || {};
const FB_VERSION = '10.12.2';

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const hm = t => { if (!t) return '–'; const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const tagD = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };  // Datum nur, wenn nicht von heute
const hms = t => { const d = new Date(t); return hm(t) + ':' + pad(d.getSeconds()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const dt = t => t ? dmy(t) + ' ' + hm(t) : '–';
const durH = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
const durTot = ms => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return d ? `${d} ${d === 1 ? 'Tag' : 'Tage'}${h ? ' ' + h + ' h' : ''}` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const since = t => { const m = Math.max(0, Math.floor((Date.now() - t) / 60000)); return Math.floor(m / 60) + ':' + pad(m % 60); };
// Nur echte Bild-Daten (data:image/…) als Bildquelle zulassen
const imgSrc = d => /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(d || '')) ? String(d) : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const set = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== String(v)) e.textContent = v; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const SVGX = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" style="width:16px;height:16px"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const SVGF = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="#c8102e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>';

/* Geräte-Einstellungen (nur dieses Gerät) */
const LP = (() => {
  let o = {}; try { o = JSON.parse(localStorage.getItem('mf-prefs')) || {}; } catch (e) {}
  return { get: k => o[k], set: (k, v) => { o[k] = v; try { localStorage.setItem('mf-prefs', JSON.stringify(o)); } catch (e) {} } };
})();

/* ---------- Grunddaten ---------- */
const RAENGE = ['Soldat', 'Uof', 'Of'];
const MUSTER_P = [['Peter', 'Muster', 'Of', 'Einsatzleiter'], ['Anna', 'Beispiel', 'Of', 'Führungsunterstützung'], ['Lukas', 'Keller', 'Uof', 'Gruppenführer'], ['Sandra', 'Huber', 'Soldat', 'Maschinistin'],
  ['Reto', 'Brunner', 'Uof', 'Gruppenführer'], ['Marco', 'Graf', 'Soldat', ''], ['Nadine', 'Frei', 'Soldat', ''], ['Daniel', 'Lenz', 'Soldat', 'Motorsäge'], ['Patrick', 'Koch', 'Uof', ''], ['Simon', 'Weber', 'Soldat', ''],
  ['Michael', 'Schmid', 'Soldat', ''], ['Laura', 'Baumann', 'Soldat', '']];
const MUSTER_M = [['TLF', 'TLF', 'Tanklöschfahrzeug'], ['Pionier', 'Pionier', 'Pionierfahrzeug'], ['MTF 1', 'MTF', 'Mannschaftstransport'], ['MTF 2', 'MTF', 'Mannschaftstransport'], ['Kdo-Fz', 'Kdo-Fz', 'Kommandofahrzeug'],
  ['Wassersauger 1', 'Wassersauger', ''], ['Wassersauger 2', 'Wassersauger', ''], ['Tauchpumpe 1', 'Tauchpumpe', ''], ['Tauchpumpe 2', 'Tauchpumpe', ''], ['Motorsäge 1', 'Motorsäge', ''], ['Motorsäge 2', 'Motorsäge', ''], ['Notstromaggregat', 'Notstromaggregat', '']];
const DEF = {
  org: CFG.feuerwehr || 'Feuerwehr Rheineck-Thal-Lutzenberg',
  arten: 'Baum / Äste, Wasser im Gebäude, Dach / Fassade, Strasse blockiert, Ölspur, Technische Hilfe',
  personal: MUSTER_P.map(([v, n, r, f], i) => ({ id: 'mp' + i, vorname: v, name: n, rang: r, fkt: f, muster: true })),
  mittel: MUSTER_M.slice(0, 5).map(([n, g, info], i) => ({ id: 'mm' + i, name: n, gattung: g, info, muster: true })),
  geraete: MUSTER_M.slice(5).map(([n, g, info], i) => ({ id: 'mm' + (i + 5), name: n, gattung: g, info, muster: true }))
};
const QUELLEN = ['Anruf', 'E-Mail', 'Alarm', 'Andere'];
const PRIOS = [['D', 'Dringlicher Einsatz'], ['P1', 'Prio 1'], ['P2', 'Prio 2'], ['P3', 'Prio 3']];
const PRIO_L = { D: 'DRINGEND', P1: 'Prio 1', P2: 'Prio 2', P3: 'Prio 3' };
const PRIO_R = { D: 0, P1: 1, P2: 2, P3: 3 };
/* Bedeutung der Prioritäten (Bastian 2026-12-23), änderbar in Einstellungen › Stammdaten bearbeiten */
const PRIO_T = { D: 'Menschen oder Tiere in Gefahr. Sofort ausrücken.', P1: 'Grosser Schaden droht oder nimmt zu. Als Nächstes erledigen.', P2: 'Schaden vorhanden, nimmt aber nicht zu. Der Reihe nach erledigen.', P3: 'Keine Gefahr, kann warten.' };
const prioText = p => p ? ((S.settings.prioText || {})[p] || PRIO_T[p] || '') : '';
const prioHint = p => p ? `<p class="prioh"><b>${esc(p === 'D' ? 'Dringlicher Einsatz' : PRIO_L[p])}:</b> ${esc(prioText(p))}</p>` : '';
const DAUER = ['< 30 Min.', '1 h', '2 h', '> 2 h'];
const COLS = [['offen', 'Offen', '#c8102e'], ['reko', 'Reko', '#7a3db8'], ['pendent', 'Pendent', '#f2b705'], ['bew', 'In Bewältigung', '#1557c0'], ['nach', 'Nacharbeiten', '#0f766e'], ['abg', 'Abgeschlossen', '#8f969c']];
const STL = { offen: 'Offen', reko: 'Reko', pendent: 'Pendent', bew: 'In Bewältigung', nach: 'Nacharbeiten', abg: 'Abgeschlossen' };
const PINC = { offen: '#c8102e', reko: '#7a3db8', pendent: '#f2b705', disp: '#16181a', vorort: '#1557c0', nach: '#0f766e', abg: '#8f969c' };

const S = { settings: { ...DEF }, eid: null, meta: {}, A: [], res: {}, ci: {}, log: [], list: [], view: 'start', sel: null, filt: 'alle' };
const SY = { mode: 'local', pending: false, error: '', user: null };
let BE = null;
const COLLS = ['auftraege', 'res', 'log', 'checkin'];

/* ================= Speicher: nur lokal ================= */
function LocalBackend() {
  const KEY = 'mf-db-v1';
  let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!db || !db.ereignisse) db = { ereignisse: {}, settings: {} };
  let cur = null, curCb = null, listCb = null, setCb = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { SY.error = 'Speicher voll'; banner('Speicher auf diesem Gerät ist voll. Bitte Daten sichern und alte Ereignisse löschen.'); } };
  const emitList = () => listCb && listCb(Object.entries(db.ereignisse).map(([id, e]) => ({ id, ...clone(e.meta), n: Object.keys(e.auftraege || {}).length })).sort((a, b) => b.created - a.created));
  const emitCur = () => { if (!curCb) return; const e = db.ereignisse[cur]; if (!e) return curCb({ meta: {}, auftraege: [], res: [], log: [] });
    curCb({ meta: clone(e.meta), auftraege: clone(Object.values(e.auftraege)), res: clone(Object.values(e.res)), checkin: clone(Object.values(e.checkin || {})), log: clone(Object.values(e.log)).sort((a, b) => a.t - b.t) }); };
  const ch = () => { persist(); emitCur(); emitList(); };
  return {
    mode: 'local',
    has: id => !!db.ereignisse[id],
    watchSettings(cb) { setCb = cb; cb(clone(db.settings || {})); },
    watchStamm(cb) { cb(null); },
    putSettings(s) { db.settings = clone(s); persist(); setCb && setCb(clone(s)); },
    watchList(cb) { listCb = cb; emitList(); },
    open(id, cb) { cur = id; curCb = cb; emitCur(); },
    create(meta) { const id = uid(); db.ereignisse[id] = { meta: clone(meta), auftraege: {}, res: {}, log: {} }; persist(); emitList(); return id; },
    putMeta(id, meta) { if (!db.ereignisse[id]) return; db.ereignisse[id].meta = clone(meta); ch(); },
    put(id, coll, did, o) { const e = db.ereignisse[id]; if (!e) return; (e[coll] = e[coll] || {})[did] = clone(o); ch(); },
    putPublic() {},
    putAD() {},
    async alarme() { return []; },
    del(id, coll, did) { const e = db.ereignisse[id]; if (!e) return; delete e[coll][did]; ch(); },
    delEreignis(id) { delete db.ereignisse[id]; persist(); emitList(); },
    exportAll() { return clone(db); },
    importAll(o) { let n = 0;
      for (const [id, e] of Object.entries(o.ereignisse || {})) { if (!e || !e.meta) continue; const c = db.ereignisse[id];
        if (!c) db.ereignisse[id] = e; else { for (const k of COLLS) Object.assign(c[k], e[k] || {}); c.meta = { ...e.meta, ...c.meta }; } n++; }
      if (o.settings && !Object.keys(db.settings || {}).length) db.settings = o.settings;
      persist(); emitCur(); emitList(); setCb && setCb(clone(db.settings)); return n; }
  };
}

/* ================= Speicher: Firebase (offline + Sync) ================= */
async function CloudBackend(fbConfig) {
  const B = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
  const [appM, Au, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
  const app = appM.initializeApp(fbConfig, 'mehrfach');
  const auth = Au.getAuth(app);
  await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
  // Eine Anmeldung für alle Apps: Konto der anderen Apps übernehmen, bevor die Anmeldemaske entscheidet (shared/fwzugriff.js)
  if (window.FWZugriff && FWZugriff.verbinden && !(window.FWDemo && FWDemo.on)) await FWZugriff.verbinden(appM, Au).catch(() => {});
  let fs;
  try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  if (window.FWDiktat) FWDiktat.connect(F, fs);
  const E = F.collection(fs, 'mf_ereignisse');
  const fb = { F, fs };
  const fail = e => { SY.error = (e && e.code === 'permission-denied') ? 'Kein Zugriff (Firestore-Regeln prüfen)' : 'Sync-Fehler: ' + (e && (e.code || e.message)); renderSync(); };
  const w = p => p.catch(fail);
  let subs = [];
  // zuletzt gelesener Stand je Dokument: geschrieben werden nur die geänderten Felder (zwei Geräte überschreiben sich nicht)
  const last = new Map(), kopie = o => JSON.parse(JSON.stringify(o));
  const schreib = (ref, o) => { const prev = last.get(ref.path), cur = kopie(o); last.set(ref.path, cur); w(window.FWMerge ? FWMerge.schreib(F, ref, prev, cur) : F.setDoc(ref, cur)); };
  return {
    mode: 'cloud', fb,
    onUser: cb => Au.onAuthStateChanged(auth, cb),
    login: (e, p) => Au.signInWithEmailAndPassword(auth, e, p),
    logout: () => window.FWZugriff && !(window.FWDemo && FWDemo.on) ? FWZugriff.logout() : Au.signOut(auth),   // Abmelden gilt in allen Apps
    watchSettings(cb) { F.onSnapshot(F.doc(fs, 'config', 'mf_settings'), d => cb(d.exists() ? d.data() : {}), fail); },
    /* Grunddaten aus der Kachel «Einstellungen» */
    watchStamm(cb) { window.FWStamm ? FWStamm.watch(F, fs, cb) : cb(null); },
    putSettings(s) { w(F.setDoc(F.doc(fs, 'config', 'mf_settings'), clone(s))); },
    putPublic(o) { w(F.setDoc(F.doc(fs, 'mf_public', 'aktuell'), clone(o))); },
    /* Alarmdisplay (TV im Depot): laufendes Ereignis mit Aufträgen, Code und Infos */
    putAD(o) { w(F.setDoc(F.doc(fs, 'ad_state', 'mf'), clone(o))); },
    /* Einsatzjournal (App «Journal»): Tätigkeiten der Mehrfachereignisse dort mitschreiben */
    async journalInit(jid, meta) {
      const J = F.doc(fs, 'journale', jid);
      const d = await F.getDoc(J); if (!d.exists()) await F.setDoc(J, meta);
      const q = await F.getDocs(F.query(F.collection(fs, 'journale', jid, 'eintraege'), F.where('src', '==', 'mf')));
      return new Set(q.docs.map(x => x.id));
    },
    putJournal(jid, e) { w(F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', e.id), clone(e))); },
    /* Bereits erhaltene Alarme (Handy-Alarm al_alarme + Alarmdisplay ad_state/current) ab Zeitpunkt «seit» */
    async alarme(seit) {
      const out = [];
      try { const q = await F.getDocs(F.query(F.collection(fs, 'al_alarme'), F.where('t', '>=', seit), F.orderBy('t', 'desc'), F.limit(30)));
        q.docs.forEach(d => out.push({ ...d.data(), id: 'al:' + d.id, src: 'Handy-Alarm' })); } catch (e) {}
      try { const d = await F.getDoc(F.doc(fs, 'ad_state', 'current')); const v = d.exists() ? d.data() : null;
        if (v && v.t && v.t >= seit) out.push({ ...v, id: 'ad:' + v.t, src: 'Alarmdisplay' }); } catch (e) {}
      return out;
    },
    /* Offene Einsätze der Startseite / des Einsatzleiters (el_einsaetze, gleiche Regel wie «Offene Einsätze»:
       nicht geschlossen, nicht zentral geschlossen in config/fw_abschluss, Aktivität in den letzten 3 Tagen) */
    async einsaetze() {
      const [q, a] = await Promise.all([F.getDocs(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(30))),
        F.getDoc(F.doc(fs, 'config', 'fw_abschluss')).catch(() => null)]);
      return elRoh(q.docs.map(d => ({ id: d.id, ...d.data() })), a && a.exists() ? a.data() : {});
    },
    /* Laufendes Ereignis: neue Alarme + neue offene Einsätze laufend beobachten (automatische Übernahme) */
    watchEingang(seit, cb) {
      let al = [], el = [], ad = null, ab = {}; const out = () => cb([...al, ...elRoh(el, ab), ...(ad ? [ad] : [])]);
      const u = [
        F.onSnapshot(F.query(F.collection(fs, 'al_alarme'), F.where('t', '>=', seit), F.orderBy('t', 'desc'), F.limit(30)), q => { al = q.docs.map(d => ({ ...d.data(), id: 'al:' + d.id, src: 'Handy-Alarm' })); out(); }, () => {}),
        F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(30)), q => { el = q.docs.map(d => ({ id: d.id, ...d.data() })); out(); }, () => {}),
        F.onSnapshot(F.doc(fs, 'config', 'fw_abschluss'), d => { ab = d.exists() ? d.data() : {}; out(); }, () => {}),
        F.onSnapshot(F.doc(fs, 'ad_state', 'current'), d => { const v = d.exists() ? d.data() : null; ad = v && v.t && v.t >= seit ? { ...v, id: 'ad:' + v.t, src: 'Alarmdisplay' } : null; out(); }, () => {})
      ];
      return () => u.forEach(f => f());
    },
    /* übernommenen Einsatz im Einsatz-Dokument vermerken (andere Geräte übernehmen ihn dann nicht nochmals) */
    markEl(docId, o) { F.setDoc(F.doc(fs, 'el_einsaetze', docId), { mf: o }, { merge: true }).catch(() => {}); },
    async endADAlarm(ts) {
      try { const d = await F.getDoc(F.doc(fs, 'ad_state', 'current')); const v = d.exists() ? d.data() : null;
        if (!v || !v.aktiv || !ts.includes(v.t)) return false;
        await F.updateDoc(F.doc(fs, 'ad_state', 'current'), { aktiv: false, ende: Date.now() }); return true; } catch (e) { return false; }
    },
    async getAD() { const d = await F.getDoc(F.doc(fs, 'ad_state', 'mf')); return d.exists() ? d.data() : null; },
    async putFile(eid, fid, meta, parts) {
      await Promise.all(parts.map((d, i) => F.setDoc(F.doc(E, eid, 'files', fid, 'chunks', String(i).padStart(3, '0')), { d })));
      await F.setDoc(F.doc(E, eid, 'files', fid), { ...meta, n: parts.length });
    },
    async getFile(eid, fid) {
      const m = await F.getDoc(F.doc(E, eid, 'files', fid)); if (!m.exists()) return null;
      const q = await F.getDocs(F.collection(E, eid, 'files', fid, 'chunks'));
      const parts = q.docs.sort((a, b) => a.id.localeCompare(b.id)).map(d => d.data().d); if (parts.length < m.data().n) return null;
      return b64ToBlob(parts.join(''), m.data().type);
    },
    watchList(cb) { F.onSnapshot(F.query(E, F.orderBy('created', 'desc'), F.limit(60)), q => cb(q.docs.map(d => ({ id: d.id, ...d.data() }))), fail); },
    open(id, cb) {
      subs.forEach(u => u()); subs = []; last.clear();
      const merke = d => last.set(d.ref.path, kopie(d.data()));
      const st = { meta: {}, auftraege: [], res: [], log: [], checkin: [] }, p = {};
      const emit = () => { SY.pending = Object.values(p).some(Boolean); SY.error = ''; cb(st); renderSync(); };
      const o = { includeMetadataChanges: true };
      subs.push(F.onSnapshot(F.doc(E, id), o, d => { if (d.exists()) merke(d); st.meta = d.exists() ? d.data() : {}; st.missing = !d.exists() && !d.metadata.fromCache; p.m = d.metadata.hasPendingWrites; emit(); }, fail));
      for (const c of COLLS) subs.push(F.onSnapshot(F.collection(E, id, c), o, q => { q.docs.forEach(merke); st[c] = q.docs.map(d => c === 'checkin' ? { ...d.data(), id: d.id } : d.data()); if (c === 'log') st.log.sort((a, b) => a.t - b.t); p[c] = q.metadata.hasPendingWrites; emit(); }, fail));
    },
    create(meta) { const id = uid(); w(F.setDoc(F.doc(E, id), clone(meta))); return id; },
    putMeta(id, meta) { schreib(F.doc(E, id), meta); },
    put(id, coll, did, o) { schreib(F.doc(E, id, coll, did), o); },
    del(id, coll, did) { last.delete(F.doc(E, id, coll, did).path); w(F.deleteDoc(F.doc(E, id, coll, did))); },
    async hasFile(eid, fid) { return (await F.getDoc(F.doc(E, eid, 'files', fid))).exists(); },
    /* Was ohne Synchronisation nur auf diesem Gerät entstanden ist, nachträglich hochladen */
    async uebernehmen(id, e) {
      const R = F.doc(E, id); if ((await F.getDoc(R)).exists()) return false;
      for (const c of ['auftraege', 'res', 'log']) for (const [k, o] of Object.entries(e[c] || {})) await F.setDoc(F.doc(E, id, c, k), kopie(o));
      await F.setDoc(R, kopie(e.meta));
      return true;
    },
    async delEreignis(id) { for (const c of COLLS) { const q = await F.getDocs(F.collection(E, id, c)); await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); } await F.deleteDoc(F.doc(E, id)); }
  };
}

/* ---------- Anhänge: nur auf diesem Gerät (IndexedDB) ---------- */
const FILES = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('mf-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('f', mode); const r = fn(t.objectStore('f')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { put: (id, blob) => tx('readwrite', s => s.put(blob, id)), get: id => tx('readonly', s => s.get(id)), del: id => tx('readwrite', s => s.delete(id)) };
})();
/* Anhänge über die Datenbank (Stücke à ~500 KB) – alles, was angenommen wird (max. 25 MB), geht auf den Server */
const FILE_MAX = 25 * 1048576, CHUNK = 700000;
const blobToB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });
function b64ToBlob(b64, type) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: type || 'application/octet-stream' }); }
async function uploadFile(f, aid) {
  const eid = S.eid; geprueft.add(f.id);
  try { const b = await FILES.get(f.id); if (!b) return false; const s64 = await blobToB64(b), parts = [];
    for (let i = 0; i < s64.length; i += CHUNK) parts.push(s64.slice(i, i + CHUNK));
    await BE.putFile(eid, f.id, { name: f.name, type: f.type || b.type, size: f.size, aid }, parts); return true; }
  catch (e) {
    banner(`Anhang «${f.name}» noch nicht hochgeladen – er bleibt auf diesem Gerät, es wird wieder versucht.`);
    const n = (fehler.get(f.id) || 0) + 1; fehler.set(f.id, n);
    if (n < 3) setTimeout(() => { geprueft.delete(f.id); nachladen(); }, 60000);
    return false;
  }
}
/* Anhänge, die nur auf diesem Gerät liegen (Fehler beim Hochladen, früher zu gross), nachreichen */
const geprueft = new Set(), fehler = new Map();
async function nachladen() {
  if (SY.mode !== 'cloud' || !S.eid || !BE.hasFile || !navigator.onLine || !may('erfassung:bearbeiten')) return;
  const eid = S.eid;
  for (const a of [...(S.A || [])]) for (const f of (a.anh || [])) {
    if (geprueft.has(f.id)) continue; geprueft.add(f.id);
    try {
      const b = await FILES.get(f.id); if (!b || b.size > FILE_MAX || S.eid !== eid) continue;
      if (!(await BE.hasFile(eid, f.id)) && !(await uploadFile(f, a.id))) continue;
      // den Auftrag frisch holen: während des Hochladens kann er geändert oder gelöscht worden sein
      const jetzt = S.eid === eid && A(a.id), g = jetzt && (jetzt.anh || []).find(x => x.id === f.id);
      if (g && !g.cloud) { g.cloud = true; saveA(jetzt); }
    } catch (e) { geprueft.delete(f.id); }
  }
}
addEventListener('online', () => setTimeout(() => { geprueft.clear(); fehler.clear(); nachladen(); }, 3000));
let viewUrl = null;
async function openFile(f) {
  const d = $('#dFile'); $('#fvTitle').textContent = f.name; $('#fvBody').innerHTML = '<p class="hint">Lädt …</p>'; $('#fvLinks').innerHTML = ''; d.showModal();
  try {
    let b = await FILES.get(f.id).catch(() => null);
    if (!b && f.cloud && BE.getFile) { b = await BE.getFile(S.eid, f.id); if (b) FILES.put(f.id, b).catch(() => {}); }
    if (!b) { $('#fvBody').innerHTML = `<p class="err">${f.cloud ? 'Anhang ist noch nicht übertragen. Später nochmals versuchen.' : 'Dieser Anhang liegt nur auf dem Gerät, auf dem er erfasst wurde.'}</p>`; return; }
    if (viewUrl) URL.revokeObjectURL(viewUrl); viewUrl = URL.createObjectURL(b);
    const t = b.type || f.type || '';
    $('#fvBody').innerHTML = t.startsWith('image/') ? `<img src="${viewUrl}" alt="${esc(f.name)}" style="max-width:100%;border-radius:8px">`
      : t === 'application/pdf' ? `<iframe src="${viewUrl}" title="${esc(f.name)}" style="width:100%;height:65vh;border:1px solid var(--line);border-radius:8px"></iframe>` : `<p class="hint">Vorschau nicht möglich (${esc(t || 'Datei')}).</p>`;
    $('#fvLinks').innerHTML = `<a class="btn" href="${viewUrl}" target="_blank" rel="noopener">In neuem Fenster öffnen</a><a class="btn" href="${viewUrl}" download="${esc(f.name)}">Herunterladen</a>`;
  } catch (e) { $('#fvBody').innerHTML = '<p class="err">Anhang konnte nicht geladen werden.</p>'; }
}

/* ---------- Ereignis & Daten ---------- */
function openE(id) {
  S.eid = id; LP.set('eid', id);
  BE.open(id, st => {
    if (S.eid !== id) return;   // inzwischen anderes/kein Ereignis gewählt («＋ Mehrfachereignis starten»)
    /* Ereignis gibt es nicht (mehr), z. B. alte Kennung aus einem Test ohne Synchronisation → zurück zum Start */
    if (st.missing && S.eid === id) { S.eid = null; LP.set('eid', null); S.meta = {}; S.A = []; S.res = {}; S.ci = {}; S.log = []; go('start'); return; }
    /* beim App-Start nicht in einem abgeschlossenen Ereignis landen → Startfrage */
    if (S.bootId === id && st.meta && st.meta.created) { S.bootId = null; if (st.meta.closed) { S.eid = null; LP.set('eid', null); S.meta = {}; S.A = []; S.res = {}; S.ci = {}; S.log = []; go('start'); return; } }
    S.meta = st.meta || {}; S.A = st.auftraege || [];
    clearTimeout(nachladen.t); nachladen.t = setTimeout(nachladen, 2500);
    document.body.classList.toggle('eclosed', !!S.meta.closed); applyRechte(); S.res = {}; (st.res || []).forEach(r => S.res[r.id] = r);
    S.ci = {}; (st.checkin || []).forEach(c => S.ci[c.id] = c); S.log = st.log || [];
    if (S.meta.created && !S.meta.closed && !S.meta.code) { S.meta.code = newCode(); saveMeta(); }
    processCheckins(); render(); publish(); publishAD(); journalSync(); syncInbox(); exWatch(); autoWatch(); if (AUTO.roh.length) { clearTimeout(AUTO.tm); AUTO.tm = setTimeout(autoUeb, 1500); } });
}
/* Tätigkeiten ins Einsatzjournal (App «Journal») übernehmen – auch nachträglich für ältere Einträge.
   Verknüpft mit der Startseite → Journal dieses Einsatzes, sonst eigenes Journal für das Ereignis. */
const JS = { key: '', ids: null, busy: false };
const jHash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) | 0; return (h >>> 0).toString(36); };
async function journalSync() {
  if (SY.mode !== 'cloud' || !BE.journalInit || !S.eid || !S.meta.created || JS.busy) return;
  const fw = S.meta.fw, t0 = fw ? +String(fw).replace('fw-', '') : 0, jid = fw && t0 ? 'fw' + t0 : 'mf' + S.eid;
  if (JS.key !== jid) { JS.key = jid; JS.ids = null; }
  if (!JS.ids) { JS.busy = true;
    try { JS.ids = await BE.journalInit(jid, { title: S.meta.name || 'Mehrfachereignis', ort: S.meta.ort || '', el: S.meta.el || '', fu: '', start: (fw && t0) || S.meta.start || Date.now(), end: null, closed: false, createdBy: 'Mehrfachereignisse', ...(fw ? { fw } : {}) }); }
    catch (e) { JS.busy = false; JS.key = ''; return; }
    JS.busy = false; if (JS.key !== jid) return; }
  for (const l of S.log) { if (!l || !l.t || !l.text) continue;
    const id = 'mf-' + l.t + '-' + jHash(l.text); if (JS.ids.has(id)) continue; JS.ids.add(id);
    BE.putJournal(jid, { id, t: l.t, text: l.text, src: 'mf', who: l.dev === 'System' ? 'System' : 'Mehrfachereignisse' + (l.dev ? ' (' + l.dev + ')' : ''), created: l.t, ...(l.prio ? { prio: true } : {}) }); }
}
const newCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);   // 6-stellig, nicht durchprobierbar wie 4 Ziffern
/* Öffentliche Angaben für die Anmeldeseite (nur mit Synchronisation) */
let pubKey = '';
function publish() {
  if (SY.mode !== 'cloud' || !S.eid || !S.meta.created) return;
  const o = S.meta.closed ? { eid: null, t: Date.now() } : { eid: S.eid, name: S.meta.name || '', start: S.meta.start || null, org: S.settings.org || '',
  };
  const k = JSON.stringify(o); if (k === pubKey) return; pubKey = k; BE.putPublic({ ...o, t: Date.now() });
}
/* Alarmdisplay: Karte mit Aufträgen, Anmelde-Code und Infos (Laufschrift) auf dem TV im Depot */
let adKey = '';
function publishAD() {
  if (SY.mode !== 'cloud' || !BE.putAD || !S.eid || !S.meta.created) return;
  if (S.meta.closed) {            // nur vom Bildschirm nehmen, wenn genau dieses Ereignis angezeigt wird
    const k = 'closed|' + S.eid; if (k === adKey) return; adKey = k;
    BE.getAD().then(d => { if (d && d.aktiv && d.eid === S.eid) BE.putAD({ aktiv: false, eid: S.eid, t: Date.now() }); }).catch(() => {});
    return;
  }
  const o = { aktiv: true, eid: S.eid, name: S.meta.name || '', start: S.meta.start || null, org: S.settings.org || '', code: S.meta.code || '', url: ciUrl(),
    infos: (S.meta.infos || []).map(i => i.text),
    // bewusst ohne Auftragsdetails (Art, Adresse, Text): nur Nummer, Ort und Status
    A: S.A.map(a => ({ nr: a.nr, lat: a.lat ?? null, lng: a.lng ?? null, st: subOf(a), d: blinkt(a) })).sort((x, y) => x.nr - y.nr) };
  const k = JSON.stringify(o); if (k === adKey) return; adKey = k; BE.putAD({ ...o, t: Date.now() });
}
/* Anmeldungen per QR-Code verarbeiten */
const norm = s => String(s || '').trim().toLowerCase();
/* Anmeldung der Stammliste zuordnen (Name + Vorname), sonst als zusätzliche Person führen */
const ciPid = c => { const p = (S.settings.personal || []).find(p => norm(p.name) === norm(c.nachname) && norm(p.vorname) === norm(c.vorname)); return p ? p.id : 'g_' + c.id; };
function processCheckins() {
  for (const c of Object.values(S.ci)) {
    if (!c.t || !c.status) continue;
    const pid = ciPid(c), r = resOf(pid, 'p'); if (r.ciT === c.t) continue;
    const who = c.name || 'Unbekannt';
    if (c.status === 'an') {
      setRes(pid, 'p', { ciT: c.t, ...(['abwesend', 'abgetreten'].includes(r.status) ? { status: 'verfuegbar', auftrag: null } : {}) });
      log(`${who} im Depot angemeldet (QR)${c.masch ? ', Maschinist' : ''}${c.tel ? ', Tel. ' + c.tel : ''}`, 'ci-' + c.id + '-' + c.t);
    } else {
      const a = r.auftrag && A(r.auftrag);
      setRes(pid, 'p', { ciT: c.t, ...(r.status === 'verfuegbar' ? { status: 'abgetreten', auftrag: null } : {}) });
      log(`${who} hat sich abgemeldet (QR)${a ? ` – ist noch bei Auftrag ${a.nr} eingeteilt!` : ''}`, 'ci-' + c.id + '-' + c.t);
    }
  }
  for (const c of Object.values(S.ci)) if (c.rm && c.rm.id) applyReply(c);
  /* Rückruf vom Handy angefordert: einmal ins Journal (Prio), Merker in res, damit es auch ein zweites KP-Gerät nicht doppelt schreibt */
  for (const x of rrList()) if (resOf(x.pid, 'p').rrLog !== x.rr.id) {
    setRes(x.pid, 'p', { rrLog: x.rr.id });
    log(`${x.c.name || 'Unbekannt'} bittet um Rückruf${x.rr.nr ? ` (Auftrag ${x.rr.nr})` : ''}${x.c.tel ? ', Tel. ' + x.c.tel : ''}`, 'rr-' + x.rr.id, true);
  }
}
/* offene Rückruf-Anfragen (Bastian 2026-12-26): hängen als rm.rr an der letzten Handy-Meldung; «Erledigt» merkt sich res.rrOk */
const rrList = () => Object.values(S.ci).filter(c => c.status === 'an' && c.rm && c.rm.rr && c.rm.rr.id && resOf(ciPid(c), 'p').rrOk !== c.rm.rr.id)
  .map(c => ({ c, rr: c.rm.rr, pid: ciPid(c) })).sort((x, y) => (x.rr.t || 0) - (y.rr.t || 0));
/* Rückmeldungen vom Handy (Vor Ort, Reko abgeschlossen, erledigt) */
const rmSeen = new Set();
function applyReply(c) {
  const m = c.rm; if (rmSeen.has(m.id)) return; if (m.typ === 'rr') { rmSeen.add(m.id); return; }   // nur Träger einer Rückruf-Anfrage
  const a = A(m.aid); if (!a) return;
  if ((a.rms || []).includes(m.id)) { rmSeen.add(m.id); return; }
  rmSeen.add(m.id);
  const who = c.name || 'Unbekannt', pid = ciPid(c);
  a.rms = [...(a.rms || []), m.id];
  /* Fotos vom Handy als Anhang beim Auftrag speichern – damit sieht sie auch der nächste Trupp */
  const fotos = (m.fotos || (m.foto ? [m.foto] : [])).filter(Boolean);
  fotos.forEach((d, i) => {
    const fid = 'r' + m.id + '_' + i; if ((a.anh || []).some(f => f.id === fid)) return;
    const b64 = String(d).split(',')[1] || '', size = Math.round(b64.length * .75), name = `Foto ${hm(m.t)} ${who}${fotos.length > 1 ? ' ' + (i + 1) : ''}.jpg`;
    a.anh = [...(a.anh || []), { id: fid, name, type: 'image/jpeg', size, cloud: true, von: who, t: m.t }];
    const parts = []; for (let k = 0; k < b64.length; k += CHUNK) parts.push(b64.slice(k, k + CHUNK));
    if (BE.putFile) BE.putFile(S.eid, fid, { name, type: 'image/jpeg', size, aid: a.id }, parts).catch(() => {});
    FILES.put(fid, b64ToBlob(b64, 'image/jpeg')).catch(() => {});
  });
  if (fotos.length && m.typ !== 'foto') log(`Auftrag ${a.nr}: ${fotos.length} Foto${fotos.length > 1 ? 's' : ''} von ${who}`);
  if (m.typ === 'vorort') {
    if (a.status === 'reko') { if (a.reko) a.reko.vorOrt = m.t; log(`Auftrag ${a.nr}: Reko vor Ort (${who}, Handy)`); }
    else if (a.status === 'bew' && a.sub !== 'vorort') { a.sub = 'vorort'; a.tVorOrt = m.t; log(`Auftrag ${a.nr}: vor Ort tätig (${who}, Handy)`); transportFrei(a, m.t); }
  } else if (m.typ === 'lage' && a.status === 'reko') {
    a.lageReko = m.lage || ''; a.bedarf = { adf: m.adf || 0, m: m.mittel || {}, fzT: fr(m.fzT), mT: fr(m.mT) }; a.dauer = m.dauer || ''; a.lageT = m.t;
    log(`Auftrag ${a.nr}: Lagebeurteilung (${who}, Handy): ${m.lage || '–'} · Benötigt: ${bedarfText(a.bedarf) || '–'}${a.dauer ? ', ca. ' + a.dauer : ''}`);
  } else if (m.typ === 'rekoEnd' && a.status === 'reko') {
    if (m.lage != null) { a.lageReko = m.lage; a.bedarf = { adf: m.adf || 0, m: m.mittel || {}, fzT: fr(m.fzT), mT: fr(m.mT) }; a.dauer = m.dauer || ''; a.lageT = m.t; }
    rekoFertig(a, m.t, !!m.keinEinsatz, `${who}, Handy`);
  } else if (m.typ === 'anfordern') {
    /* Team nach der Reko frei: fordert beim KP einen neuen Auftrag an (Bastian 2026-12-26) */
    const ids = a.reko && (a.reko.ids || []).includes(pid) ? a.reko.ids : [pid];
    const frei = ids.filter(i => personal().some(p => p.id === i) && resOf(i, 'p').status === 'verfuegbar' && !resOf(i, 'p').wartet);
    frei.forEach(i => setRes(i, 'p', { wartet: { t: m.t, nr: a.nr } }));
    log(`${who} fordert einen neuen Auftrag an (nach Auftrag ${a.nr})${frei.length > 1 ? ` – Team: ${frei.map(resName).join(', ')}` : ''}`, 'anf-' + m.id, true);
  } else if (m.typ === 'zw' && a.status === 'bew') {
    zwischen(a, { t: m.t, text: m.text || '', adf: m.adf || 0, m: m.mittel || {}, fzT: fr(m.fzT), mT: fr(m.mT), rest: m.dauer || '', von: who });
  } else if (m.typ === 'erledigt' && a.status === 'bew') {
    finishA(a, { t: m.t, text: m.text || '', belassen: m.belassen || [], belassenFrei: m.belassenFrei || '', nach: !!m.nach, nachText: m.nachText || '', abholen: !!m.abholen, hid: 'ab_' + m.id, von: who + ', Handy', fid: 'fo_' + m.id });
  } else if (m.typ === 'text') { log(`Auftrag ${a.nr}: Meldung von ${who}: ${m.text}`); }
  else if (m.typ === 'foto') { log(`Auftrag ${a.nr}: ${fotos.length} Foto${fotos.length > 1 ? 's' : ''} von ${who}`); }
  else log(`Auftrag ${a.nr}: Meldung «${m.typ}» von ${who} nicht übernommen (Auftrag ist ${STL[a.status]})`);
  saveA(a);
}
/* Reko fertig → Pendent (oder kein Einsatz) */
function rekoFertig(a, t, kein, von) {
  release(a, a.reko ? a.reko.ids : []); if (a.reko) a.reko.tEnd = t; a.rekoDone = true;
  const dau = rekoDauer(a), lg = a.lageReko ? ` Lage: ${a.lageReko}.` : '';
  if (kein) { a.status = 'abg'; a.tAbg = t; a.abschluss = 'Kein Einsatz nötig' + (a.lageReko ? ': ' + a.lageReko : ''); log(`Auftrag ${a.nr}: Reko (${von}${dau ? ', Reko-Zeit ' + dau : ''}) – kein Einsatz nötig, abgeschlossen.${lg}`); }
  else { a.status = 'pendent'; log(`Auftrag ${a.nr}: Reko abgeschlossen (${von}${dau ? ', Reko-Zeit ' + dau : ''}) → Pendent.${lg} Benötigt: ${bedarfText(a.bedarf) || '–'}${a.dauer ? ', ca. ' + a.dauer : ''}`); }
}
/* Reko-Zeit: geschickt → fertig (Bastian 2026-12-26: «die Rekozeit wird im Auftrag notiert») */
const minTxt = ms => { const n = Math.max(1, Math.round(ms / 60000)); return n < 60 ? n + ' Min.' : Math.floor(n / 60) + ' h ' + pad(n % 60) + ' Min.'; };
function rekoDauer(a) { const r = a.reko; return r && r.t && r.tEnd ? minTxt(r.tEnd - r.t) : ''; }
/* Zwischenmeldung mit Nachforderung / Restdauer */
function zwischen(a, z) {
  a.zw = [...(a.zw || []), z];
  const nach = bedarfText(z);
  if (nach) a.nachf = { adf: z.adf, m: z.m, fzT: z.fzT || '', mT: z.mT || '', t: z.t };
  log(`Auftrag ${a.nr}: Zwischenmeldung (${z.von})${z.text ? ': ' + z.text : ''}${nach ? ' · Nachforderung: ' + nach : ''}${z.rest ? ' · Restdauer ' + z.rest : ''}`);
}
/* Auftrag abschliessen – optional Material vor Ort belassen und/oder Nacharbeiten → Folgeauftrag */
function finishA(a, o) {
  const bel = (o.belassen || []).filter(id => mittelAlle().some(m => m.id === id));
  release(a, (a.assigned || []).filter(id => !bel.includes(id)));
  /* Material, das bei einem Folgeauftrag draussen war, ist jetzt zurück */
  (a.belassen || []).forEach(id => { const r = resOf(id, 'm'); if (r.status === 'belassen' && r.auftrag === a.id) setRes(id, 'm', { status: 'verfuegbar', auftrag: null }); });
  if ((a.belassen || []).length) log(`Material zurück (Auftrag ${a.nr}): ${a.belassen.map(resName).join(', ')}`);
  const team = (a.assigned || []).filter(i => personal().some(p => p.id === i));
  a.status = 'abg'; a.tAbg = o.t; a.abschluss = o.text; a.nachf = null;
  if (o.abholen && team.length) {
    const hid = o.hid || 'ab_' + uid();
    if (!S.A.some(x => x.id === hid)) {
      const mat = [...bel.map(resName), o.belassenFrei].filter(Boolean).join(', ');
      const h = { id: hid, nr: nextNr(), tEin: o.t, quelle: 'Abholung', art: 'Abholung Team', adresse: a.adresse, lat: a.lat ?? null, lng: a.lng ?? null, prio: 'P2', melder: '', tel: '',
        text: `Team von Auftrag ${a.nr} abholen: ${team.map(resName).join(', ')}${mat ? ' · Material: ' + mat : ''}`, anh: [], status: 'pendent', sub: null, assigned: team, abholung: true, parent: a.id, parentNr: a.nr, bedarf: { adf: 0, m: {} } };
      saveA(h); team.forEach(i => setRes(i, 'p', { status: 'einsatz', auftrag: h.id }));
      a.abholNr = h.nr; log(`Auftrag ${a.nr}: Abholung angefordert → Transportauftrag ${h.nr} (${team.length} AdF)`);
    }
  }
  let txt = `Auftrag ${a.nr} erledigt (${o.von})${o.text ? ': ' + o.text : ''}`;
  if (bel.length || o.belassenFrei || o.nach) {
    const fid = o.fid || 'fo_' + uid();
    if (!S.A.some(x => x.id === fid)) {
      const names = [...bel.map(resName), o.belassenFrei].filter(Boolean).join(', ');
      const f = { id: fid, nr: nextNr(), tEin: o.t, quelle: 'Folgeauftrag', art: o.nach ? 'Nacharbeiten' : 'Material abholen', adresse: a.adresse, lat: a.lat ?? null, lng: a.lng ?? null, prio: 'P3',
        melder: a.melder || '', tel: a.tel || '', text: [o.nach ? o.nachText : '', names ? 'Material vor Ort: ' + names : ''].filter(Boolean).join(' · '),
        anh: clone(a.anh || []), status: 'nach', sub: null, assigned: [], parent: a.id, parentNr: a.nr, belassen: bel, belassenFrei: o.belassenFrei || '' };
      saveA(f);
      bel.forEach(id => setRes(id, 'm', { status: 'belassen', auftrag: f.id }));
      a.folge = f.id; a.folgeNr = f.nr;
      txt += ` → Folgeauftrag ${f.nr} (${f.art}${names ? ', Material vor Ort: ' + names : ''})`;
    }
  }
  log(txt);
}

/* Auftrag aufs Handy der eingeteilten Person schicken */
const inboxSent = {};
function syncInbox() {
  if (SY.mode !== 'cloud' || !S.eid) return;
  for (const c of Object.values(S.ci)) {
    if (c.status !== 'an') continue;
    const pid = ciPid(c), r = resOf(pid, 'p'), a = r.status === 'einsatz' && r.auftrag && A(r.auftrag);
    let doc = { aid: null };
    if (a && a.status !== 'abg') {
      const rolle = a.status === 'reko' ? 'reko' : 'disp', ids = rolle === 'reko' ? (a.reko ? a.reko.ids : []) : (a.assigned || []).filter(i => personal().some(p => p.id === i));
      const lead = rolle === 'reko' ? (a.reko && a.reko.lead) || ids[0] : a.lead || ids[0];
      const leadP = personal().find(p => p.id === lead);
      doc = { aid: a.id, nr: a.nr, art: a.art, adresse: a.adresse, lat: a.lat ?? null, lng: a.lng ?? null, dringend: a.prio === 'D', sosi: a.prio === 'D' && !!a.sosi, text: a.text || '', melder: a.melder || '', tel: a.tel || '',
        rolle, fuehrung: lead === pid, fuehrungName: leadP ? pName(leadP) : '', team: [...ids].sort((x, y) => (y === lead) - (x === lead)).map(i => { const p = personal().find(x => x.id === i); return { v: p ? p.vorname : '?', n: p ? p.name : '', lead: i === lead }; }),
        mittel: rolle === 'disp' ? (a.assigned || []).filter(i => mittelAlle().some(m => m.id === i) || isDr(i)).map(resName).concat(a.extra ? [a.extra] : []) : [],
        bedarf: a.bedarf ? bedarfText(a.bedarf) : '', lageReko: a.lageReko || '', vorOrt: rolle === 'reko' ? !!(a.reko && a.reko.vorOrt) : a.sub === 'vorort',
        rekoT: rolle === 'reko' && a.reko ? a.reko.t || null : null, lageT: rolle === 'reko' ? a.lageT || null : null, lage: rolle === 'reko' && a.lageT ? { text: a.lageReko || '', adf: (a.bedarf || {}).adf || 0, m: (a.bedarf || {}).m || {}, fzT: (a.bedarf || {}).fzT || '', mT: (a.bedarf || {}).mT || '', dauer: a.dauer || '' } : null,
        zwN: (a.zw || []).length, mittelList: (a.assigned || []).filter(i => mittelAlle().some(m => m.id === i)).map(i => ({ id: i, name: resName(i) })),
        gattungen: [...gattungen(), ...gattungenG()], gFz: gattungen(), gGe: gattungenG(), gN: gattungN(), anh: (a.anh || []).filter(f => f.cloud).map(f => ({ id: f.id, name: f.name, type: f.type || '', size: f.size || 0 })),
        anhLokal: (a.anh || []).filter(f => !f.cloud).length, abholung: !!a.abholung, fzVorOrt: (a.assigned || []).some(i => mittelAlle().some(m => m.id === i)) };
    }
    doc.rrOk = r.rrOk || null;   // Rückruf erledigt → Handy zeigt «✓ Rückruf erledigt»
    const k = JSON.stringify(doc); if (inboxSent[c.id] === k) continue; inboxSent[c.id] = k;
    BE.put(S.eid, 'inbox', c.id, { ...doc, t: Date.now() });
  }
}
const ciOf = pid => Object.values(S.ci).find(c => ciPid(c) === pid);
const A = id => S.A.find(a => a.id === id);
/* Rechte der Rolle (Einstellungen › Rollen, shared/fwzugriff.js). Ohne Rolle/Administrator: alles. */
// Bereiche: kein Zugriff / Ansehen (…:sehen) / Bearbeiten (…:bearbeiten); dazu eroeffnen, rapport, loeschen
const RECHTE = ['erfassung:sehen', 'erfassung:bearbeiten', 'bewaeltigung:sehen', 'bewaeltigung:bearbeiten', 'personal:sehen', 'personal:bearbeiten', 'journal:sehen', 'journal:bearbeiten', 'eroeffnen', 'rapport', 'loeschen'];
// abgeschlossenes Ereignis: nur noch ansehen (PDF bleibt), Bearbeiten erst nach «Wieder öffnen»
const may = r => !(S.meta.closed && /:bearbeiten$/.test(r)) && (!window.FWZugriff || FWZugriff.darf('mehrfach', r));
const nope = () => { banner(S.meta.closed ? 'Das Ereignis ist abgeschlossen. Zum Bearbeiten zuerst «Wieder öffnen».' : 'Das darf deine Rolle nicht.'); clearTimeout(nope.t); nope.t = setTimeout(() => banner(''), 3500); return true; };
// Ansicht → nötiger Bereich
const VIEW_RECHT = { erfassen: 'erfassung:sehen', lage: 'bewaeltigung:sehen', karte: 'bewaeltigung:sehen', mittel: 'personal:sehen' };
function applyRechte() {
  for (const r of RECHTE) document.body.classList.toggle('no-' + r.replace(':', '-'), !may(r));
  let d = document.getElementById('mfNoView');
  if (!RECHTE.some(may)) { if (!d) { d = document.createElement('div'); d.id = 'mfNoView'; d.innerHTML = '<div><h2>Kein Zugriff</h2><p>Deine Rolle darf bei den Mehrfachereignissen nichts ansehen.</p><a href="../start/">Zur Startseite</a></div>'; document.body.appendChild(d); } }
  else if (d) d.remove();
  if (S.view && VIEW_RECHT[S.view] && !may(VIEW_RECHT[S.view])) go(S.eid ? 'dash' : 'start');
}
setTimeout(applyRechte, 0); setInterval(applyRechte, 5000);
// Detail-Aktionen → Recht
const ACT_RECHT = { edit: 'erfassung:bearbeiten', disp: 'personal:bearbeiten', reko: 'bewaeltigung:bearbeiten', ohne: 'bewaeltigung:bearbeiten', rekoEnd: 'bewaeltigung:bearbeiten', lage: 'bewaeltigung:bearbeiten', rekoVor: 'bewaeltigung:bearbeiten', zw: 'bewaeltigung:bearbeiten', bedarf: 'bewaeltigung:bearbeiten', abg: 'bewaeltigung:bearbeiten', rekoCancel: 'bewaeltigung:bearbeiten', vorort: 'bewaeltigung:bearbeiten', back: 'bewaeltigung:bearbeiten', reopen: 'bewaeltigung:bearbeiten' };
function saveA(a) { BE.put(S.eid, 'auftraege', a.id, a); }
function saveMeta() { BE.putMeta(S.eid, S.meta); }
// dev: wer schreibt; automatische Einträge (ohne Tipp einer Person) mit dev 'System' (Bastian 2026-12-29)
function log(text, id, prio, dev) { if (S.eid) BE.put(S.eid, 'log', id || uid(), { t: Date.now(), text, dev: dev || who(), ...(prio ? { prio: true } : {}) }); }
// Wer schreibt: angemeldete Rolle und Name (wie Atemschutz), sonst früherer Gerätename
function who() {
  let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  const alt = LP.get('dev') || ''; if (!z) return alt;
  const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim();
  return (name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle) || alt;
}
/* Journal-Liste wie im Einsatzleiter: Zeit fett, Text, darunter klein wer; Prio-Meldungen markiert */
const logLi = l => `<li class="${l.prio ? 'prio' : ''}"><time>${hm(l.t)}${tagD(l.t) ? `<small class="d">${tagD(l.t)}</small>` : ''}</time><span>${l.prio ? '<b>!</b> ' : ''}${esc(l.text)}${l.dev ? `<small>${esc(l.dev)}</small>` : ''}</span></li>`;
const personal = () => {
  const l = Array.isArray(S.settings.personal) ? S.settings.personal : [];
  const g = Object.values(S.ci).filter(c => ciPid(c).startsWith('g_')).map(c => ({ id: 'g_' + c.id, vorname: c.vorname || '', name: c.nachname || c.name || 'Unbekannt', rang: c.rang || '', fkt: c.masch ? 'Maschinist' : '', gast: true }));
  return g.length ? [...l, ...g] : l;
};
const mittel = () => Array.isArray(S.settings.mittel) ? S.settings.mittel : [];
/* Fahrzeuge (mittel) und Geräte (geraete, aus den Grunddaten bzw. der Materialverwaltung) getrennt; mittelAlle = beide (Namen, Freigabe, Bedarf) */
const geraete = () => Array.isArray(S.settings.geraete) ? S.settings.geraete : [];
const mittelAlle = () => [...mittel(), ...geraete()];
/* Dritte (Partner & Externe, z. B. Förster): Grunddaten «Partner & Externe» + Einträge aus der App «Mittel» + hier ergänzte (res mit dritte: true) */
const dritte = () => { const L = [], ids = new Set(), add = (id, name, gruppe, info, eigen) => { if (!id || !name || ids.has(id)) return; ids.add(id); L.push({ id, name, gruppe: gruppe || '', info: info || '', eigen: !!eigen }); };
  try { if (window.FWMittel && FWMittel.exListe) FWMittel.exListe(EXW.m || {}).forEach(x => add(x.id, x.name, x.gruppe, x.info || x.bem)); } catch (e) {}
  if (S.stamm && window.FWStamm && FWStamm.partner) FWStamm.partner(S.stamm).forEach(x => x && add(x.id, x.name, x.typ || 'Partner', x.info));
  Object.values(S.res).forEach(r => { if (r && r.dritte && !r.weg) add(r.id, r.name, r.gruppe, '', true); });
  return L; };
const isDr = id => dritte().some(d => d.id === id);
const gattungenG = () => [...new Set(geraete().map(m => m.gattung || m.name))];
const arten = () => String(S.settings.arten || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean);
/* Fahrzeug-Gattungen ohne die Geräte (ältere Ereignisse hatten Fahrzeuge und Geräte in einer gemeinsamen Liste) */
const gattungen = () => { const ge = new Set(gattungenG()); return [...new Set(mittel().map(m => m.gattung || m.name))].filter(g => !ge.has(g)); };
/* Anzahl pro Gattung (so viele, wie in den Grunddaten stehen) – mehr darf nicht angefordert werden */
const gattungN = () => mittelAlle().reduce((o, m) => { const g = m.gattung || m.name; o[g] = (o[g] || 0) + 1; return o; }, {});
const pName = p => `${p.rang ? p.rang + ' ' : ''}${p.name} ${p.vorname}`;
const pFull = p => `${p.name} ${p.vorname}`;
/* Führung: höchster Rang (Of vor Uof vor Soldat), bei Gleichstand wer zuerst gewählt wurde */
const RW = { of: 3, lt: 3, oblt: 3, hptm: 3, maj: 3, uof: 2, kpl: 2, wm: 2, fw: 2, four: 2, adj: 2 };
const rankOf = id => { const p = personal().find(x => x.id === id); const c = ciOf(id); return RW[norm((c && c.rang) || (p && p.rang))] || 1; };
const pickLead = ids => { const ps = ids.filter(i => personal().some(p => p.id === i)); return ps.reduce((b, i) => b == null || rankOf(i) > rankOf(b) ? i : b, null); };
const pShort = p => `${p.name}${p.vorname ? ' ' + p.vorname[0] + '.' : ''}`;
const resOf = (id, kind) => S.res[id] || { id, kind, status: kind === 'p' ? 'abwesend' : 'verfuegbar', auftrag: null };
function setRes(id, kind, patch) { const r = { ...resOf(id, kind), ...patch, kind, t: Date.now() }; if (patch.status && patch.status !== 'verfuegbar') { r.unterwegs = null; r.wartet = null; } S.res[id] = r; BE.put(S.eid, 'res', id, r); }
const freeP = () => personal().filter(p => resOf(p.id, 'p').status === 'verfuegbar');
const freeM = () => mittelAlle().filter(m => resOf(m.id, 'm').status === 'verfuegbar');
const resName = id => { const p = personal().find(x => x.id === id); if (p) return pShort(p); const m = mittelAlle().find(x => x.id === id) || dritte().find(x => x.id === id); return m ? m.name : '?'; };
function assignedText(a) {
  const ids = a.assigned || [], ps = ids.filter(i => personal().some(p => p.id === i)), ms = ids.filter(i => mittelAlle().some(m => m.id === i));
  const ds = ids.filter(i => !ms.includes(i) && !ps.includes(i) && isDr(i));
  return [...ms.map(resName), ...ds.map(resName), ps.length ? ps.length + ' AdF' : '', a.extra || ''].filter(Boolean).join(' · ');
}
/* Bedarf: AdF, gezählte Fahrzeuge/Geräte (m) und je ein Freitext für andere Fahrzeuge (fzT) und andere Mittel (mT) */
function bedarfText(b) { if (!b) return ''; const parts = []; if (b.adf) parts.push(b.adf + ' AdF'); Object.entries(b.m || {}).forEach(([g, n]) => n && parts.push((n > 1 ? n + '× ' : '') + g));
  if (b.fzT) parts.push(b.fzT); if (b.mT) parts.push(b.mT); return parts.join(', '); }
function fr(v) { return typeof v === 'string' ? v.trim().slice(0, 200) : ''; }
function isReady(a) {
  if (a.status !== 'pendent' || !a.bedarf) return false;
  const b = a.bedarf; if (!b.adf && !Object.values(b.m || {}).some(Boolean)) return false;
  if ((b.adf || 0) > freeP().length) return false;
  const fm = freeM(); return Object.entries(b.m || {}).every(([g, n]) => fm.filter(m => (m.gattung || m.name) === g).length >= n);
}
function release(a, ids) { (ids || a.assigned || []).forEach(id => { const k = personal().some(p => p.id === id) ? 'p' : 'm'; const r = resOf(id, k); if (r.auftrag === a.id) setRes(id, k, { status: 'verfuegbar', auftrag: null }); }); }
/* «Nur Transport»: Fahrzeug + Fahrer sind nach «Vor Ort» wieder disponierbar (Rückfahrt) */
function transportFrei(a, t) {
  const tr = a.transp || {}, ids = Object.keys(tr).filter(m => (a.assigned || []).includes(m)); if (!ids.length) return;
  const weg = []; ids.forEach(m => { weg.push(m); if (tr[m]) weg.push(tr[m]); });
  a.assigned = (a.assigned || []).filter(i => !weg.includes(i)); a.lead = pickLead(a.assigned);
  ids.forEach(m => { const f = tr[m]; const u = { aid: a.id, nr: a.nr, t, fahrer: f || null, fz: m };
    setRes(m, 'm', { status: 'verfuegbar', auftrag: null, unterwegs: u }); if (f) setRes(f, 'p', { status: 'verfuegbar', auftrag: null, unterwegs: u }); });
  a.transpLog = [...(a.transpLog || []), ...ids.map(m => ({ m: resName(m), f: tr[m] ? resName(tr[m]) : '', t }))]; a.transp = {};
  log(`Auftrag ${a.nr}: ${ids.map(m => resName(m) + (tr[m] ? ' (Fahrer ' + resName(tr[m]) + ')' : '')).join(', ')} auf Rückfahrt – wieder disponierbar`);
}
function imDepot(id) {
  const r = resOf(id, 'm'), u = r.unterwegs; if (!u) return;
  setRes(id, 'm', { unterwegs: null }); if (u.fahrer) { const rf = resOf(u.fahrer, 'p'); if (rf.unterwegs && rf.unterwegs.fz === id) setRes(u.fahrer, 'p', { unterwegs: null }); }
  log(`${resName(id)} zurück im Depot`);
}
function nextNr() { return S.A.reduce((m, a) => Math.max(m, a.nr || 0), 0) + 1; }
const subOf = a => a.status === 'bew' ? (a.sub === 'vorort' ? 'vorort' : 'disp') : a.status;
const prioCls = p => ({ D: 'pd', P1: 'p1', P2: 'p2', P3: 'p3' }[p] || 'p0');
const prioTag = (a, kurz) => `<span class="tag ${prioCls(a.prio)}">${PRIO_L[a.prio] || 'ohne Prio'}</span>${a.prio === 'D' && a.sosi ? (kurz ? '<span class="tag sosi" title="Sondersignal" aria-label="Sondersignal" style="padding:2px 5px"><i class="bl"></i></span>' : '<span class="tag sosi"><i class="bl"></i>Sondersignal</span>') : ''}`;
const sortA = (x, y) => (PRIO_R[x.prio] ?? 4) - (PRIO_R[y.prio] ?? 4) || x.tEin - y.tEin;
/* Dringliche Aufträge blinken, bis sie disponiert sind oder die Reko unterwegs ist */
const blinkt = a => a.prio === 'D' && ['offen', 'pendent', 'nach'].includes(a.status);
function setPrio(a, p, von) {
  if (a.prio === p) return; const alt = PRIO_L[a.prio] || 'ohne Prio'; a.prio = p || null; if (p !== 'D') a.sosi = false;
  log(`Auftrag ${a.nr}: Priorität ${alt} → ${PRIO_L[p] || 'ohne Prio'}${von ? ' (' + von + ')' : ''}`);
}

/* ---------- Navigation ---------- */
const VIEWS = { start: 'vStart', dash: 'vDash', erfassen: 'vErf', lage: 'vLage', karte: 'vKarte', mittel: 'vMittel' };
const TITLES = { dash: 'Mehrfachereignisse', erfassen: 'Auftragserfassung', lage: 'Ereignisbewältigung', karte: 'Ereignisbewältigung', mittel: 'Personal / Fahrzeuge / Dritte' };
function go(v, opt) {
  if (VIEW_RECHT[v] && !may(VIEW_RECHT[v])) { nope(); v = S.eid ? 'dash' : 'start'; }
  if (v !== 'start' && !S.eid) v = 'start';
  if (v === 'erfassen' && !(opt && opt.keep)) erfReset(opt && opt.edit);
  S.view = v; if (v !== 'start') LP.set('view', v);
  for (const [k, id] of Object.entries(VIEWS)) document.getElementById(id).classList.toggle('on', k === v);
  document.body.classList.toggle('startmode', v === 'start');
  if (v === 'start') document.body.classList.remove('eclosed');
  window.scrollTo(0, 0); render();
  if (v === 'karte') setTimeout(initLageMap, 30);
  if (v === 'erfassen') setTimeout(initErfMap, 30);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); const c = e.target.closest('[data-close-dialog]'); if (c) c.closest('dialog').close(); });
// Logo: in einer Funktion → Dashboard; im Dashboard bzw. Start → Startseite aller Apps
$('#bHome').onclick = () => { if (S.view === 'dash' || S.view === 'start') location.href = '../start/'; else go(S.eid ? 'dash' : 'start'); };
$('#bBack').onclick = () => go('dash');
$('#bNewA').onclick = () => { if (!may('erfassung:bearbeiten')) return nope(); go('erfassen'); };
$('#bKmp').onclick = () => { LP.set('kmp', LP.get('kmp') !== true); render(); };

/* ---------- Darstellung ---------- */
function render() {
  const v = S.view;
  $('#bBack').hidden = v === 'dash' || v === 'start';
  $('#segLage').hidden = !(v === 'lage' || v === 'karte');
  $$('#segLage button').forEach(b => b.classList.toggle('on', b.dataset.go === v));
  $('#bNewA').hidden = !(v === 'lage' || v === 'karte' || v === 'mittel');
  $('#bMap').hidden = v === 'start' || v === 'karte' || !S.eid;  // Kartensymbol: direkt zur Karte mit allen Aufträgen
  $('#bKmp').hidden = v !== 'lage'; const km = LP.get('kmp') === true; document.body.classList.toggle('kmp', km); $('#bKmp').textContent = '▦ ' + (km ? 'Kompakt' : 'Normal');
  $('#title').firstChild.textContent = TITLES[v] || 'Mehrfachereignisse';
  // Ereignis-Knöpfe in der roten Kopfleiste (links von PDF, nicht direkt neben dem Zahnrad)
  const ebH = v === 'start' || !S.meta.created ? '' : S.meta.closed
    ? '<button type="button" class="eb2 ebn" data-eb="neu">Neues<br>Ereignis</button><button type="button" class="eb2 ebr" data-eb="reopen">Wieder<br>öffnen</button>'
    : '<button type="button" class="eb2 ebz ebr" data-eb="close" title="Ereignis abschliessen (mit Rückfrage)">Ereignis<br>abschliessen</button>';
  if ($('#eBar').dataset.h !== ebH) { $('#eBar').dataset.h = ebH; $('#eBar').innerHTML = ebH; }
  set('sub', [S.meta.name, S.meta.el ? 'Einsatzleiter: ' + S.meta.el : '', S.meta.closed ? 'abgeschlossen' : ''].filter(Boolean).join(' · '));
  if (v === 'start') renderStart(); else if (v === 'dash') renderDash(); else if (v === 'erfassen') renderErf();
  else if (v === 'lage') renderBoard(); else if (v === 'karte') renderKarte(); else if (v === 'mittel') renderMittel();
  if ($('#dA').open && S.sel) renderDetail();
  renderSync(); tick(); topH();
}
/* Status antippen = jetzt synchronisieren (gemeinsames Fenster aller FW-Apps) */
$('#sync').addEventListener('click', () => { if (SY.mode === 'cloud' && SY.user && BE && BE.fb && window.FWSync) FWSync.open({ ...BE.fb, user: SY.user.email, onDone: () => { SY.error = ''; renderSync(); } }); });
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
const topH = () => document.documentElement.style.setProperty('--toph', $('.top').offsetHeight + 'px');
addEventListener('resize', () => { topH(); if (lageMap) lageMap.invalidateSize(); });
addEventListener('online', renderSync); addEventListener('offline', renderSync);
function banner(t) { const b = $('#banner'); b.hidden = !t; b.textContent = t || ''; }
function tick() {
  const now = Date.now(); set('clock', hms(now));
  // abgeschlossen: keine laufende Uhr, sondern die Gesamtdauer («Dauer total: 18 Tage 14 h»)
  const zu = !!(S.meta.closed && S.meta.end);
  set('durL', !S.meta.start ? 'Ereignisdauer' : zu ? 'Abgeschlossen · Dauer total' : 'Läuft seit ' + dt(S.meta.start));
  set('dauer', !S.meta.start ? '00:00:00' : zu ? durTot(S.meta.end - S.meta.start) : durH(now - S.meta.start));
  $$('[data-since]').forEach(e => { const v = 'seit ' + since(+e.dataset.since); if (e.textContent !== v) e.textContent = v; });
}

/* ---------- 0 Start ---------- */
function renderStart() {
  $('#startOrg').textContent = 'Mehrfachereignisse · ' + (S.settings.org || '');
  const f = $('#fStart');
  if (!f.dataset.init) { const n = Date.now(); f.elements.name.value = 'Mehrfachereignis ' + dmy(n); f.elements.datum.value = dmy(n); f.elements.beginn.value = hm(n); f.dataset.init = '1';
    // Einsatz von der Startseite übernehmen (wird für das Gesamtjournal verknüpft)
    const FW = fwRead(); if (FW && !S.list.some(e => e.fw === 'fw-' + FW.t) && !fwIstAuftrag()) { f.elements.name.value = FW.bez; f.elements.el.value = FW.el || ''; } }
  // Formular erst nach «＋ Mehrfachereignis starten» und der Frage nach den offenen Einsätzen (Bastian 2026-12-27)
  f.hidden = !NEU.form; $('#mfStartCard').hidden = NEU.form;
  const dl = $('#elNamen'), nm = personal().map(pName).join('|'); if (dl.dataset.k !== nm) { dl.dataset.k = nm; dl.innerHTML = personal().map(p => `<option value="${esc(pName(p))}">`).join(''); }
  renderUeb();
  // Mit Synchronisation: abgeschlossene Ereignisse nur noch im Einsatzarchiv (Bastian 2026-12-28); ohne Sync (nur dieses Gerät) bleiben sie hier
  const zuImArchiv = !BE.exportAll;
  const eL = (window.FWStatus ? FWStatus.sichtbar(S.list) : S.list).filter(e => !(zuImArchiv && e.closed));
  $('#eList').innerHTML = eL.length ? eL.map(e => `<li><div><b>${esc(e.name || 'Ohne Bezeichnung')}</b><span>${e.el ? 'EL: ' + esc(e.el) + ' · ' : ''}${dt(e.start || e.created)}${e.n != null ? ' · ' + e.n + ' Aufträge' : ''}</span></div>
    <span class="tag ${e.closed ? 's-abg' : 's-offen'}">${e.closed ? 'Abgeschlossen' : 'Laufend'}</span><button data-open="${esc(e.id)}">Öffnen</button></li>`).join('')  + (zuImArchiv ? '<li><span class="mute">Abgeschlossene Ereignisse stehen nur noch im <a href="../archiv/">Einsatzarchiv →</a></span></li>' : ''): '<li><span>Noch keine Ereignisse.</span></li>';
  $('#bBackup').hidden = !BE.exportAll; $('#lImport').hidden = !BE.importAll;
}
$('#eList').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { openE(b.dataset.open); go('dash'); } });
function fwRead() { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } }
function parseStart(datum, zeit) {
  const d = String(datum || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/), z = String(zeit || '').match(/(\d{1,2})[:.](\d{2})/);
  const r = d ? new Date(+d[3], +d[2] - 1, +d[1]) : new Date(); if (z) r.setHours(+z[1], +z[2], 0, 0); return r.getTime();
}
$('#fStart').addEventListener('submit', async e => {
  if (!may('eroeffnen')) { e.preventDefault(); return nope(); }
  e.preventDefault(); const f = e.target; let el = f.elements.el.value.trim();
  if (!el) { $('#startErr').textContent = 'Bitte den Einsatzleiter eintragen.'; return; }
  // Gibt es noch keinen aktiven Einsatz: gemeinsames Fenster wie auf der Startseite (Adresse sauber erfassen) → aktiver Einsatz für alle Apps
  let R = null;
  if ((!fwRead() || fwIstAuftrag()) && window.FWForm) {
    R = await window.FWForm.open({ app: 'Mehrfachereignisse', title: 'Ereignis als Einsatz erfassen', ok: 'Ereignis eröffnen', noTake: fwIstAuftrag(), prefill: { bez: f.elements.name.value.trim(), el } });
    if (!R) return;
    f.elements.name.value = R.bez; f.elements.el.value = el = R.el;
  }
  const meta = { created: Date.now(), start: parseStart(f.elements.datum.value, f.elements.beginn.value), end: null, closed: false,
    name: f.elements.name.value.trim() || 'Mehrfachereignis ' + dmy(Date.now()), el, code: newCode(), fu: f.elements.fu.value.trim(), kp: f.elements.kp.value.trim(), lage: f.elements.lage.value.trim() };
  if (R) { if (R.fw) meta.fw = R.fw; meta.ort = R.adr; if (R.lat != null) { meta.lat = R.lat; meta.lng = R.lng; } }
  else { const FW = fwRead(); if (FW && meta.name === FW.bez && !fwIstAuftrag()) { meta.fw = 'fw-' + FW.t; meta.ort = FW.adr || ''; } }
  const ueb = NEU.sel.slice(); if (ueb.length) meta.alarme = ueb.flatMap(x => x.ids);
  // ab hier alles Neue automatisch übernehmen, bis das Ereignis abgeschlossen wird
  meta.auto = true; meta.ab = ueb.length ? Math.min(...ueb.map(x => x.t)) : meta.created; if (NEU.ign.length) meta.ignor = NEU.ign.slice();
  if (UEBRE.test(meta.name)) meta.uebung = true;
  S.A = []; const id = BE.create(meta); openE(id);
  log(`Ereignis eröffnet: ${meta.name}, Einsatzleiter ${el}${meta.kp ? ', KP ' + meta.kp : ''}${meta.lage ? ' – ' + meta.lage : ''}`);
  S.meta = meta; uebernehmen(ueb); NEU.sel = []; NEU.ign = []; NEU.form = false;
  log(ueb.length ? `${ueb.length === 1 ? '1 Einsatz' : ueb.length + ' Einsätze'} übernommen; neue Einsätze ab ${hm(meta.ab)} kommen automatisch dazu` : 'Neue Einsätze kommen automatisch als Aufträge dazu');
  // Alarm, der noch auf dem TV im Depot steht und ins Ereignis übernommen wurde → beenden, damit der TV auf das Mehrfachereignis umstellt
  endAD(ueb.flatMap(x => x.ids));
  f.reset(); delete f.dataset.init; $('#startErr').textContent = ''; go('dash');
});

/* ---------- Ereignis starten – nur von Hand (Bastian 2026-12-27) ----------
   Kein automatisches Fenster mehr beim Öffnen der App. Erst «＋ Mehrfachereignis starten» → läuft schon eines? →
   «Ab welchem Einsatz übernehmen?» (offene Einsätze + Alarme der letzten 12 Std., ältester zuoberst; «Ab hier» hakt
   diesen und alle späteren an) → Angaben → eröffnen. Danach kommt jeder neue Einsatz von selbst als Auftrag dazu,
   bis das Ereignis geschlossen wird (siehe «automatisch übernehmen» weiter unten). Nichts wird doppelt übernommen. */
const H12 = 12 * 3600000;
const NEU = { asked: false, list: [], sel: [], ign: [], pick: new Set(), form: false };
const dNeu = () => $('#dNeu');
const UEBRE = /^ÜBUNG\b/i;
function neuShow(html) { $('#neuBody').innerHTML = html; if (!dNeu().open) dNeu().showModal(); }
function askNeu() {
  if (NEU.asked || S.eid || S.view !== 'start' || !may('eroeffnen')) return;
  NEU.asked = true;
  const lauf = S.list.filter(e => !e.closed);
  if (lauf.length) {
    neuShow(`<h3>Es läuft bereits ein Ereignis</h3><p>Damit nicht aus Versehen zwei Ereignisse laufen: Möchtest du das laufende öffnen?</p>
      <ul class="elist">${lauf.slice(0, 3).map(e => `<li><div><b>${esc(e.name || 'Ohne Bezeichnung')}</b><span>${e.el ? 'EL: ' + esc(e.el) + ' · ' : ''}seit ${dt(e.start || e.created)}</span></div><button class="pri" type="button" data-neu-open="${esc(e.id)}">Öffnen</button></li>`).join('')}</ul>
      <div class="dbtn"><button type="button" data-neu="nein">Abbrechen</button><button type="button" data-neu="ja">Trotzdem neues starten</button></div>`);
  } else neuStep2();
}
/* el_einsaetze → gleiche Form wie Alarme */
function elRoh(L, ab) {
  const now = Date.now(); ab = ab || {};
  return L.filter(x => x.t && !x.closed && !ab['k' + x.t] && now - Math.max(x.t, x.upd || 0) < 72 * 3600e3)
    .map(x => ({ id: 'el:' + x.id, src: 'Offener Einsatz', t: x.t, stw: x.bez || 'Einsatz', adr: x.adr || '', bem: '', lat: x.lat ?? null, lng: x.lng ?? null,
      uebung: !!x.uebung || UEBRE.test(x.bez || ''), mf: x.mf && x.mf.eid ? x.mf : null }));
}
/* gleicher Einsatz aus Handy-Alarm, Alarmdisplay und «Offene Einsätze» nur einmal zeigen */
function alarmListe(roh) {
  const out = [], norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
  for (const a of roh.sort((x, y) => (x.src === 'Handy-Alarm' ? 0 : 1) - (y.src === 'Handy-Alarm' ? 0 : 1))) {
    const d = out.find(o => Math.abs((o.t || 0) - (a.t || 0)) < 600000 && !!o.test === !!a.test && !!o.uebung === !!a.uebung && (norm(o.stw) === norm(a.stw) || (a.adr && norm(o.adr) === norm(a.adr))));
    if (d) { d.ids.push(a.id); d.srcs.push(a.src); if (!d.adr && a.adr) d.adr = a.adr; if (d.lat == null && a.lat != null) { d.lat = a.lat; d.lng = a.lng; } if (!d.bem && a.bem) d.bem = a.bem; if (!d.mf && a.mf) d.mf = a.mf; continue; }
    out.push({ id: a.id, ids: [a.id], srcs: [a.src], t: a.t, test: !!a.test, uebung: !!a.uebung, stw: a.stw || '', adr: a.adr || '', bem: a.bem || '', lat: a.lat ?? null, lng: a.lng ?? null, mf: a.mf || null });
  }
  return out.sort((x, y) => x.t - y.t);   // ältester zuerst («ab dem ersten Einsatz»)
}
const schonIn = a => S.list.find(e => e.id !== S.eid && ((e.alarme || []).some(i => a.ids.includes(i)) || (a.mf && a.mf.eid === e.id)));
async function neuStep2() {
  neuShow('<h3>Ab welchem Einsatz übernehmen?</h3><p class="hint">Suche offene Einsätze und Alarme …</p>');
  let roh = [];
  await Promise.all([
    (async () => { try { if (BE.alarme) roh.push(...await BE.alarme(Date.now() - H12)); } catch (e) {} })(),
    (async () => { try { if (BE.einsaetze) roh.push(...await BE.einsaetze()); } catch (e) {} })()]);
  const FW = fwRead();
  NEU.list = alarmListe(roh).map(a => ({ ...a, hier: !!(FW && a.ids.includes('el:' + (FW.el_id || 'fw' + FW.t))) }));
  NEU.pick = new Set(NEU.sel.map(a => a.id));
  renderNeu2();
}
function abHier(id) {
  const x = NEU.list.find(a => a.id === id); if (!x) return;
  NEU.pick = new Set(NEU.list.filter(a => a.t >= x.t && !a.test && a.uebung === x.uebung && !schonIn(a)).map(a => a.id));
  if (x.test) NEU.pick.add(x.id);
}
function renderNeu2() {
  const L = NEU.list;
  const li = L.map(a => { const sch = schonIn(a);
    return `<li class="nrow"><label class="nchk"><input type="checkbox" data-neu-pick="${esc(a.id)}"${NEU.pick.has(a.id) ? ' checked' : ''}>
      <span class="ntx"><strong>${hm(a.t)} · ${esc(a.stw || 'Alarm')}</strong>${a.test ? ' <span class="tag p3">Test</span>' : ''}${a.uebung ? ' <span class="tag s-bew">Übung</span>' : ''}${a.hier ? ' <span class="tag s-offen">Hier aktiv</span>' : ''}${sch ? ` <span class="tag s-abg">schon in «${esc(sch.name || 'Ereignis')}»</span>` : ''}
      <small>${esc(a.adr || (a.lat != null ? 'Kartenpunkt ohne Adresse' : 'ohne Adresse'))} · ${dmy(a.t)} · ${esc([...new Set(a.srcs)].join(' + '))}</small></span></label>
      ${sch ? '' : `<button type="button" class="ghost abhier" data-neu-ab="${esc(a.id)}">Ab hier</button>`}</li>`; }).join('');
  const n = L.filter(a => NEU.pick.has(a.id)).length;
  neuShow(`<h3>Ab welchem Einsatz übernehmen?</h3>
    ${L.length ? `<p>${L.length === 1 ? 'Dieser Einsatz ist' : 'Diese ' + L.length + ' Einsätze sind'} schon offen oder eingegangen (ältester zuoberst). Tippe <b>«Ab hier»</b> beim ersten Einsatz, der ins Ereignis gehört: Er und alle späteren werden als Aufträge übernommen. Einzelne Haken kannst du danach noch ändern.</p>
      <ul class="elist nlist">${li}</ul>`
      : '<p>Es sind keine offenen Einsätze und in den letzten 12 Stunden keine Alarme vorhanden' + (SY.mode === 'cloud' ? '' : ' (ohne Synchronisation sieht die App keine Einsätze)') + '.</p>'}
    <p class="hint" style="margin:6px 0 0">Neue Einsätze kommen nach dem Start automatisch als Aufträge dazu, bis das Ereignis abgeschlossen wird.</p>
    <div class="dbtn"><button type="button" data-neu="nein">Abbrechen</button>${L.length ? `<button type="button" data-neu="keine">${n ? 'Keine übernehmen' : 'Keine, nur neue'}</button>` : ''}<button class="pri" type="button" data-neu="weiter">${n ? n + ' übernehmen, weiter' : 'Weiter'}</button></div>`);
}
function neuStep3(keine) {
  NEU.sel = keine ? [] : NEU.list.filter(a => NEU.pick.has(a.id));
  // gezeigt, aber nicht gewählt → später auch nicht automatisch übernehmen
  NEU.ign = NEU.list.filter(a => !NEU.sel.includes(a) && !schonIn(a)).flatMap(a => a.ids);
  dNeu().close(); NEU.form = true;
  const f = $('#fStart'), FW = fwRead();
  // Aktiver Einsatz dieses Geräts wird selbst ein Auftrag → nicht als Name des Ereignisses vorschlagen
  if (FW && fwIstAuftrag() && f.elements.name.value === FW.bez) f.elements.name.value = 'Mehrfachereignis ' + dmy(Date.now());
  renderStart();
  setTimeout(() => (f.elements.el.value ? f.elements.name : f.elements.el).focus(), 50);
}
const fwIstAuftrag = () => { const FW = fwRead(); return !!FW && NEU.sel.some(a => a.ids.includes('el:' + (FW.el_id || 'fw' + FW.t))); };
function renderUeb() {
  const b = $('#startUeb'), L = NEU.sel; b.hidden = !L.length;
  b.innerHTML = L.length ? `<b>${L.length === 1 ? '1 Einsatz wird' : L.length + ' Einsätze werden'} als Auftrag übernommen</b><ul>${L.map(a => `<li>${hm(a.t)} · ${esc(a.stw || 'Alarm')} · ${esc(a.adr || 'ohne Adresse')}</li>`).join('')}</ul><button type="button" class="ghost" data-neu="aendern">Auswahl ändern</button>` : '';
}
dNeu().addEventListener('click', e => {
  const o = e.target.closest('[data-neu-open]'); if (o) { dNeu().close(); openE(o.dataset.neuOpen); go('dash'); return; }
  const ab = e.target.closest('[data-neu-ab]'); if (ab) { e.preventDefault(); abHier(ab.dataset.neuAb); renderNeu2(); return; }
  const b = e.target.closest('[data-neu]'); if (!b) return; const k = b.dataset.neu;
  if (k === 'nein') dNeu().close(); else if (k === 'ja') neuStep2();
  else if (k === 'keine') neuStep3(true); else if (k === 'weiter') neuStep3(false);
});
dNeu().addEventListener('change', e => { const c = e.target.closest('[data-neu-pick]'); if (!c) return; c.checked ? NEU.pick.add(c.dataset.neuPick) : NEU.pick.delete(c.dataset.neuPick); renderNeu2(); });
$('#startUeb').addEventListener('click', e => { if (e.target.closest('[data-neu="aendern"]')) neuStep2(); });
$('#bNeuAlarme').addEventListener('click', () => { if (!may('eroeffnen')) return nope(); neuStep2(); });
/* Start nur von Hand */
function neuStart() { if (!may('eroeffnen')) return nope();
  if (S.eid) { S.eid = null; LP.set('eid', null); S.meta = {}; S.A = []; S.res = {}; S.ci = {}; S.log = []; document.body.classList.remove('eclosed'); autoWatch(); applyRechte(); }
  NEU.asked = false; NEU.sel = []; NEU.ign = []; NEU.pick = new Set(); NEU.form = false; go('start'); askNeu(); }
$('#bMfStart').addEventListener('click', neuStart);
$('#bStartAbbr').addEventListener('click', () => { NEU.form = false; NEU.sel = []; NEU.ign = []; const f = $('#fStart'); f.reset(); delete f.dataset.init; $('#startErr').textContent = ''; renderStart(); });
/* ein Einsatz → ein Auftrag; gleiche Kennung auf allen Geräten, damit nichts doppelt entsteht */
const auftragId = x => 'al-' + jHash(x.ids.slice().sort()[0]);
function auftragAus(x, nr) {
  const ar = arten(), lc = s => String(s || '').toLowerCase();
  const art = ar.find(a => lc(a) === lc(x.stw)) || x.stw || 'Alarm';
  const adresse = x.adr || (x.lat != null ? `Kartenpunkt ${(+x.lat).toFixed(5)}, ${(+x.lng).toFixed(5)}` : 'ohne Adresse');
  return { id: auftragId(x), nr, tEin: x.t || Date.now(), quelle: 'Alarm', art, adresse, lat: x.lat, lng: x.lng, melder: '', tel: '', text: [x.bem, x.test ? 'Test-Alarm' : ''].filter(Boolean).join(' · '), anh: [],
    prio: null, sosi: false, status: 'offen', sub: null, assigned: [], alarm: x.ids };
}
const elDocs = x => x.ids.filter(i => i.startsWith('el:')).map(i => i.slice(3));
function markEls(x) { if (BE.markEl) elDocs(x).forEach(d => BE.markEl(d, { eid: S.eid, name: S.meta.name || '', t: Date.now() })); }
function endAD(ids, dev) {
  const adT = ids.filter(i => i.startsWith('ad:')).map(i => +i.slice(3));
  if (adT.length && BE.endADAlarm) BE.endADAlarm(adT).then(ok => { if (ok) log('Alarm auf dem Bildschirm im Depot beendet (ins Ereignis übernommen)', null, false, dev); });
}
/* angehakte Einsätze als Aufträge ins frisch eröffnete Ereignis */
function uebernehmen(L) {
  [...L].sort((x, y) => x.t - y.t).forEach((x, i) => {
    const a = auftragAus(x, i + 1); S.A.push(a); saveA(a); markEls(x);
    log(`Auftrag ${a.nr} übernommen aus ${[...new Set(x.srcs)].join(' + ')} ${hm(a.tEin)}: ${a.art} · ${a.adresse}`);
  });
}
/* ---------- Laufendes Ereignis: neue Einsätze automatisch übernehmen, bis es abgeschlossen wird ----------
   Nur für Ereignisse, die so gestartet wurden (meta.auto). Übernommen wird, was ab meta.ab eingeht, kein Test-Alarm,
   Übung nur in ein Übungs-Ereignis (und umgekehrt), nicht der eigene Einsatz (meta.fw), nichts, was schon in einem
   Auftrag, in meta.alarme, in meta.ignor (beim Start abgewählt) oder in einem anderen Ereignis steckt. */
const AUTO = { eid: null, off: null, roh: [], t: 0, tm: 0 };
const mfUebung = () => !!S.meta.uebung || UEBRE.test(S.meta.name || '');
function autoWatch() {
  const on = SY.mode === 'cloud' && BE.watchEingang && S.eid && S.meta.created && !S.meta.closed && S.meta.auto;
  if (!on) { if (AUTO.off) AUTO.off(); AUTO.off = null; AUTO.eid = null; return; }
  if (AUTO.eid === S.eid) return;
  if (AUTO.off) AUTO.off();
  AUTO.eid = S.eid; AUTO.t = Date.now(); AUTO.roh = [];
  AUTO.off = BE.watchEingang(S.meta.ab || S.meta.created, roh => { AUTO.roh = roh; clearTimeout(AUTO.tm); AUTO.tm = setTimeout(autoUeb, 1500); });
}
function autoNeu() {
  const seit = S.meta.ab || S.meta.created, ueb = mfUebung();
  const taken = new Set([...(S.meta.alarme || []), ...(S.meta.ignor || []), ...S.A.flatMap(a => a.alarm || [])]);
  const own = S.meta.fw ? 'el:fw' + String(S.meta.fw).replace('fw-', '') : '';
  return alarmListe(AUTO.roh.slice()).filter(a => a.t >= seit && !a.test && a.uebung === ueb && !a.ids.includes(own) && !a.mf
    && !a.ids.some(i => taken.has(i)) && !S.A.some(x => x.id === auftragId(a)) && !schonIn(a));
}
function autoUeb() {
  if (!S.eid || AUTO.eid !== S.eid || !S.meta.auto || S.meta.closed || !may('erfassung:bearbeiten')) return;
  if (Date.now() - AUTO.t < 4000) { AUTO.tm = setTimeout(autoUeb, 4000); return; }   // zuerst den Stand vom Server abwarten
  const neu = autoNeu(); if (!neu.length) return;
  const ids = [];
  neu.forEach(x => { const a = auftragAus(x, nextNr()); S.A.push(a); saveA(a); ids.push(...x.ids); markEls(x);
    log(`Auftrag ${a.nr} automatisch übernommen aus ${[...new Set(x.srcs)].join(' + ')} ${hm(a.tEin)}: ${a.art} · ${a.adresse}`, null, false, 'System'); });
  S.meta.alarme = [...new Set([...(S.meta.alarme || []), ...ids])]; saveMeta(); endAD(ids, 'System'); render();
}

/* ---------- 1 Dashboard ---------- */
function renderDash() {
  const c = s => S.A.filter(a => a.status === s).length;
  const ein = personal().filter(p => ['verfuegbar', 'einsatz'].includes(resOf(p.id, 'p').status)).length;
  const k = [['Offen', c('offen'), '#c8102e'], ['Reko', c('reko'), '#7a3db8'], ['Pendent', c('pendent'), '#f2b705'], ['In Bewältigung', c('bew'), '#1557c0'], ['Nacharbeiten', c('nach'), '#0f766e'], ['Abgeschlossen', c('abg'), '#8f969c'], ['AdF verfügbar', freeP().length + ' / ' + ein, '#1d7a46']];
  $('#kpis').innerHTML = k.map(([l, v, col]) => `<div class="kpi" style="--c:${col}"><span>${l}</span><b>${v}</b></div>`).join('');
  /* Teams, die nach der Reko einen neuen Auftrag angefordert haben */
  const wt = personal().filter(p => { const r = resOf(p.id, 'p'); return r.status === 'verfuegbar' && r.wartet; }).sort((x, y) => resOf(x.id, 'p').wartet.t - resOf(y.id, 'p').wartet.t);
  $('#wartBox').hidden = !wt.length;
  $('#wart').innerHTML = wt.map(p => { const w = resOf(p.id, 'p').wartet; return `<li data-p="${p.id}"><span><b>${esc(pName(p))}</b> <span style="color:var(--mute)">· Reko Auftrag ${esc(w.nr)} fertig</span></span><span class="since" data-since="${w.t}"></span><span class="acts"><button data-wa="zu" class="blue">Zuweisen</button><button data-wa="ok" class="ghost" title="Anfrage erledigt">✕</button></span></li>`; }).join('');
  /* Rückruf angefordert (vom Handy) */
  const rl = rrList(); $('#rrBoxKP').hidden = !rl.length;
  $('#rrL').innerHTML = rl.map(({ c, rr, pid }) => { const p = personal().find(x => x.id === pid), tel = String(c.tel || '').trim();
    return `<li data-p="${esc(pid)}" data-rr="${esc(rr.id)}"><span><b>${esc(p ? pName(p) : c.name || 'Unbekannt')}</b> <span style="color:var(--mute)">· ${rr.nr ? 'Auftrag ' + esc(rr.nr) + ' · ' : ''}angefordert ${hm(rr.t)}</span>${tel ? `<br><a class="rrtel" href="tel:${esc(tel.replace(/[^+0-9]/g, ''))}">📞 ${esc(tel)}</a>` : '<br><span style="color:var(--mute)">keine Nummer</span>'}</span><span class="since" data-since="${rr.t}"></span><span class="acts"><button data-rrok="1" class="blue">Erledigt</button></span></li>`; }).join('');
  const u = S.A.filter(a => a.status === 'offen' || a.status === 'pendent').sort(sortA).slice(0, 8);
  $('#urg').innerHTML = u.length ? u.map(a => `<li data-a="${a.id}" class="${blinkt(a) ? 'blink' : ''}"><span class="nr">${a.nr}</span><span class="pt">${prioTag(a)}</span><span><b>${esc(a.art)}</b> · ${esc(a.adresse)} <span class="tag s-${a.status}">${STL[a.status]}</span></span><span class="since" data-since="${a.tEin}"></span></li>`).join('')
    : '<li class="empty" style="display:block;cursor:default">Keine offenen oder pendenten Aufträge.</li>';
  const nci = Object.values(S.ci).filter(c => c.status === 'an').length;
  $('#ciBox').innerHTML = `<div><span class="flab">Anmeldung im Depot · Code</span><b class="bc" style="display:block;font-size:42px;line-height:1;letter-spacing:4px">${esc(S.meta.code || '----')}</b>
    <span class="hint" style="margin:0">${SY.mode === 'cloud' ? nci + ' per QR angemeldet' : 'QR-Anmeldung braucht die Synchronisation (config.js)'}</span></div><button id="bQR" class="dark" style="white-space:nowrap">QR-Code</button>`;
  const inf = S.meta.infos || [];
  $('#tvInfos').innerHTML = inf.length ? inf.map(i => `<li><time>${hm(i.t)}</time><span>${esc(i.text)}</span><button type="button" class="ghost" data-tvdel="${i.id}" title="Vom Bildschirm entfernen" aria-label="Entfernen">✕</button></li>`).join('')
    : `<li class="empty">${SY.mode === 'cloud' ? 'Keine Infos. Text eingeben, z. B. «Verpflegung um 19:00 Uhr».' : 'Bildschirm braucht die Synchronisation (config.js).'}</li>`;
  $('#log').innerHTML = S.log.length ? [...S.log].reverse().map(logLi).join('') : '<li class="empty">Noch keine Einträge.</li>';
  $('#aJournal').href = '../journal/' + (S.meta.fw ? '#einsatz' : '');
}
$('#wart').addEventListener('click', e => { const b = e.target.closest('[data-wa]'); if (!b) return; if (!may('personal:bearbeiten')) return nope();
  const id = b.closest('[data-p]').dataset.p; if (b.dataset.wa === 'zu') return openZu(id); setRes(id, 'p', { wartet: null }); render(); });
$('#rrL').addEventListener('click', e => { const b = e.target.closest('[data-rrok]'); if (!b) return; if (!may('personal:bearbeiten')) return nope();
  const li = b.closest('[data-p]'), x = rrList().find(y => y.pid === li.dataset.p && y.rr.id === li.dataset.rr); if (!x) return;
  setRes(x.pid, 'p', { rrOk: x.rr.id }); log(`Rückruf an ${x.c.name || 'Unbekannt'} erledigt`); render(); syncInbox(); });
$('#urg').addEventListener('click', e => { const li = e.target.closest('[data-a]'); if (li) openDetail(li.dataset.a); });
/* Infos für den Bildschirm (Laufschrift auf dem Alarmdisplay) */
$('#fTvInfo').addEventListener('submit', e => { e.preventDefault(); if (!may('journal:bearbeiten')) return nope(); const i = e.target.elements.t, v = i.value.trim(); if (!v || !S.eid) return;
  S.meta.infos = [...(S.meta.infos || []), { id: uid(), t: Date.now(), text: v.slice(0, 200) }]; saveMeta(); log('Info auf Bildschirm: ' + v); i.value = ''; });
$('#tvInfos').addEventListener('click', e => { if (e.target.closest('[data-tvdel]') && !may('journal:bearbeiten')) return nope(); const b = e.target.closest('[data-tvdel]'); if (!b) return; const x = (S.meta.infos || []).find(i => i.id === b.dataset.tvdel); if (!x) return;
  S.meta.infos = S.meta.infos.filter(i => i.id !== x.id); saveMeta(); log('Info vom Bildschirm entfernt: ' + x.text); });
// Mikrofon (Diktat) in beiden Journal-Feldern – wie überall
if (window.FWDiktat) { FWDiktat.attach($('#fJournal').elements.t, { before: $('#jPrio'), submit: $('#fJournal') }); FWDiktat.attach($('#fJournal2').elements.t, { before: $('#fJournal2').querySelector('button'), submit: $('#fJournal2') }); }
$('#fJournal').addEventListener('submit', e => { e.preventDefault(); if (!may('journal:bearbeiten')) return nope(); const i = e.target.elements.t, v = i.value.trim(); if (!v) return;
  const pb = $('#jPrio'), pr = pb.classList.contains('on'); log(v, null, pr); i.value = ''; pb.classList.remove('on'); pb.setAttribute('aria-pressed', 'false'); });
$('#jPrio').addEventListener('click', e => { const b = e.currentTarget, on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); $('#fJournal').elements.t.focus(); });

/* ---------- 2 Auftragserfassung ---------- */
const ERF = { quelle: 'Anruf', art: '', dringend: false, lat: null, lng: null, anh: [], edit: null, adrPicked: '' };
function erfReset(editId) {
  const f = $('#fErf'); f.reset(); $('#erfErr').textContent = ''; $('#sugg').hidden = true;
  const a = editId && A(editId);
  Object.assign(ERF, { quelle: 'Anruf', art: '', dringend: false, lat: null, lng: null, anh: [], edit: a ? a.id : null, adrPicked: '' });
  f.elements.tEin.value = hm(Date.now()); f.elements.artFrei.hidden = true;
  if (a) {
    Object.assign(ERF, { quelle: a.quelle, dringend: a.prio === 'D', lat: a.lat, lng: a.lng, anh: clone(a.anh || []) });
    if (arten().includes(a.art)) ERF.art = a.art; else { ERF.art = '__other'; f.elements.artFrei.hidden = false; f.elements.artFrei.value = a.art; }
    f.elements.tEin.value = hm(a.tEin); f.elements.adresse.value = a.adresse; f.elements.melder.value = a.melder || ''; f.elements.tel.value = a.tel || ''; f.elements.text.value = a.text || '';
  }
  renderErf(); placeErfMarker(true);
}
function chipRow(id, list, cur) { $(id).innerHTML = list.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${v === cur ? 'on' : ''}">${esc(l)}</button>`).join(''); }
function renderErf() {
  chipRow('#cQuelle', QUELLEN.map(q => [q, q]), ERF.quelle);
  chipRow('#cArt', [...arten().map(a => [a, a]), ['__other', 'Andere …']], ERF.art);
  chipRow('#cPrio', [['0', 'Einsatz'], ['1', 'Dringlicher Einsatz']], ERF.dringend ? '1' : '0'); $('#cPrioH').innerHTML = ERF.dringend ? prioHint('D') : '';
  $('#erfTitle').textContent = ERF.edit ? 'Auftrag bearbeiten' : 'Neuer Auftrag';
  $('#erfNr').textContent = 'Auftrag Nr. ' + (ERF.edit ? A(ERF.edit).nr : nextNr());
  $('#erfNext').hidden = !!ERF.edit;
  $('#erfAnh').innerHTML = ERF.anh.map((f, i) => `<span class="file">${SVGF}<a href="#" data-of="${i}">${esc(f.name)}</a> <small>${kb(f.size)}${SY.mode === 'cloud' && !f.cloud ? ' · nur dieses Gerät' : ''}</small><button type="button" data-rm="${i}" aria-label="Anhang entfernen">${SVGX}</button></span>`).join('') +
    `<button type="button" class="add" id="bAnh"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/></svg>Datei / PDF</button>
     <button type="button" class="add" id="bFoto"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>Foto aufnehmen</button>`;
  drawErfOld(); checkDup();
  $('#log2').innerHTML = S.log.length ? [...S.log].reverse().slice(0, 40).map(logLi).join('') : '<li class="empty">Noch keine Einträge.</li>';
}
$('#fJournal2').addEventListener('submit', e => { e.preventDefault(); if (!may('journal:bearbeiten')) return nope(); const i = e.target.elements.t, v = i.value.trim(); if (!v) return; log(v); i.value = ''; });
for (const [id, key] of [['#cQuelle', 'quelle'], ['#cArt', 'art'], ['#cPrio', 'dringend']]) $(id).addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b) return; ERF[key] = key === 'dringend' ? b.dataset.v === '1' : b.dataset.v;
  if (key === 'art') { const i = $('#fErf').elements.artFrei; i.hidden = ERF.art !== '__other'; if (!i.hidden) i.focus(); }
  renderErf();
});
$('#erfAnh').addEventListener('click', e => {
  if (e.target.closest('#bAnh')) return $('#fileAnh').click();
  if (e.target.closest('#bFoto')) return $('#fileFoto').click();
  const o = e.target.closest('[data-of]'); if (o) { e.preventDefault(); return openFile(ERF.anh[+o.dataset.of]); }
  const r = e.target.closest('[data-rm]'); if (r) { const f = ERF.anh.splice(+r.dataset.rm, 1)[0]; if (f && f.neu) FILES.del(f.id).catch(() => {}); renderErf(); }
});
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|heic|heif|webp)/.test(file.type) || file.size < 1200000) return file;
  try { const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const sc = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .8));
    return b ? new File([b], (file.name || 'Foto').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file; } catch (e) { return file; }
}
async function addFiles(list) {
  for (let file of list) {
    file = await shrinkImage(file);
    if (file.size > 25 * 1048576) { $('#erfErr').textContent = `${file.name} ist zu gross (max. 25 MB).`; continue; }
    if (SY.mode === 'cloud' && file.size > FILE_MAX) $('#erfErr').textContent = `${file.name} ist grösser als 5 MB – bleibt nur auf diesem Gerät (nicht auf dem Handy sichtbar).`;
    const id = 'f' + uid(); try { await FILES.put(id, file); ERF.anh.push({ id, name: file.name || 'Foto.jpg', type: file.type, size: file.size, neu: true, cloud: SY.mode === 'cloud' && file.size <= FILE_MAX }); }
    catch (e) { $('#erfErr').textContent = 'Anhang konnte nicht gespeichert werden.'; }
  }
  renderErf();
}
for (const id of ['#fileAnh', '#fileFoto']) $(id).addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
$('#erfCancel').onclick = () => { ERF.anh.filter(f => f.neu).forEach(f => FILES.del(f.id).catch(() => {})); go(ERF.edit ? 'lage' : 'dash'); };
function parseTime(s, base) { const m = String(s || '').match(/(\d{1,2})[:.](\d{2})/); if (!m) return base; const d = new Date(base); d.setHours(+m[1], +m[2], 0, 0); let t = d.getTime(); if (t - Date.now() > 3600000) t -= 86400000; return t; }
$('#fErf').addEventListener('submit', e => {
  if (!may('erfassung:bearbeiten')) { e.preventDefault(); return nope(); }
  e.preventDefault(); const f = e.target, mode = e.submitter ? e.submitter.value : 'save';
  const art = ERF.art === '__other' ? f.elements.artFrei.value.trim() : ERF.art, adresse = f.elements.adresse.value.trim();
  if (!art) { $('#erfErr').textContent = 'Bitte die Art des Auftrags wählen.'; return; }
  if (!adresse) { $('#erfErr').textContent = 'Bitte Adresse oder Ort eintragen.'; f.elements.adresse.focus(); return; }
  const anh = ERF.anh.map(({ neu, ...x }) => x), upl = ERF.anh.filter(x => x.neu && x.cloud);
  const fields = { quelle: ERF.quelle, art, adresse, lat: ERF.lat, lng: ERF.lng, melder: f.elements.melder.value.trim(), tel: f.elements.tel.value.trim(), text: f.elements.text.value.trim(), anh };
  if (ERF.edit) { const a = A(ERF.edit); Object.assign(a, fields, { tEin: parseTime(f.elements.tEin.value, a.tEin) });
    if (ERF.dringend && a.prio !== 'D') setPrio(a, 'D', 'Erfassung'); if (!ERF.dringend && a.prio === 'D') setPrio(a, null, 'Erfassung'); saveA(a); upl.forEach(x => uploadFile(x, a.id)); log(`Auftrag ${a.nr} geändert`); ERF.anh.forEach(x => x.neu = false); go('lage'); if (mode === 'print') druckBlatt([a]); return; }
  const a = { id: uid(), nr: nextNr(), tEin: parseTime(f.elements.tEin.value, Date.now()), ...fields, prio: ERF.dringend ? 'D' : null, sosi: false, status: 'offen', sub: null, assigned: [] };
  saveA(a); upl.forEach(x => uploadFile(x, a.id));
  log(`Auftrag ${a.nr} erfasst (${a.quelle}${a.prio === 'D' ? ', DRINGLICHER EINSATZ' : ''}): ${a.art} · ${a.adresse}${anh.length ? ` · ${anh.length} Anhang` + (anh.length > 1 ? 'e' : '') : ''}`);
  ERF.anh = [];
  if (mode === 'next') { erfReset(); f.elements.adresse.focus(); $('#erfErr').style.color = 'var(--ok)'; $('#erfErr').textContent = `Auftrag ${a.nr} gespeichert.`; setTimeout(() => { $('#erfErr').textContent = ''; $('#erfErr').style.color = ''; }, 3000); }
  else go('dash');
  if (mode === 'print') druckBlatt([a]);
});

/* Adresssuche (geo.admin.ch) */
let sT = null, sQ = 0;
const adrIn = $('#fErf').elements.adresse;
adrIn.addEventListener('input', () => {
  clearTimeout(sT); const q = adrIn.value.trim(); if (q.length < 3 || !navigator.onLine) { $('#sugg').hidden = true; return; }
  sT = setTimeout(async () => {
    const my = ++sQ;
    try {
      const r = await fetch(`https://api3.geo.admin.ch/rest/services/api/SearchServer?searchText=${encodeURIComponent(q)}&type=locations&origins=address,gg25,gazetteer&limit=6&sr=4326`);
      const j = await r.json(); if (my !== sQ) return;
      const res = (j.results || []).map(x => ({ label: String(x.attrs.label || '').replace(/<[^>]+>/g, '').trim(), lat: x.attrs.lat, lng: x.attrs.lon })).filter(x => x.label);
      const box = $('#sugg');
      if (!res.length) { box.hidden = true; return; }
      box.innerHTML = res.map((x, i) => `<button type="button" class="${i ? '' : 'first'}" data-i="${i}">${esc(x.label)}</button>`).join('') + '<div class="sh">Vorschläge von geo.admin.ch</div>';
      box._res = res; box.hidden = false;
    } catch (e) { $('#sugg').hidden = true; }
  }, 300);
});
adrIn.addEventListener('keydown', e => { const box = $('#sugg'); if (e.key === 'Enter' && !box.hidden && box._res) { e.preventDefault(); pickAdr(box._res[0]); } if (e.key === 'Escape') box.hidden = true; });
adrIn.addEventListener('blur', () => setTimeout(() => $('#sugg').hidden = true, 200));
$('#sugg').addEventListener('pointerdown', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); pickAdr($('#sugg')._res[+b.dataset.i]); } });
function pickAdr(x) { adrIn.value = x.label; ERF.lat = x.lat; ERF.lng = x.lng; $('#sugg').hidden = true; placeErfMarker(true); }

/* ---------- Karten ---------- */
const KS0 = CFG.karte || { lat: 47.4655, lng: 9.5905, zoom: 13 }, KH = window.FWPlattform ? FWPlattform.home([KS0.lat, KS0.lng]) : [KS0.lat, KS0.lng];
const KS = { lat: KH[0], lng: KH[1], zoom: window.FWPlattform ? FWPlattform.zoom(KS0.zoom) : KS0.zoom }; // Startort aus Einstellungen › Plattform
const TILES = {
  karte: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
  luft: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg'
};
const ATTR = '© <a href="https://www.swisstopo.admin.ch" target="_blank" rel="noopener">swisstopo</a>';
const mkTiles = k => L.tileLayer(TILES[k], { maxZoom: 19, maxNativeZoom: k === 'karte' ? 18 : 19, attribution: ATTR });
let erfMap = null, erfMk = null, erfOld = null;
function initErfMap() {
  if (!window.L) { $('#erfMap').innerHTML = '<p class="empty">Karte nicht geladen (App einmal mit Internet öffnen).</p>'; return; }
  if (!erfMap) {
    L.Control.Attribution.prototype.options.prefix = false; // nur «© swisstopo» anzeigen
    erfMap = L.map('erfMap', { zoomControl: true, attributionControl: true }).setView([KS.lat, KS.lng], KS.zoom);
    if (window.FWKarte) FWKarte.wisch(erfMap);
    mkTiles('karte').addTo(erfMap);
    erfOld = L.layerGroup().addTo(erfMap);
    erfMap.on('click', ev => { ERF.lat = +ev.latlng.lat.toFixed(6); ERF.lng = +ev.latlng.lng.toFixed(6); placeErfMarker(false); });
  }
  erfMap.invalidateSize(); placeErfMarker(true);
}
function placeErfMarker(center) {
  if (!erfMap) return;
  if (erfMk) { erfMk.remove(); erfMk = null; }
  if (ERF.lat != null) { erfMk = L.marker([ERF.lat, ERF.lng], { icon: pinIcon('offen', '!', false), zIndexOffset: 1000, interactive: false }).addTo(erfMap); if (center) erfMap.setView([ERF.lat, ERF.lng], 17); }
  else if (center) erfMap.setView([KS.lat, KS.lng], KS.zoom);
  $('#erfMapHint').textContent = ERF.lat != null ? 'Roter Punkt = dieser Auftrag. Zum Korrigieren auf die Karte tippen.' : 'Noch kein Punkt: Adresse aus den Vorschlägen wählen oder auf die Karte tippen.';
  drawErfOld(); checkDup();
}
/* Bereits erfasste Aufträge grau auf der Erfassungskarte (gegen Doppelerfassung) */
const STXT = { offen: 'Offen', reko: 'Reko', pendent: 'Pendent', disp: 'Disponiert', bew: 'In Bewältigung', vorort: 'Vor Ort', nach: 'Nacharbeiten', abg: 'Abgeschlossen' };
const others = () => S.A.filter(a => a.id !== ERF.edit && a.lat != null && a.lng != null);
function oldInfo(a) { return `Auftrag ${a.nr} · ${esc(a.art)} · ${esc(a.adresse)} · ${hm(a.tEin)}${may('bewaeltigung:sehen') && STXT[a.status] ? ' · ' + STXT[a.status] : ''}`; }
function drawErfOld() {
  if (!erfMap || !erfOld) return;
  erfOld.clearLayers();
  others().forEach(a => L.marker([a.lat, a.lng], { icon: L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14], html: `<div class="pin old${a.status === 'abg' ? ' done' : ''}">${esc(a.nr)}</div>` }) })
    .bindPopup(`<b>Schon erfasst</b><br>${oldInfo(a)}`).addTo(erfOld));
}
const normAdr = t => String(t || '').toLowerCase().replace(/[^a-z0-9äöüé]+/g, ' ').trim();
function distM(a, b, c, d) { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371000; }
function checkDup() {
  const box = $('#erfDup'); if (!box) return;
  const ad = normAdr(adrIn.value), hits = [];
  S.A.forEach(a => {
    if (a.id === ERF.edit) return;
    const d = ERF.lat != null && a.lat != null ? distM(ERF.lat, ERF.lng, a.lat, a.lng) : null;
    const same = ad.length > 3 && normAdr(a.adresse) === ad;
    if (same || (d != null && d <= 150)) hits.push({ a, d, same });
  });
  hits.sort((x, y) => (x.d ?? 0) - (y.d ?? 0));
  box.hidden = !hits.length;
  box.innerHTML = hits.length ? `<b>Achtung: In der Nähe ist schon ${hits.length === 1 ? 'ein Auftrag' : hits.length + ' Aufträge'} erfasst</b><ul>${hits.slice(0, 4).map(h => `<li>${oldInfo(h.a)} <small>(${h.same ? 'gleiche Adresse' : Math.round(h.d) + ' m'})</small></li>`).join('')}</ul><small>Bitte prüfen, ob es derselbe Einsatz ist. Speichern ist trotzdem möglich.</small>` : '';
}
adrIn.addEventListener('input', () => checkDup());
function pinIcon(st, nr, sel, bl) { return L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17], html: `<div class="pin${sel ? ' sel' : ''}${bl ? ' blink' : ''}" style="background:${PINC[st]};${st === 'pendent' ? 'color:#1a1a1a' : ''}">${esc(nr)}</div>` }); }
let lageMap = null, lageLayer = null, baseK = null, baseL = null;
function initLageMap() {
  if (!window.L) { $('#lageMap').innerHTML = '<p class="empty">Karte nicht geladen (App einmal mit Internet öffnen).</p>'; return; }
  if (!lageMap) {
    L.Control.Attribution.prototype.options.prefix = false;
    lageMap = L.map('lageMap').setView([KS.lat, KS.lng], KS.zoom);
    if (window.FWKarte) FWKarte.wisch(lageMap);
    baseK = mkTiles('karte').addTo(lageMap); baseL = mkTiles('luft');
    lageLayer = L.layerGroup().addTo(lageMap);
    const leg = L.control({ position: 'bottomleft' });
    leg.onAdd = () => { const d = L.DomUtil.create('div', 'legend'); d.innerHTML = [['offen', 'Offen'], ['reko', 'Reko'], ['pendent', 'Pendent'], ['disp', 'Disponiert'], ['vorort', 'Vor Ort tätig'], ['nach', 'Nacharbeiten'], ['abg', 'Abgeschlossen']].map(([k, l]) => `<div><i style="background:${PINC[k]}"></i>${l}</div>`).join(''); return d; };
    leg.addTo(lageMap);
    const sw = L.control({ position: 'topright' });
    sw.onAdd = () => { const d = L.DomUtil.create('div', 'mapsw'); d.innerHTML = '<button class="on" data-b="k">Karte</button><button data-b="l">Luftbild</button>'; L.DomEvent.disableClickPropagation(d);
      d.onclick = e => { const b = e.target.closest('[data-b]'); if (!b) return; d.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        if (b.dataset.b === 'l') { lageMap.removeLayer(baseK); baseL.addTo(lageMap); } else { lageMap.removeLayer(baseL); baseK.addTo(lageMap); } }; return d; };
    sw.addTo(lageMap);
    lageMap._fitted = false;
  }
  lageMap.invalidateSize(); drawPins();
}
function drawPins() {
  if (!lageMap) return; lageLayer.clearLayers();
  const pts = [];
  for (const a of filtA()) { if (a.lat == null) continue; pts.push([a.lat, a.lng]);
    L.marker([a.lat, a.lng], { icon: pinIcon(subOf(a), a.nr, a.id === S.sel, blinkt(a)), zIndexOffset: a.id === S.sel ? 1000 : 0, title: `${a.nr} ${a.art}` }).on('click', () => openDetail(a.id)).addTo(lageLayer); }
  if (!lageMap._fitted && pts.length) { lageMap.fitBounds(pts, { padding: [40, 40], maxZoom: 16 }); lageMap._fitted = true; }
}

/* ---------- 3 Spalten ---------- */
function cardHtml(a) {
  const st = subOf(a); let extra = '';
  if (a.status === 'reko' && a.reko) extra += `<span class="tag s-reko">Reko: ${esc(a.reko.wer.join(', '))}</span>${a.reko.vorOrt ? `<span class="tag s-vorort">vor Ort ${hm(a.reko.vorOrt)}</span>` : ''}`;
  if (a.abholung && a.status === 'pendent') extra += `<span class="tag s-abh">Abholung · ${(a.assigned || []).filter(i => personal().some(p => p.id === i)).length} AdF</span>`;
  else if (a.status === 'pendent') extra += a.rekoDone ? `<span class="tag s-reko">Reko erfolgt${a.reko ? ' · ' + esc(a.reko.wer.join(', ')) : ''}</span>` : '<span class="tag s-ohne">Ohne Reko</span>';
  if (a.status === 'bew' && Object.keys(a.transp || {}).length && st !== 'vorort') extra += `<span class="tag s-rueck">${Object.keys(a.transp).length}× nur Transport</span>`;
  if (a.status === 'bew') extra += st === 'vorort' ? `<span class="tag s-vorort">Vor Ort tätig · seit ${hm(a.tVorOrt)}</span>` : '<span class="tag s-disp">Disponiert</span>';
  let inf = '';
  if (a.status === 'offen') inf = [a.quelle + (a.melder ? ' · ' + a.melder : '')].join('');
  const nA = (a.anh || []).length; if (nA) inf = [inf, '📎 ' + nA].filter(Boolean).join(' · ');
  if (a.status === 'pendent' && a.bedarf) inf = 'Benötigt: ' + (bedarfText(a.bedarf) || '–') + (a.dauer ? ' · ca. ' + a.dauer : '');
  if (a.status === 'bew') inf = assignedText(a);
  if (a.status === 'nach') inf = (a.parentNr ? `aus Auftrag ${a.parentNr}` : '') + (a.text ? ' · ' + a.text : '');
  if (a.status === 'reko' && a.lageT) extra += `<span class="tag s-ohne">Lage gemeldet ${hm(a.lageT)}</span>`;
  if (a.status === 'abg' && a.folgeNr) extra += `<span class="tag s-nach">→ Folgeauftrag ${a.folgeNr}</span>`;
  if (a.status === 'abg' && a.abschluss) inf = a.abschluss;
  const ready = isReady(a);
  return `<button type="button" class="acard${ready ? ' ready' : ''}${a.prio === 'D' ? ' drg' : ''}${blinkt(a) ? ' blink' : ''}${a.id === S.sel ? ' sel' : ''}" data-a="${a.id}" id="c-${a.id}">
    <span class="h"><span class="nr">${a.nr}</span>${prioTag(a, true)}<time>${hm(a.tEin)}</time></span>
    <b>${esc(a.art)}</b><span class="ad">${esc(a.adresse)}</span>${extra ? `<span class="row" style="gap:4px">${extra}</span>` : ''}
    ${inf ? `<span class="inf">${esc(inf)}</span>` : ''}${a.status === 'bew' && a.nachf ? `<span class="go" style="background:var(--warn);color:#1a1a1a">Nachforderung: ${esc(bedarfText(a.nachf))}</span>` : ''}${ready ? '<span class="go">Mittel verfügbar – disponieren</span>' : ''}</button>`;
}
function renderBoard() {
  $('#board').innerHTML = COLS.map(([k, t, c]) => {
    let l = S.A.filter(a => a.status === k);
    l = k === 'abg' ? l.sort((x, y) => (y.tAbg || 0) - (x.tAbg || 0)) : l.sort(sortA);
    return `<section class="col" style="--c:${c}"><h3><span>${t}</span><i>${l.length}</i></h3><div class="cards">${l.map(cardHtml).join('') || '<p class="hint" style="padding:0 6px">–</p>'}</div></section>`;
  }).join('');
}
$('#board').addEventListener('click', e => { const c = e.target.closest('[data-a]'); if (c) openDetail(c.dataset.a); });

/* ---------- 3b Karte ---------- */
function filtA() { return S.A.filter(a => S.filt === 'alle' ? a.status !== 'abg' : a.status === S.filt).sort(sortA); }
function renderKarte() {
  const n = s => S.A.filter(a => a.status === s).length;
  $('#filt').innerHTML = [['alle', 'Aktive ' + S.A.filter(a => a.status !== 'abg').length], ...COLS.map(([k, t]) => [k, (k === 'bew' ? 'In Bew.' : t) + ' ' + n(k)])]
    .map(([k, l]) => `<button data-f="${k}" class="${S.filt === k ? 'on' : ''}">${l}</button>`).join('');
  const l = filtA();
  $('#mlist').innerHTML = l.map(cardHtml).join('') || '<p class="hint">Keine Aufträge.</p>';
  drawPins();
}
$('#filt').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; S.filt = b.dataset.f; if (lageMap) lageMap._fitted = false; renderKarte(); });
$('#mlist').addEventListener('click', e => { const c = e.target.closest('[data-a]'); if (!c) return; const a = A(c.dataset.a); S.sel = a.id;
  if (a.lat != null && lageMap) lageMap.setView([a.lat, a.lng], Math.max(lageMap.getZoom(), 16)); openDetail(a.id); });

/* ---------- 4 Personal & Fahrzeuge ---------- */
const PST = { abwesend: 'Nicht eingerückt', verfuegbar: 'Verfügbar', einsatz: 'Im Einsatz', abgetreten: 'Abgetreten', ausser: 'Ausser Betrieb', belassen: 'Vor Ort belassen' };
function renderMittel() {
  const ps = personal(), cnt = s => ps.filter(p => resOf(p.id, 'p').status === s).length;
  set('pSum', `${cnt('verfuegbar') + cnt('einsatz')} eingerückt · ${cnt('verfuegbar')} verfügbar · ${cnt('einsatz')} im Einsatz`);
  { const mm = mittel(), mc = k => mm.filter(m => resOf(m.id, 'm').status === k).length; set('mSum', `${mc('verfuegbar')} verfügbar · ${mc('einsatz') + mc('belassen')} im Einsatz${mc('ausser') ? ' · ' + mc('ausser') + ' ausser Betrieb' : ''}`); }
  $('#pSums').innerHTML = [['Eingerückt', cnt('verfuegbar') + cnt('einsatz'), ''], ['Verfügbar', cnt('verfuegbar'), 'var(--ok)'], ['Im Einsatz', cnt('einsatz'), 'var(--blue)'], ['Abgetreten', cnt('abgetreten'), 'var(--mute)']]
    .map(([l, v, c]) => `<div><span>${l}</span><b style="color:${c || 'inherit'}">${v}</b></div>`).join('');
  const ord = { einsatz: 0, verfuegbar: 1, abgetreten: 2, abwesend: 3 };
  $('#pList').innerHTML = ps.length ? [...ps].sort((x, y) => ord[resOf(x.id, 'p').status] - ord[resOf(y.id, 'p').status] || x.name.localeCompare(y.name, 'de')).map(p => {
    const r = resOf(p.id, 'p'), a = r.auftrag && A(r.auftrag);
    const b = { abwesend: '<button data-pa="in">Einrücken</button>', verfuegbar: '<button data-pa="out" class="ghost">Abtreten</button>', abgetreten: '<button data-pa="in">Wieder einrücken</button>',
      einsatz: a ? `<button data-a="${a.id}" class="ghost">Auftrag ${a.nr}${a.status === 'reko' ? ' (Reko)' : ''}</button>` : '<button data-pa="in">Freigeben</button>' }[r.status]
      + (r.status === 'verfuegbar' ? '<button data-pa="zu" class="blue">Zuweisen</button>' : '');
    const ci = ciOf(p.id), det = ci ? [ci.masch && !p.gast ? 'Maschinist' : '', ci.tel ? 'Tel. ' + ci.tel : '', p.gast ? 'nicht in Stammliste' : ''].filter(Boolean).join(' · ') : '';
    return `<li data-p="${p.id}"><span class="rg">${esc(p.rang || '')}</span><span><b style="font-weight:600">${esc(p.name)} ${esc(p.vorname)}</b> <span class="fk">${esc(p.fkt || '')}</span>${ci ? `<br><span class="fk"><span class="tag" title="per QR-Code">QR ${ci.status === 'an' ? hm(ci.t) : 'ab ' + hm(ci.t)}</span> ${esc(det)}</span>` : ''}</span><span class="acts">${rrList().some(x => x.pid === p.id) ? '<span class="tag s-rr" title="Rückruf angefordert">📞 Rückruf</span>' : ''}${r.status === 'verfuegbar' && r.wartet ? `<span class="tag s-wart" title="Neuer Auftrag angefordert">Wartet seit ${hm(r.wartet.t)}</span>` : ''}${r.status === 'verfuegbar' && r.unterwegs ? `<span class="tag s-rueck" title="Fährt ${esc(resName(r.unterwegs.fz))} zurück">Rückfahrt</span>` : `<span class="tag st-${r.status}">${PST[r.status]}</span>`}${b}</span></li>`;
  }).join('') : '<li class="empty">Noch kein Personal erfasst (Einstellungen → Stammdaten).</li>';
  $('#mGrid').innerHTML = mittel().map(m => {
    const r = resOf(m.id, 'm'), a = r.auftrag && A(r.auftrag);
    const b = r.status === 'verfuegbar' && r.unterwegs ? '<button data-ma="depot">Zurück im Depot</button>' : r.status === 'verfuegbar' ? '<button data-ma="aus" class="ghost">Ausser Betrieb</button>' : r.status === 'ausser' ? '<button data-ma="ok">Wieder verfügbar</button>'
      : (a ? `<button data-a="${a.id}" class="ghost">Auftrag ${a.nr}</button>` : '') + (r.status === 'belassen' ? '<button data-ma="ok">Zurück</button>' : (a ? '' : '<button data-ma="ok">Freigeben</button>'));
    const inf = r.status === 'verfuegbar' && r.unterwegs ? `Rückfahrt von Auftrag ${r.unterwegs.nr} seit ${hm(r.unterwegs.t)}${r.unterwegs.fahrer ? ' · Fahrer ' + resName(r.unterwegs.fahrer) : ''} – disponierbar` : (r.status === 'einsatz' || r.status === 'belassen') && a ? `${r.status === 'belassen' ? 'Vor Ort belassen – ' : ''}Auftrag ${a.nr} · ${a.adresse}` : (m.info || m.gattung || '');
    return `<div class="mcard${r.status === 'verfuegbar' ? ' av' : ''}" data-m="${m.id}"><div class="h"><b>${esc(m.name)}</b>${r.status === 'verfuegbar' && r.unterwegs ? '<span class="tag s-rueck">Rückfahrt</span>' : `<span class="tag st-${r.status}">${PST[r.status]}</span>`}</div><span class="inf">${esc(inf)}</span><div class="acts">${b}</div></div>`;
  }).join('') || '<p class="empty">Noch keine Fahrzeuge erfasst.</p>';
  renderEx();
}
/* Partner & Externe (Nachbarwehren, Rettung, Polizei …) aus der App «Mittel» bzw. der Mittelübersicht im Einsatzjournal
   (journale/{Journal-ID}.mittel.ex). Hier nur Anzeige; die eigenen Fahrzeuge und AdF führt diese App selbst. */
const EXW = { jid: '', un: null, m: null };
function exWatch() {
  const fb = BE && BE.fb; if (!fb || !S.eid || !S.meta.created) return;
  const fw = S.meta.fw, t0 = fw ? +String(fw).replace('fw-', '') : 0, jid = fw && t0 ? 'fw' + t0 : 'mf' + S.eid;
  if (EXW.jid === jid) return; if (EXW.un) EXW.un(); EXW.jid = jid; EXW.m = null;
  EXW.un = fb.F.onSnapshot(fb.F.doc(fb.fs, 'journale', jid), d => { EXW.m = d.exists() ? (d.data().mittel || {}) : {}; renderEx(); }, () => {});
}
function renderEx() {
  const L = dritte(), st = d => resOf(d.id, 'm'), ein = L.filter(d => st(d).status === 'einsatz').length;
  set('dSum', L.length ? `${L.length} erfasst · ${ein} im Einsatz` : 'keine erfasst');
  $('#exGrid').innerHTML = L.map(d => { const r = st(d), a = r.status === 'einsatz' && r.auftrag && A(r.auftrag);
    const grp = window.FWStamm && FWStamm.gruppeLabel ? FWStamm.gruppeLabel(d.gruppe) : d.gruppe;
    return `<div class="mcard${a ? '' : ' av'}" data-d="${esc(d.id)}"><div class="h"><b>${esc(d.name)}</b><span class="tag st-${a ? 'einsatz' : 'verfuegbar'}">${a ? 'Im Einsatz' : 'Frei'}</span></div><span class="inf">${esc([grp, d.info].filter(Boolean).join(' · '))}</span>
      <div class="acts">${a ? `<button data-a="${a.id}" class="ghost">Auftrag ${a.nr}</button>` : ''}${d.eigen && !a ? '<button data-dx="weg" class="ghost">Entfernen</button>' : ''}</div></div>`; }).join('')
    || '<p class="empty">Noch keine Dritten erfasst. Unten hinzufügen oder in Einstellungen › Partner &amp; Externe.</p>';
}
$('#exGrid').addEventListener('click', e => {
  const ab = e.target.closest('[data-a]'); if (ab) return openDetail(ab.dataset.a);
  const b = e.target.closest('[data-dx]'); if (!b) return; if (!may('personal:bearbeiten')) return nope();
  setRes(b.closest('[data-d]').dataset.d, 'm', { weg: true }); render();   // Änderungen an Mitteln: nichts ins Journal (Bastian)
});
$('#fDritte').addEventListener('submit', e => {
  e.preventDefault(); if (!may('personal:bearbeiten')) return nope(); const f = e.target, n = f.elements.name.value.trim(); if (!n || !S.eid) return;
  setRes('dx' + uid(), 'm', { dritte: true, name: n.slice(0, 60), gruppe: f.elements.gruppe.value.trim().slice(0, 30), status: 'verfuegbar', auftrag: null });
  f.reset(); render();
});
/* Auf-/Zuklappen der Bereiche merken (pro Gerät) */
document.querySelectorAll('details.sec').forEach(d => { const k = 'sec_' + d.dataset.sec; if (LP.get(k) === false) d.open = false; d.addEventListener('toggle', () => LP.set(k, d.open)); });
$('#pList').addEventListener('click', e => {
  const ab = e.target.closest('[data-a]'); if (ab) return openDetail(ab.dataset.a);
  if (e.target.closest('[data-pa]') && !may('personal:bearbeiten')) return nope();
  const b = e.target.closest('[data-pa]'); if (!b) return; const id = b.closest('[data-p]').dataset.p, p = personal().find(x => x.id === id);
  if (b.dataset.pa === 'zu') return openZu(id);
  if (b.dataset.pa === 'in') { setRes(id, 'p', { status: 'verfuegbar', auftrag: null }); log(`${pName(p)} eingerückt`); }
  else { setRes(id, 'p', { status: 'abgetreten', auftrag: null }); log(`${pName(p)} abgetreten`); }
  render();
});
$('#mGrid').addEventListener('click', e => {
  const ab = e.target.closest('[data-a]'); if (ab) return openDetail(ab.dataset.a);
  if (e.target.closest('[data-ma]') && !may('personal:bearbeiten')) return nope();
  const b = e.target.closest('[data-ma]'); if (!b) return; const id = b.closest('[data-m]').dataset.m, m = mittel().find(x => x.id === id);
  if (b.dataset.ma === 'depot') { imDepot(id); return render(); }
  if (b.dataset.ma === 'aus') { setRes(id, 'm', { status: 'ausser', auftrag: null }); log(`${m.name} ausser Betrieb`); } else { setRes(id, 'm', { status: 'verfuegbar', auftrag: null }); log(`${m.name} wieder verfügbar`); }
  render();
});
$('#bAllIn').onclick = () => { if (!may('personal:bearbeiten')) return nope(); const l = personal().filter(p => resOf(p.id, 'p').status === 'abwesend'); if (!l.length) return;
  confirmBox('Alle einrücken?', `${l.length} Personen werden als eingerückt und verfügbar gemeldet.`, () => { l.forEach(p => setRes(p.id, 'p', { status: 'verfuegbar', auftrag: null })); log(`${l.length} AdF eingerückt`); render(); }); };

/* ---------- Auftrag: Detail & Aktionen ---------- */
function openDetail(id) { if (S.sel !== id) S.justDisp = null; S.sel = id; renderDetail(); if (!$('#dA').open) $('#dA').showModal(); if (S.view === 'karte') drawPins(); }
$('#dA').addEventListener('close', () => { if (S.view === 'karte') drawPins(); });
function renderDetail() {
  const a = A(S.sel); if (!a) { $('#dA').close(); return; }
  const st = subOf(a), stTxt = a.status === 'bew' ? (st === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status];
  const rows = [['Eingang', `${hm(a.tEin)} · ${a.quelle}`], ['Meldende Person', [a.melder, a.tel].filter(Boolean).join(' · ')], ['Beschreibung', a.text],
    ['Reko', a.reko ? `${a.reko.wer.join(', ')} · ${hm(a.reko.t)}${a.reko.vorOrt ? ' · vor Ort ' + hm(a.reko.vorOrt) : ''}${a.reko.tEnd ? ' · fertig ' + hm(a.reko.tEnd) : ''}` : ''], ['Reko-Zeit', rekoDauer(a)], ['Lagebeurteilung', a.lageReko],
    ['Benötigt', a.bedarf ? bedarfText(a.bedarf) + (a.dauer ? ' · ca. ' + a.dauer : '') : ''], ['Zugewiesen', a.status === 'bew' ? assignedText(a) : ''],
    ['Zwischenmeldungen', (a.zw || []).map(z => `${hm(z.t)} ${z.von || ''}: ${[z.text, bedarfText(z) ? 'Nachforderung ' + bedarfText(z) : '', z.rest ? 'Restdauer ' + z.rest : ''].filter(Boolean).join(' · ')}`).join('\n')],
    ['Material vor Ort', (a.belassen || []).length || a.belassenFrei ? [...(a.belassen || []).map(resName), a.belassenFrei].filter(Boolean).join(', ') : ''],
    ['Disponiert', a.tDisp && a.status !== 'pendent' && a.status !== 'offen' ? hm(a.tDisp) : ''], ['Vor Ort', a.tVorOrt ? hm(a.tVorOrt) : ''], ['Abgeschlossen', a.tAbg && a.status === 'abg' ? hm(a.tAbg) + (a.abschluss ? ' · ' + a.abschluss : '') : '']]
    .filter(r => r[1]);
  const B = (act, label, cls) => `<button data-act="${act}" class="${cls || ''}">${label}</button>`;
  const acts = {
    offen: [B('reko', 'Reko schicken', 'rekob'), B('ohne', 'Ohne Reko → Pendent', 'warnb'), B('disp', 'Direkt disponieren', 'blue')],
    reko: [...(!(a.reko && a.reko.vorOrt) ? [B('rekoVor', 'Vor Ort', 'blue')] : []), B('lage', a.lageT ? 'Lagebeurteilung ändern' : 'Lagebeurteilung', a.lageT ? '' : 'rekob'),
      ...(a.lageT ? [B('rekoEnd', 'Reko abgeschlossen', 'rekob')] : []), B('rekoCancel', 'Reko abbrechen', 'ghost')],
    pendent: [B('disp', 'Disponieren', isReady(a) ? 'okb' : 'blue'), B('bedarf', 'Bedarf ändern'), B('abg', 'Ohne Einsatz abschliessen', 'ghost')],
    bew: [...(st === 'disp' ? [B('vorort', 'Vor Ort', 'blue')] : [B('zw', 'Zwischenmeldung', 'blue')]), B('disp', 'Zuteilung ändern'), B('abg', 'Auftrag erledigt', 'okb'), B('back', 'Zurück nach Pendent', 'ghost')],
    nach: [B('disp', 'Disponieren', 'blue'), B('abg', 'Ohne Einsatz abschliessen', 'ghost')],
    abg: [B('reopen', 'Wieder öffnen')]
  }[a.status];
  $('#dABody').innerHTML = `<div class="dh"><span class="nr">${a.nr}</span><div style="flex:1"><h3>${esc(a.art)}</h3><p>${esc(a.adresse)}</p></div>${prioTag(a)}<span class="tag s-${st}">${stTxt}</span></div>
    ${a.status !== 'abg' ? `<div class="prow"><span class="flab">Priorität</span><div class="chips pr">${PRIOS.map(([k, l]) => `<button type="button" data-prio="${k}" class="${a.prio === k ? 'on ' + prioCls(k) : ''}">${l}</button>`).join('')}</div>${prioHint(a.prio)}
      ${a.prio === 'D' ? `<div class="chips"><button type="button" data-sosi="1" class="${a.sosi ? 'on sosib' : ''}"><i class="bl"></i>Mit Sondersignal</button><button type="button" data-sosi="0" class="${!a.sosi ? 'on' : ''}">Ohne Sondersignal</button></div>` : ''}</div>` : ''}
    <dl class="dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd style="white-space:pre-line">${esc(v)}</dd>`).join('')}</dl>
    ${a.parent ? `<p>Folgeauftrag von <button class="ghost" data-act="goA" data-id="${a.parent}">Auftrag ${a.parentNr}</button></p>` : ''}${a.folge ? `<p>Folgeauftrag: <button class="ghost" data-act="goA" data-id="${a.folge}">Auftrag ${a.folgeNr}</button></p>` : ''}
    ${(a.anh || []).length ? `<span class="flab">Anhänge</span><div class="anh">${a.anh.map((f, i) => `<button class="file" data-file="${i}">${SVGF}${esc(f.name)} <small>${kb(f.size)}</small></button>`).join('')}</div>` : ''}
    ${(a.fotos || []).length ? `<span class="flab">Fotos vom Handy</span><div class="anh">${a.fotos.map((f, i) => `<button class="file" data-foto="${i}" style="padding:4px"><img src="${esc(imgSrc(f.data))}" alt="Foto ${i + 1}" style="height:70px;border-radius:6px"> <small>${hm(f.t)} ${esc(f.von || '')}</small></button>`).join('')}</div>` : ''}
    ${isReady(a) ? '<div class="note ok"><b>Die benötigten Mittel sind verfügbar.</b></div>' : ''}
    <div class="acts2">${acts.join('')}</div>
    ${S.justDisp === a.id && a.status === 'bew' ? `<div class="note ok"><b>Auftrag disponiert.</b> Auftragsblatt für die AdF ausdrucken? <button data-act="print" class="okb" style="margin-left:6px">Auftragsblatt drucken</button></div>` : ''}
    <div class="dbtn"><button data-act="print" class="ghost">${a.status === 'abg' ? 'Auftragsrapport (PDF)' : 'Auftragsblatt (PDF)'}</button><button data-act="edit" class="ghost">Bearbeiten</button>${a.lat != null ? '<button data-act="map" class="ghost">Auf Karte zeigen</button>' : ''}<button data-act="close" class="dark">Schliessen</button></div>`;
}
$('#dABody').addEventListener('click', e => {
  const fb = e.target.closest('[data-file]'); if (fb) return openFile(A(S.sel).anh[+fb.dataset.file]);
  const fo = e.target.closest('[data-foto]'); if (fo) { const w = window.open(); if (w) { const im = w.document.createElement('img'); im.src = imgSrc(A(S.sel).fotos[+fo.dataset.foto].data); im.style.maxWidth = '100%'; w.document.body.appendChild(im); } return; }
  const rb = e.target.closest('[data-act],[data-prio],[data-sosi]');
  if (rb) { const need = rb.dataset.act ? ACT_RECHT[rb.dataset.act] : 'bewaeltigung:bearbeiten'; if (need && !may(need)) return nope(); }
  const pb = e.target.closest('[data-prio]'); if (pb) { const a = A(S.sel); setPrio(a, a.prio === pb.dataset.prio ? null : pb.dataset.prio, 'KP'); saveA(a); return; }
  const sb = e.target.closest('[data-sosi]'); if (sb) { const a = A(S.sel), v = sb.dataset.sosi === '1'; if (!!a.sosi !== v) { a.sosi = v; log(`Auftrag ${a.nr}: ${v ? 'mit' : 'ohne'} Sondersignal`); saveA(a); } return; }
  const b = e.target.closest('[data-act]'); if (!b) return; const a = A(S.sel), act = b.dataset.act, now = Date.now();
  if (act === 'close') return $('#dA').close();
  if (act === 'print') { S.justDisp = null; renderDetail(); return druckBlatt([a]); }
  if (act === 'edit') { $('#dA').close(); return go('erfassen', { edit: a.id }); }
  if (act === 'map') { $('#dA').close(); go('karte'); setTimeout(() => lageMap && lageMap.setView([a.lat, a.lng], 17), 80); return; }
  if (act === 'reko') return openPick(a, 'reko');
  if (act === 'ohne') return openBed(a, 'ohne');
  if (act === 'rekoEnd') return openBed(a, 'reko');
  if (act === 'lage') return openBed(a, 'lage');
  if (act === 'rekoVor') { if (a.reko) a.reko.vorOrt = now; saveA(a); log(`Auftrag ${a.nr}: Reko vor Ort`); return; }
  if (act === 'zw') return openZw(a);
  if (act === 'goA') { S.sel = b.dataset.id; return renderDetail(); }
  if (act === 'bedarf') return openBed(a, 'edit');
  if (act === 'disp') return openPick(a, 'disp');
  if (act === 'abg') return openAbg(a);
  if (act === 'rekoCancel') return confirmBox('Reko abbrechen?', 'Der Auftrag geht zurück nach «Offen», die Reko-Leute werden wieder verfügbar.', () => {
    release(a, a.reko ? a.reko.ids : []); a.status = 'offen'; a.reko = null; saveA(a); log(`Auftrag ${a.nr}: Reko abgebrochen`); });
  if (act === 'vorort') { a.sub = 'vorort'; a.tVorOrt = now; log(`Auftrag ${a.nr}: vor Ort tätig`); transportFrei(a, now); saveA(a); return; }
  if (act === 'back') return confirmBox('Zurück nach «Pendent»?', 'Alle zugewiesenen Leute und Mittel werden wieder verfügbar.', () => {
    release(a); a.assigned = []; a.extra = ''; a.status = 'pendent'; a.sub = null; a.tVorOrt = null; saveA(a); log(`Auftrag ${a.nr}: zurück nach Pendent, Mittel freigegeben`); });
  if (act === 'reopen') { a.status = 'offen'; a.tAbg = null; saveA(a); log(`Auftrag ${a.nr} wieder geöffnet`); }
});

/* Zuweisen von der Person aus */
let ZU = null;
function openZu(pid) {
  const p = personal().find(x => x.id === pid); ZU = pid;
  $('#zuTitle').textContent = pName(p) + ' zuweisen';
  const ORD = ['offen', 'reko', 'pendent', 'bew', 'nach'];
  const l = S.A.filter(a => a.status !== 'abg').sort((x, y) => ORD.indexOf(x.status) - ORD.indexOf(y.status) || sortA(x, y));
  $('#zuList').innerHTML = l.map(a => {
    const st = subOf(a), lab = a.status === 'bew' ? (st === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status];
    const btns = a.status === 'offen' ? `<button data-zu="reko" data-a="${a.id}" class="rekob">Als Reko</button><button data-zu="disp" data-a="${a.id}" class="blue">Disponieren</button>`
      : a.status === 'reko' ? `<button data-zu="reko" data-a="${a.id}" class="rekob">Zur Reko dazu</button>` : `<button data-zu="disp" data-a="${a.id}" class="blue">${a.status === 'bew' ? 'Dazu disponieren' : 'Disponieren'}</button>`;
    return `<li><div><b>${a.nr} · ${esc(a.art)}</b> ${prioTag(a)} <span class="tag s-${st}">${lab}</span><br><span>${esc(a.adresse)}${a.bedarf ? ' · Benötigt: ' + esc(bedarfText(a.bedarf)) : ''}</span></div><span class="row">${btns}</span></li>`;
  }).join('') || '<li><span>Keine offenen Aufträge.</span></li>';
  $('#dZu').showModal();
}
$('#zuList').addEventListener('click', e => {
  if (!may('personal:bearbeiten')) return nope();
  const b = e.target.closest('[data-zu]'); if (!b) return; const a = A(b.dataset.a), pid = ZU, p = personal().find(x => x.id === pid), now = Date.now();
  $('#dZu').close();
  if (resOf(pid, 'p').status !== 'verfuegbar') return;
  setRes(pid, 'p', { status: 'einsatz', auftrag: a.id });
  if (b.dataset.zu === 'reko') {
    if (a.status === 'reko' && a.reko) { a.reko.ids = [...a.reko.ids, pid]; a.reko.wer = [...a.reko.wer, resName(pid)]; a.reko.lead = pickLead(a.reko.ids); log(`Auftrag ${a.nr}: ${pName(p)} zur Reko dazu`); }
    else { a.status = 'reko'; a.reko = { ids: [pid], wer: [resName(pid)], t: now, lead: pid }; log(`Auftrag ${a.nr}: Reko durch ${pName(p)}`); }
  } else {
    a.assigned = [...(a.assigned || []), pid]; a.lead = pickLead(a.assigned);
    if (a.status !== 'bew') { a.status = 'bew'; a.sub = 'disp'; a.tDisp = now; }
    log(`Auftrag ${a.nr}: ${pName(p)} disponiert`);
  }
  saveA(a); render();
});

/* Reko schicken / Disponieren */
let PK = null;
function openPick(a, mode) {
  const cur = new Set(mode === 'disp' ? (a.assigned || []) : []);
  const ordered = mode === 'disp' && a.lead && cur.has(a.lead) ? [a.lead, ...[...cur].filter(i => i !== a.lead)] : [...cur];
  PK = { id: a.id, mode, sel: new Set(ordered), tr: mode === 'disp' ? { ...(a.transp || {}) } : {} };
  $('#pkTitle').textContent = `Auftrag ${a.nr}: ${mode === 'reko' ? 'Reko schicken' : a.status === 'bew' ? 'Zuteilung ändern' : 'Disponieren'}`;
  $('#pkMW').hidden = mode === 'reko'; $('#pkExtraL').hidden = mode === 'reko'; $('#pkPL').textContent = mode === 'reko' ? 'Wer macht die Reko?' : 'Personal';
  $('#fPick').elements.extra.value = mode === 'disp' ? (a.extra || '') : '';
  const bd = $('#pkBedarf'); bd.hidden = !(mode === 'disp' && a.bedarf); if (!bd.hidden) bd.textContent = 'Benötigt: ' + (bedarfText(a.bedarf) || '–') + (a.dauer ? ' · ca. ' + a.dauer : '');
  $('#pkErr').textContent = ''; $('#pkGW').open = false; $('#pkDW').open = false; renderPick(); $('#dPick').showModal();
}
function renderPick() {
  const ru = (id, k) => { const r = resOf(id, k); return r.status === 'verfuegbar' && r.unterwegs ? ' <span class="x">↩ Rückfahrt</span>' : ''; };
  const a = A(PK.id), mine = id => (a.assigned || []).includes(id);
  const ps = personal().filter(p => resOf(p.id, 'p').status === 'verfuegbar' || (PK.mode === 'disp' && mine(p.id)));
  const ms = mittel().filter(m => resOf(m.id, 'm').status === 'verfuegbar' || (PK.mode === 'disp' && mine(m.id)));
  const drv = Object.values(PK.tr || {}).filter(Boolean), lead = pickLead([...PK.sel].filter(i => !drv.includes(i))) || pickLead([...PK.sel]);
  $('#pkP').innerHTML = ps.map(p => `<button type="button" data-id="${p.id}" class="${PK.sel.has(p.id) ? 'on' : ''}">${p.id === lead ? '★ ' : ''}${esc(pName(p))}${ciOf(p.id) && ciOf(p.id).status === 'an' ? ' <span class="x">📱</span>' : ''}${(p.fkt || (ciOf(p.id) || {}).masch) ? ` <span class="x">${esc(p.fkt || 'Maschinist')}</span>` : ''}${ru(p.id, 'p')}${resOf(p.id, 'p').wartet ? ' <span class="x">⏳ wartet</span>' : ''}</button>`).join('') || '<span class="hint">Niemand verfügbar. Personal unter «Personal / Fahrzeuge / Dritte» einrücken.</span>';
  $('#pkM').innerHTML = ms.map(m => `<button type="button" data-id="${m.id}" class="${PK.sel.has(m.id) ? 'on' : ''}">${esc(m.name)}${ru(m.id, 'm')}</button>`).join('') || '<span class="hint">Keine Fahrzeuge verfügbar.</span>';
  const gs = geraete().filter(m => resOf(m.id, 'm').status === 'verfuegbar' || (PK.mode === 'disp' && mine(m.id))), ngs = gs.filter(m => PK.sel.has(m.id)).length;
    $('#pkG').innerHTML = gs.map(m => `<button type="button" data-id="${m.id}" class="${PK.sel.has(m.id) ? 'on' : ''}">${esc(m.name)}${ru(m.id, 'm')}</button>`).join('') || '<span class="hint">Keine Geräte verfügbar.</span>';
  const ds = dritte().filter(d => resOf(d.id, 'm').status !== 'einsatz' || (PK.mode === 'disp' && mine(d.id))), nds = ds.filter(d => PK.sel.has(d.id)).length;
  $('#pkD').innerHTML = ds.map(d => `<button type="button" data-id="${esc(d.id)}" class="${PK.sel.has(d.id) ? 'on' : ''}">${esc(d.name)}${d.gruppe ? ` <span class="x">${esc(window.FWStamm && FWStamm.gruppeLabel ? FWStamm.gruppeLabel(d.gruppe) : d.gruppe)}</span>` : ''}</button>`).join('') || '<span class="hint">Keine Dritten frei. Erfassen unter «Personal / Fahrzeuge / Dritte».</span>';
  $('#pkDW').hidden = PK.mode === 'reko'; $('#pkDS').textContent = 'Dritte' + (nds ? ` (${nds} gewählt)` : '');
  $('#pkGW').hidden = PK.mode === 'reko' || !gs.length; $('#pkGS').textContent = 'Geräte' + (ngs ? ` (${ngs} gewählt)` : '');
  $('#pkLead').textContent = lead ? '★ Führung: ' + pName(personal().find(p => p.id === lead)) + ' – macht die Rückmeldungen auf dem Handy. Es führt der höchste Rang (Of vor Uof vor Soldat), bei gleichem Rang wer zuerst gewählt wurde.' : 'Es führt der höchste Rang (★).';
  const selM = ms.filter(m => PK.sel.has(m.id)), selP = ps.filter(p => PK.sel.has(p.id));
  Object.keys(PK.tr).forEach(m => { if (!PK.sel.has(m)) delete PK.tr[m]; else if (PK.tr[m] && !PK.sel.has(PK.tr[m])) PK.tr[m] = ''; });
  $('#pkTrW').hidden = PK.mode === 'reko' || !selM.length;
  $('#pkTr').innerHTML = selM.map(m => { const t = m.id in PK.tr, f = PK.tr[m.id];
    const fahr = t ? `<span class="fr">Fahrer (fährt zurück):</span><div class="chips dk">${selP.map(p => `<button type="button" data-trf="${m.id}" data-p="${p.id}" class="${f === p.id ? 'on' : ''}">${esc(pShort(p))}${(ciOf(p.id) || {}).masch ? ' 🚒' : ''}</button>`).join('') || '<span class="hint">Zuerst Personal wählen</span>'}</div>` : '';
    return `<div class="tr"><b>${esc(m.name)}</b><div class="chips dk"><button type="button" data-tr="${m.id}" data-v="0" class="${t ? '' : 'on'}">Bleibt vor Ort</button><button type="button" data-tr="${m.id}" data-v="1" class="${t ? 'on' : ''}">Nur Transport</button></div>${fahr}</div>`; }).join('');
  const np = ps.filter(p => PK.sel.has(p.id)).length; $('#pkOk').textContent = PK.mode === 'reko' ? 'Reko schicken' : `Disponieren${np ? ' (' + np + ' AdF)' : ''}`;
}
$('#pkTr').addEventListener('click', e => {
  const t = e.target.closest('[data-tr]'), f = e.target.closest('[data-trf]');
  if (t) { if (t.dataset.v === '1') { if (!(t.dataset.tr in PK.tr)) { const ms = [...PK.sel].filter(i => personal().some(p => p.id === i)); PK.tr[t.dataset.tr] = ms.find(i => (ciOf(i) || {}).masch && !Object.values(PK.tr).includes(i)) || ''; } } else delete PK.tr[t.dataset.tr]; renderPick(); }
  if (f) { PK.tr[f.dataset.trf] = PK.tr[f.dataset.trf] === f.dataset.p ? '' : f.dataset.p; renderPick(); }
});
for (const id of ['#pkP', '#pkM', '#pkG', '#pkD']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; const i = b.dataset.id; PK.sel.has(i) ? PK.sel.delete(i) : PK.sel.add(i); renderPick(); });
$('#fPick').addEventListener('submit', e => {
  if (!may(PK.mode === 'reko' ? 'bewaeltigung:bearbeiten' : 'personal:bearbeiten')) { e.preventDefault(); return nope(); }
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const a = A(PK.id), ids = [...PK.sel], extra = e.target.elements.extra.value.trim(), now = Date.now();
  if (!ids.length && !(PK.mode === 'disp' && extra)) { e.preventDefault(); $('#pkErr').textContent = 'Bitte mindestens eine Person oder ein Mittel wählen.'; return; }
  if (PK.mode === 'reko') {
    ids.forEach(id => setRes(id, 'p', { status: 'einsatz', auftrag: a.id }));
    const wer = ids.map(resName); a.status = 'reko'; a.reko = { ids, wer, t: now, lead: pickLead(ids) }; saveA(a); log(`Auftrag ${a.nr}: Reko durch ${wer.join(', ')}`); return;
  }
  const before = a.assigned || [], removed = before.filter(i => !ids.includes(i));
  release(a, removed);
  ids.forEach(id => setRes(id, personal().some(p => p.id === id) ? 'p' : 'm', { status: 'einsatz', auftrag: a.id }));
  const wasBew = a.status === 'bew'; a.assigned = ids; a.extra = extra;
  a.transp = Object.fromEntries(Object.entries(PK.tr).filter(([m]) => ids.includes(m)));
  const fahrer = Object.values(a.transp).filter(Boolean); a.lead = pickLead(ids.filter(i => !fahrer.includes(i))) || pickLead(ids);
  if (!wasBew) { a.status = 'bew'; a.sub = 'disp'; a.tDisp = now; }
  const trTxt = Object.keys(a.transp).length ? ' · nur Transport: ' + Object.entries(a.transp).map(([m, f]) => resName(m) + (f ? ' (Fahrer ' + resName(f) + ')' : '')).join(', ') : '';
  if (wasBew && a.sub === 'vorort') transportFrei(a, now);
  S.justDisp = a.id; saveA(a); log(`Auftrag ${a.nr} ${wasBew ? 'Mittel geändert' : 'disponiert'}: ${assignedText(a) || '–'}${trTxt}`);
});

/* Reko-Ergebnis / Benötigte Mittel */
let BD = null;
function openBed(a, mode) {
  const b = a.bedarf || { adf: 0, m: {} };
  BD = { id: a.id, mode, adf: b.adf || 0, m: { ...(b.m || {}) }, fzT: b.fzT || '', mT: b.mT || '', dauer: a.dauer || '', prio: a.prio };
  $('#bdTitle').textContent = `Auftrag ${a.nr}: ${mode === 'reko' ? 'Reko abgeschlossen' : mode === 'lage' ? 'Lagebeurteilung' : mode === 'ohne' ? 'Ohne Reko nach «Pendent»' : 'Benötigte Mittel'}`;
  $('#bdLageL').firstChild.textContent = mode === 'reko' || mode === 'lage' ? 'Lagebeurteilung' : 'Bemerkung';
  $('#fBed').elements.lage.value = a.lageReko || ''; $('#fBed').elements.fzT.value = BD.fzT; $('#fBed').elements.mT.value = BD.mT;
  $('#bdNone').hidden = mode !== 'reko'; $('#bdDisp').hidden = mode === 'edit' || mode === 'lage';
  $('#bdPend').textContent = mode === 'edit' || mode === 'lage' ? 'Speichern' : 'In «Pendent» setzen';
  $('#bdGW').open = !!BD.mT; renderBed(); $('#dBed').showModal();
}
/* Bedarfs-Knopf: nicht gewählt = antippen wählt 1; nur 1 vorhanden = an/aus; mehrere vorhanden = − Zahl + (bis zur Anzahl in den Grunddaten) */
const bedChip = (g, n, max) => n && max > 1
  ? `<span class="cnt"><button type="button" data-g="${esc(g)}" data-d="-1" aria-label="${esc(g)} weniger">−</button><b>${n}× ${esc(g)}<small>von ${max}</small></b><button type="button" data-g="${esc(g)}" data-d="1" aria-label="${esc(g)} mehr"${n >= max ? ' disabled' : ''}>+</button></span>`
  : `<button type="button" data-g="${esc(g)}" data-d="${n ? -1 : 1}" class="${n ? 'on' : ''}">${esc(g)}${max > 1 ? `<small class="vz">${max}</small>` : ''}</button>`;
const bedStep = (m, b, max) => { const g = b.dataset.g, n = Math.min(Math.max(0, (m[g] || 0) + (+b.dataset.d || 1)), Math.max(1, max)); if (n) m[g] = n; else delete m[g]; };
function renderBed() {
  $('#adfN').textContent = BD.adf; $('#bdPH').innerHTML = prioHint(BD.prio);
  const gN = gattungN(), gb = g => bedChip(g, BD.m[g] || 0, gN[g] || 1);
  $('#bdM').innerHTML = gattungen().map(gb).join('') || '<span class="hint">Keine Fahrzeuge erfasst.</span>';
  const gg = gattungenG(), ng = gg.reduce((s, g) => s + (BD.m[g] || 0), 0);
  $('#bdGW').hidden = false; $('#bdG').hidden = !gg.length; $('#bdGS').textContent = 'Geräte' + (ng ? ` (${ng} gewählt)` : ''); $('#bdG').innerHTML = gg.map(gb).join('');
  chipRow('#bdD', DAUER.map(d => [d, d]), BD.dauer); chipRow('#bdP', PRIOS.map(([p]) => [p, PRIO_L[p]]), BD.prio);
  const fake = { status: 'pendent', bedarf: { adf: BD.adf, m: BD.m } }, note = $('#bdNote');
  const hasNeed = BD.adf || Object.values(BD.m).some(Boolean) || fr($('#fBed').elements.fzT.value) || fr($('#fBed').elements.mT.value);
  note.hidden = !hasNeed || BD.mode === 'edit';
  if (!note.hidden) { const ok = isReady(fake); note.className = 'note' + (ok ? ' ok' : '');
    note.textContent = ok ? 'Die benötigten Mittel sind im Moment verfügbar – du kannst sofort disponieren.' : 'Nicht alle benötigten Mittel sind im Moment verfügbar. Der Auftrag kommt in «Pendent», bis sie frei sind.'; }
}
$('#fBed').elements.fzT.addEventListener('input', () => renderBed()); $('#fBed').elements.mT.addEventListener('input', () => renderBed());
$('#adfMinus').onclick = () => { BD.adf = Math.max(0, BD.adf - 1); renderBed(); };
$('#adfPlus').onclick = () => { BD.adf++; renderBed(); };
for (const id of ['#bdM', '#bdG']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; bedStep(BD.m, b, gattungN()[b.dataset.g] || 1); renderBed(); });
$('#bdD').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { BD.dauer = BD.dauer === b.dataset.v ? '' : b.dataset.v; renderBed(); } });
$('#bdP').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { BD.prio = BD.prio === b.dataset.v ? null : b.dataset.v; renderBed(); } });
$('#fBed').addEventListener('submit', e => {
  const v = e.submitter && e.submitter.value; if (!v || v === 'cancel') return;
  const a = A(BD.id), now = Date.now(), lage = e.target.elements.lage.value.trim();
  Object.keys(BD.m).forEach(k => { if (!BD.m[k]) delete BD.m[k]; });
  a.bedarf = { adf: BD.adf, m: BD.m, fzT: fr(e.target.elements.fzT.value), mT: fr(e.target.elements.mT.value) }; a.dauer = BD.dauer; setPrio(a, BD.prio, 'KP'); a.lageReko = lage;
  if (BD.mode === 'lage') { a.lageT = now; saveA(a); log(`Auftrag ${a.nr}: Lagebeurteilung: ${lage || '–'} · Benötigt: ${bedarfText(a.bedarf) || '–'}${a.dauer ? ', ca. ' + a.dauer : ''}`); return; }
  if (BD.mode === 'edit') { saveA(a); log(`Auftrag ${a.nr}: benötigte Mittel ${bedarfText(a.bedarf) || '–'}`); return; }
  if (BD.mode === 'reko') { a.lageT = a.lageT || now; rekoFertig(a, now, v === 'none', 'KP'); saveA(a); if (v === 'disp') setTimeout(() => openPick(a, 'disp'), 50); return; }
  if (v === 'none') { a.status = 'abg'; a.tAbg = now; a.abschluss = 'Kein Einsatz nötig' + (lage ? ': ' + lage : ''); saveA(a); log(`Auftrag ${a.nr}: Reko – kein Einsatz nötig, abgeschlossen`); return; }
  a.status = 'pendent'; a.ohneReko = BD.mode === 'ohne'; saveA(a);
  log(`Auftrag ${a.nr}: ${BD.mode === 'reko' ? 'Reko abgeschlossen' : 'ohne Reko'} → Pendent. Benötigt: ${bedarfText(a.bedarf) || '–'}${a.dauer ? ', ca. ' + a.dauer : ''}${lage ? ' – ' + lage : ''}`);
  if (v === 'disp') setTimeout(() => openPick(a, 'disp'), 50);
});

/* Abschliessen */
let ABG = null;
let ABEL = new Set(), ANACH = false;
function openAbg(a) {
  ABG = a.id; ABEL = new Set(); ANACH = false; AABH = !(a.assigned || []).some(i => mittelAlle().some(m => m.id === i)) && !a.abholung; $('#abgTitle').textContent = `Auftrag ${a.nr}: ${a.status === 'bew' ? 'Auftrag erledigt' : 'abschliessen'}`; $('#fAbg').reset();
  $('#abgExtra').hidden = a.status !== 'bew'; renderAbg(); $('#dAbg').showModal();
}
function renderAbg() {
  const a = A(ABG), ml = (a.assigned || []).filter(i => mittelAlle().some(m => m.id === i));
  $('#abgBel').innerHTML = ml.length ? ml.map(i => `<button type="button" data-b="${i}" class="${ABEL.has(i) ? 'on' : ''}">${esc(resName(i))}</button>`).join('') : '<span class="hint">Keine Mittel zugewiesen.</span>';
  $$('#abgNach button').forEach(b => b.classList.toggle('on', (b.dataset.n === '1') === ANACH)); $('#abgNachL').hidden = !ANACH;
  $('#abgHint').hidden = !(ANACH || ABEL.size || $('#fAbg').elements.belFrei.value.trim());
  $('#abgAbhW').hidden = !!a.abholung || !(a.assigned || []).some(i => personal().some(p => p.id === i)); $$('#abgAbh button').forEach(b => b.classList.toggle('on', (b.dataset.h === '1') === AABH)); $('#abgAbhHint').hidden = !AABH;
}
$('#abgBel').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; ABEL.has(b.dataset.b) ? ABEL.delete(b.dataset.b) : ABEL.add(b.dataset.b); renderAbg(); });
let AABH = false;
$('#abgAbh').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; AABH = b.dataset.h === '1'; renderAbg(); });
$('#abgNach').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; ANACH = b.dataset.n === '1'; renderAbg(); });
$('#fAbg').elements.belFrei.addEventListener('input', renderAbg);
$('#fAbg').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const a = A(ABG), f = e.target.elements;
  if (ANACH && !f.nachT.value.trim()) { e.preventDefault(); f.nachT.focus(); return; }
  finishA(a, { t: Date.now(), text: f.txt.value.trim(), belassen: [...ABEL], belassenFrei: f.belFrei.value.trim(), nach: ANACH, nachText: f.nachT.value.trim(), abholen: AABH && !$('#abgAbhW').hidden, von: 'KP' });
  saveA(a);
});
/* Zwischenmeldung im KP (z. B. per Funk) */
let ZW = null;
function openZw(a) { ZW = { id: a.id, dauer: '' }; $('#zwTitle').textContent = `Auftrag ${a.nr}: Zwischenmeldung`; $('#fZw').reset(); chipRow('#zwD', DAUER.map(d => [d, d]), ''); $('#dZw').showModal(); }
$('#zwD').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { ZW.dauer = ZW.dauer === b.dataset.v ? '' : b.dataset.v; chipRow('#zwD', DAUER.map(d => [d, d]), ZW.dauer); } });
$('#fZw').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const a = A(ZW.id), f = e.target.elements, nf = f.nach.value.trim();
  zwischen(a, { t: Date.now(), text: [f.txt.value.trim(), nf ? 'Nachforderung: ' + nf : ''].filter(Boolean).join(' · '), adf: 0, m: {}, rest: ZW.dauer, von: 'KP' });
  if (nf) a.nachf = { adf: 0, m: { [nf]: 1 }, t: Date.now() };
  saveA(a);
});

function confirmBox(title, text, ok) { $('#cTitle').textContent = title; $('#cText').textContent = text; const d = $('#dC'); d.returnValue = ''; d.onclose = () => { if (d.returnValue === 'ok') ok(); }; d.showModal(); }

/* ---------- Einstellungen & Stammdaten ---------- */
let ST = null;
function openSettings() {
  const f = $('#fS'); ST = { personal: clone(personal()), mittel: clone(mittel()) };
  f.elements.dev.value = LP.get('dev') || ''; ['D', 'P1', 'P2', 'P3'].forEach(p => { f.elements['pt' + p].value = prioText(p); }); f.elements.org.value = S.settings.org || ''; f.elements.arten.value = S.settings.arten || '';
  $('#sEreignis').hidden = !S.eid; if (S.eid) { f.elements.eName.value = S.meta.name || ''; f.elements.eEl.value = S.meta.el || ''; $('#bCloseE').hidden = !!S.meta.closed; }
  $('#sAdm').hidden = true; $('#bAdm').hidden = false; $('#bLogout').hidden = SY.mode !== 'cloud' || !SY.user;
  $('#sInfo').textContent = `Version ${VERSION} · ${SY.mode === 'cloud' ? 'Synchronisation über Firebase' + (SY.user ? ' · ' + SY.user.email : '') : 'Nur lokal auf diesem Gerät (keine Synchronisation)'}`;
  $('#sStamm').hidden = !S.stamm; $('#sOrg').hidden = $('#sLists').hidden = !!S.stamm;
  renderStamm(); $('#dS').showModal();
}
function renderStamm() {
  $('#spCount').textContent = `(${ST.personal.length})${ST.personal.some(p => p.muster) ? ' – Musterdaten, bitte durch eure Leute ersetzen' : ''}`;
  $('#spList').innerHTML = ST.personal.map((p, i) => `<li><span><b>${esc(p.rang || '')}</b> ${esc(p.name)} ${esc(p.vorname)} <small class="hint">${esc(p.fkt || '')}</small></span><button type="button" class="ghost" data-dp="${i}">Löschen</button></li>`).join('') || '<li>Leer</li>';
  $('#smList').innerHTML = ST.mittel.map((m, i) => `<li><span><b>${esc(m.name)}</b> <small class="hint">${esc(m.gattung || '')}${m.info ? ' · ' + esc(m.info) : ''}</small></span><button type="button" class="ghost" data-dm="${i}">Löschen</button></li>`).join('') || '<li>Leer</li>';
}
$('#bSet').onclick = openSettings;
$('#bAdm').onclick = () => { $('#sAdm').hidden = false; $('#bAdm').hidden = true; };
$('#spAdd').onclick = () => { const v = $('#spV').value.trim(), n = $('#spN').value.trim(); if (!v || !n) return;
  ST.personal.push({ id: uid(), vorname: v, name: n, rang: $('#spR').value, fkt: $('#spF').value.trim() }); ST.personal.sort((a, b) => (a.name + a.vorname).localeCompare(b.name + b.vorname, 'de'));
  ['#spV', '#spN', '#spF'].forEach(x => $(x).value = ''); $('#spV').focus(); renderStamm(); };
$('#smAdd').onclick = () => { const n = $('#smN').value.trim(); if (!n) return; ST.mittel.push({ id: uid(), name: n, gattung: $('#smG').value.trim() || n.replace(/\s*\d+$/, ''), info: $('#smI').value.trim() });
  ['#smN', '#smG', '#smI'].forEach(x => $(x).value = ''); $('#smN').focus(); renderStamm(); };
$('#spList').addEventListener('click', e => { const b = e.target.closest('[data-dp]'); if (b) { ST.personal.splice(+b.dataset.dp, 1); renderStamm(); } });
$('#smList').addEventListener('click', e => { const b = e.target.closest('[data-dm]'); if (b) { ST.mittel.splice(+b.dataset.dm, 1); renderStamm(); } });
$('#fS').addEventListener('submit', e => {
  const v = e.submitter && e.submitter.value, f = e.target;
  if (v === 'logout') { confirmBox('Abmelden?', 'Danach braucht dieses Gerät Internet, um sich wieder anzumelden.', () => BE.logout()); return; }
  if (v !== 'ok') return;
  if (!may('eroeffnen')) { e.preventDefault(); return nope(); }
  LP.set('dev', f.elements.dev.value.trim());
  if (S.eid && (f.elements.eName.value.trim() !== (S.meta.name || '') || f.elements.eEl.value.trim() !== (S.meta.el || ''))) {
    S.meta.name = f.elements.eName.value.trim() || S.meta.name; S.meta.el = f.elements.eEl.value.trim() || S.meta.el; saveMeta(); log(`Ereignis: ${S.meta.name}, Einsatzleiter ${S.meta.el}`); }
  if (!$('#sAdm').hidden) {
    const prioTextNeu = Object.fromEntries(['D', 'P1', 'P2', 'P3'].map(p => [p, f.elements['pt' + p].value.trim() || PRIO_T[p]]));
    if (S.stamm) BE.putSettings({ ...DEF, ...(S.raw || {}), arten: f.elements.arten.value.trim(), prioText: prioTextNeu });
    else BE.putSettings({ ...S.settings, org: f.elements.org.value.trim(), arten: f.elements.arten.value.trim(), prioText: prioTextNeu, personal: ST.personal, mittel: ST.mittel });
  }
  render();
});
$('#bSwitch').onclick = () => { $('#dS').close(); go('start'); };
$('#eBar').addEventListener('click', e => { const b = e.target.closest('[data-eb]'); if (!b) return; const k = b.dataset.eb;
  if (k === 'close') return closeE();
  if (k === 'neu') { neuStart(); return; }
  if (k === 'reopen') { if (!may('eroeffnen')) return nope();
    { const sp = window.FWStatus && FWStatus.sperre(S.meta && S.meta.fw); if (sp) { banner(sp); return; } }   // zentral geschlossen/archiviert (shared/fwstatus.js)
    confirmBox('Ereignis wieder öffnen?', 'Das Ereignis läuft danach wieder: Code und QR-Code gelten wieder, der Bildschirm im Depot zeigt es an.', () => {
      S.meta.closed = false; S.meta.end = null; saveMeta(); log('Ereignis wieder geöffnet'); document.body.classList.remove('eclosed'); applyRechte(); publish(); publishAD(); render(); }); }
});
$('#bCloseE').onclick = () => closeE();
function closeE() {
  if (!may('eroeffnen')) return nope();
  const open = S.A.filter(a => a.status !== 'abg').length; $('#dS').close();
  const bel = mittelAlle().filter(m => resOf(m.id, 'm').status === 'belassen').map(m => m.name);
  confirmBox('Ereignis abschliessen?', (open ? `Achtung: ${open} Aufträge sind noch nicht abgeschlossen. ` : '') + (bel.length ? `Noch vor Ort belassen: ${bel.join(', ')}. ` : '') + 'Das Ereignis bleibt gespeichert und kann wieder geöffnet werden.', () => {
    log('Ereignis abgeschlossen'); S.meta.closed = true; S.meta.end = Date.now(); saveMeta(); document.body.classList.add('eclosed'); applyRechte(); publish(); publishAD(); render(); });
}

/* ---------- QR-Code für die Anmeldung ---------- */
/* QR-Code gehört genau zu diesem Ereignis (?e=Kennung); läuft das Ereignis nicht mehr, nimmt die Anmeldeseite ihn nicht an */
const ciUrl = () => { const u = new URL('checkin.html', location.href); if (S.eid) u.searchParams.set('e', S.eid); return u.href; };
function qrSvg(text, cell) { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag(cell || 8, 2); }
document.addEventListener('click', e => { if (e.target.closest('#bQR')) openQR(); });
function openQR() {
  const u = ciUrl();
  $('#qrBody').innerHTML = (window.qrcode ? qrSvg(u, 7) : '<p class="err">QR-Modul nicht geladen.</p>') + `<p class="hint" style="word-break:break-all">${esc(u)}</p>
    <p>Aktueller Code: <b class="bc" style="font-size:32px;letter-spacing:3px">${esc(S.meta.code || '----')}</b></p>`;
  $('#dQR').showModal();
}
$('#bQrPrint').onclick = () => {
  const u = ciUrl(), w = window.open('', '_blank'); if (!w || !window.qrcode) return;
  w.document.write(`<!doctype html><html lang="de-CH"><head><meta charset="utf-8"><title>Anmeldung im Depot</title><style>body{font-family:Helvetica,Arial,sans-serif;text-align:center;margin:40px}
    h1{font-size:34px;margin:10px 0}p{font-size:18px}svg{width:340px;height:340px}img{width:110px}</style></head><body>
    <img src="${new URL('logo.png', location.href).href}" alt=""><h1>Anmeldung im Depot</h1><p>${esc(S.settings.org || '')}<br><b>${esc(S.meta.name || '')}</b></p>${qrSvg(u, 10)}
    <p><b>1.</b> QR-Code mit dem Handy scannen &nbsp; <b>2.</b> Angaben erfassen (nur beim ersten Mal) &nbsp; <b>3.</b> Code vom Bildschirm im KP eingeben</p><p style="font-size:15px">Gilt nur für dieses Ereignis.</p><p style="font-size:13px;color:#555">${esc(u)}</p>
    </body></html>`);
  w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 500);
};
$('#bQrClose').onclick = () => $('#dQR').close();

/* ---------- Datensicherung & Demo ---------- */
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
    try { await navigator.share({ files: [file], title: name }); return 'geteilt'; } catch (e) { if (e && e.name === 'AbortError') return 'abgebrochen'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return 'gespeichert';
}
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
$('#bBackup').onclick = async () => { const r = await deliver(new Blob([JSON.stringify({ app: 'mehrfach', version: VERSION, exported: Date.now(), ...BE.exportAll() })], { type: 'application/json' }), `Mehrfach-Datensicherung_${stamp()}.json`);
  $('#eMsg').textContent = r === 'abgebrochen' ? '' : 'Datensicherung ' + r + '. Anhänge sind darin nicht enthalten.'; };
$('#fImport').addEventListener('change', async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try { const o = JSON.parse(await file.text()); if (o.app !== 'mehrfach') throw new Error('keine Datensicherung dieser App'); $('#eMsg').textContent = BE.importAll(o) + ' Ereignis(se) eingelesen.'; }
  catch (err) { $('#eMsg').textContent = 'Einlesen fehlgeschlagen: ' + err.message; } });
$('#bDemo').onclick = () => demo();
function demo() {
  const now = Date.now(), m = 60000;
  const id = BE.create({ created: now, start: now - 95 * m, end: null, closed: false, code: newCode(), name: 'Demo Mehrfachereignis', el: 'Hptm Muster', fu: 'Oblt Beispiel', kp: 'Depot Rheineck', lage: 'Übung / Demo' });
  openE(id);
  const P = personal(), M = mittelAlle(), pid = i => P[i] && P[i].id, mid = n => (M.find(x => x.name === n) || {}).id;
  P.slice(0, 10).forEach(p => setRes(p.id, 'p', { status: 'verfuegbar', auftrag: null }));
  const mk = (nr, ago, art, adresse, lat, lng, prio, status, x) => ({ id: uid(), nr, tEin: now - ago * m, quelle: ['Anruf', 'E-Mail', 'Alarm'][nr % 3], art, adresse, lat, lng, prio, melder: '', tel: '', text: '', anh: [], status, sub: null, assigned: [], ...(x || {}) });
  const list = [
    mk(1, 90, 'Wasser im Gebäude', 'Demo: Rheineck Zentrum', 47.4668, 9.5899, 'P2', 'abg', { tAbg: now - 40 * m, abschluss: 'Keller ausgepumpt' }),
    mk(2, 70, 'Baum / Äste', 'Demo: Thal', 47.4672, 9.5668, 'P2', 'pendent', { rekoDone: false, ohneReko: true, bedarf: { adf: 4, m: { Pionier: 1, Motorsäge: 1 } }, dauer: '1 h' }),
    mk(3, 60, 'Strasse blockiert', 'Demo: Rheineck Rheinstrasse', 47.4642, 9.5948, 'P2', 'bew', { sub: 'vorort', tDisp: now - 50 * m, tVorOrt: now - 42 * m, assigned: [mid('Wassersauger 1'), mid('MTF 1'), pid(4), pid(5)] }),
    mk(4, 45, 'Baum / Äste', 'Demo: Lutzenberg', 47.4612, 9.5795, 'D', 'bew', { sosi: true, sub: 'disp', tDisp: now - 10 * m, assigned: [mid('Pionier'), mid('Motorsäge 1'), pid(2), pid(3)] }),
    mk(5, 35, 'Wasser im Gebäude', 'Demo: Staad', 47.4795, 9.5462, 'P1', 'pendent', { rekoDone: true, reko: { ids: [], wer: ['Kpl Brunner'], t: now - 30 * m, tEnd: now - 20 * m }, bedarf: { adf: 2, m: { Wassersauger: 1 } }, dauer: '2 h' }),
    mk(6, 20, 'Dach / Fassade', 'Demo: Thal Dorf', 47.4688, 9.5702, 'P2', 'reko', { reko: { ids: [pid(6)], wer: [P[6] ? pShort(P[6]) : 'Reko'], t: now - 15 * m } }),
    mk(7, 8, 'Wasser im Gebäude', 'Demo: Rheineck Bahnhof', 47.4677, 9.5937, 'D', 'offen'),
    mk(8, 3, 'Ölspur', 'Demo: Thal Hauptstrasse', 47.4661, 9.5751, null, 'offen')
  ];
  list.forEach(a => { saveA(a); (a.assigned || []).forEach(rid => rid && setRes(rid, P.some(p => p.id === rid) ? 'p' : 'm', { status: 'einsatz', auftrag: a.id })); if (a.status === 'reko') a.reko.ids.forEach(rid => rid && setRes(rid, 'p', { status: 'einsatz', auftrag: a.id })); });
  log('Demo-Ereignis erstellt'); go('dash');
}

/* ================= Rapport (PDF) ================= */
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[«»]/g, '"').replace(/·/g, '-').replace(/→/g, '->').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const RED = '#c8102e', INK = '#16181a', MUTE = '#5b6166', LINE = '#cfcac3';
function makePdf(kind) {
  const journal = kind === 'journal';
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36, CW = W - 2 * M; let y = M;
  const font = (s, b, c) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(s); doc.setTextColor(c || INK); };
  const t = (x, yy, s, size, b, c) => { font(size, b, c); doc.text(clean(s), x, yy, { baseline: 'top' }); };
  const wrap = (s, w, size, b) => { font(size, b); return doc.splitTextToSize(clean(s || '-'), w); };
  const need = h => { if (y + h > H - M - 16) { doc.addPage(); y = M; return true; } return false; };
  try { const img = $('#logo'), c = document.createElement('canvas'); c.width = img.naturalWidth || 220; c.height = img.naturalHeight || 229; c.getContext('2d').drawImage(img, 0, 0); doc.addImage(c.toDataURL('image/png'), 'PNG', M, y, 46, 48); } catch (e) {}
  t(M + 60, y + 2, journal ? 'Journal Mehrfachereignis' : 'Ereignisrapport Mehrfachereignis', 17, 1); t(M + 60, y + 24, S.settings.org || '', 10, 0, MUTE); t(M + 60, y + 37, 'Erstellt ' + dt(Date.now()) + (LP.get('dev') ? ' auf ' + LP.get('dev') : ''), 8.5, 0, MUTE);
  y += 58; doc.setFillColor(RED); doc.rect(M, y, CW, 2, 'F'); y += 10;
  const c = s => S.A.filter(a => a.status === s).length;
  const meta = [['Ereignis', S.meta.name], ['Einsatzleiter', S.meta.el], ['Führungsunterstützung', S.meta.fu || '-'], ['AdF ' + (S.meta.closed ? 'beim Abschluss' : 'Stand ' + hm(Date.now())), adfText(Object.values(S.res))], ['Beginn', dt(S.meta.start)], ['Ende', S.meta.closed ? dt(S.meta.end) : 'laufend'],
    ['Aufträge', `${S.A.length} total - ${c('abg')} abgeschlossen, ${S.A.length - c('abg')} offen`], ['Lage', S.meta.lage || '-']];
  if (journal) {   // Journal: eigenes PDF, nur Kopf + alle Einträge
    [['Ereignis', S.meta.name], ['Einsatzleiter', S.meta.el], ['Beginn', dt(S.meta.start)], ['Ende', S.meta.closed ? dt(S.meta.end) : 'laufend']].forEach((m, i) => { const x = M + i * CW / 4; t(x, y, m[0], 7.5, 0, MUTE); t(x, y + 9, wrap(m[1] || '-', CW / 4 - 10, 9.5, 1)[0], 9.5, 1); });
    y += 36; t(M, y, `Journal (${S.log.length} Einträge)`, 13, 1, RED); y += 18;
    for (const l of S.log) { const ls = wrap(l.text + (l.dev ? ' (' + l.dev + ')' : ''), CW - 70, 8.5); need(ls.length * 10.5 + 3); t(M, y, dmy(l.t).slice(0, 6) + ' ' + hm(l.t), 8.5, 1, MUTE); const pc = (window.FWPlattform ? FWPlattform.prio() : { bg: '#ffe600', ink: '#16181a' }); if (l.prio) { doc.setFillColor(pc.bg); doc.rect(M + 67, y - 1.5, CW - 67, ls.length * 10.5 + 2, 'F'); } ls.forEach((ln, i) => t(M + 70, y + i * 10.5, ln, 8.5, !!l.prio, l.prio ? pc.ink : INK)); y += ls.length * 10.5 + 3; }
    if (!S.log.length) t(M, y, 'Keine Einträge.', 9, 0, MUTE);
    return pdfFoot(doc, W, H, M, font);
  }
  meta.forEach((m, i) => { const x = M + (i % 4) * CW / 4, yy = y + Math.floor(i / 4) * 28; t(x, yy, m[0], 7.5, 0, MUTE); t(x, yy + 9, wrap(m[1] || '-', CW / 4 - 10, 9.5, 1)[0], 9.5, 1); });
  y += 64; t(M, y, 'Aufträge', 13, 1, RED); y += 18;
  const cols = [['Nr', 24], ['Eingang', 48], ['Art / Adresse', 160], ['Prio', 52], ['Status', 70], ['Reko / Lage', 150], ['Fahrzeuge', 150], ['Abschluss', 128]];
  const sc = CW / cols.reduce((s, x) => s + x[1], 0); cols.forEach(x => x[1] *= sc);
  const head = () => { doc.setFillColor('#f1efec'); doc.rect(M, y, CW, 15, 'F'); let x = M; cols.forEach(cl => { t(x + 3, y + 4, cl[0], 7.5, 1, MUTE); x += cl[1]; }); y += 17; };
  head();
  for (const a of [...S.A].sort((p, q) => p.nr - q.nr)) {
    const st = a.status === 'bew' ? (a.sub === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status];
    const cells = [[String(a.nr)], [hm(a.tEin) + ' ' + (a.quelle || '')], [a.art + ' - ' + a.adresse + (a.text ? ' - ' + a.text : '')], [(a.prio === 'D' ? 'Dringend' : PRIO_L[a.prio] || '-') + (a.sosi ? ' SoSi' : '')], [st],
      [[a.reko ? 'Reko ' + a.reko.wer.join(', ') : (a.ohneReko ? 'ohne Reko' : ''), a.lageReko, a.bedarf ? 'Benötigt: ' + bedarfText(a.bedarf) : ''].filter(Boolean).join(' - ') || '-'],
      [assignedText(a) || '-'], [a.status === 'abg' ? hm(a.tAbg) + (a.abschluss ? ' ' + a.abschluss : '') : '-']].map((v, i) => wrap(v[0], cols[i][1] - 6, 8.5, i === 0));
    const h = Math.max(...cells.map(l => l.length)) * 10.5 + 6; if (need(h)) head();
    let x = M; cells.forEach((l, i) => { l.forEach((ln, j) => t(x + 3, y + 3 + j * 10.5, ln, 8.5, i === 0)); x += cols[i][1]; });
    y += h; doc.setFillColor(LINE); doc.rect(M, y, CW, .6, 'F'); y += 2;
  }
  if (!S.A.length) { t(M, y, 'Keine Aufträge.', 9, 0, MUTE); y += 14; }
  return pdfFoot(doc, W, H, M, font);
}
function pdfFoot(doc, W, H, M, font) {
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); font(7.5, 0, MUTE); doc.text(clean(`${S.meta.name || ''} - ${S.settings.org || ''}`), M, H - 22); doc.text(`Seite ${i} / ${n}`, W - M, H - 22, { align: 'right' }); }
  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}
/* AdF-Stand aus Personal & Fahrzeuge: eingerückt = verfügbar + im Einsatz; abgetreten = war da, ist gegangen */
function adfText(res) {
  const n = st => res.filter(r => r && r.kind === 'p' && r.status === st).length, v = n('verfuegbar'), e = n('einsatz'), a = n('abgetreten');
  return `${v + e} eingerückt (${e} im Einsatz, ${v} verfügbar)${a ? `, ${a} abgetreten` : ''}`;
}
async function exportPdf(kind) {
  if (!S.eid) return alert('Zuerst ein Ereignis öffnen.');
  if (!window.jspdf) return alert('PDF-Modul nicht geladen. App einmal mit Internet öffnen.');
  const j = kind === 'journal';
  try { const slug = clean(S.meta.name || '').replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40); const r = await deliver(makePdf(kind), `${j ? 'Journal' : 'Ereignisrapport'}_${stamp()}_${slug}.pdf`); if (r !== 'abgebrochen' && !S.meta.closed) log((j ? 'Journal' : 'Rapport') + ' als PDF exportiert'); }
  catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
}
$('#bExp').onclick = () => { if (!may('rapport')) return nope(); $('#dS').close(); exportPdf('rapport'); };
$('#bExpJ').onclick = () => { if (!may('journal:sehen')) return nope(); $('#dS').close(); exportPdf('journal'); };

/* ================= Auftragsblatt / Auftragsrapport (PDF, A4 hoch, eine Seite pro Auftrag) =================
   Stufengerecht: offen/pendent → Auftragsblatt mit Feldern zum Ausfüllen (für die AdF bei der Auftragserteilung),
   Reko → Reko-Auftrag, disponiert → mit zugeteilten Leuten und Mitteln, abgeschlossen → Auftragsrapport mit allen Details,
   Verlauf und kleinen Fotos (keine Videos). */
const TILE_K = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/${z}/${x}/${y}.jpeg?pdf=1`;   // eigene Adresse: die Karte lädt Kacheln ohne CORS, der Zwischenspeicher würde sonst diese (fürs PDF gesperrten) Kacheln liefern
const loadImg = (src, ms) => new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; const to = setTimeout(() => res(null), ms || 5000);
  im.onload = () => { clearTimeout(to); res(im); }; im.onerror = () => { clearTimeout(to); res(null); }; im.src = src; });
/* Kartenausschnitt (swisstopo Landeskarte, Zoom 17) mit rotem Punkt + Nummer; ohne Internet → null */
async function blattKarte(a) {
  if (a.lat == null || a.lng == null || !navigator.onLine) return null;
  const z = 17, W = 720, H = 480, n = 256 * 2 ** z, px = (a.lng + 180) / 360 * n, s = Math.sin(a.lat * Math.PI / 180), py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  const x0 = px - W / 2, y0 = py - H / 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#eee'; g.fillRect(0, 0, W, H);
  const jobs = []; let ok = 0;
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + W) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++)
    jobs.push(loadImg(TILE_K(z, tx, ty)).then(im => { if (im) { g.drawImage(im, tx * 256 - x0, ty * 256 - y0); ok++; } }));
  await Promise.all(jobs); if (!ok) return null;
  g.beginPath(); g.arc(W / 2, H / 2, 22, 0, 7); g.fillStyle = RED; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 22px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(a.nr), W / 2, H / 2 + 1);
  try { return c.toDataURL('image/jpeg', .85); } catch (e) { return null; }
}
/* Bilder klein machen (Fotos vom Handy + Bild-Anhänge), max. 8 pro Auftrag, Videos nie */
const shrink = (src, max) => loadImg(src, 6000).then(im => { if (!im) return null; const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  try { return { d: c.toDataURL('image/jpeg', .8), w: c.width, h: c.height }; } catch (e) { return null; } });
async function blattFotos(a) {
  const out = [];
  for (const f of (a.fotos || [])) { if (out.length >= 8) break; const src = imgSrc(f.data); if (!src) continue; const r = await shrink(src, 600); if (r) out.push({ ...r, cap: hm(f.t) + (f.von ? ' ' + f.von : '') }); }
  for (const f of (a.anh || [])) {
    if (out.length >= 8) break; if (!/^image\//.test(f.type || '') && !/\.(jpe?g|png|webp|gif|heic)$/i.test(f.name || '')) continue;
    try { let b = await FILES.get(f.id).catch(() => null); if (!b && f.cloud && BE.getFile) b = await BE.getFile(S.eid, f.id).catch(() => null);
      if (!b || !/^image\//.test(b.type || 'image/')) continue; const u = URL.createObjectURL(b), r = await shrink(u, 600); URL.revokeObjectURL(u); if (r) out.push({ ...r, cap: f.name || 'Anhang' }); } catch (e) {}
  }
  return out;
}
const navUrl = a => a.lat != null && a.lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${(+a.lat).toFixed(6)},${(+a.lng).toFixed(6)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.adresse || '')}`;
/* Bausteine: 1 Erfassung · 2 Reko · 3 Disposition · 4 Vor Ort / Zwischenmeldungen · 5 Abschluss.
   Was erfasst ist, steht drin; was noch fehlt, hat leere Linien/Kästchen → bei einem Ausfall auf Papier weiterarbeiten.
   a.leer = leeres Blatt zum Vorausdrucken. */
function blattSeite(doc, a, karte, fotos, first) {
  if (!first) doc.addPage('a4', 'portrait');
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 32, CW = W - 2 * M; let y = M;
  const GREY = '#9a958f', SOFT = '#f1efec';
  const font = (s, b, c) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(s); doc.setTextColor(c || INK); };
  const t = (x, yy, s, size, b, c, o) => { font(size, b, c); doc.text(clean(s), x, yy, { baseline: 'top', ...(o || {}) }); };
  const wrap = (s, w, size, b) => { font(size, b); return doc.splitTextToSize(clean(s || ''), w); };
  const bottom = H - M - 18, need = h => { if (y + h > bottom) { doc.addPage('a4', 'portrait'); y = M; } };
  const leer = !!a.leer, abg = a.status === 'abg', pc = window.FWPlattform ? FWPlattform.prio() : { bg: '#ffe600', ink: '#16181a' };
  const ul = (x, yy, w) => { doc.setDrawColor(GREY); doc.setLineWidth(.6); doc.line(x, yy, x + w, yy); };
  /* Feld: Bezeichnung links, Wert oder leere Linie(n) rechts; gibt die Höhe zurück */
  const fld = (x, yy, w, lab, val, minL, lw) => { lw = lw ?? 78; if (abg && !val) { val = '-'; minL = 1; } t(x, yy + 2, lab, 7.5, 1, MUTE); const ls = val ? wrap(val, w - lw, 9.5) : [];
    const n = Math.max(ls.length, minL || 1); for (let i = 0; i < n; i++) { if (ls[i]) t(x + lw, yy + i * 14, ls[i], 9.5); else ul(x + lw, yy + i * 14 + 11, w - lw); } return n * 14 + 2; };
  const tim = (x, yy, lab, v, lw) => { lw = lw ?? 44; t(x, yy + 2, lab, 7.5, 1, MUTE); if (v) t(x + lw, yy, hm(v) + ' Uhr', 9.5, 1); else if (abg) t(x + lw, yy, '-', 9.5); else t(x + lw, yy - 1, '___ : ___ Uhr', 9.5, 0, GREY); };
  const cb = (x, yy, lab, on) => { doc.setDrawColor(INK); doc.setLineWidth(.7); doc.rect(x, yy, 9, 9); if (on) { doc.setLineWidth(1.4); doc.line(x + 1.5, yy + 1.5, x + 7.5, yy + 7.5); doc.line(x + 7.5, yy + 1.5, x + 1.5, yy + 7.5); } t(x + 13, yy + .5, lab, 9); font(9); return 13 + doc.getTextWidth(clean(lab)) + 12; };
  const cbs = (x, yy, list) => { let xx = x; list.forEach(([l, on]) => { xx += cb(xx, yy, l, on); }); };
  /* Baustein mit Kopf (Nummer + Titel) und Rahmen rundherum */
  const block = (nr, titel, status, h, draw) => { need(h); const y0 = y; doc.setFillColor(SOFT); doc.rect(M, y0, CW, 18, 'F');
    doc.setFillColor(RED); doc.circle(M + 11, y0 + 9, 6.5, 'F'); t(M + 11, y0 + 4.5, String(nr), 8.5, 1, '#ffffff', { align: 'center' }); t(M + 23, y0 + 4, titel, 10.5, 1);
    if (status) t(W - M - 6, y0 + 5, status, 8, 1, status === 'erledigt' ? '#1d7a3a' : MUTE, { align: 'right' });
    y = y0 + 24; draw(); y += 4; doc.setDrawColor(LINE); doc.setLineWidth(.9); doc.rect(M, y0, CW, y - y0); y += 6; };
  // Kopf
  const titel = leer ? 'Auftragsblatt' : abg ? 'Auftragsrapport' : 'Auftragsblatt';
  try { const img = $('#logo'), c = document.createElement('canvas'); c.width = img.naturalWidth || 220; c.height = img.naturalHeight || 229; c.getContext('2d').drawImage(img, 0, 0); doc.addImage(c.toDataURL('image/png'), 'PNG', M, y, 36, 38); } catch (e) {}
  t(M + 46, y + 1, titel, 17, 1); t(M + 46, y + 21, [S.settings.org, leer ? 'Ereignis: ______________________' : S.meta.name].filter(Boolean).join(' - '), 9, 0, MUTE);
  doc.setFillColor(RED); doc.roundedRect(W - M - 62, y, 62, 38, 5, 5, 'F'); t(W - M - 31, y + 3, 'Auftrag', 7.5, 1, '#ffffff', { align: 'center' });
  if (leer) { doc.setFillColor('#ffffff'); doc.rect(W - M - 52, y + 13, 42, 20, 'F'); } else t(W - M - 31, y + 11, String(a.nr), 22, 1, '#ffffff', { align: 'center' });
  y += 44; doc.setFillColor(RED); doc.rect(M, y, CW, 2, 'F'); y += 6;
  if (!leer) { const st = a.status === 'bew' ? (a.sub === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status];
    if (a.prio === 'D') { doc.setFillColor(pc.bg); doc.rect(M, y, CW, 18, 'F'); t(M + 8, y + 4, 'DRINGLICHER EINSATZ' + (a.sosi ? ' - MIT SONDERSIGNAL' : ''), 11, 1, pc.ink); t(W - M - 8, y + 5, 'Stand: ' + st, 8.5, 1, pc.ink, { align: 'right' }); y += 24; }
    else { t(W - M, y, 'Stand: ' + st + ' - ' + dt(Date.now()), 8, 1, MUTE, { align: 'right' }); y += 12; } }
  const reko = a.reko, ids = (a.status === 'bew' || abg) ? (a.assigned || []) : [], tr = a.transp || {};
  const pers = ids.filter(i => personal().some(p => p.id === i)), mitt = ids.filter(i => mittel().some(m => m.id === i) || (!geraete().some(g => g.id === i) && mittelAlle().some(m => m.id === i))), ger = ids.filter(i => geraete().some(m => m.id === i)), drt = ids.filter(i => !personal().some(p => p.id === i) && !mittelAlle().some(m => m.id === i) && isDr(i));
  const persTxt = pers.map(i => pName(personal().find(p => p.id === i)) + (i === a.lead ? ' (Führung)' : '') + (Object.values(tr).includes(i) ? ' (Fahrer)' : '')).join(', ');
  const mitTxt = mitt.map(i => resName(i) + (i in tr ? ' (nur Transport' + (tr[i] ? ', Fahrer ' + resName(tr[i]) : '') + ')' : '')).join(', ');
  const done = (cond, cur) => cond ? 'erledigt' : cur ? 'läuft' : '';
  // 1 Erfassung (rechts Karte + QR-Codes)
  const RW = 196, LW = CW - RW - 22, xL = M + 8, xR = M + CW - RW - 6;
  block(1, 'Erfassung', leer ? '' : 'erledigt', 235, () => {
    const y0 = y;
    tim(xL, y, 'Eingang', a.tEin, 44); t(xL + 140, y + 2, 'über', 7.5, 1, MUTE); cbs(xL + 162, y, QUELLEN.slice(0, 3).map(q => [q, a.quelle === q])); y += 17;
    y += fld(xL, y, LW, 'Art', a.art); y += fld(xL, y, LW, 'Adresse / Ort', a.adresse, a.adresse ? 1 : 2);
    y += fld(xL, y, LW, 'Meldende Person', a.melder); y += fld(xL, y, LW, 'Telefon', a.tel); y += fld(xL, y, LW, 'Beschreibung', a.text, leer ? 3 : 2);
    t(xL, y + 2, 'Priorität', 7.5, 1, MUTE); cbs(xL + 78, y + 1, [['Dringend', a.prio === 'D'], ['Prio 1', a.prio === 'P1'], ['Prio 2', a.prio === 'P2'], ['Prio 3', a.prio === 'P3']]); y += 15;
    cbs(xL + 78, y + 1, [['mit Sondersignal', a.prio === 'D' && !!a.sosi]]); y += 15;
    // rechte Spalte
    let yr = y0; const kh = RW * .58;
    if (karte) { doc.addImage(karte, 'JPEG', xR, yr, RW, kh); doc.setDrawColor(LINE); doc.setLineWidth(.8); doc.rect(xR, yr, RW, kh); font(5.5, 0, MUTE); doc.text('Karte (c) swisstopo', xR + RW - 2, yr + kh - 2, { align: 'right' }); }
    else { doc.setDrawColor(LINE); doc.setLineWidth(.8); doc.rect(xR, yr, RW, kh); t(xR + 4, yr + 3, leer ? 'Skizze / Lageplan' : a.lat == null ? 'Keine Koordinaten erfasst' : 'Karte ohne Internet nicht verfügbar', 7.5, 0, MUTE); }
    yr += kh + 6;
    const qrs = leer ? [] : [['Navigation', 'zur Adresse', navUrl(a)]];
    if (!leer && !S.meta.closed && !abg && S.eid) qrs.push(['Depot-Anmeldung', 'Handy zu? Neu scannen', ciUrl()]);
    if (window.qrcode && qrs.length) { const gw = RW / 2, qs = 60;
      qrs.forEach(([tt, sub, url], k) => { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(), cell = qs / n, gx = xR + k * gw, qx = gx + (gw - qs) / 2;
        t(gx + gw / 2, yr, tt, 7.5, 1, k ? RED : INK, { align: 'center' });
        doc.setFillColor('#000000'); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(qx + c * cell, yr + 10 + r * cell, cell + .05, cell + .05, 'F');
        t(gx + gw / 2, yr + 10 + qs + 2, sub, 6.5, 0, MUTE, { align: 'center' }); }); yr += 10 + qs + 12; }
    y = Math.max(y, yr);
  });
  // 2 Reko
  block(2, 'Reko', leer ? '' : a.ohneReko ? 'ohne Reko' : done(reko && reko.tEnd || ['pendent', 'bew', 'nach', 'abg'].includes(a.status) && reko, a.status === 'reko'), 118, () => {
    cbs(xL, y, [['Reko schicken', !!reko], ['ohne Reko', !!a.ohneReko]]); y += 15;
    y += fld(xL, y, CW - 16, 'Reko durch', reko ? reko.wer.join(', ') : '');
    tim(xL, y, 'Geschickt', reko && reko.t, 52); tim(xL + 170, y, 'Vor Ort', reko && reko.vorOrt, 40); tim(xL + 330, y, 'Fertig', reko && reko.tEnd, 34); if (rekoDauer(a)) t(xL + 425, y, 'Reko-Zeit ' + rekoDauer(a), 9.5, 1); y += 17;
    y += fld(xL, y, CW - 16, 'Lagebeurteilung', a.lageReko, 2);
    y += fld(xL, y, CW - 16, 'Benötigt', a.bedarf ? bedarfText(a.bedarf) + (a.dauer ? ' - Dauer ca. ' + a.dauer : '') : (leer || !abg ? '' : '-'), 1);
  });
  // 3 Disposition
  block(3, 'Disposition', leer ? '' : done(a.tDisp && (a.status === 'bew' || abg), a.status === 'pendent' || a.status === 'nach'), 84, () => {
    tim(xL, y, 'Disponiert', ids.length ? a.tDisp : null, 52); y += 17;
    y += fld(xL, y, CW - 16, 'Personal', persTxt ? persTxt + (pers.length > 1 ? ` (${pers.length} AdF)` : '') : '', leer ? 2 : 1);
    y += fld(xL, y, CW - 16, 'Fahrzeuge', [mitTxt, ids.length ? a.extra : ''].filter(Boolean).join(' - '));
    if (ger.length || leer) y += fld(xL, y, CW - 16, 'Geräte', ger.map(resName).join(', '));
    if (drt.length || leer) y += fld(xL, y, CW - 16, 'Dritte', drt.map(resName).join(', '));
  });
  // 4 Vor Ort / Zwischenmeldungen
  const zw = a.zw || [], rows = Math.max(abg ? zw.length : zw.length + 2, leer ? 3 : abg ? 0 : 2);
  block(4, 'Vor Ort / Zwischenmeldungen', leer ? '' : done(abg && a.tVorOrt, a.sub === 'vorort'), 52 + rows * 15, () => {
    tim(xL, y, 'Vor Ort', a.tVorOrt, 52); y += 17;
    if (rows) { t(xL, y, 'Zeit', 7.5, 1, MUTE); t(xL + 50, y, 'Von', 7.5, 1, MUTE); t(xL + 150, y, 'Meldung / Nachforderung / Restdauer', 7.5, 1, MUTE); y += 11;
      for (let i = 0; i < rows; i++) { const z = zw[i];
        if (z) { const nf = bedarfText(z), ls = wrap([z.text, nf ? 'Nachforderung ' + nf : '', z.rest ? 'Restdauer ' + z.rest : ''].filter(Boolean).join(' - '), CW - 166, 9);
          need(ls.length * 12 + 4); t(xL, y, hm(z.t), 9, 1); t(xL + 50, y, wrap(z.von || '', 96, 9)[0] || '', 9); ls.forEach((l, j) => t(xL + 150, y + j * 12, l, 9)); y += ls.length * 12 + 3; }
        else { ul(xL, y + 11, 40); ul(xL + 50, y + 11, 92); ul(xL + 150, y + 11, CW - 166); y += 15; } } }
  });
  // 5 Abschluss
  block(5, 'Abschluss', leer ? '' : abg ? 'erledigt' : '', abg ? 80 : 118, () => {
    tim(xL, y, 'Erledigt', abg ? a.tAbg : null, 52); y += 17;
    const kein = abg && /^Kein Einsatz/.test(a.abschluss || '');
    cbs(xL, y, [['Auftrag erledigt', abg && !kein], ['Kein Einsatz nötig', kein], ['Nicht erledigt', false], ['Folgeauftrag nötig', !!a.folge]]); y += 16;
    y += fld(xL, y, CW - 16, 'Ergebnis', abg ? a.abschluss : '', abg ? 1 : 2);
    y += fld(xL, y, CW - 16, 'Material vor Ort', (a.belassen || []).length || a.belassenFrei ? [...(a.belassen || []).map(resName), a.belassenFrei].filter(Boolean).join(', ') : (abg ? '-' : ''));
    if (a.folge || a.parent) y += fld(xL, y, CW - 16, 'Folgeauftrag', a.folge ? 'Auftrag ' + a.folgeNr : 'ist Folgeauftrag von Auftrag ' + a.parentNr);
    if (!abg) { y += 14; ul(xL, y, CW / 2 - 24); ul(M + CW / 2 + 8, y, CW / 2 - 16); y += 3; t(xL, y, 'Name Führung (Grad, Name)', 7, 0, MUTE); t(M + CW / 2 + 8, y, 'Unterschrift', 7, 0, MUTE); y += 9; }
  });
  // Fotos (klein) + Verlauf
  if (fotos.length) { need(110); t(M, y, 'Fotos', 11, 1, RED); y += 15; const fh = 82; let x = M;
    for (const f of fotos) { const fw = Math.min(140, fh * f.w / f.h); if (x + fw > W - M) { x = M; y += fh + 16; } need(fh + 14); doc.addImage(f.d, 'JPEG', x, y, fw, fh); t(x, y + fh + 2, f.cap, 7, 0, MUTE); x += fw + 8; }
    y += fh + 18; }
  if (abg) { const re = new RegExp('^Auftrag ' + a.nr + '\\b'), ls0 = S.log.filter(l => re.test(l.text)).sort((p, q) => p.t - q.t);
    if (ls0.length) { need(30); t(M, y, 'Verlauf (Journal)', 11, 1, RED); y += 15;
      for (const l of ls0) { const ls = wrap(l.text.replace(re, '').replace(/^[:\s]+/, '') + (l.dev ? ' (' + l.dev + ')' : ''), CW - 60, 8.5); need(ls.length * 10.5 + 3);
        t(M, y, dmy(l.t).slice(0, 6) + ' ' + hm(l.t), 8, 1, MUTE); if (l.prio) { doc.setFillColor(pc.bg); doc.rect(M + 57, y - 1.5, CW - 57, ls.length * 10.5 + 2, 'F'); }
        ls.forEach((ln, i) => t(M + 60, y + i * 10.5, ln, 8.5, !!l.prio, l.prio ? pc.ink : INK)); y += ls.length * 10.5 + 3; } } }
}
async function makeBlatt(list) {
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' }); let first = true;
  for (const a of list) { if (a.leer) { blattSeite(doc, a, null, [], first); first = false; continue; } const [k, f] = await Promise.all([blattKarte(a), a.status === 'abg' || (a.fotos || []).length || (a.anh || []).length ? blattFotos(a) : []]); blattSeite(doc, a, k, f, first); first = false; }
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(MUTE);
    doc.text(clean(list[0] && list[0].leer ? 'Leeres Auftragsblatt - bei Ausfall des Systems von Hand ausfüllen' : `${S.meta.name || ''} - gedruckt ${dt(Date.now())}`), 34, H - 22); doc.text(`Seite ${i} / ${n}`, W - 34, H - 22, { align: 'right' }); }
  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}
let BL = null;
/* Druck: PDF bauen; auf dem iPad das Teilen-Fenster (Drucken / AirPrint), am PC Download. Nach dem Laden der Karte braucht iOS einen neuen Tipp → Knopf «PDF öffnen». */
async function druckBlatt(list) {
  const blank = list[0] && list[0].leer;
  if (!S.eid && !blank) return alert('Zuerst ein Ereignis öffnen.');
  if (!window.jspdf) return alert('PDF-Modul nicht geladen. App einmal mit Internet öffnen.');
  list = list.filter(Boolean); if (!list.length) return;
  const d = $('#dBl'); $('#blMsg').textContent = list.length > 1 ? `${list.length} Auftragsblätter werden erstellt …` : 'Auftragsblatt wird erstellt …'; $('#blGo').hidden = true; if (!d.open) d.showModal();
  try {
    const blob = await makeBlatt(list), one = list.length === 1 ? list[0] : null;
    const name = blank ? '' : one ? `${one.status === 'abg' ? 'Auftragsrapport' : 'Auftragsblatt'}_${one.nr}_${clean(one.art).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 30)}_${stamp()}.pdf` : `Auftragsblaetter_${list.map(a => a.nr).join('-').slice(0, 40)}_${stamp()}.pdf`;
    BL = { blob, name: blank ? `Auftragsblatt_leer_${stamp()}.pdf` : name, nrs: list.map(a => a.nr), rap: !!one && one.status === 'abg', blank };
    $('#blMsg').textContent = (blank ? 'Leeres Auftragsblatt ist bereit. Am besten einen Vorrat drucken und im KP bereitlegen.' : one ? `Auftrag ${one.nr} ist bereit.` : `${list.length} Aufträge sind bereit (je eine Seite).`) + ' Zum Drucken öffnen und dort «Drucken» wählen.'; $('#blGo').hidden = false;
  } catch (e) { $('#blMsg').textContent = 'PDF fehlgeschlagen: ' + (e && e.message || e); }
}
$('#blGo').onclick = async () => { if (!BL) return; const r = await deliver(BL.blob, BL.name); if (r !== 'abgebrochen') { $('#dBl').close();
  if (!BL.blank && S.eid && !S.meta.closed) log(BL.nrs.length > 1 ? `Auftragsblätter ${BL.nrs.join(', ')} gedruckt` : `Auftrag ${BL.nrs[0]}: ${BL.rap ? 'Auftragsrapport' : 'Auftragsblatt'} gedruckt`); } };
/* Mehrere Aufträge auswählen und zusammen drucken (☰ Einstellungen › Ausdrucken) */
const MD = { sel: new Set() };
function openMulti() {
  const ORD = ['offen', 'reko', 'pendent', 'bew', 'nach', 'abg'], l = [...S.A].sort((x, y) => ORD.indexOf(x.status) - ORD.indexOf(y.status) || x.nr - y.nr);
  MD.sel = new Set(l.filter(a => a.status !== 'abg').map(a => a.id)); MD.l = l; renderMulti(); $('#dMulti').showModal();
}
function renderMulti() {
  $('#mdList').innerHTML = MD.l.map(a => { const st = a.status === 'bew' ? (a.sub === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status];
    return `<label class="mdrow"><input type="checkbox" data-md="${a.id}" ${MD.sel.has(a.id) ? 'checked' : ''}><span class="nr">${a.nr}</span><span><b>${esc(a.art)}</b> · ${esc(a.adresse)}</span>${prioTag(a, true)}<span class="tag s-${subOf(a)}">${st}</span></label>`; }).join('') || '<p class="hint">Noch keine Aufträge.</p>';
  $('#mdGo').textContent = `Drucken (${MD.sel.size})`; $('#mdGo').disabled = !MD.sel.size;
}
$('#mdList').addEventListener('change', e => { const c = e.target.closest('[data-md]'); if (!c) return; c.checked ? MD.sel.add(c.dataset.md) : MD.sel.delete(c.dataset.md); renderMulti(); });
$('#mdAll').onclick = () => { MD.sel = new Set(MD.l.map(a => a.id)); renderMulti(); };
$('#mdOpen').onclick = () => { MD.sel = new Set(MD.l.filter(a => a.status !== 'abg').map(a => a.id)); renderMulti(); };
$('#mdNone').onclick = () => { MD.sel.clear(); renderMulti(); };
$('#mdGo').onclick = () => { const l = MD.l.filter(a => MD.sel.has(a.id)).sort((x, y) => x.nr - y.nr); $('#dMulti').close(); druckBlatt(l); };
$('#bExpA').onclick = () => { $('#dS').close(); openMulti(); };
$('#mdLeer').onclick = () => { $('#dMulti').close(); druckBlatt([{ leer: true, nr: '' }]); };

/* Eigene Einstellungen (mf_settings) + zentrale Grunddaten (Kachel «Einstellungen»), falls vorhanden */
function mergeSettings() {
  const r = S.raw || {}, st = S.stamm;
  S.settings = { ...DEF, ...r, ...(st ? { org: st.org || r.org || DEF.org, personal: FWStamm.mfPersonal(st), mittel: FWStamm.mfMittel({ fahrzeuge: st.fahrzeuge }), geraete: FWStamm.mfMittel({ fahrzeuge: st.geraete }) } : {}) };
}
/* ================= Start ================= */
// Ereignisse, die ohne Synchronisation nur auf diesem Gerät entstanden sind (letzte 14 Tage), hochladen
async function nachreichen() {
  if (SY.mode !== 'cloud' || !BE.uebernehmen || (window.FWDemo && (FWDemo.on || FWDemo.mods))) return;
  let db = null; try { db = JSON.parse(localStorage.getItem('mf-db-v1')); } catch (e) {}
  if (!db || !db.ereignisse) return;
  for (const [id, e] of Object.entries(db.ereignisse)) {
    if (!e || !e.meta || Date.now() - (e.meta.created || 0) > 14 * 86400000) continue;
    try { if (await BE.uebernehmen(id, e)) banner('Ein Ereignis, das nur auf diesem Gerät lag, wurde nachträglich abgeglichen.'); delete db.ereignisse[id]; localStorage.setItem('mf-db-v1', JSON.stringify(db)); } catch (x) {}
  }
}
let started = false;
// Aus Einstellungen › Muster / Demo: ?muster=demo legt einmal ein Demo-Ereignis an
const muDemo = new URLSearchParams(location.search).get('muster') === 'demo';
if (muDemo) try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
function start() {
  if (started) return; started = true;
  if (muDemo) setTimeout(() => demo(), 1500);
  nachreichen();
  BE.watchSettings(s => { S.raw = s || {}; mergeSettings(); processCheckins(); render(); publish(); });
  BE.watchStamm(d => { S.stamm = d; mergeSettings(); processCheckins(); render(); publish(); });
  BE.watchList(l => { S.list = l; if (S.view === 'start') renderStart(); });   // kein automatisches Startfenster mehr (Bastian 2026-12-27)
  const last = LP.get('eid');
  if (last && (!BE.has || BE.has(last))) { S.bootId = last; openE(last); go(LP.get('view') || 'dash'); } else go('start');
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await BE.login(f.elements.email.value.trim(), f.elements.pw.value); }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung – für die erste Anmeldung braucht es Internet.' : 'Anmeldung fehlgeschlagen.'; }
});
async function boot() {
  setInterval(tick, 1000);
  const fb = CFG.firebase;
  if (fb && fb.apiKey) {
    try { BE = await CloudBackend(fb); SY.mode = 'cloud';
      BE.onUser(u => { SY.user = u; $('#login').hidden = !!u; renderSync(); if (u) start(); else if (started) location.reload(); }); return; }
    catch (e) { banner('Synchronisation nicht verfügbar (App wurde auf diesem Gerät noch nie mit Internet geöffnet). Vorerst nur auf diesem Gerät – bei Internet die App neu öffnen, dann wird alles nachgereicht.'); }
  }
  BE = LocalBackend(); SY.mode = 'local'; start();
}
boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
window.__MF = { S, A, go, journalSync, JS, setBE: b => { BE = b; }, SY, put: (c, id, o) => BE.put(S.eid, c, id, o), openPick, renderPick, transportFrei, openAbg, resOf, personal, mittel, freeM, saveA, render, imDepot, pk: () => PK };
})();

/* Grad beim Personal: grosse Knöpfe statt Auswahlfeld (Bastian 2026-12-26), das versteckte #spR bleibt die Quelle. */
{ const g = document.getElementById('spRSeg'); if (g) g.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; document.getElementById('spR').value = b.dataset.v; g.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); }); }
