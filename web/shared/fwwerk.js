/* Werkleitungen und weitere Kartendienste auf der Karte (WMS), jede Ebene einzeln ein- und ausblendbar
   (Bastian 2026-12-29: «Hydranten und Gas auf Karte einblenden»; 13:57 «deine Idee mit Werkleitungen passt» = mehrere Dienste
   in Einstellungen › Werkleitungen selbst hinzufügen, Ebenen per «Ebenen laden» anhaken).
   - Firestore config/werkleitungen { dienste: [Dienst], upd, by }; Dienst = { id, name, url, user, pw, ebenen: [{ layer, t, farbe }] }.
     Älteres Format { url, user, pw } wird als ein Dienst mit Wasser + Gas gelesen. Ändern nur der Administrator.
     Benutzer und Passwort stehen NIE im Code (Repo ist öffentlich). Lesen dürfen angemeldete Konten, weil jedes Gerät die
     Kartenbilder selbst mit dieser Anmeldung beim Geoportal holt. Der Demozugang und geteilte Links bekommen sie nie.
   - Bilder per fetch mit «Authorization: Basic …» (geoportal.ch erlaubt das für unsere Seite, CORS geprüft 2026-12-29), als blob:.
     Nie im geteilten Bild der Lagekarte (dort zählt nur die Grundkarte).
   - Nur anzeigen: Antippen öffnet bewusst KEIN Infofenster (Bastian 2026-12-29).
   Wahl pro Gerät und App: localStorage «fw-werk-<app>» = { '<dienst>|<layer>': true }. */
