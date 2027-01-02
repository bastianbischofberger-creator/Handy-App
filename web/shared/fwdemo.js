/* Demo-Modus für alle FW-RTL-Apps (Startseite → «Einsatz auslösen › Demo», Einstellungen › Muster / Demo).
   - Start und Ende gelten für ALLE angemeldeten Geräte (Bastian 2026-12-27): Firestore config/demo
     { on, id, t0, bis, plan, real } sagt, welche Demo läuft. Jedes Gerät spielt dieselben Beispielfälle
     (gleicher Ort, gleicher Zeitablauf ab t0) aber in seinem EIGENEN Speicher. Eingaben im Demo bleiben auf dem Gerät.
   - Ort zufällig: einer der Musterpläne oder einer der echten Einsatzpläne (nur gelesen, nie verändert; die Kopie liegt im Demo-Speicher).
   - Ein echter Einsatz hat immer Vorrang: Ein Gerät mit offenem Einsatz oder Übung wechselt nie von selbst ins Demo.
     Kommt ein neuer echter Einsatz (el_einsaetze) oder Alarm (ad_state/current), endet die Demo auf allen Geräten.
     Nach 4 Std. endet sie von selbst. Alarmdisplay-TV und Handy-Alarm machen nie mit.
   - Übung (Bastian 2026-12-27): Kommt ein neuer echter Einsatz, wird jede laufende Übung geschlossen (wie «Übung beenden», ohne
     Rechte-Prüfung der Rolle; wieder eröffnen von Hand im Einsatzarchiv – danach schliesst nur ein NOCH neuerer echter Einsatz sie wieder),
     und Geräte in der Übung wechseln zum Einsatz. Nur Dokumente mit el_einsaetze.uebung === true, nie ein echter Einsatz.
   - Demo und Übung gehen auch «Nur auf diesem Gerät» (Startseite, Wahl im Fenster «Einsatz auslösen»).
   - Die Demo-Daten gehen nie an den Server: nur config/demo (wer, wann, wo) wird geschrieben.
   - Eigener Speicher: alle Einträge im localStorage bekommen im Demo den Vorsatz «demo:»,
     die echten Daten (aktiver Einsatz, Einstellungen, Zwischenspeicher) bleiben unberührt.
   - Statt Firebase bekommen die Apps eine Nachbildung im Speicher (FWDemo.modules()),
     gefüllt mit Beispielfällen aus shared/fwdemo-szenario.js, die mit der Zeit weiterlaufen.
   - Knopf «DEMO · beenden» oben auf jeder Seite (Rahmen seit 2027-01-01 weg, Bastian).
   Muss als ERSTES Skript im <head> geladen werden (vor allem anderen, das localStorage liest). */
(function () {
'use strict';
const SP = Storage.prototype, RAW = { get: SP.getItem, set: SP.setItem, rem: SP.removeItem };
let LS = null; try { LS = window.localStorage; } catch (e) {}
const rget = k => { try { return RAW.get.call(LS, k); } catch (e) { return null; } };
const rset = (k, v) => { try { RAW.set.call(LS, k, v); return true; } catch (e) { return false; } };
const rrem = k => { try { RAW.rem.call(LS, k); } catch (e) {} };
const K = { on: 'fw-demo', db: 'fw-demo-db', lock: 'fw-demo-lock', skip: 'fw-demo-skip', note: 'fw-demo-note', ueb: 'fw-demo-uebwechsel' }, NS = 'demo:';
const KEEP = [K.skip, K.note, K.ueb];          // bleiben beim Beenden stehen
const DAUER = 4 * 3600e3;                       // vergessene Demo endet von selbst
// Seiten, die nur den Demozugang kennen (QR-Seiten ohne Login, Schichtplanung …): nie im Demo, kein Wächter
const NUR_DZ = !!(document.currentScript && document.currentScript.hasAttribute('data-dz'));
let cfg = null; try { cfg = JSON.parse(rget(K.on)); } catch (e) {}
const ON = !NUR_DZ && !!(cfg && cfg.t0) && !(window.LAGE_CFG && window.LAGE_CFG.privat);   // Polizei-Lagekarte nie im Demo
const here = document.currentScript ? document.currentScript.src : location.href;
const base = new URL('./', here).href;          // …/shared/

/* ---------- Demozugang (Bastian 2026-12-29) ----------
   Konto mit Häkchen «Demozugang» (Einstellungen › Benutzer): sieht alle echten Daten, Änderungen bleiben nur auf diesem Gerät
   (shared/fwsandbox.js). fwzugriff.js setzt «fw-demozugang» nach der Anmeldung. Ein mit «?dz=1» geöffneter Link
   (QR-Code vom Gerät mit Demozugang) läuft auf diesem Gerät für diese Sitzung ebenfalls im Demozugang. */
const DZK = 'fw-demozugang', DZDB = 'fw-demozugang-db', DZS = 'fw-demozugang-sitzung';
let dzCfg = null; try { dzCfg = JSON.parse(rget(DZK)); } catch (e) {}
try { if (/[?&]dz=1\b/.test(location.search)) sessionStorage.setItem(DZS, '1'); } catch (e) {}
let dzSitzung = false; try { dzSitzung = !dzCfg && sessionStorage.getItem(DZS) === '1'; } catch (e) {}
const DZ = !ON && !(window.LAGE_CFG && window.LAGE_CFG.privat) && !!(dzCfg && dzCfg.email || dzSitzung);
if (DZ && LS) {
  // eigener Speicher auf dem Gerät («dz:»), damit nach dem Abmelden alles wieder wie vorher ist; Anmeldung und Plattform bleiben echt
  const ECHT = ['fw-plattform', 'fw-plattform-t', 'fw-hgbild', 'fw-anmeldebild', 'fw-zugriff', 'fw-rolle-wahl', 'fw-name-merk'];
  const ns = k => { k = String(k); return k.startsWith('fw-demo') || k.startsWith('firebase') || ECHT.includes(k) ? k : 'dz:' + k; };
  SP.getItem = function (k) { return this === LS ? RAW.get.call(this, ns(k)) : RAW.get.call(this, k); };
  SP.setItem = function (k, v) { return this === LS ? RAW.set.call(this, ns(k), v) : RAW.set.call(this, k, v); };
  SP.removeItem = function (k) { return this === LS ? RAW.rem.call(this, ns(k)) : RAW.rem.call(this, k); };
}
// alle Spuren des Demozugangs auf diesem Gerät löschen (Abmelden / Konto ohne Demozugang)
function dzClean(alles) {
  if (!LS) return;
  const del = [];
  try { for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && (k.startsWith('dz:') || k === DZDB || (alles && k === DZK))) del.push(k); } } catch (e) {}
  del.forEach(rrem);
}

/* ---------- 1. Speicher trennen ---------- */
if (ON && LS) {
  // Plattform und Hintergründe (Name, Logo, Hintergrundbild, Tag/Nacht) gelten auch im Demo: diese Schlüssel lesen den echten Speicher
  // (Bastian 28.12.: «Warum kommt beim Demomodus ein anderer Hintergrund?»). fwplattform.js speichert im Demo selbst nichts.
  const ECHT = ['fw-plattform', 'fw-plattform-t', 'fw-hgbild', 'fw-anmeldebild'];
  const ns = k => { k = String(k); return k.startsWith('fw-demo') || ECHT.includes(k) ? k : NS + k; };
  SP.getItem = function (k) { return this === LS ? RAW.get.call(this, ns(k)) : RAW.get.call(this, k); };
  SP.setItem = function (k, v) { return this === LS ? RAW.set.call(this, ns(k), v) : RAW.set.call(this, k, v); };
  SP.removeItem = function (k) { return this === LS ? RAW.rem.call(this, ns(k)) : RAW.rem.call(this, k); };
}

