/* Demozugang (Bastian 2026-12-29): «wo alle testen können, aber nichts im System gespeichert wird».
   Ein Konto mit dem Häkchen «Demozugang» (Einstellungen › Benutzer, benutzer.demozugang) sieht ALLE echten Daten,
   kann alles bedienen (auch Einstellungen ändern), aber jede Änderung bleibt NUR auf diesem Gerät.
   So geht es: Die Apps bekommen statt des echten Firestore-Moduls diese Hülle (FWDemo.modules() → FWSandbox.wrap).
   - Lesen: echte Daten vom Server (getDoc, getDocs, onSnapshot), darüber gelegt die eigenen Änderungen dieses Geräts.
   - Schreiben (setDoc, updateDoc, deleteDoc, addDoc, writeBatch, runTransaction): nur in den Gerätespeicher
     (localStorage «fw-demozugang-db»), nie an den Server. «Änderungen verwerfen» löscht diesen Speicher.
   - Zusätzlich sperren die Firestore-Regeln jedes Schreiben eines Kontos mit Demozugang (notDemo()).
   - Neue Konten anlegen / Passwort-Mails: tun nichts.
   Wird von shared/fwdemo.js bei Bedarf nachgeladen. */
(function () {
'use strict';
const KEY = 'fw-demozugang-db';
const SP = Storage.prototype, RAW = { get: SP.getItem, set: SP.setItem };
let LS = null; try { LS = window.localStorage; } catch (e) {}
const rget = k => { try { return RAW.get.call(LS, k); } catch (e) { return null; } };
const rset = (k, v) => { try { RAW.set.call(LS, k, v); return true; } catch (e) { return false; } };
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
const TOMB = { __del: 1 };
const isTomb = v => !!(v && v.__del === 1 && Object.keys(v).length === 1);

/* ---------- Gerätespeicher der eigenen Änderungen ---------- */
let O = null, voll = false;
function load() { let o = null; try { o = JSON.parse(rget(KEY)); } catch (e) {} return o && o.d ? o : { d: {} }; }
function ov() { if (!O) O = load(); return O.d; }
function save() {
  const s = JSON.stringify(O || { d: {} });
  if (!rset(KEY, s) && !voll) { voll = true; try { window.dispatchEvent(new CustomEvent('fw-demozugang-voll')); } catch (e) {} console.warn('Demozugang: Gerätespeicher voll'); }
}
function anzahl() { return Object.keys(ov()).length; }
function verwerfen() { O = { d: {} }; try { LS.removeItem(KEY); } catch (e) {} notifyAll(); }

let F = null;                    // echtes Firestore-Modul
const segs = p => String(p).split('/');
const parentOf = p => segs(p).slice(0, -1).join('/');

/* ---------- Werte speichern/lesen (Timestamp, Date, GeoPoint bleiben erhalten) ---------- */
function enc(v) {
  if (v == null || typeof v !== 'object') return v;
  if (F && v instanceof F.Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (F && F.GeoPoint && v instanceof F.GeoPoint) return { __geo: [v.latitude, v.longitude] };
  if (F && F.DocumentReference && v instanceof F.DocumentReference) return { __ref: v.path };
  if (Array.isArray(v)) return v.map(enc);
  const o = {}; for (const [k, x] of Object.entries(v)) o[k] = enc(x); return o;
}
let FS0 = null;                  // irgendeine Firestore-Instanz (für Referenzen)
function dec(v) {
  if (v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  const ks = Object.keys(v);
  if (ks.length === 1 && ks[0] === '__ts' && typeof v.__ts === 'number') return F.Timestamp.fromMillis(v.__ts);
  if (ks.length === 1 && ks[0] === '__geo' && Array.isArray(v.__geo)) return new F.GeoPoint(v.__geo[0], v.__geo[1]);
  if (ks.length === 1 && ks[0] === '__ref' && FS0) return F.doc(FS0, v.__ref);
  const o = {}; for (const [k, x] of Object.entries(v)) o[k] = dec(x); return o;
}
// zum Vergleichen (where/orderBy): Zeitstempel → Millisekunden
function norm(v) {
  if (v == null || typeof v !== 'object') return v;
  if (F && v instanceof F.Timestamp) return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v.__ts === 'number' && Object.keys(v).length === 1) return v.__ts;
  return v;
}

/* ---------- Feldwerte wie in Firestore ---------- */
const DEL = { __op: 'del' };
const M = {
  deleteField: () => DEL,
  arrayUnion: (...v) => ({ __op: 'union', v }),
  arrayRemove: (...v) => ({ __op: 'remove', v }),
  increment: n => ({ __op: 'inc', n }),
  serverTimestamp: () => ({ __op: 'now' })
};
const eq = (a, b) => JSON.stringify(enc(a)) === JSON.stringify(enc(b));
function resolve(cur, v) {
  if (v && v.__op) {
    if (v.__op === 'del') return DEL;
    if (v.__op === 'union') { const a = Array.isArray(cur) ? [...cur] : []; v.v.forEach(x => { if (!a.some(y => eq(y, x))) a.push(enc(x)); }); return a; }
    if (v.__op === 'remove') return (Array.isArray(cur) ? cur : []).filter(y => !v.v.some(x => eq(y, x)));
    if (v.__op === 'inc') return (typeof cur === 'number' ? cur : 0) + v.n;
    if (v.__op === 'now') return { __ts: Date.now() };
  }
  if (v && typeof v === 'object' && !Array.isArray(v) && !(F && (v instanceof F.Timestamp || (F.GeoPoint && v instanceof F.GeoPoint) || (F.DocumentReference && v instanceof F.DocumentReference))) && !(v instanceof Date)) {
    const o = {}; for (const [k, x] of Object.entries(v)) { const y = resolve(undefined, x); if (y !== DEL && y !== undefined) o[k] = y; } return o;
  }
  return enc(v);
}
function setPath(o, parts, v) {
  let c = o; for (let i = 0; i < parts.length - 1; i++) { if (!c[parts[i]] || typeof c[parts[i]] !== 'object' || Array.isArray(c[parts[i]])) c[parts[i]] = {}; c = c[parts[i]]; }
  const k = parts[parts.length - 1], r = resolve(c[k], v); if (r === DEL || r === undefined) delete c[k]; else c[k] = r;
}
function deepMerge(o, patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !v.__op && !(v instanceof Date) && !(F && v instanceof F.Timestamp)) { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; deepMerge(o[k], v); }
    else setPath(o, [k], v);
  }
}

/* ---------- Abfragen beschreiben (damit eigene Änderungen richtig einsortiert werden) ---------- */
const CONS = new WeakMap(), QD = new WeakMap(), DOCIDS = new WeakSet();
let FieldPathW = null;
const fparts = f => (f && f.__s) ? f.__s : String(f).split('.');
const getF = (o, f) => { let v = o; for (const k of fparts(f)) { if (v == null) return undefined; v = v[k]; } return v; };
function descOf(q) {
  if (QD.has(q)) return QD.get(q);
  if (q && q.type === 'collection' && typeof q.path === 'string') return { cpath: q.path, cons: [] };
  return null;
}
function matches(id, d, cons) {
  const val = f => (f && DOCIDS.has(f)) ? id : norm(getF(d, f));
  for (const c of cons) {
    if (!c || c.k !== 'where') continue;
    const x = val(c.f), v = norm(c.v), J = y => JSON.stringify(norm(y));
    let ok = true;
    switch (c.op) {
      case '==': ok = J(x) === J(v); break; case '!=': ok = x !== undefined && J(x) !== J(v); break;
      case '<': ok = x < v; break; case '<=': ok = x <= v; break; case '>': ok = x > v; break; case '>=': ok = x >= v; break;
      case 'in': ok = (c.v || []).some(y => J(y) === J(x)); break; case 'not-in': ok = !(c.v || []).some(y => J(y) === J(x)); break;
      case 'array-contains': ok = Array.isArray(x) && x.some(y => J(y) === J(c.v)); break;
      case 'array-contains-any': ok = Array.isArray(x) && x.some(y => (c.v || []).some(z => J(y) === J(z))); break;
    }
    if (!ok) return false;
  }
  return true;
}
function cmp(a, b) { a = norm(a); b = norm(b); if (a === b) return 0; if (a == null) return -1; if (b == null) return 1; return a < b ? -1 : 1; }

/* ---------- Schnappschüsse ---------- */
const META = { fromCache: false, hasPendingWrites: false, isEqual: () => false };
function fsOf(ref) { return (ref && ref.firestore) || FS0; }
function synthDoc(fs, path, data, meta) {
  const ref = F.doc(fs, path), d = data === undefined || isTomb(data) ? undefined : data;
  return { id: ref.id, ref, exists: () => d !== undefined, data: () => d === undefined ? undefined : dec(clone(d)), get: f => d === undefined ? undefined : dec(clone(getF(d, f))), metadata: meta || META, _sb: true };
}
// eigene Änderungen, die eine Abfrage betreffen (direkte Kinder der Sammlung)
function ovIn(cpath) { const pre = cpath + '/', n = segs(cpath).length + 1; return Object.keys(ov()).filter(p => p.startsWith(pre) && segs(p).length === n); }
function mergeQuery(q, real, prev) {
  const D = descOf(q); if (!D) return real;
  const mine = ovIn(D.cpath); if (!mine.length && !prev) return real;
  const fs = fsOf(q), rows = new Map();
  for (const s of real.docs) rows.set(s.ref.path, { id: s.id, snap: s, d: () => s.data() });
  for (const p of mine) {
    const v = ov()[p]; rows.delete(p);
    if (isTomb(v)) continue;
    const id = segs(p).pop(); if (!matches(id, v, D.cons)) continue;
    rows.set(p, { id, snap: synthDoc(fs, p, v, real.metadata), d: () => v });
  }
  let list = [...rows.values()];
  const ords = D.cons.filter(c => c && c.k === 'order'), val = (r, f) => (f && DOCIDS.has(f)) ? r.id : getF(r.d(), f);
  if (ords.length) { list = list.filter(r => ords.every(o => val(r, o.f) !== undefined)); list.sort((a, b) => { for (const o of ords) { const c = cmp(val(a, o.f), val(b, o.f)); if (c) return o.dir === 'desc' ? -c : c; } return cmp(a.id, b.id); }); }
  else list.sort((a, b) => cmp(a.id, b.id));
  const lim = D.cons.find(c => c && c.k === 'limit'), liml = D.cons.find(c => c && c.k === 'limitLast');
  if (lim) list = list.slice(0, lim.n); if (liml) list = list.slice(-liml.n);
  const docs = list.map(r => r.snap);
  // Änderungen gegenüber dem letzten Mal (für Apps, die docChanges() nutzen)
  const sig = s => { try { return JSON.stringify(enc(s.data())); } catch (e) { return String(Math.random()); } };
  const now = docs.map(s => [s.ref.path, sig(s)]);
  const changes = () => {
    if (!prev) return docs.map((doc, i) => ({ type: 'added', doc, oldIndex: -1, newIndex: i }));
    const pm = new Map(prev.sigs.map(([p, s], i) => [p, { s, i }])), out = [];
    docs.forEach((doc, i) => { const o = pm.get(doc.ref.path); if (!o) out.push({ type: 'added', doc, oldIndex: -1, newIndex: i }); else if (o.s !== now[i][1]) out.push({ type: 'modified', doc, oldIndex: o.i, newIndex: i }); });
    const nm = new Set(now.map(x => x[0])); prev.sigs.forEach(([p], i) => { if (!nm.has(p)) out.push({ type: 'removed', doc: (prev.docs || [])[i] || synthDoc(fs, p, undefined), oldIndex: i, newIndex: -1 }); });
    return out;
  };
  return { docs, size: docs.length, empty: !docs.length, forEach: (fn, t) => docs.forEach(fn, t), docChanges: changes, metadata: real.metadata, query: q, _sigs: now, _sb: true };
}
function mergeDoc(ref, real) {
  const v = ov()[ref.path]; if (v === undefined) return real;
  return synthDoc(fsOf(ref), ref.path, v, real ? real.metadata : META);
}

/* ---------- Beobachter ---------- */
const LIS = new Set();
function notify(path) {
  const par = parentOf(path);
  for (const l of [...LIS]) {
    if (l.doc ? l.path === path : (l.cpath === par)) emit(l);
  }
}
function notifyAll() { for (const l of [...LIS]) emit(l); }
let notT = null; const pendN = new Set();
function soon(path) { pendN.add(path); if (notT) return; notT = setTimeout(() => { notT = null; const ps = [...pendN]; pendN.clear(); const done = new Set(); for (const p of ps) { const par = parentOf(p); for (const l of LIS) if (!done.has(l) && (l.doc ? l.path === p : l.cpath === par)) { done.add(l); emit(l); } } }, 0); }
function emit(l) {
  if (!LIS.has(l)) return;
  if (l.doc) {
    if (l.real === undefined && ov()[l.path] === undefined) return;
    try { l.next(mergeDoc(l.ref, l.real)); } catch (e) { console.error(e); }
  } else {
    if (!l.real) { if (!ovIn(l.cpath).length) return; l.real = { docs: [], metadata: META }; }
    const s = mergeQuery(l.q, l.real, l.prev);
    l.prev = { sigs: s._sigs || s.docs.map(d => [d.ref.path, '']), docs: s.docs };
    try { l.next(s); } catch (e) { console.error(e); }
  }
}
addEventListener('storage', e => { if (e.key !== KEY) return; O = load(); notifyAll(); });

/* ---------- Hülle um das Firestore-Modul ---------- */
function wrapF(RF) {
  F = RF;
  FieldPathW = class extends RF.FieldPath { constructor(...s) { super(...s); this.__s = s; } };
  const W = { ...RF };
  W.FieldPath = FieldPathW;
  W.documentId = () => { const f = RF.documentId(); DOCIDS.add(f); return f; };
  const reg = (c, d) => { CONS.set(c, d); return c; };
  W.where = (f, op, v) => reg(RF.where(f, op, v), { k: 'where', f, op, v });
  W.orderBy = (f, dir) => reg(RF.orderBy(f, dir), { k: 'order', f, dir: dir || 'asc' });
  W.limit = n => reg(RF.limit(n), { k: 'limit', n });
  if (RF.limitToLast) W.limitToLast = n => reg(RF.limitToLast(n), { k: 'limitLast', n });
  W.query = (base, ...cons) => {
    const q = RF.query(base, ...cons), b = descOf(base);
    if (b) QD.set(q, { cpath: b.cpath, cons: b.cons.concat(cons.map(c => CONS.get(c) || { k: '?' })) });
    return q;
  };
  const initFs = fn => (...a) => { const fs = fn(...a); if (!FS0) FS0 = fs; return fs; };
  W.getFirestore = initFs(RF.getFirestore); W.initializeFirestore = initFs(RF.initializeFirestore);
  Object.assign(W, M);

  // Lesen
  const gd = fn => async ref => { const v = ov()[ref.path]; if (v !== undefined) return synthDoc(fsOf(ref), ref.path, v); return fn(ref); };
  W.getDoc = gd(RF.getDoc); W.getDocFromCache = gd(RF.getDocFromCache); W.getDocFromServer = gd(RF.getDocFromServer);
  const gq = fn => async q => mergeQuery(q, await fn(q), null);
  W.getDocs = gq(RF.getDocs); W.getDocsFromCache = gq(RF.getDocsFromCache); W.getDocsFromServer = gq(RF.getDocsFromServer);
  W.onSnapshot = (ref, ...a) => {
    let opts = null;
    if (a[0] && typeof a[0] === 'object' && typeof a[0].next !== 'function' && typeof a[0].error !== 'function') opts = a.shift();
    let next = a[0], err = a[1]; if (next && typeof next === 'object') { err = next.error; next = next.next; }
    const isDoc = ref && ref.type === 'document';
    const l = isDoc ? { doc: true, ref, path: ref.path, next: next || (() => {}) } : { doc: false, q: ref, cpath: (descOf(ref) || {}).cpath || null, next: next || (() => {}) };
    LIS.add(l);
    const args = opts ? [ref, opts] : [ref];
    const un = RF.onSnapshot(...args, s => { l.real = s; emit(l); }, e => { if (l.real === undefined && (isDoc ? ov()[l.path] !== undefined : l.cpath && ovIn(l.cpath).length)) { l.real = isDoc ? null : { docs: [], metadata: META }; emit(l); } if (err) err(e); });
    // eigene Änderungen gleich zeigen, auch ohne Verbindung
    setTimeout(() => { if (l.real === undefined && (isDoc ? ov()[l.path] !== undefined : l.cpath && ovIn(l.cpath).length)) emit(l); }, 0);
    return () => { LIS.delete(l); try { un(); } catch (e) {} };
  };

  // aktueller Stand eines Dokuments (eigene Änderung oder Server)
  async function cur(ref) {
    const v = ov()[ref.path]; if (v !== undefined) return isTomb(v) ? undefined : clone(v);
    let s = null;
    try { s = await Promise.race([RF.getDoc(ref), new Promise((_, no) => setTimeout(() => no(new Error('t')), 6000))]); }
    catch (e) { try { s = await RF.getDocFromCache(ref); } catch (x) { s = null; } }
    return s && s.exists() ? enc(s.data()) : undefined;
  }
  function put(path, v) { ov()[path] = v; save(); soon(path); }
  async function setD(ref, data, opt) {
    if (opt && (opt.merge || opt.mergeFields)) { const o = (await cur(ref)) || {}; deepMerge(o, data); put(ref.path, o); }
    else put(ref.path, resolve(undefined, data || {}));
  }
  function pairsOf(a, rest) {
    const pairs = [];
    if (a instanceof RF.FieldPath || typeof a === 'string') { pairs.push([a, rest[0]]); for (let i = 1; i < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); }
    else for (const [k, v] of Object.entries(a || {})) pairs.push([k, v]);
    return pairs;
  }
  async function updD(ref, a, ...rest) {
    const o = await cur(ref);
    if (o === undefined) { const e = new Error('Demozugang: Dokument fehlt'); e.code = 'not-found'; throw e; }
    for (const [f, v] of pairsOf(a, rest)) setPath(o, fparts(f), v);
    put(ref.path, o);
  }
  const delD = ref => { put(ref.path, { ...TOMB }); };
  W.setDoc = (r, d, o) => setD(r, d, o);
  W.updateDoc = (r, ...a) => updD(r, ...a);
  W.deleteDoc = async r => delD(r);
  W.addDoc = async (c, d) => { const r = RF.doc(c); await setD(r, d); return r; };
  W.writeBatch = () => { const ops = []; return { set(r, d, o) { ops.push(() => setD(r, d, o)); return this; }, update(r, ...a) { ops.push(() => updD(r, ...a)); return this; }, delete(r) { ops.push(async () => delD(r)); return this; }, commit: async () => { for (const f of ops) await f(); } }; };
  W.runTransaction = async (fs, fn) => {
    const ops = [];
    const tx = { get: async r => mergeDoc(r, await RF.getDoc(r).catch(() => null)) || synthDoc(fsOf(r), r.path, undefined), set(r, d, o) { ops.push(() => setD(r, d, o)); return this; }, update(r, ...a) { ops.push(() => updD(r, ...a)); return this; }, delete(r) { ops.push(async () => delD(r)); return this; } };
    const res = await fn(tx); for (const f of ops) await f(); return res;
  };
  W.waitForPendingWrites = () => Promise.resolve();
  return W;
}

/* ---------- Anmeldung: nichts anlegen, keine Mails ---------- */
function wrapA(RA) {
  const A = { ...RA };
  A.createUserWithEmailAndPassword = async (auth, email) => ({ user: { uid: 'demozugang-' + Date.now().toString(36), email, isAnonymous: false } });
  A.sendPasswordResetEmail = async () => {};
  A.updateProfile = async () => {}; A.updatePassword = async () => {}; A.updateEmail = async () => {}; A.deleteUser = async () => {};
  return A;
}

let wrapped = null;
function wrap(appM, Au, Fm) {
  if (!wrapped) wrapped = [appM, wrapA(Au), wrapF(Fm)];
  return wrapped;
}
window.FWSandbox = { wrap, anzahl, verwerfen, KEY, _ov: () => ov() };
})();
