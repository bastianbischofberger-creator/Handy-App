/* Werkleitungen auf der Karte: Wasser / Hydranten und Gas aus dem Geoportal (WMS), einzeln ein- und ausblendbar
   (Bastian 2026-12-29: «Hydranten und Gas auf Karte einblenden», Dienst «evosys Rheineck-Thal-Lutzenberg» von geoportal.ch).
   - Firestore config/werkleitungen { url, user, pw, upd, by }: nur in Einstellungen › Werkleitungen, ändern nur der Administrator.
     Benutzer und Passwort stehen NIE im Code (Repo ist öffentlich). Lesen dürfen angemeldete Konten, weil jedes Gerät die
     Kartenbilder selbst mit dieser Anmeldung beim Geoportal holt. Der Demozugang und geteilte Links bekommen sie nie.
   - Ohne Benutzer/Passwort lädt die Karte, was das Geoportal ohne Anmeldung zeigt (Gas ist öffentlich, Wasser nur zum Teil).
   - Die Bilder kommen per fetch mit «Authorization: Basic …» (das Geoportal erlaubt das für unsere Seite, CORS geprüft 2026-12-29)
     und werden als blob: angezeigt. Nie im geteilten Bild der Lagekarte (dort zählt nur die Grundkarte).
   - Antippen der Karte bei eingeschalteter Ebene: Angaben zum Objekt (GetFeatureInfo) in einem kleinen Fenster.
   Wahl pro Gerät und App: localStorage «fw-werk-<app>» = { wasser: true, gas: false }. */