/* ---------- Start / Ende ---------- */
function start(opt) {
  opt = opt || {}; stopClean();
  const t0 = +opt.t0 || Date.now();
  // opt.plan: Demo-Einsatz bei diesem Plan (Musterplan-Id oder Id eines echten Plans, dann mit opt.real)
  // opt.grp: gilt für alle Geräte (config/demo), opt.id: Kennung dieser Demo
  rset(K.on, JSON.stringify({ t0, id: String(opt.id || Math.random().toString(36).slice(2, 8)), bis: +opt.bis || t0 + DAUER, joined: Date.now(),
    ...(typeof opt.plan === 'string' && opt.plan ? { plan: opt.plan } : {}), ...(opt.real && typeof opt.real === 'object' ? { real: opt.real } : {}), ...(opt.grp ? { grp: true } : {}) }));
  // ein paar Geräte-Einstellungen vorbelegen, damit keine Fragen kommen
  const pre = { 'journal-prefs': JSON.stringify({ name: 'Demo-Journalführer' }), 'asue-prefs': JSON.stringify({ dev: 'Atemschutzüberwacher' }), 'mf-prefs': JSON.stringify({ eid: 'demo-mf', view: 'dash', dev: 'Demo-KP' }) };
  for (const [k, v] of Object.entries(pre)) rset(NS + k, v);
}
function stopClean() {
  if (!LS) return;
  const del = [];
  try { for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && (k.startsWith(NS) || k.startsWith('fw-demo')) && !KEEP.includes(k)) del.push(k); } } catch (e) {}
  del.forEach(rrem);
}
function stop() { stopClean(); }

/* ---------- 2. Nachbildung von Firebase (nur im Speicher dieses Geräts) ---------- */
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
let DB = null;                 // { d: {pfad: daten}, done: {schritt: 1} }
const pend = new Map();        // eigene, noch nicht gespeicherte Änderungen (pfad → daten | null)
let pendDone = {}, flushT = null, storeErr = false;
function loadRaw() { let o = null; try { o = JSON.parse(rget(K.db)); } catch (e) {} return o && o.d ? o : { d: {}, done: {} }; }
function applyPend(o) { for (const [p, v] of pend) { if (v === null) delete o.d[p]; else o.d[p] = v; } Object.assign(o.done, pendDone); return o; }
function db() { if (!DB) DB = loadRaw(); return DB; }
function flush() {
  clearTimeout(flushT); flushT = null;
  if (!pend.size && !Object.keys(pendDone).length) return;
  const o = applyPend(loadRaw());
  if (!rset(K.db, JSON.stringify(o))) { if (!storeErr) { storeErr = true; console.warn('Demo: Speicher voll'); } }
  pend.clear(); pendDone = {}; DB = o;
}
function put(path, val) { const d = db(); if (val === null) delete d.d[path]; else d.d[path] = val; pend.set(path, val); if (!flushT) flushT = setTimeout(flush, 30); changed(); }
addEventListener('storage', e => {
  if (e.key === K.on && ON && !e.newValue) { location.reload(); return; }   // Demo auf anderer Seite beendet
  if (e.key === K.on && !ON && e.newValue) { location.reload(); return; }   // Demo auf anderer Seite gestartet
  if (e.key !== K.db || !ON) return;
  DB = applyPend(loadRaw()); changed();
});
addEventListener('pagehide', flush);

