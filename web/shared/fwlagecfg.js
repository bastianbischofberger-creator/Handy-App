/* Einstellungen der Lagekarte für die ganze Feuerwehr (Bastian 2027-01-01: «Rubrik in den Haupteinstellungen»,
   Signaturen verwalten, Rubriken benennen und ein-/ausblenden). Bearbeitet in Einstellungen › 4 · Apps › Lagekarte.
   Firestore config/lagekarte {
     karte: '' | 'luftbild' | 'vektor'     Kartenart beim Öffnen ('' = jedes Gerät wie zuletzt gewählt)
     gross: 50–200                          Grösse neuer Signaturen, Fahrzeuge und Texte in Prozent (100 = wie bisher)
     wfarbe: '#1565C0'                      Farbe neuer Wasserleitungen (jede Leitung speichert ihre Farbe selbst)
     rub:  [{ id, name, aus }]              Rubriken im Menü «＋ Einfügen»: Reihenfolge, eigener Name, ausgeblendet
     sig:  [{ id, name, aus }]              Signaturen und Fahrzeuge: Reihenfolge, eigener Name, ausgeblendet
     eig:  [{ id: 'eig_…', name, img, w, h, fz }]  eigene Signaturen (kleines Bild, fz = Rubrik Fahrzeuge)
     hilf: ['Schadenplatzorganisation', …]  Hilfsbilder im Menü Optionen = Titel von Wiki-Artikeln (shared/fwhilfsbild.js)
     upd, by }
   Ausblenden wirkt nur auf die Auswahl beim Einfügen: schon gezeichnete Einträge bleiben überall sichtbar (Einsatzleiter, FU,
   ELW, Archiv, PDF). Gerät-Zwischenspeicher localStorage «fw-lagekarte» (auch offline). Die Polizei-Lagekarte nutzt das nicht. */
(function () {
  'use strict';
  const KEY = 'fw-lagekarte';
  const HILF_STD = ['Schadenplatzorganisation'];
  // Rubriken der Feuerwehr-Lagekarte mit ihren Standardnamen, in der Standardreihenfolge (gleich wie web/index.html RUBRICS)
  const RUB_STD = [{ id: 'symbol', name: 'Absprachepunkte (1–6)' }, { id: 'signatur', name: 'Signaturen' }, { id: 'fahrzeug', name: 'Fahrzeuge' },
    { id: 'wasser', name: 'Wasserleitungen' }, { id: 'zone', name: 'Zonen' }, { id: 'fassade', name: 'Fassaden' }, { id: 'werkzeug', name: '🧰 Werkzeug' }, { id: 'text', name: '🔤 Text' }, { id: 'stift', name: '✏️ Frei zeichnen' }];
  const GROSS = [50, 75, 100, 125, 150, 200];
  // Farbe der Wasserleitungen (Bastian 2027-01-01: «jetzt mal blau»)
  const WFARBEN = [['#1565C0', 'Blau'], ['#0D47A1', 'Dunkelblau'], ['#0288D1', 'Hellblau'], ['#00838F', 'Türkis'], ['#6A1B9A', 'Violett'], ['#212121', 'Schwarz']];
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const liste = (a, n) => (Array.isArray(a) ? a : []).filter(x => x && typeof x.id === 'string' && /^[a-z0-9_]{1,40}$/.test(x.id)).slice(0, n)
    .map(x => ({ id: x.id, name: str(x.name, 40), aus: x.aus === true }));
  function norm(v) {
    v = v && typeof v === 'object' ? v : {};
    const LT = window.LAGE_TYPEN;
    const eig = (Array.isArray(v.eig) ? v.eig : []).slice(0, 40).map(e => (LT && LT.eigen ? LT.eigen(e) : null) && ({
      id: e.id, name: str(e.name, 40) || 'Eigene Signatur', img: e.img, w: +e.w || 40, h: +e.h || 40, fz: !!e.fz })).filter(Boolean);
    const hilf = Array.isArray(v.hilf) ? v.hilf.map(t => str(t, 80)).filter(Boolean).slice(0, 12) : HILF_STD.slice();
    return {
      karte: v.karte === 'luftbild' || v.karte === 'vektor' ? v.karte : '',
      gross: GROSS.includes(v.gross) ? v.gross : 100,
      wfarbe: typeof v.wfarbe === 'string' && /^#[0-9a-f]{6}$/i.test(v.wfarbe) ? v.wfarbe : WFARBEN[0][0],
      rub: liste(v.rub, 20), sig: liste(v.sig, 120), eig, hilf,
      upd: typeof v.upd === 'number' ? v.upd : 0, by: str(v.by, 120)
    };
  }
  function read() { try { return norm(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return norm(null); } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(norm(v))); } catch (e) {} }
  /* Änderungen vom Server verfolgen: cb(cfg) bei jedem neuen Stand (auch aus dem Gerätespeicher von Firestore) */
  function watch(F, fs, cb) {
    try {
      return F.onSnapshot(F.doc(fs, 'config', 'lagekarte'), d => {
        if (!d.exists() && d.metadata.fromCache) return;
        const v = norm(d.exists() ? d.data() : null); write(v); if (cb) cb(v);
      }, e => console.warn('config/lagekarte', e));
    } catch (e) { console.warn('config/lagekarte', e); return null; }
  }
  window.FWLageCfg = { KEY, HILF_STD, RUB_STD, GROSS, WFARBEN, norm, read, write, watch };
})();