(function () {
  'use strict';
  const STD_URL = 'https://www.geoportal.ch/services/wms/evosys_rheineck_thal_lutzenberg/evosys';
  const STD_EBENEN = [
    { layer: 'ch.geoportal.ver_entsorgung_kommunikation.114.0.wasser_werkplan_gde', t: 'Wasser / Hydranten' },
    { layer: 'ch.geoportal.ver_entsorgung_kommunikation.359.0.gas_werkplan_gde', t: 'Gas' }
  ];
  // Farbe und kurzer Name nach Art der Karte (Titel des Geoportals, z. B. «Abwasser Werkplan Gde»)
  const ARTEN = [[/abwasser/i, '#6D4C41'], [/wasser|hydrant/i, '#1565C0'], [/gas/i, '#E65100'], [/elektr|strom/i, '#F9A825'],
    [/vermessung/i, '#455A64'], [/höhen|hoehen/i, '#8D6E63'], [/ortho|luftbild/i, '#2E7D32'], [/fernw|wärme/i, '#C62828']];
  const farbeFuer = t => (ARTEN.find(([re]) => re.test(t)) || [0, '#5E35B1'])[1];
  const kurzName = t => /^wasser werkplan/i.test(t) ? 'Wasser / Hydranten' : String(t || '').replace(/\s+(werkplan\s+)?(gde|kt)$/i, '').replace(/\s+werkplan$/i, '').trim() || t;
  let cfg = null, cfgOk = false, unsub = null, DIENSTE = [], EBENEN = [];
  const maps = new Set();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const okUrl = u => typeof u === 'string' && /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(u.trim());
  function b64(s) { const b = new TextEncoder().encode(s); let x = ''; for (const c of b) x += String.fromCharCode(c); return btoa(x); }
  function headers(c) { return c && c.user && c.pw ? { Authorization: 'Basic ' + b64(c.user + ':' + c.pw) } : {}; }
  const mitQ = u => u + (u.includes('?') ? '&' : '?');
  /* Dienste aus dem Dokument (auch altes Format); ohne Dokument: Standard-Dienst ohne Anmeldung */
  function dienste(v) {
    const arr = v && Array.isArray(v.dienste) ? v.dienste
      : [{ id: 'd1', name: 'Geoportal Werkleitungen', url: (v && v.url) || STD_URL, user: (v && v.user) || '', pw: (v && v.pw) || '', ebenen: STD_EBENEN }];
    return arr.filter(d => d && d.id && okUrl(d.url)).map(d => ({ id: String(d.id), name: String(d.name || 'Kartendienst'), url: d.url.trim(), user: d.user || '', pw: d.pw || '',
      ebenen: (Array.isArray(d.ebenen) ? d.ebenen : []).filter(e => e && e.layer).map(e => ({ layer: String(e.layer), t: String(e.t || kurzName(e.layer)), farbe: /^#[0-9a-f]{6}$/i.test(e.farbe || '') ? e.farbe : farbeFuer(e.t || e.layer) })) }));
  }
  function neuLesen() {
    DIENSTE = dienste(cfg);
    EBENEN = DIENSTE.flatMap(d => d.ebenen.map(e => ({ ...e, k: d.id + '|' + e.layer, dienst: d })));
    // Gleicher Name in mehreren Diensten (z. B. Gas in zwei Gebieten): Name des Dienstes dazuschreiben
    const n = {}; EBENEN.forEach(e => { n[e.t] = (n[e.t] || 0) + 1; });
    EBENEN.forEach(e => { e.label = n[e.t] > 1 ? e.t + ' · ' + e.dienst.name : e.t; });
  }
  neuLesen();

  /* Anfrage ans Geoportal; wirft Error mit .status (401 = Anmeldung falsch/fehlt) */
  async function holen(u, c) {
    const r = await fetch(u, { headers: headers(c), credentials: 'omit', cache: 'default' });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r;
  }

  /* ---------- Kachel-Ebene mit Anmeldung ---------- */
  let Layer = null;
  function layerClass() {
    if (Layer || !window.L) return Layer;
    Layer = L.TileLayer.WMS.extend({
      createTile(coords, done) {
        const img = document.createElement('img');
        img.alt = ''; img.setAttribute('role', 'presentation');
        const u = this.getTileUrl(coords), self = this;
        holen(u, this._fwDienst).then(r => r.blob()).then(b => {
          const o = URL.createObjectURL(b);
          img.onload = () => { URL.revokeObjectURL(o); done(null, img); };
          img.onerror = () => { URL.revokeObjectURL(o); done(new Error('Bild'), img); };
          img.src = o;
        }).catch(e => { if (self._fwFehler) self._fwFehler(e); done(e, img); });
        return img;
      }
    });
    return Layer;
  }
  function neueEbene(e, onErr) {
    const C = layerClass(); if (!C) return null;
    const l = new C(e.dienst.url, { layers: e.layer, styles: '', format: 'image/png', transparent: true, version: '1.3.0',
      tileSize: 512, maxZoom: 22, maxNativeZoom: 20, zIndex: 20, opacity: 1, attribution: 'geoportal.ch' });
    l._fwFehler = onErr; l._fwDienst = e.dienst;
    return l;
  }

  /* ---------- Wahl auf dem Gerät ---------- */
  const lies = key => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (x) { return {}; } };
  const schreib = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (x) {} };

  /* Karte anbinden. opts: { app: 'lagekarte' | 'einsatzleiter' …, darf: () => bool (z. B. angemeldet), onChange } */
  function attach(map, opts = {}) {
    const key = 'fw-werk-' + (opts.app || 'karte');
    const st = { map, key, wahl: lies(key), lay: {}, darf: opts.darf || (() => true), onChange: opts.onChange || (() => {}), fehler: '' };
    const fehler = e => {
      const t = e && e.status === 401 ? 'Kartendienst: Anmeldung fehlt oder ist falsch (Einstellungen › Werkleitungen)'
        : navigator.onLine === false ? 'Werkleitungen: kein Internet' : 'Werkleitungen: Geoportal antwortet nicht';
      if (st.fehler !== t) { st.fehler = t; st.onChange(st); }
    };
    st.sync = () => {
      for (const k of Object.keys(st.lay)) if (!EBENEN.some(e => e.k === k)) { map.removeLayer(st.lay[k]); delete st.lay[k]; }
      EBENEN.forEach((e, i) => {
        const soll = !!st.wahl[e.k] && st.darf() && cfgOk;
        const sig = e.dienst.url + '|' + e.dienst.user + '|' + e.dienst.pw.length + '|' + (cfg && cfg.upd);
        if (soll && st.lay[e.k] && st.lay[e.k]._fwUrl !== sig) { map.removeLayer(st.lay[e.k]); delete st.lay[e.k]; }
        if (soll && !st.lay[e.k]) { const l = neueEbene(e, fehler); if (l) { l._fwUrl = sig; l.on('tileload', () => { if (st.fehler) { st.fehler = ''; st.onChange(st); } }); l.addTo(map); st.lay[e.k] = l; } }
        if (!soll && st.lay[e.k]) { map.removeLayer(st.lay[e.k]); delete st.lay[e.k]; }
        if (st.lay[e.k]) st.lay[e.k].setZIndex(20 + i);
      });
      if (!aktiv(st).length && st.fehler) st.fehler = '';
    };
    st.an = k => !!st.wahl[k];
    st.set = (k, on) => { st.wahl = { ...st.wahl, [k]: !!on }; schreib(key, st.wahl); st.fehler = ''; st.sync(); st.onChange(st); };
    st.aktiv = () => aktiv(st);
    maps.add(st); st.sync();
    return st;
  }
  const aktiv = st => EBENEN.filter(e => st.lay[e.k]);

  /* ---------- Firestore ---------- */
  let echtLaeuft = false;
  const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
  async function demoEcht() {
    const fertig = () => { cfgOk = true; neuLesen(); for (const st of maps) { st.sync(); st.onChange(st); } };
    try {
      const [appM, Au, F] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]);
      let app = null;
      for (let i = 0; i < 40 && !app; i++) { app = appM.getApps().find(a => a.name === 'fwdemo-w'); if (!app) await new Promise(r => setTimeout(r, 500)); }
      if (!app) return fertig();
      const fs = F.getFirestore(app);
      Au.onAuthStateChanged(Au.getAuth(app), u => {
        if (!u || u.isAnonymous || unsub) return;
        unsub = F.onSnapshot(F.doc(fs, 'config', 'werkleitungen'), d => { cfg = d.exists() ? d.data() : null; fertig(); }, () => { cfg = null; fertig(); });
      });
    } catch (e) { fertig(); }
  }
  function connect(F, fs) {
    if (unsub || !F || !fs) return;
    // Demozugang: nie die Anmeldung des Geoportals laden (Regel erlaubt es auch nicht)
    const demo = window.FWZugriff && FWZugriff.read && (FWZugriff.read() || {}).demozugang;
    if (demo) { cfg = null; cfgOk = true; neuLesen(); for (const st of maps) { st.sync(); st.onChange(st); } return; }
    // Demo-Modus (Startseite «Demo»): die App arbeitet mit einer Nachbildung im Speicher, dort gibt es keine Anmeldung
    // fürs Geoportal. Darum diese eine Einstellung echt lesen, über die echte Verbindung des Demo-Wächters (fwdemo.js, App «fwdemo-w»).
    if (window.FWDemo && FWDemo.on && !FWDemo.tester && !echtLaeuft) { echtLaeuft = true; demoEcht(); return; }
    try {
      unsub = F.onSnapshot(F.doc(fs, 'config', 'werkleitungen'), d => {
        cfg = d.exists() ? d.data() : null; cfgOk = true; neuLesen();
        for (const st of maps) { st.sync(); st.onChange(st); }
      }, () => { cfg = null; cfgOk = true; neuLesen(); for (const st of maps) { st.sync(); st.onChange(st); } });
    } catch (e) { cfgOk = true; }
  }

  /* ---------- Kleine runde Knöpfe auf Karten (Einsatzleiter, FU, Maschinist) ----------
     Wie in der Lagekarte: Hydrant = alle Wasser-Ebenen, Gasflasche = alle Gas-Ebenen. Gibt es weitere Ebenen
     (z. B. Abwasser), klappt ein dritter Knopf sie auf. Nur Anzeige, Antippen der Karte öffnet nichts (Bastian 2026-12-29). */
  const ART = { wasser: e => /wasser|hydrant/i.test(e.layer + ' ' + e.t) && !/abwasser/i.test(e.layer + ' ' + e.t), gas: e => /gas/i.test(e.layer + ' ' + e.t) };
  const SYM = { wasser: '<svg width="28" height="28" viewBox="0 0 40 40" aria-hidden="true"><path d="M7 13a7 7 0 0 1 14 0z" fill="#d32f2f"/><rect x="12.5" y="4" width="3" height="3" rx="1" fill="#d32f2f"/><rect x="5" y="13" width="18" height="3" rx="1" fill="#b71c1c"/><rect x="7.5" y="16" width="13" height="11" fill="#d32f2f"/><rect x="4" y="18.5" width="3.5" height="5" rx="1" fill="#b71c1c"/><rect x="20.5" y="18.5" width="3.5" height="5" rx="1" fill="#b71c1c"/><circle cx="14" cy="21.5" r="3" fill="#fff"/><circle cx="14" cy="21.5" r="1.3" fill="#b71c1c"/><rect x="6.5" y="27" width="15" height="8" fill="#d32f2f"/><rect x="4" y="35" width="20" height="2.5" rx="1" fill="#b71c1c"/><path d="M24 20c5-1.5 9-1 12 1.5-2 .2-3.5.8-4.5 2 1.5.5 2.8 1.6 3.5 3-3-1.6-6-2.2-11-2.5z" fill="#29b6f6"/><circle cx="37" cy="17.5" r="1.4" fill="#29b6f6"/><circle cx="34" cy="29" r="1.2" fill="#29b6f6"/></svg>', gas: '<svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true"><rect x="11" y="3" width="18" height="3" rx="1.5" fill="#e64a19"/><rect x="13" y="6" width="2" height="5" fill="#e64a19"/><rect x="25" y="6" width="2" height="5" fill="#e64a19"/><rect x="17.5" y="6" width="5" height="5" fill="#d84315"/><path d="M14 11h12a6 6 0 0 1 6 6v15a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V17a6 6 0 0 1 6-6z" fill="#ff7043"/><rect x="11" y="34" width="18" height="3" rx="1" fill="#e64a19"/><rect x="7" y="15.5" width="26" height="1.6" rx=".8" fill="#eceff1"/><rect x="7" y="27.5" width="26" height="1.6" rx=".8" fill="#eceff1"/><text x="20" y="25.2" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="7.5" fill="#fff">GAS</text></svg>',
    mehr: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5z" fill="#5E35B1"/><path d="m2 12 10 5 10-5M2 16l10 5 10-5" fill="none" stroke="#5E35B1" stroke-width="2" stroke-linejoin="round"/></svg>' };
  const FARBE = { wasser: '#1565C0', gas: '#E65100', mehr: '#5E35B1' };
  const TITEL = { wasser: 'Wasser / Hydranten ein/aus', gas: 'Gas ein/aus', mehr: 'Weitere Karten' };
  function control(map, opts = {}) {
    let box = null, panel = null;
    const st = attach(map, { ...opts, onChange: () => render() });
    const gruppe = a => EBENEN.filter(ART[a]);
    const mehr = () => EBENEN.filter(e => !ART.wasser(e) && !ART.gas(e));
    function knopf(a, on, sichtbar) {
      const b = box.querySelector('[data-art="' + a + '"]'); if (!b) return;
      b.style.display = sichtbar ? 'flex' : 'none'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.boxShadow = on ? '0 0 0 3px ' + FARBE[a] + ', 0 1px 5px rgba(0,0,0,.35)' : '0 1px 5px rgba(0,0,0,.35)';
      b.firstElementChild.style.opacity = on ? '1' : '.5';
    }
    function render() {
      if (!box) return;
      box.style.display = EBENEN.length ? 'flex' : 'none';
      for (const a of ['wasser', 'gas']) { const l = gruppe(a); knopf(a, l.some(e => st.an(e.k)), l.length > 0); }
      const m = mehr(); knopf('mehr', m.some(e => st.an(e.k)) || !panel.hidden, m.length > 0);
      if (!m.length) panel.hidden = true;
      panel.innerHTML = m.map(e => `<button type="button" data-werk="${e.k}" aria-pressed="${st.an(e.k)}" style="display:block;width:100%;margin:3px 0;padding:6px 9px;border-radius:8px;font:600 13px system-ui,sans-serif;text-align:left;cursor:pointer;border:2px solid ${e.farbe};background:${st.an(e.k) ? e.farbe : '#fff'};color:${st.an(e.k) ? '#fff' : e.farbe}">${st.an(e.k) ? '✓ ' : ''}${esc(e.label)}</button>`).join('');
      const f = box.querySelector('.fwWerkErr'); f.textContent = st.fehler || ''; f.style.display = st.fehler ? 'block' : 'none';
    }
    const C = L.Control.extend({
      onAdd() {
        box = L.DomUtil.create('div', 'fwWerk');
        box.style.cssText = 'display:none;flex-direction:column;align-items:flex-start;gap:8px';
        box.innerHTML = ['wasser', 'gas', 'mehr'].map(a => `<button type="button" data-art="${a}" title="${TITEL[a]}" aria-label="${TITEL[a]}" style="display:none;width:40px;height:40px;border-radius:20px;border:0;padding:0;background:#fff;cursor:pointer;align-items:center;justify-content:center">${SYM[a]}</button>`).join('')
          + '<div class="fwWerkErr" style="display:none;background:#fff;border-radius:8px;padding:4px 8px;color:#b71c1c;font:12px system-ui,sans-serif;max-width:200px"></div>';
        panel = document.createElement('div'); panel.hidden = true;
        panel.style.cssText = 'background:#fff;border-radius:10px;padding:4px 8px;max-height:220px;overflow:auto;min-width:170px;box-shadow:0 1px 5px rgba(0,0,0,.35)';
        box.insertBefore(panel, box.querySelector('.fwWerkErr'));
        L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
        box.addEventListener('click', ev => {
          const w = ev.target.closest('[data-werk]'); if (w) { st.set(w.dataset.werk, !st.an(w.dataset.werk)); return; }
          const b = ev.target.closest('[data-art]'); if (!b) return;
          const a = b.dataset.art;
          if (a === 'mehr') { panel.hidden = !panel.hidden; render(); return; }
          const l = gruppe(a), an = !l.some(e => st.an(e.k));
          st.wahl = { ...st.wahl }; for (const e of l) st.wahl[e.k] = an;
          st.set(l[0].k, an);   // speichert + zeichnet neu
        });
        render(); return box;
      }
    });
    new C({ position: opts.position || 'topleft' }).addTo(map);
    return st;
  }

  /* Einstellungen: «Ebenen laden» (GetCapabilities mit der eingegebenen Anmeldung) → [{ layer, t, titel, farbe }] */
  async function ebenenLaden(c) {
    const r = await holen(mitQ(c.url.trim()) + 'SERVICE=WMS&REQUEST=GetCapabilities', c);
    const x = new DOMParser().parseFromString(await r.text(), 'text/xml');
    if (x.querySelector('parsererror')) throw new Error('Antwort ist keine Ebenen-Liste (WMS)');
    const out = [];
    for (const l of x.getElementsByTagNameNS('*', 'Layer')) {
      const n = [...l.children].find(c => c.localName === 'Name'), t = [...l.children].find(c => c.localName === 'Title');
      const kinder = [...l.children].some(c => c.localName === 'Layer');
      if (n && n.textContent.trim() && !kinder) { const titel = (t && t.textContent.trim()) || n.textContent.trim(); out.push({ layer: n.textContent.trim(), titel, t: kurzName(titel), farbe: farbeFuer(titel) }); }
    }
    return out;
  }

  window.FWWerk = { get EBENEN() { return EBENEN; }, STD_URL, STD_EBENEN, okUrl, dienste, kurzName, farbeFuer, attach, control, connect, ebenenLaden, bereit: () => cfgOk };
})();