const join = a => a.filter(x => x !== '' && x != null).map(String).join('/');
const segs = p => p.split('/');
class FieldPath { constructor(...s) { this.s = s; } }
const DOCID = { __docid: true };
function mkRef(path) {
  const s = segs(path), isDoc = s.length % 2 === 0;
  const r = { type: isDoc ? 'document' : 'collection', path, id: s[s.length - 1], firestore: FS };
  Object.defineProperty(r, 'parent', { get: () => s.length > 1 ? mkRef(s.slice(0, -1).join('/')) : null });
  return r;
}
const FS = { type: 'firestore', app: { name: 'demo' } };
const autoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const parentPath = p => (p && p.path) || '';
function collection(parent, ...s) { return mkRef(join([parentPath(parent), ...s])); }
function doc(parent, ...s) {
  let p = join([parentPath(parent), ...s]);
  if (segs(p).length % 2 === 1) p = join([p, autoId()]);
  return mkRef(p);
}
const getF = (o, f) => { if (f === DOCID || (f && f.__docid)) return undefined; const parts = f instanceof FieldPath ? f.s : String(f).split('.'); let v = o; for (const k of parts) { if (v == null) return undefined; v = v[k]; } return v; };
function docSnap(path) {
  const d = db().d[path], ref = mkRef(path);
  return { id: ref.id, ref, exists: () => d !== undefined, data: () => clone(d), get: f => clone(getF(d || {}, f)), metadata: { fromCache: false, hasPendingWrites: false } };
}
function query(ref, ...cons) { return { type: 'query', ref: ref.ref || ref, cons: [...(ref.cons || []), ...cons], path: (ref.ref || ref).path }; }
const where = (f, op, v) => ({ k: 'where', f, op, v });
const orderBy = (f, dir) => ({ k: 'order', f, dir: dir || 'asc' });
const limit = n => ({ k: 'limit', n });
const documentId = () => DOCID;
function cmp(a, b) { if (a === b) return 0; if (a == null) return -1; if (b == null) return 1; return a < b ? -1 : 1; }
function runQuery(q) {
  const cpath = q.path, n = segs(cpath).length + 1, pre = cpath + '/';
  let rows = Object.keys(db().d).filter(p => p.startsWith(pre) && segs(p).length === n).map(p => ({ p, id: p.slice(pre.length), d: db().d[p] }));
  const val = (r, f) => (f === DOCID || (f && f.__docid)) ? r.id : getF(r.d, f);
  for (const c of q.cons || []) {
    if (c.k === 'where') rows = rows.filter(r => { const x = val(r, c.f), v = c.v;
      switch (c.op) { case '==': return JSON.stringify(x) === JSON.stringify(v); case '!=': return x !== undefined && JSON.stringify(x) !== JSON.stringify(v);
        case '<': return x < v; case '<=': return x <= v; case '>': return x > v; case '>=': return x >= v;
        case 'in': return (v || []).some(y => JSON.stringify(y) === JSON.stringify(x)); case 'not-in': return !(v || []).some(y => JSON.stringify(y) === JSON.stringify(x));
        case 'array-contains': return Array.isArray(x) && x.some(y => JSON.stringify(y) === JSON.stringify(v));
        case 'array-contains-any': return Array.isArray(x) && x.some(y => (v || []).some(z => JSON.stringify(y) === JSON.stringify(z)));
        default: return true; } });
  }
  const ords = (q.cons || []).filter(c => c.k === 'order');
  if (ords.length) {
    rows = rows.filter(r => ords.every(o => val(r, o.f) !== undefined));
    rows.sort((a, b) => { for (const o of ords) { const c = cmp(val(a, o.f), val(b, o.f)); if (c) return o.dir === 'desc' ? -c : c; } return cmp(a.id, b.id); });
  } else rows.sort((a, b) => cmp(a.id, b.id));
  const lim = (q.cons || []).find(c => c.k === 'limit'); if (lim) rows = rows.slice(0, lim.n);
  return rows.map(r => r.p);
}
function querySnap(q) {
  const docs = runQuery(q).map(docSnap);
  return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn), docChanges: () => docs.map(d => ({ type: 'added', doc: d })), metadata: { fromCache: false, hasPendingWrites: false }, query: q };
}
const snapOf = r => r.type === 'document' ? docSnap(r.path) : querySnap(r.type === 'query' ? r : query(r));
const sigOf = r => { if (r.type === 'document') return JSON.stringify(db().d[r.path] ?? null); return JSON.stringify(runQuery(r.type === 'query' ? r : query(r)).map(p => [p, db().d[p]])); };
const LIS = new Set(); let chT = null;
function changed() { if (chT) return; chT = setTimeout(() => { chT = null; for (const l of [...LIS]) { if (!LIS.has(l)) continue; const s = sigOf(l.r); if (s !== l.sig) { l.sig = s; try { l.next(snapOf(l.r)); } catch (e) { console.error(e); } } } }, 0); }
function onSnapshot(r, ...a) {
  if (a[0] && typeof a[0] === 'object' && typeof a[0].next !== 'function' && typeof a[0] !== 'function') a.shift();   // Optionen
  let next = a[0], err = a[1]; if (next && typeof next === 'object') { err = next.error; next = next.next; }
  const l = { r, next: next || (() => {}), sig: null }; LIS.add(l);
  setTimeout(() => { if (!LIS.has(l)) return; l.sig = sigOf(r); try { l.next(snapOf(r)); } catch (e) { console.error(e); } }, 0);
  return () => LIS.delete(l);
}
/* Feldwerte wie in Firestore: deleteField, arrayUnion, arrayRemove, increment */
const DEL = { __op: 'del' };
const arrayUnion = (...v) => ({ __op: 'union', v });
const arrayRemove = (...v) => ({ __op: 'remove', v });
const increment = n => ({ __op: 'inc', n });
const serverTimestamp = () => ({ __op: 'now' });
function resolve(cur, v) {
  if (v && v.__op) {
    if (v.__op === 'del') return DEL;
    if (v.__op === 'union') { const a = Array.isArray(cur) ? [...cur] : []; v.v.forEach(x => { if (!a.some(y => JSON.stringify(y) === JSON.stringify(x))) a.push(x); }); return a; }
    if (v.__op === 'remove') return (Array.isArray(cur) ? cur : []).filter(y => !v.v.some(x => JSON.stringify(y) === JSON.stringify(x)));
    if (v.__op === 'inc') return (typeof cur === 'number' ? cur : 0) + v.n;
    if (v.__op === 'now') return Date.now();
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) { const o = {}; for (const [k, x] of Object.entries(v)) { const y = resolve(undefined, x); if (y !== DEL && y !== undefined) o[k] = y; } return o; }
  return v;
}
function setPath(o, parts, v) {
  let c = o; for (let i = 0; i < parts.length - 1; i++) { if (!c[parts[i]] || typeof c[parts[i]] !== 'object') c[parts[i]] = {}; c = c[parts[i]]; }
  const k = parts[parts.length - 1], r = resolve(c[k], v); if (r === DEL || r === undefined) delete c[k]; else c[k] = clone(r);
}
function deepMerge(o, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !v.__op) { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; deepMerge(o[k], v); }
    else setPath(o, [k], v);
  }
}
function setDocSync(ref, data, opt) {
  const cur = db().d[ref.path];
  if (opt && (opt.merge || opt.mergeFields)) { const o = clone(cur || {}); deepMerge(o, data || {}); put(ref.path, o); }
  else put(ref.path, clone(resolve(undefined, data || {})));
}
function updateDocSync(ref, a, ...rest) {
  const cur = db().d[ref.path];
  if (cur === undefined) { const e = new Error('Demo: Dokument fehlt'); e.code = 'not-found'; throw e; }
  const o = clone(cur), pairs = [];
  if (a instanceof FieldPath || typeof a === 'string') { pairs.push([a, rest[0]]); for (let i = 1; i < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); }
  else for (const [k, v] of Object.entries(a || {})) pairs.push([k, v]);
  for (const [f, v] of pairs) setPath(o, f instanceof FieldPath ? f.s : String(f).split('.'), v);
  put(ref.path, o);
}
const P = f => { try { return Promise.resolve(f()); } catch (e) { return Promise.reject(e); } };
function writeBatch() { const ops = []; return { set(r, d, o) { ops.push(() => setDocSync(r, d, o)); return this; }, update(r, ...a) { ops.push(() => updateDocSync(r, ...a)); return this; }, delete(r) { ops.push(() => put(r.path, null)); return this; }, commit: () => P(() => ops.forEach(f => f())) }; }
const Fmock = {
  getFirestore: () => FS, initializeFirestore: () => FS, persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}), persistentSingleTabManager: () => ({}), memoryLocalCache: () => ({}),
  enableNetwork: () => Promise.resolve(), disableNetwork: () => Promise.resolve(), waitForPendingWrites: () => Promise.resolve(), clearIndexedDbPersistence: () => Promise.resolve(), terminate: () => Promise.resolve(),
  collection, doc, query, where, orderBy, limit, documentId, FieldPath, onSnapshot,
  getDoc: r => P(() => docSnap(r.path)), getDocFromCache: r => P(() => docSnap(r.path)), getDocFromServer: r => P(() => docSnap(r.path)),
  getDocs: q => P(() => querySnap(q.type === 'query' ? q : query(q))), getDocsFromCache: q => P(() => querySnap(q.type === 'query' ? q : query(q))), getDocsFromServer: q => P(() => querySnap(q.type === 'query' ? q : query(q))),
  setDoc: (r, d, o) => P(() => setDocSync(r, d, o)), updateDoc: (r, ...a) => P(() => updateDocSync(r, ...a)), deleteDoc: r => P(() => put(r.path, null)),
  addDoc: (c, d) => P(() => { const r = doc(c); setDocSync(r, d); return r; }), writeBatch,
  runTransaction: (fs, fn) => P(() => fn({ get: r => P(() => docSnap(r.path)), set(r, d, o) { setDocSync(r, d, o); return this; }, update(r, ...a) { updateDocSync(r, ...a); return this; }, delete(r) { put(r.path, null); return this; } })),
  deleteField: () => DEL, arrayUnion, arrayRemove, increment, serverTimestamp,
  Timestamp: { now: () => ({ toMillis: () => Date.now() }), fromMillis: t => ({ toMillis: () => t }) }
};
const USER = { uid: 'demo', email: 'demo@fw-rtl.demo', displayName: 'Demo', isAnonymous: false, providerData: [] };
const Amock = {
  getAuth: app => ({ app, currentUser: USER }), setPersistence: () => Promise.resolve(), indexedDBLocalPersistence: {}, browserLocalPersistence: {}, inMemoryPersistence: {},
  onAuthStateChanged: (auth, cb) => { let on = true; setTimeout(() => { if (on) cb(USER); }, 0); return () => { on = false; }; },
  signInWithEmailAndPassword: () => Promise.resolve({ user: USER }), signInAnonymously: () => Promise.resolve({ user: USER }), signOut: () => Promise.resolve()
};
const APPS = [];
const AppMock = { initializeApp: (c, name) => { const a = { name: name || '[DEFAULT]', options: c || {} }; APPS.push(a); return a; }, getApps: () => APPS, getApp: n => APPS.find(a => a.name === (n || '[DEFAULT]')) };

