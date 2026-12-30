/* Plattform – unterste Ebene für alle Feuerwehr-Apps: Name der Feuerwehr, Kurzname, Logo, Startort der Karten.
   Ebenen: Plattform → Grunddaten (fwstamm.js) → Zugriffe (fwzugriff.js) → Apps.
   Gepflegt in Einstellungen › Plattform (Wiki-Name unter Apps › Wiki). Firestore: config/plattform { name, kurz, wiki (Name des Wikis), logo (data:-URL), lat, lng, ort (Adresse), zoom, startkarte ('karte'|'luftbild'), muster (Muster-Knöpfe zeigen), upd, by }.
   Einbinden im <head>, vor config.js der App:  <script src="../shared/fwplattform.js?v=1"></script>
   - setzt «feuerwehr» in der Konfiguration der App (FW_CONFIG, JR_CONFIG, …) auf den Namen aus den Einstellungen (alle bisherigen Stellen, die CFG.feuerwehr nutzen, stimmen damit)
   - ersetzt das Logo bei <img data-fw-logo>, den Namen bei [data-fw-name], den Kurznamen bei [data-fw-kurz], den Namen des Wikis bei [data-fw-wiki]
   - FWPlattform.wiki(): Name des Wikis (Bastian 23.12.): eigener aus den Einstellungen, sonst «RTL Wiki» bei der FW Rheineck-Thal-Lutzenberg, sonst «Wiki»
   - FWPlattform.home([lat, lng]) → [lat, lng] und FWPlattform.zoom(z) für den Startort der Karten
   - Farbe der Prio-Meldungen (Feld «prio», eine Farbe aus PRIO_FARBEN): setzt die CSS-Variablen --fw-prio (Hintergrund),
     --fw-prio-ink (Schrift darauf) und --fw-prio-soft (zarter Ton, z. B. Eingabefeld) auf <html>; für PDFs FWPlattform.prio().
   - Eigene Farben für Prio-Meldungen zu vermissten Personen (Bastian 2026-12-30): Journal-Eintrag mit pa:'verm' (vermisst) oder
     pa:'gef' (gefunden / keine Vermissten). Felder «prioVerm» / «prioGef» (Standard Rot / Grün, 'prio' = wie die Prio-Farbe).
     Darstellung: Klasse FWPlattform.prioCls(e) (« pa-verm» / « pa-gef») neben «prio» setzen – sie biegt --fw-prio* um;
     PDFs: FWPlattform.prioFor(e).
   Ohne eigene Angaben bleibt alles wie bisher (Standard = Feuerwehr Rheineck-Thal-Lutzenberg). */
