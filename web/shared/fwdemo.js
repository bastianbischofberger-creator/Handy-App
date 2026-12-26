/* Demo-Modus für alle FW-RTL-Apps (Startseite → Knopf «Demo»).
   - Läuft NUR auf diesem Gerät. Nichts geht an den Server (Firebase) oder an andere Geräte.
   - Eigener Speicher: alle Einträge im localStorage bekommen im Demo den Vorsatz «demo:»,
     die echten Daten (aktiver Einsatz, Einstellungen, Zwischenspeicher) bleiben unberührt.
   - Statt Firebase bekommen die Apps eine Nachbildung im Speicher (FWDemo.modules()),
     gefüllt mit Beispielfällen aus shared/fwdemo-szenario.js, die mit der Zeit weiterlaufen.
   - Gelb-schwarzer Rahmen + Knopf «DEMO · beenden» auf jeder Seite.
   Muss als ERSTES Skript im <head> geladen werden (vor allem anderen, das localStorage liest). */
(function () {
'use strict';
const SP = Storage.prototype, RAW = { get: SP.getItem, set: SP.setItem, rem: SP.removeItem };
let LS = null; try { LS = window.localStorage; } catch (e) {}
const rget = k => { try { return RAW.get.call(LS, k); } catch (e) { return null; } };
const rset = (k, v) => { try { RAW.set.call(LS, k, v); return true; } catch (e) { return false; } };
const rrem = k => { try { RAW.rem.call(LS, k); } catch (e) {} };
const K = { on: 'fw-demo', db: 'fw-demo-db', lock: 'fw-demo-lock' }, NS = 'demo:';
let cfg = null; try { cfg = JSON.parse(rget(K.on)); } catch (e) {}
const ON = !!(cfg && cfg.t0) && !(window.LAGE_CFG && window.LAGE_CFG.privat);   // Polizei-Lagekarte nie im Demo
const here = document.currentScript ? document.currentScript.src : location.href;
const base = new URL('./', here).href;          // …/shared/

/* ---------- 1. Speicher trennen ---------- */
if (ON && LS) {
  const ns = k => { k = String(k); return k.startsWith('fw-demo') ? k : NS + k; };
  SP.getItem = function (k) { return this === LS ? RAW.get.call(this, ns(k)) : RAW.get.call(this, k); };
  SP.setItem = function (k, v) { return this === LS ? RAW.set.call(this, ns(k), v) : RAW.set.call(this, k, v); };
  SP.removeItem = function (k) { return this === LS ? RAW.rem.call(this, ns(k)) : RAW.rem.call(this, k); };
}

/* ---------- Start / Ende ---------- */
function start(opt) {
  stopClean();
  const t0 = Date.now();
  // opt.plan: Demo-Einsatz bei diesem Musterplan (Einstellungen › Muster / Demo)
  rset(K.on, JSON.stringify({ t0, id: Math.random().toString(36).slice(2, 8), ...(opt && typeof opt.plan === 'string' ? { plan: opt.plan } : {}) }));
  // ein paar Geräte-Einstellungen vorbelegen, damit keine Fragen kommen
  const pre = { 'journal-prefs': JSON.stringify({ name: 'Demo-Journalführer' }), 'asue-prefs': JSON.stringify({ dev: 'Atemschutzüberwacher' }), 'mf-prefs': JSON.stringify({ eid: 'demo-mf', view: 'dash', dev: 'Demo-KP' }) };
  for (const [k, v] of Object.entries(pre)) rset(NS + k, v);
}
function stopClean() {
  if (!LS) return;
  const del = [];
  try { for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && (k.startsWith(NS) || k.startsWith('fw-demo'))) del.push(k); } } catch (e) {}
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
    if (!window.FWMuster) await loadScript(base + 'fwmusterplaene.js?v=7');
    if (!window.FWMusterWiki) await loadScript(base + 'fwmusterwiki.js?v=1').catch(() => {});
    if (!window.FWStamm) await loadScript(base + 'fwstamm.js?v=3').catch(() => {});
    await loadScript(base + 'fwdemo-szenario.js?v=9');
    if (window.FWDemoSzenario) { steps = window.FWDemoSzenario.build(cfg.t0, { base, plan: cfg.plan || '' }).sort((a, b) => a.at - b.at); runDue(); setInterval(runDue, 5000); }
  })();
  return ready;
}