/* ---------- 3. Szenario laden und mit der Zeit weiterlaufen lassen ---------- */
const loadScript = src => new Promise(res => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = res; document.head.appendChild(s); });
let ready = null, steps = null;
const ME = Math.random().toString(36).slice(2);
function ctx() {
  return {
    get: p => clone(db().d[p]), set: (p, v) => put(p, clone(v)), del: p => put(p, null),
    merge: (p, v) => { const o = clone(db().d[p] || {}); deepMerge(o, v); put(p, o); },
    list: pre => Object.keys(db().d).filter(k => k.startsWith(pre + '/') && segs(k).length === segs(pre).length + 1).map(k => clone(db().d[k]))
  };
}
function runDue() {
  if (!steps) return;
  // nur eine Seite gleichzeitig spielt das Szenario ab (gleiche Daten in allen Tabs)
  let lk = null; try { lk = JSON.parse(rget(K.lock)); } catch (e) {}
  if (lk && lk.id !== ME && Date.now() - lk.t < 12000) return;
  rset(K.lock, JSON.stringify({ id: ME, t: Date.now() }));
  flush(); DB = loadRaw();
  const now = Date.now(), c = ctx(); let n = 0;
  for (const s of steps) { if (s.at > now) break; if (DB.done[s.id]) continue; try { s.run(c); } catch (e) { console.error('Demo-Schritt', s.id, e); } DB.done[s.id] = 1; pendDone[s.id] = 1; n++; }
  if (n) flush();
}
function boot() {
  if (ready) return ready;
  ready = (async () => {
    if (!window.FWCL) await loadScript(base + 'fwcl.js?v=1');
    if (!window.FWMuster) await loadScript(base + 'fwmusterplaene.js?v=9');
    if (!window.FWMusterWiki) await loadScript(base + 'fwmusterwiki.js?v=1').catch(() => {});
    if (!window.FWStamm) await loadScript(base + 'fwstamm.js?v=4').catch(() => {});
    if (cfg.real && window.FWMuster && FWMuster.addReal) { FWMuster.addReal(cfg.real); planMin(cfg.real); }
    await loadScript(base + 'fwdemo-szenario.js?v=9');
    if (window.FWDemoSzenario) { steps = window.FWDemoSzenario.build(cfg.t0, { base, plan: cfg.plan || '' }).sort((a, b) => a.at - b.at); runDue(); setInterval(runDue, 5000); }
  })();
  return ready;
}