(function () {
  'use strict';
  const STD_URL = 'https://www.geoportal.ch/services/wms/evosys_rheineck_thal_lutzenberg/evosys';
  const EBENEN = [
    { k: 'wasser', t: 'Wasser / Hydranten', kurz: 'Hydranten', farbe: '#1565C0', layer: 'ch.geoportal.ver_entsorgung_kommunikation.114.0.wasser_werkplan_gde' },
    { k: 'gas', t: 'Gas', kurz: 'Gas', farbe: '#E65100', layer: 'ch.geoportal.ver_entsorgung_kommunikation.359.0.gas_werkplan_gde' }
  ];
  let cfg = null, cfgOk = false, unsub = null;
  const maps = new Set();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const okUrl = u => typeof u === 'string' && /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(u.trim());
  const url = () => (cfg && okUrl(cfg.url) ? cfg.url.trim() : STD_URL);
  function b64(s) { const b = new TextEncoder().encode(s); let x = ''; for (const c of b) x += String.fromCharCode(c); return btoa(x); }
  function headers(c = cfg) { return c && c.user && c.pw ? { Authorization: 'Basic ' + b64(c.user + ':' + c.pw) } : {}; }
  const hatLogin = () => !!(cfg && cfg.user && cfg.pw);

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
        holen(u).then(r => r.blob()).then(b => {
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
    const l = new C(url(), { layers: e.layer, styles: '', format: 'image/png', transparent: true, version: '1.3.0',
      tileSize: 512, maxZoom: 22, maxNativeZoom: 20, zIndex: 20, opacity: 1, attribution: 'geoportal.ch' });
    l._fwFehler = onErr;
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
      const t = e && e.status === 401 ? (hatLogin() ? 'Geoportal: Benutzer oder Passwort falsch (Einstellungen › Werkleitungen)' : 'Geoportal verlangt eine Anmeldung (Einstellungen › Werkleitungen)')
        : navigator.onLine === false ? 'Werkleitungen: kein Internet' : 'Werkleitungen: Geoportal antwortet nicht';
      if (st.fehler !== t) { st.fehler = t; st.onChange(st); }
    };
    st.sync = () => {
      for (const e of EBENEN) {
        const soll = !!st.wahl[e.k] && st.darf() && cfgOk;
        if (soll && st.lay[e.k] && st.lay[e.k]._fwUrl !== url() + '|' + hatLogin() + '|' + (cfg && cfg.upd)) { map.removeLayer(st.lay[e.k]); delete st.lay[e.k]; }
        if (soll && !st.lay[e.k]) { const l = neueEbene(e, fehler); if (l) { l._fwUrl = url() + '|' + hatLogin() + '|' + (cfg && cfg.upd); l.on('tileload', () => { if (st.fehler) { st.fehler = ''; st.onChange(st); } }); l.addTo(map); st.lay[e.k] = l; } }
        if (!soll && st.lay[e.k]) { map.removeLayer(st.lay[e.k]); delete st.lay[e.k]; }
      }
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
        const j = await (await holen(url() + (url().includes('?') ? '&' : '?') + q)).json();
        const fs = (j && Array.isArray(j.features) ? j.features : []).map(f => {
          const pr = (f && f.properties) || {};
          const rows = Object.keys(pr).map(k => zeile(k, pr[k])).filter(Boolean).slice(0, 14).join('');
          const tit = pr.layerName || pr.layer || f.layerName || f.layerLabel || '';
          return rows ? `<div style="margin-top:6px">${tit ? `<div style="font-weight:700">${esc(tit)}</div>` : ''}<table style="border-collapse:collapse;font-size:13px">${rows}</table></div>` : '';
        }).filter(Boolean);
        return { e, html: fs.join('') };
      } catch (x) { return { e, err: x && x.status === 401 ? 'Anmeldung beim Geoportal fehlt oder ist falsch' : 'Geoportal antwortet nicht' }; }
    }));
    const html = teile.map(t => `<div style="margin-bottom:6px"><div style="font-weight:700;color:${t.e.farbe}">${esc(t.e.t)}</div>${t.err ? `<div style="color:#b71c1c">${esc(t.err)}</div>` : t.html || '<div style="color:#666">Hier nichts gefunden. Genau auf das Symbol oder die Leitung tippen.</div>'}</div>`).join('');
    pop.setContent(`<div style="font:14px system-ui,sans-serif;max-height:50vh;overflow:auto">${html}<div style="color:#888;font-size:11px;margin-top:4px">Quelle: geoportal.ch</div></div>`);
    return true;
  }

  /* ---------- Firestore ---------- */
  function connect(F, fs) {
    if (unsub || !F || !fs) return;
    // Demozugang: nie die Anmeldung des Geoportals laden (Regel erlaubt es auch nicht)
    const demo = window.FWZugriff && FWZugriff.read && (FWZugriff.read() || {}).demozugang;
    if (demo) { cfg = null; cfgOk = true; for (const st of maps) { st.sync(); st.onChange(st); } return; }
    try {
      unsub = F.onSnapshot(F.doc(fs, 'config', 'werkleitungen'), d => {
        cfg = d.exists() ? d.data() : null; cfgOk = true;
        for (const st of maps) { st.sync(); st.onChange(st); }
      }, () => { cfg = null; cfgOk = true; for (const st of maps) { st.sync(); st.onChange(st); } });
    } catch (e) { cfgOk = true; }
  }

  /* ---------- Kleiner Knopf auf Karten (Einsatzleiter, FU) ---------- */
  function control(map, opts = {}) {
    let box = null, panel = null;
    const st = attach(map, { ...opts, onChange: () => render() });
    function render() {
      if (!box) return;
      const n = EBENEN.filter(e => st.an(e.k)).length;
      box.querySelector('.fwWerkBtn').textContent = n ? '💧 Leitungen (' + n + ')' : '💧 Leitungen';
      if (panel) panel.innerHTML = EBENEN.map(e => `<button type="button" data-werk="${e.k}" aria-pressed="${st.an(e.k)}" style="display:block;width:100%;margin:4px 0;padding:8px 10px;border-radius:8px;font:600 14px system-ui,sans-serif;text-align:left;cursor:pointer;border:2px solid ${e.farbe};background:${st.an(e.k) ? e.farbe : '#fff'};color:${st.an(e.k) ? '#fff' : e.farbe}">${st.an(e.k) ? '✓ ' : ''}${esc(e.t)}</button>`).join('')
        + (st.fehler ? `<div style="color:#b71c1c;font-size:12px;max-width:200px">${esc(st.fehler)}</div>` : '')
        + (st.aktiv().length ? '<div style="color:#666;font-size:12px;max-width:200px">Antippen eines Hydranten oder einer Leitung zeigt die Angaben.</div>' : '');
    }
    const C = L.Control.extend({
      onAdd() {
        box = L.DomUtil.create('div', 'fwWerk leaflet-bar');
        box.style.cssText = 'background:#fff;border-radius:8px;padding:0;font:600 13px system-ui,sans-serif';
        box.innerHTML = '<button type="button" class="fwWerkBtn" style="border:0;background:#fff;border-radius:8px;padding:6px 9px;font:600 13px system-ui,sans-serif;cursor:pointer;color:#1565C0"></button>';
        panel = document.createElement('div'); panel.hidden = true; panel.style.cssText = 'padding:4px 8px 8px'; box.appendChild(panel);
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

  /* Einstellungen: Verbindung prüfen (GetCapabilities mit der eingegebenen Anmeldung) */
  async function pruefen(c) {
    const u = c && okUrl(c.url) ? c.url.trim() : STD_URL;
    const r = await holen(u + (u.includes('?') ? '&' : '?') + 'SERVICE=WMS&REQUEST=GetCapabilities', c);
    const t = await r.text();
    const da = EBENEN.filter(e => t.includes('<Name>' + e.layer + '</Name>'));
    return { ebenen: da, fehlen: EBENEN.filter(e => !da.includes(e)) };
  }

  window.FWWerk = { EBENEN, STD_URL, okUrl, attach, control, connect, pruefen, hatLogin, bereit: () => cfgOk };
})();
