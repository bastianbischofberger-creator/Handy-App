/* Stammdaten (Kachel «Einstellungen») – gemeinsam für alle Apps.
   Firestore: config/stammdaten (nur angemeldete Konten, wie die übrigen config-Dokumente).
   { init: true, org, personen: [{id, vorname, name, grad, fkt, nr}], fahrzeuge: [{id, name, typ, info}], geraete: [{id, name, typ, info}], upd, by }
   Solange das Dokument nicht existiert (bzw. init fehlt), nutzen die Apps weiterhin ihre eigenen Listen. */
(function () {
  const KEY = 'fw-stammdaten';
  const GRADE = ['Rekr', 'Sdt', 'Gfr', 'Kpl', 'Wm', 'Fw', 'Four', 'Adj', 'Lt', 'Oblt', 'Hptm', 'Maj'];
  const arr = v => Array.isArray(v) ? v : [];
  const S = {
    KEY, GRADE,
    read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } },
    write(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} },
    active: d => !!(d && d.init),
    /* Live mitlesen. cb(daten | null). Fehler (z. B. keine Regeln) → null, App nutzt eigene Listen. */
    watch(F, fs, cb) {
      try {
        return F.onSnapshot(F.doc(fs, 'config', 'stammdaten'), d => { const v = d.exists() ? d.data() : null; if (v && v.init) S.write(v); cb(v && v.init ? v : null); }, () => cb(null));
      } catch (e) { cb(null); return () => {}; }
    },
    personen: d => arr(d && d.personen),
    /* ASÜ: { id, vorname, name, rang, nr } */
    asuePersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', nr: p.nr || '' })),
    /* Mehrfachereignisse: { id, vorname, name, rang, fkt } */
    mfPersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', fkt: p.fkt || '' })),
    /* Mehrfachereignisse: Fahrzeuge + Geräte als «Mittel» { id, name, gattung, info } */
    mfMittel: d => [...arr(d && d.fahrzeuge), ...arr(d && d.geraete)].map(m => ({ id: m.id, name: m.name || '', gattung: m.typ || String(m.name || '').replace(/\s*\d+$/, ''), info: m.info || '' })),
    fahrzeugNamen: d => arr(d && d.fahrzeuge).map(f => f.name).filter(Boolean)
  };
  window.FWStamm = S;
})();