/* ---------- 4. Sichtbar machen: Knopf ---------- */
const CSS = `
#fwDemoBtn{position:fixed;z-index:2147483647;left:50%;transform:translateX(-50%);top:calc(1px + env(safe-area-inset-top));border:2px solid #16181a;background:#f2b705;color:#16181a;font:800 12px/1 Barlow,system-ui,sans-serif;letter-spacing:.04em;padding:4px 12px;min-height:0!important;height:auto;margin:0;border-radius:0 0 12px 12px;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap}
#fwDemoBtn small{font-weight:600;letter-spacing:0;margin-left:5px}
#fwDemoDlg{border:0;border-radius:14px;padding:18px 20px;width:min(440px,94vw);background:#fff;color:#16181a;box-shadow:0 20px 60px rgba(0,0,0,.4);font:16px/1.45 Barlow,system-ui,sans-serif}
#fwDemoDlg::backdrop{background:rgba(0,0,0,.55)}
#fwDemoDlg h3{font:700 24px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 8px}
#fwDemoDlg .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}
#fwDemoDlg button{font:600 16px Barlow,sans-serif;min-height:46px;padding:8px 16px;border-radius:8px;border:1px solid #d8d4ce;background:#f7f6f4;color:#16181a;cursor:pointer}
#fwDemoDlg button.pri{background:#c8102e;border-color:#c8102e;color:#fff}
@media print{#fwDemoBtn{display:none}}`;
const CSS2 = `
#fwDemoToast{position:fixed;z-index:2147483647;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));max-width:min(560px,92vw);background:#16181a;color:#fff;border:3px solid #f2b705;border-radius:12px;padding:12px 16px;font:600 16px/1.35 Barlow,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4);display:flex;gap:12px;align-items:center}
#fwDemoToast button{flex:none;min-height:40px;border:0;border-radius:8px;background:#f2b705;color:#16181a;font:700 15px Barlow,sans-serif;padding:6px 14px;cursor:pointer}
#fwDemoDlg button:disabled{opacity:.55;cursor:default}
#fwDemoDlg .st{margin-top:10px;font-weight:600}`;
let css2 = false;
const addCss2 = () => { if (css2) return; css2 = true; const st = document.createElement('style'); st.textContent = (ON ? '' : CSS) + CSS2; document.head.appendChild(st); };   // ohne Demo: auch die Fenster-Stile
/* Fenster mit Knöpfen: btns = [{ t: Text, pri: true, run: async (setStatus) => {…} }] (Abbrechen kommt dazu) */
function dialog(title, html, btns) {
  addCss2();
  let d = document.getElementById('fwDemoDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'fwDemoDlg'; document.body.appendChild(d); }
  d.innerHTML = `<h3>${title}</h3><div>${html}</div><div class="st" data-st></div><div class="bt"><button type="button" data-x>Abbrechen</button>${btns.map((b, i) => `<button type="button" data-i="${i}"${b.pri ? ' class="pri"' : ''}>${b.t}</button>`).join('')}</div>`;
  let busy = false;
  const st = d.querySelector('[data-st]'), all = () => d.querySelectorAll('button');
  d.querySelector('[data-x]').onclick = () => { if (!busy) d.close(); };
  d.querySelectorAll('[data-i]').forEach(el => el.onclick = async () => {
    busy = true; all().forEach(x => x.disabled = true);
    try { await btns[+el.dataset.i].run(t => { st.textContent = t; }); } catch (e) { console.warn('Demo', e); }
    busy = false; all().forEach(x => x.disabled = false); if (d.open) d.close();
  });
  d.onclick = e => { if (e.target === d && !busy) d.close(); };
  d.oncancel = e => { if (busy) e.preventDefault(); };
  if (d.showModal) d.showModal(); else if (confirm(title)) btns[btns.length - 1].run(() => {});
}
function toast(text) {
  const go = () => {
    addCss2(); let t = document.getElementById('fwDemoToast'); if (t) t.remove();
    t = document.createElement('div'); t.id = 'fwDemoToast'; t.setAttribute('role', 'status');
    const sp = document.createElement('span'); sp.textContent = text; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'OK'; b.onclick = () => t.remove();
    t.append(sp, b); document.body.appendChild(t); setTimeout(() => t.remove(), 20000);
  };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
}
const toStart = () => { const st = new URL('../start/', base).href; if (/\/start\/?$/.test(location.pathname.replace(/index\.html$/, ''))) location.reload(); else location.href = st; };
// Demo auf diesem Gerät beenden; text erscheint danach als Hinweis
function endeHier(text, skip) {
  const id = cfg && cfg.id; stop();
  if (skip && id) rset(K.skip, id);
  if (text) rset(K.note, text);
  toStart();
}

/* ---------- 5. Verbindung zu den echten Daten: welche Demo läuft auf allen Geräten, kommt ein echter Einsatz? ---------- */
// Eigene Firebase-App «fwdemo-w» (stört die Datenbank der Seite nicht), Anmeldung von der Seite übernommen und auf dem Gerät gemerkt
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const FB_CFG = { apiKey: 'AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw', authDomain: 'asue-e0f21.firebaseapp.com', projectId: 'asue-e0f21', storageBucket: 'asue-e0f21.firebasestorage.app', messagingSenderId: '699558716705', appId: '1:699558716705:web:71049c0b29ef0d4b160a60' };
const FAM = ['[DEFAULT]', 'journal', 'mehrfach', 'schicht'];
const NOJOIN = /\/(alarm\/anzeige|aufgebot\/handy)\.html$/.test(location.pathname);   // TV und Handy-Alarm: nie ins Demo
const UEB = /^ÜBUNG\b/i, ALT = 72 * 3600e3;
const W = { F: null, fs: null, user: null, wait: [] };
const jget = k => { try { return JSON.parse(rget(k)); } catch (e) { return null; } };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Zeitüberschreitung')), ms))]);
function verbunden(ms) {
  if (W.user) return Promise.resolve(W);
  return new Promise(ok => { const f = () => ok(W.user ? W : null); W.wait.push(f); setTimeout(f, ms); });
}
// Einsatz dieses Geräts (echte Daten, nicht im Demo-Speicher)
function geraetEinsatz() {
  const e = jget('fw-einsatz'); if (!e || !e.t || Date.now() - e.t > ALT) return null;
  const abs = jget('fw-abschluss') || {}; if (abs['k' + e.t] || e.closed) return null;
  return e;
}
const istUebung = e => !!(e && (e.uebung || UEB.test(e.bez || '')));
function echteOffen(docs) {
  const abs = W.absOk ? W.abs || {} : jget('fw-abschluss') || {};
  return docs.filter(x => x.t && !x.closed && !x.uebung && !x.demo && !UEB.test(x.bez || '') && !/^DEMO\b/.test(x.bez || '') && !abs['k' + x.t] && Date.now() - x.t < ALT);
}
function onDemoDoc(d) {
  const live = !!(d && d.on && d.id && d.t0 && Date.now() < (+d.bis || d.t0 + DAUER));
  if (ON) {
    if (!cfg.grp) return;                                  // ohne Verbindung gestartet: gilt nur hier
    if (live && d.id === cfg.id) return;
    if (live) { beitreten(d); return; }                         // neue Demo auf einem anderen Gerät gestartet
    endeHier(d && d.grund === 'einsatz' ? `Echter Einsatz «${d.bez || ''}»: Die Demo wurde auf allen Geräten beendet.` : d && d.grund === 'alarm' ? `Echter Alarm «${d.bez || ''}»: Die Demo wurde auf allen Geräten beendet.` : 'Die Demo wurde auf allen Geräten beendet.');
    return;
  }
  if (!live || NOJOIN || rget(K.skip) === d.id) return;
  if (geraetEinsatz()) return;                             // echter Einsatz oder Übung auf diesem Gerät: nie ins Demo
  if (d.t0 && Date.now() - (+d.start || d.t0) > DAUER) return;
  beitreten(d);
}
function beitreten(d) {
  start({ t0: d.t0, id: d.id, bis: d.bis, plan: d.plan || '', real: d.real || null, grp: true });
  rset(K.note, 'Die Demo wurde auf einem anderen Gerät gestartet. Beenden oben mit «DEMO beenden».');
  toStart();
}
async function endeAlle(grund, bez) {
  if (DZ || (cfg && cfg.dz)) return false;
  if (W.fs && cfg && cfg.grp) { try { await withTimeout(W.F.setDoc(W.F.doc(W.fs, 'config', 'demo'), { on: false, id: cfg.id, ende: Date.now(), grund, bez: String(bez || '').slice(0, 120), by: (W.user && W.user.email) || '' }), 5000); return true; } catch (e) { console.warn('Demo beenden', e); } }
  return false;
}
let vorrang = false;
function onEinsaetze(docs) {
  const neu = echteOffen(docs);
  uebungenSchliessen(docs);
  if (ON) {
    const e = neu.find(x => x.t > cfg.t0);
    if (!e || vorrang) return; vorrang = true;
    endeAlle('einsatz', e.bez).then(() => endeHier(`Echter Einsatz «${e.bez || 'ohne Namen'}»: Die Demo wurde ${cfg.grp ? 'auf allen Geräten ' : ''}beendet.`));
    return;
  }
  // Übung auf diesem Gerät + neuer echter Einsatz → zum Einsatz wechseln (die Übung bleibt offen)
  const g = geraetEinsatz(); if (!istUebung(g) || NOJOIN) return;
  const e = neu.filter(x => x.t > g.t).sort((a, b) => b.t - a.t)[0];
  if (!e || rget(K.ueb) === e.id) return;
  rset(K.ueb, e.id);
  try { localStorage.setItem('fw-einsatz', JSON.stringify({ bez: e.bez || 'Einsatz ohne Namen', adr: e.adr || '', el: e.el || '', lat: e.lat ?? null, lng: e.lng ?? null, t: e.t, quelle: 'Startseite', el_id: e.id })); } catch (x) {}
  rset(K.note, `Echter Einsatz «${e.bez || 'ohne Namen'}»: Die Übung wird geschlossen, dieses Gerät ist zum Einsatz gewechselt. Wieder eröffnen geht im Einsatzarchiv.`);
  setTimeout(() => location.reload(), 4500);   // Zeit fürs Schliessen der Übung
}
/* Laufende Übungen schliessen, sobald ein NEUERER echter Einsatz da ist (auch nach dem Wieder-Eröffnen erst bei einem noch neueren) */
const schliesse = new Set();
const pause = ms => new Promise(r => setTimeout(r, ms));
async function uebungenSchliessen(docs) {
  if (ON || DZ || NOJOIN || !W.fs || !W.absOk) return;   // Demozugang: schreibt nie etwas
  const abs = W.abs || {}, echte = echteOffen(docs); if (!echte.length) return;
  const neuE = echte.reduce((a, b) => b.t > a.t ? b : a);
  const ueb = docs.filter(x => x.uebung === true && /^fw\d+$/.test(x.id) && x.t && !x.closed && !abs['k' + x.t] && !abs['a' + x.t] && !abs['d' + x.t]
    && Date.now() - Math.max(x.t, x.upd || 0) < ALT && neuE.t > Math.max(x.t, +abs['w' + x.t] || 0) && !schliesse.has(x.id));
  for (const u of ueb) {
    schliesse.add(u.id);
    try {
      const F = W.F, fs = W.fs;
      await pause(Math.random() * 3000);
      // Mehrere Geräte sehen den Einsatz gleichzeitig: nur eines schliesst (Merker zc<Zeit> in config/fw_abschluss, per Transaktion)
      const ref = F.doc(fs, 'config', 'fw_abschluss');
      const ich = await F.runTransaction(fs, async tx => {
        const s0 = await tx.get(ref), a = (s0.exists() ? s0.data() : null) || {}, w = +a['w' + u.t] || 0, zc = +a['zc' + u.t] || 0;
        if (a['k' + u.t] || a['a' + u.t] || neuE.t <= Math.max(u.t, w)) return false;
        if (zc > w && Date.now() - zc < 120000) return false;          // ein anderes Gerät ist schon dran
        tx.set(ref, { ['zc' + u.t]: Date.now() }, { merge: true }); return true;
      });
      if (!ich) continue;
      if (!window.FWStatus) await loadScript(base + 'fwstatus.js?v=4');
      if (!window.FWArchiv) await loadScript(base + 'fwarchiv.js?v=27');
      if (!window.FWArchiv || !FWArchiv.closeAll) continue;
      FWArchiv.setFB({ F, fs, user: W.user });
      const D = await FWArchiv.collect(null, 'fw-' + u.t, () => {});
      if (!D.el || D.el.uebung !== true || D.el.closed) continue;   // nie einen echten Einsatz schliessen
      D.alarm = null; D.adMf = null;                                 // Alarmdisplay gehört jetzt dem echten Einsatz
      const err = await FWArchiv.closeAll(D, { bez: u.bez || '', adr: u.adr || '', t: u.t, uebung: true }, { src: `automatisch, echter Einsatz «${String(neuE.bez || 'ohne Namen').slice(0, 60)}»`, can: { journal: true, mf: true } });
      if (err) schliesse.delete(u.id);
    } catch (e) { console.warn('Übung schliessen', e); schliesse.delete(u.id); }
  }
}
function onAlarm(a) {
  if (!ON || vorrang || !a || !a.aktiv || a.test || !a.t || a.t <= cfg.t0 || Date.now() > (+a.bis || a.t + 30 * 60000)) return;
  vorrang = true;
  endeAlle('alarm', a.stw).then(() => endeHier(`Echter Alarm «${a.stw || ''}»: Die Demo wurde ${cfg.grp ? 'auf allen Geräten ' : ''}beendet.`));
}
/* Echten Plan (nur lesen) in den Demo-Speicher kopieren, PDF nur solange der Gerätespeicher reicht */
const PDF_MAX = 800000;           // Zeichen (≈ 0,6 MB PDF) – der Demo-Speicher liegt im Browser (localStorage, etwa 5 MB)
function planMin(r) {
  const p = 'pl_objekte/' + r.id; if (db().d[p]) return;
  put(p, { name: r.name || 'Einsatzplan', typ: r.typ || '', adr: r.adr || '', gemeinde: '', lat: r.lat, lng: r.lng, radius: r.radius || 50, geo: r.geo || 'punkt', line: r.line || [],
    stand: r.stand || '', tags: r.tags || [], bem: '', trig: r.trig || '', upd: Date.now(), by: 'Demo', created: Date.now(), pdf: null, pdfs: [], demoKopie: 1 });
}
let kopiert = false;
async function planKopie() {
  if (kopiert || !ON || !cfg.real || !W.fs) return; kopiert = true;
  const id = cfg.real.id, p = 'pl_objekte/' + id, cur = db().d[p];
  if (cur && cur.demoKopie === 2) return;
  try {
    const F = W.F, s = await withTimeout(F.getDoc(F.doc(W.fs, 'pl_objekte', id)), 15000); if (!s.exists()) return;
    const d = s.data(), docs = (Array.isArray(d.pdfs) && d.pdfs.length ? d.pdfs : d.pdf ? [d.pdf] : []).filter(x => x && x.v != null);
    let ch = []; if (docs.length) { const q = await withTimeout(F.getDocs(F.collection(W.fs, 'pl_objekte', id, 'chunks')), 30000); ch = q.docs.map(x => ({ id: x.id, d: x.data() })); }
    let sum = 0; const ok = [];
    for (const m of docs) {
      const teile = ch.filter(c => c.d && c.d.v === m.v && typeof c.d.d === 'string').sort((a, b) => a.id < b.id ? -1 : 1), n = teile.reduce((s2, c) => s2 + c.d.d.length, 0);
      if (!teile.length || sum + n > PDF_MAX) continue;
      sum += n; ok.push(m); teile.forEach(c => put(p + '/chunks/' + c.id, { d: c.d.d, v: c.d.v }));
    }
    put(p, { ...d, pdf: ok[0] || null, pdfs: ok, demoKopie: 2 });
    flush();
    if (!rget(K.db) || JSON.parse(rget(K.db)).d[p].demoKopie !== 2) throw new Error('Speicher voll');
    if (window.FWMuster && FWMuster.addReal) FWMuster.addReal({ ...cfg.real, pdf: ok.length > 0 });
  } catch (e) {
    console.warn('Demo: echter Plan', e); if (!/Speicher/.test(e && e.message)) kopiert = false;   // ohne Verbindung: später nochmals
    // Speicher voll o. Ä.: ohne PDF weiter
    Object.keys(db().d).filter(k => k.startsWith(p + '/chunks/')).forEach(k => put(k, null)); flush();
  }
}
async function waechter() {
  if (window.LAGE_CFG && LAGE_CFG.privat) return;
  let appM, Au, F;
  try { [appM, Au, F] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]); } catch (e) { return; }
  const app = appM.getApps().find(a => a.name === 'fwdemo-w') || appM.initializeApp(FB_CFG, 'fwdemo-w');
  const auth = Au.getAuth(app), fs = F.getFirestore(app); W.F = F; W.fs = fs;
  // Anmeldung der Seite übernehmen (gleiches Konto wie Startseite/Apps), Abmelden ebenso
  let t0 = Date.now(), src = null;
  const such = () => {
    src = appM.getApps().find(a => FAM.includes(a.name));
    if (src) {
      Au.onAuthStateChanged(Au.getAuth(src), u => {
        if (u && !u.isAnonymous) { if (!auth.currentUser || auth.currentUser.uid !== u.uid) Au.updateCurrentUser(auth, u).catch(() => {}); }
        else if (!u && auth.currentUser) Au.signOut(auth).catch(() => {});
      });
    } else if (Date.now() - t0 < 60000) setTimeout(such, 1500);
  };
  such();
  let subs = [];
  Au.onAuthStateChanged(auth, u => {
    subs.forEach(f => f()); subs = [];
    W.user = u && !u.isAnonymous ? u : null;
    if (!W.user) return;
    W.wait.splice(0).forEach(f => f());
    const err = e => console.warn('Demo-Verbindung', e && e.code);
    subs.push(F.onSnapshot(F.doc(fs, 'config', 'demo'), s => { if (!s.metadata.fromCache) onDemoDoc(s.exists() ? s.data() : null); }, err));
    subs.push(F.onSnapshot(F.doc(fs, 'config', 'fw_abschluss'), s => { if (s.metadata.fromCache) return; W.abs = s.exists() ? s.data() : {}; W.absOk = true; if (W.last) onEinsaetze(W.last); }, err));
    subs.push(F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(10)), s => { if (s.metadata.fromCache) return; W.last = s.docs.map(x => ({ id: x.id, ...x.data() })); onEinsaetze(W.last); }, err));
    if (ON) subs.push(F.onSnapshot(F.doc(fs, 'ad_state', 'current'), s => { if (!s.metadata.fromCache && s.exists()) onAlarm(s.data()); }, err));
    if (ON && cfg.real) (ready || Promise.resolve()).then(planKopie);
  });
}