(function () {
  'use strict';
  const KEY = 'fw-plattform';
  const PROJECT = 'asue-e0f21';
  const DEF = { name: 'Feuerwehr Rheineck-Thal-Lutzenberg', kurz: 'FW RTL', logo: '', lat: 47.4655, lng: 9.5905, zoom: 14 };
  /* Prio-Meldungen: feste Auswahl gut lesbarer Farben (Schrift jeweils passend schwarz oder weiss). Standard = Gelb. */
  const PRIO_FARBEN = [
    { k: 'gelb', l: 'Gelb', bg: '#ffe600', ink: '#16181a', soft: '#fffbd1' },
    { k: 'orange', l: 'Orange', bg: '#ff9f1a', ink: '#16181a', soft: '#ffeed6' },
    { k: 'rot', l: 'Rot', bg: '#e3001b', ink: '#ffffff', soft: '#fde0e3' },
    { k: 'pink', l: 'Pink', bg: '#ff6fb1', ink: '#16181a', soft: '#ffe3f0' },
    { k: 'violett', l: 'Violett', bg: '#7c4dff', ink: '#ffffff', soft: '#ece5ff' },
    { k: 'blau', l: 'Hellblau', bg: '#4cc3ff', ink: '#16181a', soft: '#dff4ff' },
    { k: 'gruen', l: 'Grün', bg: '#5fd35f', ink: '#16181a', soft: '#e2f8e2' }
  ];
  const WIKI_MAX = 18;   // Schnellwahl hat wenig Platz
  const prioOf = k => PRIO_FARBEN.find(f => f.k === k) || PRIO_FARBEN[0];
  const PA_STD = { verm: 'rot', gef: 'gruen' }, PA_FELD = { verm: 'prioVerm', gef: 'prioGef' };
  const paKey = pa => { const v = own[PA_FELD[pa]] || PA_STD[pa]; return v === 'prio' ? (own.prio || 'gelb') : v; };
  const prioFor = e => { const pa = e && PA_FELD[e.pa] ? e.pa : null; return pa ? prioOf(paKey(pa)) : prioOf(own.prio); };
  const prioCls = e => e && PA_FELD[e.pa] ? ' pa-' + e.pa : '';
  const num = v => typeof v === 'number' && isFinite(v);
  const clean = v => {
    const o = {};
    if (!v || typeof v !== 'object') return o;
    if (typeof v.name === 'string' && v.name.trim()) o.name = v.name.trim().slice(0, 120);
    if (typeof v.kurz === 'string' && v.kurz.trim()) o.kurz = v.kurz.trim().slice(0, 40);
    if (typeof v.wiki === 'string' && v.wiki.trim()) o.wiki = v.wiki.trim().slice(0, WIKI_MAX);
    // Logo nur als eingebettetes Bild (data:image/…), nie als fremde Adresse
    if (typeof v.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.logo)) o.logo = v.logo;
    if (num(v.lat) && num(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180) { o.lat = v.lat; o.lng = v.lng; }
    if (typeof v.ort === 'string') o.ort = v.ort.trim().slice(0, 160);
    if (num(v.zoom) && v.zoom >= 5 && v.zoom <= 19) o.zoom = Math.round(v.zoom);
    if (typeof v.muster === 'boolean') o.muster = v.muster;
    if (typeof v.prio === 'string' && PRIO_FARBEN.some(f => f.k === v.prio)) o.prio = v.prio;
    for (const k of ['prioVerm', 'prioGef']) if (typeof v[k] === 'string' && (v[k] === 'prio' || PRIO_FARBEN.some(f => f.k === v[k]))) o[k] = v[k];
    if (v.startkarte === 'karte' || v.startkarte === 'luftbild') o.startkarte = v.startkarte;
    // Einsatz wieder eröffnen: so viele Stunden nach dem Schliessen (Einstellungen › Plattform, Standard 24; shared/fwstatus.js)
    if (num(v.wiederStd) && v.wiederStd >= 1 && v.wiederStd <= 720) o.wiederStd = Math.round(v.wiederStd);
    if (num(v.upd)) o.upd = v.upd;
    // Hintergründe (Einstellungen › Plattform › Hintergründe): JSON-Text, siehe shared/fwhintergrund.js einstellungen()
    if (typeof v.hg === 'string' && v.hg.length <= 20000) { try { const h = JSON.parse(v.hg); if (h && typeof h === 'object' && !Array.isArray(h)) o.hg = v.hg; } catch (e) {} }
    // Startseite: welche App in welcher Gruppe steht (Einstellungen › Plattform › Startseite), JSON-Text { gross: [ids], einsatz: [ids], fu: [ids], verwaltung: [ids] }
    if (typeof v.kacheln === 'string' && v.kacheln.length <= 6000) { try { const k = JSON.parse(v.kacheln); if (k && typeof k === 'object' && !Array.isArray(k)) o.kacheln = v.kacheln; } catch (e) {} }
    if (num(v.bildUpd) && v.bildUpd > 0) o.bildUpd = v.bildUpd; // Stand des Hintergrundbilds der Anmeldeseite (das Bild selbst: siehe anmeldebild())
    return o;
  };
  const read = () => { try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return {}; } };
  let own = read();
  const get = () => ({ ...DEF, ...own });
  const wiki = () => own.wiki || (!own.name || /Rheineck-Thal-Lutzenberg/i.test(own.name) ? 'RTL Wiki' : 'Wiki');

  /* Name in die App-Konfiguration übernehmen (feuerwehr) – auch wenn config.js erst danach geladen wird.
     Jede App hat ihren eigenen Namen für die Konfiguration. */
  const CFGS = ['FW_CONFIG', 'AD_CONFIG', 'AL_CONFIG', 'ASUE_CONFIG', 'BI_CONFIG', 'JR_CONFIG', 'MF_CONFIG', 'PL_CONFIG', 'RT_CONFIG', 'SH_CONFIG', 'SM_CONFIG', 'SP_CONFIG', 'WIKI_CONFIG'];
  function patch(c) { if (c && typeof c === 'object' && own.name && 'feuerwehr' in c) c.feuerwehr = own.name; return c; }
  const patchAll = () => { for (const k of CFGS) patch(window[k]); };
  for (const k of CFGS) {
    if (window[k]) { patch(window[k]); continue; }
    let cfg;
    try { Object.defineProperty(window, k, { configurable: true, enumerable: true, get: () => cfg, set: v => { cfg = patch(v); } }); } catch (e) {}
  }

  /* Seite anpassen */
  /* Muster-/Demo-Knöpfe in den Apps (Elemente mit data-fw-muster): immer ausgeblendet. Muster und Demo gibt es nur noch
     in Einstellungen › Muster / Demo (Bastian 23.12.). Der Knopf/Banner zum Beenden eines laufenden Demos oder Tests ist davon nie betroffen. */
  function musterCss() {
    if (document.getElementById('fwMusterCss') || !document.head) return;
    const st = document.createElement('style'); st.id = 'fwMusterCss'; st.textContent = '[data-fw-muster]{display:none !important}'
      + ['verm', 'gef'].map(pa => `.pa-${pa}{--fw-prio:var(--fw-prio-${pa});--fw-prio-ink:var(--fw-prio-${pa}-ink);--fw-prio-soft:var(--fw-prio-${pa}-soft)}`).join(''); document.head.appendChild(st);
  }
  musterCss();
  /* Prio-Farbe als CSS-Variablen auf <html> (wirkt sofort, auch vor dem Laden der Seite) */
  function prioCss() {
    const f = prioOf(own.prio), st = document.documentElement && document.documentElement.style; if (!st) return;
    st.setProperty('--fw-prio', f.bg); st.setProperty('--fw-prio-ink', f.ink); st.setProperty('--fw-prio-soft', f.soft);
    for (const pa of ['verm', 'gef']) { const g = prioOf(paKey(pa)); st.setProperty('--fw-prio-' + pa, g.bg); st.setProperty('--fw-prio-' + pa + '-ink', g.ink); st.setProperty('--fw-prio-' + pa + '-soft', g.soft); }
  }
  prioCss();
  function apply(root) {
    const P = get(), r = root || document; musterCss(); prioCss();
    if (own.logo) for (const i of r.querySelectorAll('img[data-fw-logo]')) if (i.getAttribute('src') !== own.logo) i.src = own.logo;
    for (const i of r.querySelectorAll('img[data-fw-logo]')) i.alt = P.kurz;
    for (const e of r.querySelectorAll('[data-fw-name]')) e.textContent = P.name;
    for (const e of r.querySelectorAll('[data-fw-kurz]')) e.textContent = P.kurz;
    for (const e of r.querySelectorAll('[data-fw-wiki]')) e.textContent = wiki();
    if (document.title) document.title = document.title.replace(/\bRTL ?Wiki\b/g, wiki());
    const am = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (am && /\bRTL ?Wiki\b/.test(am.content)) am.content = wiki();
    if (own.kurz && document.title) document.title = document.title.replace(/\bFW RTL\b|\bFeuerwehr RTL\b/g, own.kurz);
    if (own.name && document.title) document.title = document.title.replace(/Feuerwehr Rheineck-Thal-Lutzenberg/g, own.name);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply(), { once: true }); else apply();

  /* Speichern (aus den Einstellungen oder nach dem Nachladen) */
  function write(v) {
    const n = clean(v), changed = JSON.stringify(n) !== JSON.stringify(own);
    own = n;
    // Im Demo-Modus nur für diese Seite, nichts auf dem Gerät speichern
    if (!(window.FWDemo && window.FWDemo.on)) try { if (Object.keys(n).length) localStorage.setItem(KEY, JSON.stringify(n)); else localStorage.removeItem(KEY); } catch (e) {}
    if (changed) { patchAll(); apply(); try { dispatchEvent(new CustomEvent('fwplattform', { detail: get() })); } catch (e) {} }
    return changed;
  }

  /* Neuesten Stand holen (öffentlich lesbar, keine Anmeldung nötig). Höchstens alle 10 Minuten, nicht im Demo-Modus. */
  function val(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    return null;
  }
  const DOC = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/config/plattform`;
  const FELDER = ['name', 'kurz', 'wiki', 'logo', 'lat', 'lng', 'ort', 'zoom', 'muster', 'prio', 'prioVerm', 'prioGef', 'startkarte', 'upd', 'bildUpd', 'hg', 'wiederStd', 'kacheln'];
  async function refresh(force) {
    if (window.FWDemo && window.FWDemo.on) return;
    let t = 0; try { t = +localStorage.getItem(KEY + '-t') || 0; } catch (e) {}
    if (!force && Date.now() - t < 600000) return;
    try { localStorage.setItem(KEY + '-t', String(Date.now())); } catch (e) {}
    try {
      // Nur die kleinen Felder holen – das Hintergrundbild der Anmeldeseite (anmeldebild) nicht, das holt nur die Anmeldeseite selbst.
      // Neues Feld in config/plattform? Hier in FELDER eintragen, sonst kommt es nie auf den Geräten an.
      const r = await fetch(DOC + '?' + FELDER.map(k => 'mask.fieldPaths=' + k).join('&'));
      if (r.status === 404) { write({}); return; }
      if (!r.ok) return; // z. B. Regeln noch nicht veröffentlicht: bisherigen Stand behalten
      const j = await r.json(), f = j.fields || {};
      write(Object.fromEntries(Object.keys(f).map(k => [k, val(f[k])])));
    } catch (e) {}
  }
  if (navigator.onLine !== false) setTimeout(refresh, 1500);

  /* Hintergrundbild der Anmeldeseite (Einstellungen › Plattform, Firestore config/plattform { anmeldebild: data:-URL, bildUpd }).
     Ohne Bild bleibt der rote Hintergrund. Das Bild ist öffentlich (die Anmeldeseite erscheint vor dem Anmelden).
     Auf dem Gerät als «fw-anmeldebild» { u: bildUpd, d: data:-URL } gemerkt; neu geholt nur, wenn bildUpd sich geändert hat.
     anmeldebild(cb): cb(url) sofort mit dem gemerkten Bild, und nochmals, falls ein neueres geholt wurde. Wartet nie. */
  const BKEY = 'fw-anmeldebild';
  const okBild = d => typeof d === 'string' && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(d);
  function bildCache() { try { const o = JSON.parse(localStorage.getItem(BKEY) || 'null'); return o && okBild(o.d) && num(o.u) ? o : null; } catch (e) { return null; } }
  function setBild(u, d) {
    try { if (okBild(d) && num(u)) localStorage.setItem(BKEY, JSON.stringify({ u, d })); else localStorage.removeItem(BKEY); } catch (e) {}
  }
  let bildLaeuft = null;
  function anmeldebild(cb) {
    const want = own.bildUpd || 0, c = bildCache();
    if (!want) { if (c) setBild(0, ''); cb(''); return; }
    cb(c ? c.d : '');
    if ((c && c.u === want) || (window.FWDemo && window.FWDemo.on) || navigator.onLine === false) return;
    if (!bildLaeuft) bildLaeuft = (async () => {
      try {
        const r = await fetch(DOC + '?mask.fieldPaths=anmeldebild&mask.fieldPaths=bildUpd'); if (!r.ok) return null;
        const f = (await r.json()).fields || {}, d = val(f.anmeldebild), u = val(f.bildUpd);
        if (okBild(d) && num(u)) { setBild(u, d); return d; }
        setBild(0, ''); return '';
      } catch (e) { return null; } finally { bildLaeuft = null; }
    })();
    bildLaeuft.then(d => { if (d != null && d !== (c && c.d)) cb(d); });
  }

  /* Einsatzpläne: Standard-Distanz für Pläne auf einem Punkt (App Einsatzpläne › Einstellungen, Firestore config/plaene { radius }).
     Lokal als «fw-plan-radius» gemerkt, damit auch Startseite, Alarm und Seiten ohne Anmeldung/offline denselben Wert nehmen. Ohne Angabe 50 m.
     Ein Plan nimmt seinen eigenen Radius nur, wenn er einen hat: rEigen == true, oder (ältere Pläne) ein Wert ungleich 100 –
     100 war früher die Voreinstellung und gilt darum als «Standard». Strecke und Fläche bleiben wie bisher. */
  const PKEY = 'fw-plan-radius', PDEF = 50;
  const okR = n => typeof n === 'number' && isFinite(n) && n >= 20 && n <= 500;
  function planDef() { let n = PDEF; try { const v = +localStorage.getItem(PKEY); if (okR(v)) n = Math.round(v); } catch (e) {} return n; }
  function setPlanDef(n) {
    n = +n; if (!okR(n)) n = null; const old = planDef();
    try { if (n == null) localStorage.removeItem(PKEY); else localStorage.setItem(PKEY, String(Math.round(n))); } catch (e) {}
    return old !== planDef();
  }
  const planEigen = o => !!o && (o.rEigen === true || (o.rEigen !== false && typeof o.radius === 'number' && o.radius > 0 && o.radius !== 100));
  /* Temporäre Pläne: «bis» = Zeitpunkt (ms, Ende des gewählten Tages). Danach erscheint der Plan bei keinem Einsatz mehr, bleibt aber gespeichert. */
  const planAktiv = o => !o || !(typeof o.bis === 'number' && o.bis > 0 && o.bis < Date.now());
  function planR(o) {
    if (!o) return 0;
    if (!planAktiv(o)) return -1; // abgelaufen: nie ein Treffer
    if (o.geo === 'flaeche') return o.radius || 0;
    if (o.geo === 'linie') return o.radius || 100;
    return planEigen(o) && o.radius > 0 ? o.radius : planDef();
  }

  /* Kacheln der Startseite in Gruppen (Bastian 2026-12-27). std = Standard aus der Startseite { gross: [ids], einsatz: [ids], fu: [ids], verwaltung: [ids] }.
     Gibt die Gruppen nach der Zuordnung der Feuerwehr zurück. Apps ohne Zuordnung (z. B. neue) bleiben in ihrer Standardgruppe, hinten angehängt.
     Unbekannte ids (gelöschte Apps) fallen weg. kacheln(cfg) mit eigenem cfg-Objekt (z. B. Entwurf in den Einstellungen). */
  const GRUPPEN = ['gross', 'einsatz', 'fu', 'verwaltung'];
  const KACHELN_FEST = ['einsatzleiter', 'fu'];
  function kacheln(std, cfg) {
    if (cfg === undefined) { try { cfg = own.kacheln ? JSON.parse(own.kacheln) : null; } catch (e) { cfg = null; } }
    const alle = new Set(GRUPPEN.flatMap(g => std[g] || [])), da = new Set(), out = {};
    for (const g of GRUPPEN) out[g] = (cfg && Array.isArray(cfg[g]) ? cfg[g] : []).filter(id => typeof id === 'string' && alle.has(id) && !da.has(id) && da.add(id));
    for (const g of GRUPPEN) for (const id of std[g] || []) if (!da.has(id)) { out[g].push(id); da.add(id); }
    // Immer zuoberst (Bastian 2026-12-28): 1. Einsatzleiter, 2. Führungsunterstützung (App), egal was gespeichert ist
    const fest = KACHELN_FEST.filter(id => alle.has(id));
    for (const g of GRUPPEN) out[g] = out[g].filter(id => !fest.includes(id));
    out.gross = fest.concat(out.gross);
    return out;
  }

  window.FWPlattform = {
    KEY, DEF, GRUPPEN, KACHELN_FEST, kacheln,
    get,
    name: () => get().name,
    kurz: () => get().kurz,
    wiki, WIKI_MAX,
    logo: () => own.logo || '',
    /* Startort der Karten: eigener aus den Einstellungen, sonst def (bisheriger Wert der App), sonst Standard */
    home: def => own.lat != null ? [own.lat, own.lng] : (Array.isArray(def) ? def : [DEF.lat, DEF.lng]),
    zoom: z => own.zoom != null ? own.zoom : (z != null ? z : DEF.zoom),
    muster: () => own.muster === true,
    /* Prio-Meldungen: { k, l, bg, ink, soft } der gewählten Farbe (für PDFs: doc.setFillColor(FWPlattform.prio().bg)) */
    prio: () => prioOf(own.prio), PRIO_FARBEN, prioFor, prioCls,
    prioPa: pa => prioOf(paKey(pa)), prioPaWahl: pa => own[PA_FELD[pa]] || PA_STD[pa],
    /* Kartenart der Karte im Einsatz-Kasten der Startseite: 'karte' (Landeskarte, Standard) oder 'luftbild' (SWISSIMAGE).
       Standard der Feuerwehr aus Einstellungen › Plattform; jedes Gerät kann direkt auf der Karte umschalten (fw-start-karte). */
    startkarte: () => own.startkarte || 'karte',
    anmeldebild, setBild, okBild,
    planDef, setPlanDef, planR, planEigen, planAktiv,
    write, apply, refresh, clean
  };
})();
