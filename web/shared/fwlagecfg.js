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
     fzm:  { <Fahrzeug-ID>: { s: 'sig_tlf' | 'std_mtf' | 'eig_…' | 'name' (Abkürzung bzw. Name im Rahmen) | '', aus } }  Signatur pro Fahrzeug der Grunddaten
     upd, by }
   Fahrzeuge (Bastian 2027-01-02): Die Auswahl «Fahrzeuge» folgt config/stammdaten.fahrzeuge. Heisst ein Fahrzeug wie eine
   vorhandene Signatur (TLF, HLF …), ist diese zugeordnet; sonst wählt man sie in den Einstellungen (bis dahin blinkt es dort,
   auf der Lagekarte steht ein Fahrzeugsymbol mit seinem Namen). Ohne Fahrzeuge in den Grunddaten: die Standard-Signaturen.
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
  const SIG_ID = /^(sig_[a-z0-9_]{1,30}|eig_[a-z0-9]{3,30}|std_[a-z0-9]{1,12}|name)$/;
  /* Grundauswahl zum Zuordnen (Bastian 2027-01-02), zusätzlich zu TLF, HLF, MT, RW, ELW, ADL: Fahrzeugsymbol mit Kürzel.
     Wird wie ein eigenes Bild mit der Signatur mitgegeben, darum braucht keine andere App etwas Neues. */
  const FZ_GRUND = [['KTLF', 'Kleintanklöschfahrzeug'], ['MTF', 'Mannschaftstransporter'], ['MZF', 'Mehrzweckfahrzeug'], ['PiF', 'Pionierfahrzeug'],
    ['SRF', 'Strassenrettung'], ['HRB', 'Hubrettungsbühne'], ['AS', 'Atemschutzfahrzeug'], ['SVF', 'Schlauchverleger'], ['VKF', 'Verkehrsdienst'],
    ['KDO', 'Kommandofahrzeug'], ['ÖL', 'Ölwehr'], ['CW', 'Chemiewehr'], ['ANH', 'Anhänger'], ['Boot', 'Boot'], ['PW', 'Personenwagen'],
    ['RTW', 'Rettungswagen'], ['POL', 'Polizei']].map(([kurz, name]) => ({ id: 'std_' + kurz.toLowerCase().replace('ö', 'oe'), kurz, name }));
  /* Eigene Zeichnung statt Kürzel (Bastian 2027-01-02: «Anhänger … mit Deichsel, beim Boot auch»): Draufsicht, Spitze nach
     rechts, Feld 72 × 32. form = weisse Fläche mit blauem Rand, voll = blau ausgefüllt. */
  const FZ_BILD = {
    std_anh: { form: 'M2 5H46V27H2Z M46 8L64 16L46 24', voll: 'M68 12.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z M17 0.5H31V5H17Z M17 27H31V31.5H17Z' },
    std_boot: { form: 'M2 5H40C54 6 64 10 70 16C64 22 54 26 40 27H2Z', voll: 'M14 11H19V21H14Z M30 11H35V21H30Z' }
  };
  // die Zeichnung als SVG-Inhalt (Farbe = Signaturblau)
  const fzSvg = (id, farbe) => { const b = FZ_BILD[id]; return b ? '<path d="' + b.form + '" fill="#fff" stroke="' + farbe + '" stroke-width="3" stroke-linejoin="round"/><path d="' + b.voll + '" fill="' + farbe + '"/>' : ''; };
  function fzMap(m) {
    const out = {};
    Object.entries(m && typeof m === 'object' ? m : {}).slice(0, 100).forEach(([k, x]) => {
      if (/^[A-Za-z0-9_-]{1,40}$/.test(k) && x && typeof x === 'object') out[k] = { s: SIG_ID.test(x.s) ? x.s : '', aus: x.aus === true };
    });
    return out;
  }
  // Fahrzeuge, die genau wie eine vorhandene Signatur heissen
  const FZ_STD = { tlf: 'sig_tlf', hlf: 'sig_hlf', mt: 'sig_mt', rw: 'sig_rw', elw: 'sig_elw', adl: 'sig_adl', autodrehleiter: 'sig_adl' };
  /* Fahrzeuge der Grunddaten mit ihrer Signatur: [{ id, name, s ('' = noch keine), aus }]
     fzm: Zuordnung · eig: eigene Signaturen (eine gelöschte zählt nicht mehr) */
  function fahrzeuge(liste0, fzm, eig) {
    return (Array.isArray(liste0) ? liste0 : []).filter(f => f && f.id && String(f.name || '').trim()).map(f => {
      const x = (fzm && fzm[f.id]) || {}, name = String(f.name).trim().slice(0, 40);
      const g = FZ_GRUND.find(y => y.kurz.toLowerCase() === name.toLowerCase());
      // k = Abkürzung aus den Grunddaten (Bastian 2027-01-02): gilt ohne Handzuordnung; gezeichnete (Anhänger, Boot) gehen vor
      const k = str(f.kurz, 8).trim();
      let s = x.s || (g && FZ_BILD[g.id] && g.id) || (k && 'name') || FZ_STD[name.toLowerCase()] || (g && g.id) || '';
      if (/^std_/.test(s) && !FZ_GRUND.some(y => y.id === s)) s = '';
      if (/^eig_/.test(s) && !(eig || []).some(e => e.id === s)) s = '';
      return { id: String(f.id), name, s, aus: !!x.aus, k };
    });
  }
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
      rub: liste(v.rub, 20), sig: liste(v.sig, 120), eig, hilf, fzm: fzMap(v.fzm),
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
  window.FWLageCfg = { KEY, HILF_STD, RUB_STD, GROSS, WFARBEN, norm, read, write, watch, fahrzeuge, FZ_GRUND, FZ_BILD, fzSvg };
})();