/* ---------- 6. Starten (zufälliger Ort, alle Geräte) und Beenden ---------- */
// Ort zufällig: Musterpläne + echte Einsatzpläne (ohne Muster/Test/befristete)
async function zufall() {
  if (!window.FWMuster) await loadScript(base + 'fwmusterplaene.js?v=9');
  const pool = (window.FWMuster ? FWMuster.list : []).map(o => ({ plan: o.id, real: null }));
  if (W.fs) {
    try {
      const q = await withTimeout(W.F.getDocs(W.F.collection(W.fs, 'pl_objekte')), 8000);
      q.docs.forEach(x => { const d = x.data();
        if (d.muster || d.test || typeof d.bis === 'number' || typeof d.lat !== 'number' || typeof d.lng !== 'number') return;
        pool.push({ plan: x.id, real: { id: x.id, name: String(d.name || '').slice(0, 120), typ: String(d.typ || '').slice(0, 60), adr: String(d.adr || '').slice(0, 160), lat: d.lat, lng: d.lng,
          radius: +d.radius || 50, geo: d.geo === 'linie' ? 'linie' : 'punkt', line: Array.isArray(d.line) ? d.line.slice(0, 400).filter(p => p && typeof p.la === 'number').map(p => ({ la: p.la, lo: p.lo })) : [],
          tags: Array.isArray(d.tags) ? d.tags.slice(0, 20).map(String) : [], trig: String(d.trig || '').slice(0, 80), stand: String(d.stand || '').slice(0, 20),
          pdf: !!((Array.isArray(d.pdfs) && d.pdfs.length) || d.pdf) } }); });
    } catch (e) { console.warn('Demo: Einsatzpläne', e); }
  }
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : { plan: '', real: null };
}
// opt.plan: bestimmter Musterplan (Einstellungen › Muster / Demo), sonst zufällig. → { grp, ort }
// opt.lokal: nur auf diesem Gerät (kein config/demo)
async function startAll(opt, status) {
  opt = opt || {}; const say = status || (() => {});
  say('Verbindung wird geprüft …');
  if (DZ) opt = { ...opt, lokal: true };          // Demozugang: Demo nur auf diesem Gerät, nichts an den Server
  const w = await verbunden(opt.lokal ? 2500 : 5000);
  say('Ort wird gewählt …');
  if (!window.FWMuster) await loadScript(base + 'fwmusterplaene.js?v=9');
  const pick = opt.plan ? { plan: opt.plan, real: null } : await zufall();
  const t0 = Date.now(), id = Math.random().toString(36).slice(2, 10), bis = t0 + DAUER;
  let grp = false;
  if (w && !opt.lokal) { say('Demo wird auf allen Geräten gestartet …');
    try { await withTimeout(W.F.setDoc(W.F.doc(W.fs, 'config', 'demo'), { on: true, id, t0, start: t0, bis, plan: pick.plan || '', real: pick.real || null, by: (W.user && W.user.email) || '' }), 6000); grp = true; } catch (e) { console.warn('Demo: config/demo', e); } }
  start({ t0, id, bis, plan: pick.plan, real: pick.real, grp });
  const a = window.FWMuster && pick.plan ? (pick.real && FWMuster.addReal(pick.real), FWMuster.alarm(pick.plan)) : null;
  rset(K.note, (a ? `Demo bei «${a.plan.replace(/^MUSTER\s+/, '')}»${a.echt ? ' (echter Einsatzplan)' : ''}. ` : 'Demo gestartet. ') + (grp ? 'Sie läuft auf allen angemeldeten Geräten ohne offenen Einsatz.' : opt.lokal ? 'Sie läuft nur auf diesem Gerät.' : 'Keine Verbindung: Sie läuft nur auf diesem Gerät.'));
  return { grp, ort: a };
}
function askStart(after, o) {
  // Ohne Vorgabe (z. B. Einstellungen): beide Knöpfe, «Nur dieses Gerät» zuerst (Bastian 2027-01-01); Demozugang immer nur dieses Gerät
  if (!(o && 'lokal' in o) && !DZ) {
    dialog('Demo starten?', 'Wo soll die Demo laufen? <b>Nur dieses Gerät</b> oder <b>alle angemeldeten Geräte</b>, die keinen offenen Einsatz und keine Übung haben. Der Ort wird <b>zufällig</b> gewählt. Ein <b>echter Einsatz oder Alarm beendet die Demo sofort</b>.',
      [{ t: 'Alle Geräte', run: async say => { await startAll({ lokal: false }, say); (after || (() => location.reload()))(); } },
       { t: 'Nur dieses Gerät', pri: true, run: async say => { await startAll({ lokal: true }, say); (after || (() => location.reload()))(); } }]);
    return;
  }
  const lokal = !!(DZ || (o && o.lokal));
  dialog('Demo starten?', (lokal ? 'Die Demo läuft nur auf <b>diesem Gerät</b>.' : 'Die Demo startet auf <b>allen angemeldeten Geräten</b>, die keinen offenen Einsatz und keine Übung haben.') + ' Der Ort wird <b>zufällig</b> gewählt: ein Musterplan oder einer eurer echten Einsatzpläne (der Plan bleibt unverändert). Die Fälle laufen mit der Zeit weiter.<br><br>Eingaben im Demo bleiben auf dem jeweiligen Gerät, deine echten Daten bleiben unverändert. Ein <b>echter Einsatz oder Alarm beendet die Demo sofort</b>. Nach 4 Std. endet sie von selbst. Alarmdisplay und Handy-Alarm machen nicht mit.',
    [{ t: 'Demo starten', pri: true, run: async say => { await startAll({ lokal }, say); (after || (() => location.reload()))(); } }]);
}
function askStop() {
  const txt = 'Alle Beispieldaten werden gelöscht. Danach sind wieder die echten Daten zu sehen – sie wurden im Demo nicht verändert.';
  if (!(cfg && cfg.grp)) return dialog('Demo beenden?', txt, [{ t: 'Demo beenden', pri: true, run: async () => endeHier('') }]);
  dialog('Demo beenden?', txt + '<br><br>Die Demo läuft auf allen angemeldeten Geräten.', [
    { t: 'Nur hier beenden', run: async () => endeHier('Die Demo ist auf diesem Gerät beendet. Auf den anderen Geräten läuft sie weiter.', true) },
    { t: 'Auf allen Geräten beenden', pri: true, run: async say => { say('Wird beendet …'); await verbunden(4000); const ok = await endeAlle('hand'); endeHier(ok ? 'Die Demo wurde auf allen Geräten beendet.' : 'Keine Verbindung: Die Demo ist nur auf diesem Gerät beendet.', !ok); } }
  ]);
}
function decorate() {
  if (!ON || document.getElementById('fwDemoCss')) return;
  // Bastian 2027-01-01: kein gestreifter Rahmen mehr um den Bildschirm, nur noch der Knopf oben
  const st = document.createElement('style'); st.id = 'fwDemoCss'; st.textContent = CSS; document.head.appendChild(st);
  // Startseite: Ort der Demo im gelben Hinweis
  boot().then(() => { const el = document.getElementById('demoOrt'), a = window.FWDemo && FWDemo.ort(); if (el && a) el.textContent = ` bei «${a.plan.replace(/^MUSTER\s+/, '')}»${a.echt ? ' (echter Einsatzplan)' : ''}`; });
  if (document.getElementById('demoBtn')) return;   // Startseite hat einen eigenen Knopf
  const b = document.createElement('button'); b.type = 'button'; b.id = 'fwDemoBtn'; b.innerHTML = 'DEMO<small>· beenden</small>'; b.title = 'Demo-Modus: Beispieldaten, echte Daten bleiben unverändert'; b.onclick = askStop; document.body.appendChild(b);
  if (!/^DEMO/.test(document.title)) document.title = 'DEMO · ' + document.title;
}
// vergessene Demo endet von selbst
const abgelaufen = () => ON && Date.now() > (+cfg.bis || cfg.t0 + DAUER);
if (abgelaufen()) { endeHier('Die Demo ist nach 4 Std. von selbst beendet worden.'); }
else {
  if (ON) { if (document.body) decorate(); else document.addEventListener('DOMContentLoaded', decorate); boot(); setInterval(() => { if (abgelaufen()) endeHier('Die Demo ist nach 4 Std. von selbst beendet worden.'); }, 60000); }
  { const n = rget(K.note); if (n) { rrem(K.note); toast(n); } }
  if (!NUR_DZ) setTimeout(waechter, 800);
}

