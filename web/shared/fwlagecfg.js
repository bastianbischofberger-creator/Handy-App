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
    ['RTW', 'Rettungswagen'], ['POL', 'Polizei'], ['Kran', 'Kranwagen'], ['Bagger', 'Bagger'], ['Drohne', 'Drohne']].map(([kurz, name]) => ({ id: 'std_' + kurz.toLowerCase().replace('ö', 'oe'), kurz, name }))
    .concat({ id: 'std_anht', kurz: '', name: 'Anhänger mit eigenem Text' });
  /* Eigene Zeichnung statt Kürzel (Bastian 2027-01-02: «Anhänger … mit Deichsel, beim Boot auch»): Draufsicht, Spitze nach
     rechts, Feld 72 × 32. unter = Striche unter der Fläche, form = weisse Fläche mit blauem Rand, voll = blau ausgefüllt,
     strich = Striche darüber [Pfad, Dicke], text = Platz für die frei eingetragene Abkürzung [x, y, Breite]. */
  const FZ_BILD = {
    std_anh: { form: 'M2 5H46V27H2Z M46 8L64 16L46 24', voll: 'M68 12.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z M17 0.5H31V5H17Z M17 27H31V31.5H17Z' },
    std_boot: { form: 'M2 5H40C54 6 64 10 70 16C64 22 54 26 40 27H2Z', voll: 'M14 11H19V21H14Z M30 11H35V21H30Z' },
    std_kran: { form: 'M2 4H46V28H2Z M50 5H62L70 10V22L62 27H50Z', voll: 'M38 11a5 5 0 1 1 0 10a5 5 0 1 1 0-10Z', strich: [['M62 9V23', 2.5], ['M38 16L12 9', 4], ['M12 9V18', 2]] },
    std_bagger: { form: 'M10 9H36V23H10Z M58 9H68V23H58Z', voll: 'M4 1H44V8H4Z M4 24H44V31H4Z', strich: [['M34 16H58', 5]] },
    std_drohne: { unter: [['M20 5L52 27M52 5L20 27', 3]], form: 'M14.5 6a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z M46.5 6a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z M14.5 26a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z M46.5 26a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z', voll: 'M30 16a6 6 0 1 0 12 0a6 6 0 1 0-12 0Z' },
    std_anht: { form: 'M2 5H46V27H2Z', voll: 'M68 12.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z M17 0.5H31V5H17Z M17 27H31V31.5H17Z', strich: [['M46 8L64 16L46 24', 3]], text: [24, 16.5, 40] }
  };
  // die Zeichnung als SVG-Inhalt (Farbe = Signaturblau)
  const fzSvg = (id, farbe, text) => {
    const b = FZ_BILD[id]; if (!b) return '';
    const striche = l => (l || []).map(([d, w]) => '<path d="' + d + '" fill="none" stroke="' + farbe + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>').join('');
    const t = b.text && text ? '<text x="' + b.text[0] + '" y="' + (b.text[1] + 4.5) + '" font-size="13" font-family="Arial, Helvetica, sans-serif" font-weight="800" text-anchor="middle"' + (String(text).length > 4 ? ' textLength="' + b.text[2] + '" lengthAdjust="spacingAndGlyphs"' : '') + ' fill="' + farbe + '">' + String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) + '</text>' : '';
    return striche(b.unter) + '<path d="' + b.form + '" fill="#fff" stroke="' + farbe + '" stroke-width="3" stroke-linejoin="round"/><path d="' + b.voll + '" fill="' + farbe + '"/>' + striche(b.strich) + t;
  };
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
  // Kürzel einer Nachbarwehr auf ihrem Fahrzeug, z. B. «Feuerwehr St. Margrethen» → «FW St.M» (in den Grunddaten überschreibbar)
  function wehrKurz(p) {
    if (p && str(p.kurz, 10).trim()) return str(p.kurz, 10).trim();
    const n = String((p && p.name) || '').replace(/^(stützpunkt)?(feuerwehr|fw)\b\.?\s*/i, '').trim(), st = n.match(/^(St\.?|Sankt)\s*(\S)/i);
    return ('FW ' + (st ? 'St.' + st[2] : n.slice(0, 6))).trim();
  }
  // Signaturen mit «Ausbreitung / Stockwerk», solange nichts anderes gewählt ist
  const AB_STD = ['sig_f', 'sig_r'];
  /* Drittfahrzeuge (Bastian 2027-01-02: Gruppen und Fahrzeuge selbst anlegen): frei = ohne Gruppe, wehr = Liste für alle
     Nachbarwehren, gr = eigene Gruppen. Fahrzeug { k: Abkürzung, b: '' = Rahmen mit Abkürzung, sonst Zeichnung aus FZ_BILD } */
  const dz = (k, b) => ({ k, b: b || '' });
  const drittStd = () => ({
    frei: [dz('Boot', 'std_boot'), dz('Drohne', 'std_drohne')],
    wehr: [dz('Kran', 'std_kran'), dz('Bagger', 'std_bagger'), dz('Drohne', 'std_drohne')]
      .concat(['TLF', 'HLF', 'ADL', 'RW', 'ELW', 'KTLF', 'MTF', 'MZF', 'PiF', 'SRF', 'HRB', 'AS', 'SVF', 'VKF', 'KDO', 'ÖL', 'CW'].map(k => dz(k)))
      .concat([dz('ANH', 'std_anh'), dz('Boot', 'std_boot')]),
    gr: [{ id: 'blpol', name: 'Polizei', wk: '', fz: [dz('POL')] }, { id: 'blrtw', name: 'Rettung', wk: '', fz: [dz('RTW'), dz('NEF')] }]
  });
  function dritt(v) {
    const S = drittStd(); if (!v || typeof v !== 'object') return S;
    const fz = (l, std) => Array.isArray(l) ? l.slice(0, 60).map(x => x && dz(str(x.k, 8).trim(), FZ_BILD[x.b] ? x.b : '')).filter(x => x && x.k) : std;
    return { frei: fz(v.frei, S.frei), wehr: fz(v.wehr, S.wehr),
      gr: Array.isArray(v.gr) ? v.gr.slice(0, 20).filter(g => g && /^[a-z0-9]{3,20}$/.test(g.id)).map(g => ({ id: g.id, name: str(g.name, 30).trim() || 'Gruppe', wk: str(g.wk, 10).trim(), fz: fz(g.fz, []) })) : S.gr };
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
      ab: Array.isArray(v.ab) ? v.ab.filter(x => typeof x === 'string' && SIG_ID.test(x)).slice(0, 220) : AB_STD.slice(),
      // freigegebene weitere FKS-Signaturen (Unterkategorie «FKS Signaturen»)
      dritt: dritt(v.dritt),
      fks: Array.isArray(v.fks) ? v.fks.filter(x => typeof x === 'string' && /^sig_fks_[a-z0-9_]{1,22}$/.test(x)).slice(0, 200) : [],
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
  window.FWLageCfg = { KEY, HILF_STD, RUB_STD, GROSS, WFARBEN, norm, read, write, watch, fahrzeuge, FZ_GRUND, FZ_BILD, wehrKurz, drittStd, fzSvg };
})();
