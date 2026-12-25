/* Funkkanäle der Feuerwehr (Bastian 2026-12-25: «eintragen können, was für Funkkanäle wir zur Verfügung haben, von Polycom und Florian-Funk. Weiteres kommt.»)
   Eine gemeinsame Liste für alle Apps (App «Funkkanäle», später z. B. Kanalwahl in der Atemschutzüberwachung).
   Firestore: config/funk { polycom: [Kanal], florian: [Kanal], upd, by }
     Kanal = { id, name, nr, zweck, bem, muster? }   Reihenfolge der Liste = Reihenfolge in den Apps.
   Gerät: localStorage «fw-funk» (letzter Stand vom Server, auch ohne Internet).
   Keine echten Kanäle im Code (Repo ist öffentlich): Beispiele nur als Muster über Einstellungen › Muster / Demo. */
(function () {
  'use strict';
  const KEY = 'fw-funk';
  const NETZE = [
    { k: 'polycom', t: 'Polycom', info: 'Sicherheitsfunknetz (digital)' },
    { k: 'florian', t: 'Florian-Funk', info: 'Feuerwehrfunk' }
  ];
  const arr = v => Array.isArray(v) ? v.filter(x => x && x.id && x.name) : [];
  // Frei erfundene Beispiele, deutlich mit «MUSTER» markiert
  const MUSTER = {
    polycom: [
      { id: 'mfk-p1', name: 'MUSTER FW 1', nr: '', zweck: 'Führung', bem: 'Einsatzleiter mit Abschnitten' },
      { id: 'mfk-p2', name: 'MUSTER FW 2', nr: '', zweck: 'Atemschutz', bem: '' },
      { id: 'mfk-p3', name: 'MUSTER Region', nr: '', zweck: 'Zusammenarbeit mit Nachbarfeuerwehren', bem: 'nur nach Absprache' }
    ],
    florian: [
      { id: 'mfk-f1', name: 'MUSTER Kanal A', nr: '', zweck: 'Wasserversorgung', bem: '' },
      { id: 'mfk-f2', name: 'MUSTER Kanal B', nr: '', zweck: 'Verkehrsdienst', bem: 'Reserve' }
    ]
  };
  const F2 = {
    KEY, NETZE,
    read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } },
    write(d) { try { localStorage.setItem(KEY, JSON.stringify(F2.clean(d))); } catch (e) {} },
    // Nur die Listen (ohne upd/by), immer beide Netze
    clean(d) { const o = {}; for (const n of NETZE) o[n.k] = arr(d && d[n.k]); return o; },
    liste: (d, k) => arr(d && d[k]),
    // Alle Kanäle in einer Liste mit Netz: [{ ...Kanal, netz, netzName }]
    alle(d = F2.read()) { return NETZE.flatMap(n => arr(d && d[n.k]).map(c => ({ ...c, netz: n.k, netzName: n.t }))); },
    // Kurztext für Auswahllisten, z. B. «FW 1 (Führung)»
    label: c => c ? (c.name + (c.nr ? ' · ' + c.nr : '') + (c.zweck ? ' (' + c.zweck + ')' : '')) : '',
    netzName: k => (NETZE.find(n => n.k === k) || { t: k }).t,
    muster() { const o = {}; for (const n of NETZE) o[n.k] = MUSTER[n.k].map(c => ({ ...c, muster: true })); return o; },
    musterZahl: () => NETZE.reduce((s, n) => s + MUSTER[n.k].length, 0),
    /* Live mitlesen: cb(daten, vomServer). Fehler → cb(Gerätestand, false) */
    watch(F, fs, cb, err) {
      try {
        return F.onSnapshot(F.doc(fs, 'config', 'funk'), { includeMetadataChanges: true }, d => {
          const v = F2.clean(d.exists() ? d.data() : null), srv = !(d.metadata && d.metadata.fromCache);
          if (srv || d.exists()) F2.write(v);
          cb(v, srv);
        }, e => { if (err) err(e); cb(F2.clean(F2.read()), false); });
      } catch (e) { cb(F2.clean(F2.read()), false); return () => {}; }
    },
    /* Ändern mit frischem Stand vom Server: fn(daten) ändert die Listen direkt. Braucht Internet. */
    async aendern(F, fs, fn, by) {
      const ref = F.doc(fs, 'config', 'funk');
      return F.runTransaction(fs, async tx => {
        const s = await tx.get(ref), d = F2.clean(s.exists() ? s.data() : null);
        const r = fn(d);
        tx.set(ref, { ...F2.clean(d), upd: Date.now(), by: by || '' });
        return r;
      });
    }
  };
  window.FWFunk = F2;
})();