/* ---------- 7. Demozugang: echte Daten lesen, nur ins Gerät schreiben ---------- */
let dzP = null;
function dzModules() {
  if (dzP) return dzP;
  dzP = (async () => {
    if (!window.FWSandbox) await loadScript(base + 'fwsandbox.js?v=1');
    const m = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]);
    if (!window.FWSandbox) throw new Error('Demozugang: fwsandbox.js fehlt');
    return FWSandbox.wrap(...m);
  })();
  return dzP;
}
const DZCSS = `
#fwDzBtn{position:fixed;z-index:2147483647;left:50%;transform:translateX(-50%);top:calc(1px + env(safe-area-inset-top));border:2px solid #fff;background:#0e7490;color:#fff;font:800 12px/1 Barlow,system-ui,sans-serif;letter-spacing:.04em;padding:4px 12px;min-height:0!important;height:auto;margin:0;border-radius:0 0 12px 12px;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap}
#fwDzBtn small{font-weight:600;letter-spacing:0;margin-left:5px}
@media print{#fwDzBtn{display:none}}`;
function dzDecorate() {
  if (document.getElementById('fwDzCss')) return;
  // Bastian 2027-01-01: kein Rahmen mehr, nur der Knopf oben
  const st = document.createElement('style'); st.id = 'fwDzCss'; st.textContent = DZCSS; document.head.appendChild(st);
  const b = document.createElement('button'); b.type = 'button'; b.id = 'fwDzBtn'; b.innerHTML = 'DEMOZUGANG<small>· nichts wird gespeichert</small>';
  b.title = 'Demozugang: echte Daten, deine Änderungen bleiben nur auf diesem Gerät'; b.onclick = dzAsk; document.body.appendChild(b);
  if (!/^DEMOZUGANG/.test(document.title)) document.title = 'DEMOZUGANG · ' + document.title;
}
function dzAsk() {
  const n = window.FWSandbox ? FWSandbox.anzahl() : (() => { try { return Object.keys((JSON.parse(rget(DZDB)) || {}).d || {}).length; } catch (e) { return 0; } })();
  const wer = dzCfg && dzCfg.email ? `Angemeldet als <b>${String(dzCfg.email).replace(/[&<>"']/g, '')}</b>. ` : 'Dieser Link wurde von einem Gerät mit Demozugang geöffnet. ';
  dialog('Demozugang', wer + 'Du siehst die echten Daten und kannst alles ausprobieren. <b>Deine Änderungen bleiben nur auf diesem Gerät</b>, im System wird nichts gespeichert.<br><br>' +
    (n ? `Bisher <b>${n}</b> ${n === 1 ? 'Änderung' : 'Änderungen'} auf diesem Gerät.` : 'Noch keine Änderungen auf diesem Gerät.'),
    [{ t: 'Meine Änderungen löschen', pri: true, run: async () => { dzClean(false); if (window.FWSandbox) FWSandbox.verwerfen(); rset(K.note, 'Deine Änderungen im Demozugang sind gelöscht. Du siehst wieder den echten Stand.'); location.reload(); } }]);
}
// QR-Codes vom Gerät mit Demozugang: Links auf unsere Seiten bekommen «dz=1», damit das scannende Gerät ebenfalls nichts speichert
function dzQr() {
  let orig = window.qrcode;
  const tag = d => {
    if (typeof d !== 'string') return d;
    try { const u = new URL(d); if (u.origin === location.origin && !u.searchParams.has('dz')) { u.searchParams.set('dz', '1'); return u.href; } } catch (e) {}
    return d;
  };
  const wrapQ = f => typeof f !== 'function' || f.__dz ? f : new Proxy(f, { apply(t, th, a) { const q = Reflect.apply(t, th, a); if (q && typeof q.addData === 'function') { const ad = q.addData; q.addData = function (d, m) { return ad.call(this, tag(d), m); }; } return q; }, get(t, k) { return k === '__dz' ? true : t[k]; } });
  try {
    Object.defineProperty(window, 'qrcode', { configurable: true, get: () => orig, set: v => { orig = wrapQ(v); } });
    if (orig) orig = wrapQ(orig);
  } catch (e) {}
}
if (DZ) {
  if (document.body) dzDecorate(); else document.addEventListener('DOMContentLoaded', dzDecorate);
  dzQr();
  addEventListener('fw-demozugang-voll', () => toast('Der Speicher auf diesem Gerät ist voll. Lösche deine Änderungen über den Knopf «DEMOZUGANG» oben.'));
}