/* ---------- 4. Sichtbar machen: Rahmen + Knopf ---------- */
const CSS = `
#fwDemoFrame{position:fixed;inset:0;z-index:2147483646;pointer-events:none;border:6px solid transparent;border-image:repeating-linear-gradient(-45deg,#f2b705 0 14px,#16181a 14px 28px) 6}
#fwDemoBtn{position:fixed;z-index:2147483647;left:50%;transform:translateX(-50%);top:calc(1px + env(safe-area-inset-top));border:2px solid #16181a;background:#f2b705;color:#16181a;font:800 12px/1 Barlow,system-ui,sans-serif;letter-spacing:.04em;padding:4px 12px;min-height:0!important;height:auto;margin:0;border-radius:0 0 12px 12px;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap}
#fwDemoBtn small{font-weight:600;letter-spacing:0;margin-left:5px}
#fwDemoDlg{border:0;border-radius:14px;padding:18px 20px;width:min(440px,94vw);background:#fff;color:#16181a;box-shadow:0 20px 60px rgba(0,0,0,.4);font:16px/1.45 Barlow,system-ui,sans-serif}
#fwDemoDlg::backdrop{background:rgba(0,0,0,.55)}
#fwDemoDlg h3{font:700 24px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 8px}
#fwDemoDlg .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}
#fwDemoDlg button{font:600 16px Barlow,sans-serif;min-height:46px;padding:8px 16px;border-radius:8px;border:1px solid #d8d4ce;background:#f7f6f4;color:#16181a;cursor:pointer}
#fwDemoDlg button.pri{background:#c8102e;border-color:#c8102e;color:#fff}
@media print{#fwDemoFrame,#fwDemoBtn{display:none}}`;
function dialog(title, html, okText, onOk) {
  let d = document.getElementById('fwDemoDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'fwDemoDlg'; document.body.appendChild(d); }
  d.innerHTML = `<h3>${title}</h3><div>${html}</div><div class="bt"><button type="button" data-x>Abbrechen</button><button type="button" class="pri" data-ok>${okText}</button></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-ok]').onclick = () => { d.close(); onOk(); };
  d.onclick = e => { if (e.target === d) d.close(); };
  if (d.showModal) d.showModal(); else if (confirm(title)) onOk();
}
function askStop() {
  dialog('Demo beenden?', 'Alle Beispieldaten werden auf diesem Gerät gelöscht. Danach sind wieder deine echten Daten zu sehen – sie wurden im Demo nicht verändert.', 'Demo beenden', () => {
    stop(); const st = new URL('../start/', base).href; if (/\/start\/?$/.test(location.pathname.replace(/index\.html$/, ''))) location.reload(); else location.href = st;
  });
}
function askStart(after) {
  dialog('Demo starten?', 'Alle Apps auf <b>diesem Gerät</b> zeigen dann Beispielfälle aus Rheineck, Thal und Lutzenberg: Atemschutz-Trupps, Checklisten, Mehrfachereignisse, Journal, Einsatzbilder und Alarmdisplay. Die Fälle laufen mit der Zeit weiter.<br><br>Im Demo wird <b>nichts an den Server oder andere Geräte gesendet</b>. Deine echten Daten bleiben unverändert und sind nach «Demo beenden» wieder da.', 'Demo starten', () => { start(); (after || (() => location.reload()))(); });
}
function decorate() {
  if (!ON || document.getElementById('fwDemoFrame')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const f = document.createElement('div'); f.id = 'fwDemoFrame'; document.body.appendChild(f);
  if (document.getElementById('demoBtn')) return;   // Startseite hat einen eigenen Knopf
  const b = document.createElement('button'); b.type = 'button'; b.id = 'fwDemoBtn'; b.innerHTML = 'DEMO<small>· beenden</small>'; b.title = 'Demo-Modus: nur Beispieldaten auf diesem Gerät'; b.onclick = askStop; document.body.appendChild(b);
  if (!/^DEMO/.test(document.title)) document.title = 'DEMO · ' + document.title;
}
if (ON) { if (document.body) decorate(); else document.addEventListener('DOMContentLoaded', decorate); boot(); }

window.FWDemo = {
  on: ON, t0: ON ? cfg.t0 : 0,
  /* Ersatz für die drei Firebase-Module: [firebase-app, firebase-auth, firebase-firestore] */
  modules: () => boot().then(() => [AppMock, Amock, Fmock]),
  ready: () => ON ? boot() : Promise.resolve(),
  start, stop, askStart, askStop,
  _db: () => db(), _flush: flush, _run: runDue
};
})();
