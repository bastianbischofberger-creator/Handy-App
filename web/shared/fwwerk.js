/* Werkleitungen und weitere Kartendienste auf der Karte (WMS), jede Ebene einzeln ein- und ausblendbar
   (Bastian 2026-12-29: «Hydranten und Gas auf Karte einblenden»; 13:57 «deine Idee mit Werkleitungen passt» = mehrere Dienste
   in Einstellungen › Werkleitungen selbst hinzufügen, Ebenen per «Ebenen laden» anhaken).
   - Firestore config/werkleitungen { dienste: [Dienst], upd, by }; Dienst = { id, name, url, user, pw, ebenen: [{ layer, t, farbe }] }.
     Älteres Format { url, user, pw } wird als ein Dienst mit Wasser + Gas gelesen. Ändern nur der Administrator.
     Benutzer und Passwort stehen NIE im Code (Repo ist öffentlich). Lesen dürfen angemeldete Konten, weil jedes Gerät die
     Kartenbilder selbst mit dieser Anmeldung beim Geoportal holt. Der Demozugang und geteilte Links bekommen sie nie.
   - Bilder per fetch mit «Authorization: Basic …» (geoportal.ch erlaubt das für unsere Seite, CORS geprüft 2026-12-29), als blob:.
     Nie im geteilten Bild der Lagekarte (dort zählt nur die Grundkarte).
   - Antippen der Karte bei eingeschalteter Ebene: Angaben zum Objekt (GetFeatureInfo) in einem kleinen Fenster.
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
    st.info = ll => info(st, ll);
    maps.add(st); st.sync();
    return st;
  }
  const aktiv = st => EBENEN.filter(e => st.lay[e.k]);

  /* ---------- Antippen: Angaben zum Objekt ---------- */
  const SKIP = /^(geom|geometry|the_geom|shape|bbox|gid|fid|objectid|oid|id|t_id|uuid|guid)$/i;
  function zeile(k, v) {
    if (v == null || v === '' || typeof v === 'object' || SKIP.test(k)) return '';
    const s = String(v); if (!s.trim() || s.length > 300) return '';
    const lab = k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
    return `<tr><th style="text-align:left;padding:2px 8px 2px 0;color:#555;font-weight:600;vertical-align:top">${esc(lab)}</th><td style="padding:2px 0">${esc(s)}</td></tr>`;
  }
  async function info(st, ll) {
    const L0 = aktiv(st); if (!L0.length || !window.L) return false;
    const map = st.map, z = map.getZoom(), p = L.CRS.EPSG3857.project(ll);
    const res = 40075016.686 / (256 * Math.pow(2, z)), half = 25 * res, W = 51;
    const bbox = [p.x - half, p.y - half, p.x + half, p.y + half].map(n => n.toFixed(2)).join(',');
    const pop = L.popup({ maxWidth: 320, autoPan: true, className: 'fwWerkPop' }).setLatLng(ll).setContent('<div style="font:14px system-ui,sans-serif">Werkleitungen: lädt …</div>').openOn(map);
    const teile = await Promise.all(L0.map(async e => {
      const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: e.layer, QUERY_LAYERS: e.layer, STYLES: '',
        CRS: 'EPSG:3857', BBOX: bbox, WIDTH: W, HEIGHT: W, I: 25, J: 25, INFO_FORMAT: 'application/json', FEATURE_COUNT: 5 });
      try {
        const j = await (await holen(mitQ(e.dienst.url) + q, e.dienst)).json();
        const fs = (j && Array.isArray(j.features) ? j.features : []).map(f => {
          const pr = (f && f.properties) || {};
          const rows = Object.keys(pr).map(k => zeile(k, pr[k])).filter(Boolean).slice(0, 14).join('');
          const tit = pr.layerName || pr.layer || f.layerName || f.layerLabel || '';
          return rows ? `<div style="margin-top:6px">${tit ? `<div style="font-weight:700">${esc(tit)}</div>` : ''}<table style="border-collapse:collapse;font-size:13px">${rows}</table></div>` : '';
        }).filter(Boolean);
        return { e, html: fs.join('') };
      } catch (x) { return { e, err: x && x.status === 401 ? 'Anmeldung beim Geoportal fehlt oder ist falsch' : 'Geoportal antwortet nicht' }; }
    }));
    const html = teile.map(t => `<div style="margin-bottom:6px"><div style="font-weight:700;color:${t.e.farbe}">${esc(t.e.label)}</div>${t.err ? `<div style="color:#b71c1c">${esc(t.err)}</div>` : t.html || '<div style="color:#666">Hier nichts gefunden. Genau auf das Symbol oder die Leitung tippen.</div>'}</div>`).join('');
    pop.setContent(`<div style="font:14px system-ui,sans-serif;max-height:50vh;overflow:auto">${html}<div style="color:#888;font-size:11px;margin-top:4px">Quelle: ${esc([...new Set(L0.map(e => e.dienst.name))].join(', '))}</div></div>`);
    return true;
  }

  /* ---------- Firestore ---------- */
  function connect(F, fs) {
    if (unsub || !F || !fs) return;
    // Demozugang: nie die Anmeldung des Geoportals laden (Regel erlaubt es auch nicht)
    const demo = window.FWZugriff && FWZugriff.read && (FWZugriff.read() || {}).demozugang;
    if (demo) { cfg = null; cfgOk = true; neuLesen(); for (const st of maps) { st.sync(); st.onChange(st); } return; }
    try {
      unsub = F.onSnapshot(F.doc(fs, 'config', 'werkleitungen'), d => {
        cfg = d.exists() ? d.data() : null; cfgOk = true; neuLesen();
        for (const st of maps) { st.sync(); st.onChange(st); }
      }, () => { cfg = null; cfgOk = true; neuLesen(); for (const st of maps) { st.sync(); st.onChange(st); } });
    } catch (e) { cfgOk = true; }
  }

  /* ---------- Kleiner Knopf auf Karten (Einsatzleiter, FU) ---------- */
  function control(map, opts = {}) {
    let box = null, panel = null;
    const st = attach(map, { ...opts, onChange: () => render() });
    function render() {
      if (!box) return;
      const n = EBENEN.filter(e => st.an(e.k)).length;
      box.hidden = !EBENEN.length; box.querySelector('.fwWerkBtn').textContent = n ? '🗺 Ebenen (' + n + ')' : '🗺 Ebenen';
      if (panel) panel.innerHTML = EBENEN.map(e => `<button type="button" data-werk="${e.k}" aria-pressed="${st.an(e.k)}" style="display:block;width:100%;margin:4px 0;padding:8px 10px;border-radius:8px;font:600 14px system-ui,sans-serif;text-align:left;cursor:pointer;border:2px solid ${e.farbe};background:${st.an(e.k) ? e.farbe : '#fff'};color:${st.an(e.k) ? '#fff' : e.farbe}">${st.an(e.k) ? '✓ ' : ''}${esc(e.label)}</button>`).join('')
        + (st.fehler ? `<div style="color:#b71c1c;font-size:12px;max-width:200px">${esc(st.fehler)}</div>` : '')
        + (st.aktiv().length ? '<div style="color:#666;font-size:12px;max-width:200px">Antippen eines Hydranten oder einer Leitung zeigt die Angaben.</div>' : '');
    }
    const C = L.Control.extend({
      onAdd() {
        box = L.DomUtil.create('div', 'fwWerk leaflet-bar');
        box.style.cssText = 'background:#fff;border-radius:8px;padding:0;font:600 13px system-ui,sans-serif';
        box.innerHTML = '<button type="button" class="fwWerkBtn" style="border:0;background:#fff;border-radius:8px;padding:6px 9px;font:600 13px system-ui,sans-serif;cursor:pointer;color:#1565C0"></button>';
        panel = document.createElement('div'); panel.hidden = true; panel.style.cssText = 'padding:4px 8px 8px;max-height:260px;overflow:auto;min-width:190px'; box.appendChild(panel);
        L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
        box.querySelector('.fwWerkBtn').addEventListener('click', () => { panel.hidden = !panel.hidden; render(); });
        panel.addEventListener('click', ev => { const b = ev.target.closest('[data-werk]'); if (b) st.set(b.dataset.werk, !st.an(b.dataset.werk)); });
        render(); return box;
      }
    });
    new C({ position: opts.position || 'topleft' }).addTo(map);
    map.on('click', ev => { if (st.aktiv().length && (!opts.klick || opts.klick(ev))) st.info(ev.latlng); });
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
