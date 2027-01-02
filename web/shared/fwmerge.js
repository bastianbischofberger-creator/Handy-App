/* Zusammenführen statt überschreiben (Bastian 2027-01-02: «Im Einsatz darf nichts nur auf einem Gerät gespeichert sein» –
   und zwei Geräte dürfen sich nicht gegenseitig löschen). Drei-Wege-Vergleich:
   base = Stand beim Beginn der Änderung, mine = dieses Gerät, theirs = Server jetzt.
   Selbst Geändertes (auch Gelöschtes) gilt, alles andere kommt von theirs. Listen mit «id» werden Eintrag für Eintrag verglichen.
     FWMerge(base, mine, theirs)        → zusammengeführter Stand
     FWMerge.eq(a, b)                   → gleicher Inhalt (Reihenfolge der Felder egal) */
(function () {
  'use strict';
  const s = v => (v === undefined ? '' : JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.keys(x).sort().reduce((o, n) => { o[n] = x[n]; return o; }, {}) : x)));
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const liste = x => Array.isArray(x) && x.every(e => obj(e) && e.id != null);
  function merge(b, m, t) {
    if (s(m) === s(b)) return t;
    if (s(t) === s(b)) return m;
    if (liste(m) && liste(t) && (b === undefined || liste(b))) {
      const map = a => new Map((a || []).map(e => [String(e.id), e]));
      const B = map(b), M = map(m), T = map(t), out = [];
      new Set([...T.keys(), ...M.keys()]).forEach(id => {
        const bb = B.get(id), mm = M.get(id), tt = T.get(id);
        if (!mm) { if (!bb) out.push(tt); return; }                    // fehlt bei mir: neu von aussen, sonst von mir gelöscht
        if (!tt) { if (!bb || s(mm) !== s(bb)) out.push(mm); return; } // fehlt dort: neu von mir oder von mir geändert
        out.push(merge(bb, mm, tt));
      });
      return out;
    }
    if (obj(m) && obj(t)) {
      const o = {};
      new Set([...Object.keys(t), ...Object.keys(m)]).forEach(k => { const v = merge(obj(b) ? b[k] : undefined, m[k], t[k]); if (v !== undefined) o[k] = v; });
      return o;
    }
    return m;
  }
  merge.eq = (a, b) => s(a) === s(b);
  /* Firestore: nur die geänderten Felder eines Dokuments schreiben. prev = zuletzt gelesener Stand (ohne: ganzes Dokument). */
  merge.schreib = (F, ref, prev, cur) => {
    if (!prev || !F.deleteField) return F.setDoc(ref, cur);
    const d = {};
    new Set([...Object.keys(prev), ...Object.keys(cur)]).forEach(k => { if (s(prev[k]) !== s(cur[k])) d[k] = k in cur ? cur[k] : F.deleteField(); });
    return Object.keys(d).length ? F.updateDoc(ref, d) : Promise.resolve();
  };
  if (typeof window !== 'undefined') window.FWMerge = merge; else module.exports = merge;
})();