window.FWDemo = {
  on: ON, t0: ON ? cfg.t0 : 0, grp: !!(ON && cfg.grp), ort: () => ON && cfg.plan && window.FWMuster ? FWMuster.alarm(cfg.plan) : null,
  /* Ersatz für die drei Firebase-Module: [firebase-app, firebase-auth, firebase-firestore] */
  modules: () => DZ ? dzModules() : boot().then(() => [AppMock, Amock, Fmock]),
  // echte Module ohne Hülle – NUR für Meldungen aus dem Demozugang, die wirklich an den Server gehen sollen
  echt: () => Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]),
  tester: DZ, mods: ON || DZ, dzEmail: DZ ? (dzCfg && dzCfg.email) || '' : '',
  dzSetzen: email => { if (rget(DZK)) { try { if (JSON.parse(rget(DZK)).email === email) return false; } catch (e) {} } dzClean(true); rset(DZK, JSON.stringify({ email, t: Date.now() })); return true; },
  dzWeg: () => { const war = !!rget(DZK); dzClean(true); return war; },
  dzAnzahl: () => window.FWSandbox ? FWSandbox.anzahl() : 0, dzVerwerfen: () => { dzClean(false); location.reload(); },
  ready: () => ON ? boot() : Promise.resolve(),
  start, startAll, stop, askStart, askStop,
  _db: () => db(), _flush: flush, _run: runDue, _w: W
};
})();
