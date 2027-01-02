/* Lageskizze eines Einsatzes auf allen Geräten gleich (Bastian 2027-01-02: «Soll die Skizze auf allen Geräten gleich sein? Ja»).
   Ein Dokument pro Einsatz: lk_skizzen/fw<Zeit> { d: JSON der Skizze, t, name, n, by, apT, zT, v }.
   Nichts wird blind überschrieben: jedes Gerät merkt sich den zuletzt gesehenen Serverstand («Basis») und führt Eintrag für
   Eintrag zusammen – selbst Geändertes (auch Gelöschtes) gilt, alles andere kommt vom Server. Ohne Basis (erstes Mal, oder
   v ≠ 2 = von einer alten App-Version bzw. beim Verlassen der Seite geschrieben) wird nur zusammengelegt, nie gelöscht.
   Geschrieben wird in einer Transaktion (liest den Serverstand und schreibt in einem Zug). */
(function () {
  'use strict';
  const LISTEN = ['symbols', 'lines', 'circles', 'measures'];
  const V = 2;
  // Vergleich unabhängig von der Reihenfolge der Felder
  const s = (v) => (v === undefined ? '' : JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.keys(x).sort().reduce((o, n) => { o[n] = x[n]; return o; }, {}) : x)));
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const leer = () => ({ symbols: [], lines: [], circles: [], measures: [], pin: null, apT: {}, zT: {} });
  function form(x) {
    const o = leer(); x = x || {};
    LISTEN.forEach((k) => { if (Array.isArray(x[k])) o[k] = x[k].filter((e) => e && typeof e === 'object'); });
    o.pin = x.pin || null; o.apT = Object.assign({}, x.apT); o.zT = Object.assign({}, x.zT);
    return copy(o);
  }
  const eq = (a, b) => s(form(a)) === s(form(b));
  const maxT = (a, b) => { const o = Object.assign({}, a); Object.entries(b || {}).forEach(([k, v]) => { if (!(o[k] >= v)) o[k] = v; }); return o; };
  /* base: letzter gesehener Serverstand (oder null) · local: dieses Gerät · remote: Server jetzt.
     opt.localNewer: ohne Basis gewinnt bei gleichem Eintrag dieses Gerät · opt.known(liste, eintrag): kann diese App das anzeigen? */
  function merge(base, local, remote, opt) {
    opt = opt || {};
    const B = base ? form(base) : null, L = form(local), R = form(remote), out = leer();
    const waehl = (b, l, r) => (B ? (s(l) !== s(b) ? l : r) : l && r ? (opt.localNewer ? l : r) : l || r);
    LISTEN.forEach((k) => {
      const map = (a) => new Map(a.map((e) => [String(e.id || s(e)), e]));
      const b = map(B ? B[k] : []), l = map(L[k]), r = map(R[k]);
      const inhalt = new Set();
      new Set([...r.keys(), ...l.keys()]).forEach((id) => {
        let e = waehl(b.get(id), l.get(id), r.get(id));
        // Eintrag, den diese (ältere) App nicht kennt und darum nicht geladen hat: nicht als gelöscht werten
        if (!e && !l.has(id) && r.has(id) && opt.known && !opt.known(k, r.get(id))) e = r.get(id);
        if (!e) return;
        const c = s(Object.assign({}, e, { id: 0 }));   // gleicher Inhalt doppelt (z. B. Absprachepunkt auf zwei Geräten übernommen)
        if (inhalt.has(c)) return;
        inhalt.add(c); out[k].push(e);
      });
    });
    out.pin = (B ? waehl(B.pin, L.pin, R.pin) : R.pin || L.pin) || null;
    out.apT = maxT(L.apT, R.apT); out.zT = maxT(L.zT, R.zT);
    return copy(out);
  }
  /* o: F, fs (Firestore) · get() → { key: 'fw<Zeit>', state, updated, name, by } oder null · apply(key, state) ·
     baseGet(key) / baseSet(key, state) · known · busy() · ok() · fehler(e) */
  function create(o) {
    let key = '', off = null, last = null, lastT = 0, wartet = null, timer = null, pending = null;
    const ref = (k) => o.F.doc(o.fs, 'lk_skizzen', k);
    const lesen = (data) => { try { return form(JSON.parse(data.d)); } catch (e) { return null; } };
    const doc = (x, st) => ({ d: JSON.stringify(st), t: Date.now(), name: x.name || '', n: st.symbols.length + st.lines.length + st.circles.length + st.measures.length + (st.pin ? 1 : 0), by: x.by || '', apT: st.apT, zT: st.zT, v: V });
    const opts = (x, t) => ({ known: o.known, localNewer: (x.updated || 0) > (t || 0) });
    // Basis gilt, wenn der Serverstand von dieser Version stammt oder genau der ist, den dieses Gerät schon kennt
    function basis(k, data, r) { const b = o.baseGet(k); return b && (data.v === V || eq(b, r)) ? b : null; }
    function watch() {
      const x = o.get(), k = x ? x.key : '';
      if (k === key) return;
      if (off) off(); off = null; key = k; last = null; lastT = 0; wartet = null;
      if (!k) return;
      off = o.F.onSnapshot(ref(k), { includeMetadataChanges: true }, (d) => {
        if (k !== key || (d.metadata && (d.metadata.fromCache || d.metadata.hasPendingWrites))) return;   // nur bestätigter Serverstand
        if (!d.exists()) { push(); return; }
        wartet = d.data(); uebernehmen();
      }, (e) => { if (o.fehler) o.fehler(e); });
    }
    function uebernehmen() {
      clearTimeout(timer);
      const data = wartet; if (!data) return;
      if (o.busy && o.busy()) { timer = setTimeout(uebernehmen, 700); return; }   // mitten im Ziehen/Tippen nichts austauschen
      wartet = null;
      const x = o.get(), r = lesen(data); if (!x || x.key !== key || !r) return;
      const st = merge(basis(key, data, r), x.state, r, opts(x, data.t));
      last = r; lastT = data.t || 0;
      o.baseSet(key, r);
      if (!eq(st, x.state)) o.apply(key, st);
      if (!eq(st, r)) push();
    }
    const dirty = () => { const x = o.get(); if (!x) return false; const b = o.baseGet(x.key); return !b || !eq(x.state, b); };
    function push() {
      if (pending) return pending.then(() => (dirty() ? push() : null));
      const x = o.get(); if (!x || !dirty()) return Promise.resolve();
      const L0 = form(x.state);
      let geschrieben = null, t = 0;
      const p = o.F.runTransaction(o.fs, async (tx) => {
        const d = await tx.get(ref(x.key));
        const data = d.exists() ? d.data() : null, r = data && lesen(data);
        const st = r ? merge(basis(x.key, data, r), L0, r, opts(x, data.t)) : L0;
        geschrieben = st; t = data ? data.t || 0 : 0;
        if (!r || data.v !== V || !eq(st, r)) { const neu = doc(x, st); t = neu.t; tx.set(ref(x.key), neu); }
      }).then(() => {
        const jetzt = o.get(); if (!jetzt || jetzt.key !== x.key) return;
        // inzwischen hier Geändertes bleibt
        const st = merge(L0, jetzt.state, geschrieben, { known: o.known });
        if (!(x.key === key && lastT > t)) { o.baseSet(x.key, geschrieben); if (x.key === key) { last = geschrieben; lastT = t; } }
        if (!eq(st, jetzt.state)) o.apply(x.key, st);
        if (o.ok) o.ok();
      }).catch((e) => { if (o.fehler) o.fehler(e); });
      pending = p; p.finally(() => { if (pending === p) pending = null; });
      return p;
    }
    // Seite wird verlassen: eine Transaktion käme nicht mehr durch. setDoc bleibt im Gerätespeicher und geht sicher raus;
    // ohne v = 2, damit andere Geräte nur zusammenlegen und nie etwas deswegen löschen.
    function flush() {
      const x = o.get(); if (!x || x.key !== key || !last || !dirty()) return;
      const neu = doc(x, merge(o.baseGet(key), x.state, last, opts(x, lastT))); neu.v = 1;
      o.F.setDoc(ref(key), neu).catch((e) => { if (o.fehler) o.fehler(e); });
    }
    return { watch, push, flush, dirty, pending: () => pending };
  }
  const api = { merge, eq, create, V };
  if (typeof window !== 'undefined') window.FWLkSync = api; else module.exports = api;
})();
