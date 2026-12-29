/* Geortete Fahrzeuge und Einsatzleiter auf einer Karte – gemeinsam für Lagekarte, Alarmdisplay (Depot) und ELW-Bildschirm.
   Bastian 2026-12-28: nur aktueller Standort (keine Strecke); Farbe nach Alter: grün = aktuell, orange ab 5 Min., rot ab 20 Min.
   (in Einstellungen › Apps › Maschinist änderbar). Aussehen Variante B: Kreis in Ampelfarbe mit Fahrzeugsymbol (fwfzsym.js),
   Kurzbezeichnung + Alter darunter; Einsatzleiter = Raute «EL». Getrennt von selbst eingezeichneten Fahrzeugen, nie anklickbar.
   Daten: ad_state/ma-pos { <Fahrzeug-ID> | el: { lat, lng, acc, t, name, modus, aus? } } und ad_state/ma-cfg { orange, rot, geraete }
   (ad_state: Konten und gekoppelte Bildschirme lesen, nicht öffentlich). Geschrieben von shared/fwmaort.js.
     FWOrtKarte.watch(F, fs, cb)         → cb({ pos, cfg }) bei jeder Änderung; gibt stop() zurück
     FWOrtKarte.liste(pos)               → sichtbare Einträge [{ id, lat, lng, t, name, el }] (ohne «aus», höchstens 12 Std. alt)
     FWOrtKarte.schicht(L, map)          → { set(pos, cfg), clear(), remove() } – eigene Ebene, Alter wird alle 30 Sek. nachgeführt */
(function () {
  'use strict';
  const STD = { orange: 5, rot: 20 };
  const FARBE = { gruen: '#2e7d32', orange: '#ef6c00', rot: '#c62828' };
  const MAX = 12 * 3600e3;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const grenzen = c => { c = c || {}; const o = +c.orange > 0 ? +c.orange : STD.orange, r = +c.rot > o ? +c.rot : Math.max(STD.rot, o + 1); return { orange: o, rot: r }; };
  function stufe(t, c) { const g = grenzen(c), m = (Date.now() - t) / 60000; return m >= g.rot ? 'rot' : m >= g.orange ? 'orange' : 'gruen'; }
  function alter(t) { const m = Math.max(0, Math.floor((Date.now() - t) / 60000)); return m < 1 ? 'jetzt' : m < 60 ? m + ' Min.' : Math.floor(m / 60) + ' Std. ' + (m % 60) + ' Min.'; }
  function liste(pos) {
    const now = Date.now(), out = [];
    for (const [id, p] of Object.entries(pos || {})) if (p && !p.aus && typeof p.lat === 'number' && typeof p.lng === 'number' && p.t && now - p.t < MAX)
      out.push({ id, lat: p.lat, lng: p.lng, t: p.t, name: p.name || (id === 'el' ? 'Einsatzleiter' : id), sym: p.sym || '', el: id === 'el' });
    return out.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  // Variante B (Bastian 2026-12-28): Kreis in der Ampelfarbe mit Fahrzeugsymbol (shared/fwfzsym.js, Wahl in Einstellungen beim Fahrzeug),
  // darunter Kurzbezeichnung aus den Grunddaten und Alter. Einsatzleiter: Raute «EL» in der Ampelfarbe.
  function symbol(x, col) {
    if (x.el) return `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 40 40"><path d="M20 2L38 20L20 38L2 20Z" fill="${col}" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><text x="20" y="25" font-size="13" font-family="Arial, Helvetica, sans-serif" font-weight="800" text-anchor="middle" fill="#fff">EL</text></svg>`;
    const inner = window.FWFzSym ? FWFzSym.svg(x.sym || 'tlf', col, 26) : '';
    return `<div style="width:36px;height:36px;border-radius:50%;background:${col};border:2.5px solid #fff;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.45)">${inner}</div>`;
  }
  /* Mehrere Zeichen am gleichen Punkt (Bastian 2026-12-29): nebeneinander, höchstens 4 pro Reihe, weitere darunter.
     Gruppiert wird nach Abstand auf dem Bildschirm; beim Hineinzoomen stehen getrennte Fahrzeuge wieder an ihrem Ort.
     lagen(map, liste) → { id: [dx, dy] } Verschiebung in Pixeln gegenüber dem echten Standort. */
  const ZELLE_W = 68, ZELLE_H = 66, NAH = 54, PRO_REIHE = 4;
  function lagen(map, l) {
    const out = {}, gr = [];
    for (const x of l) {
      const p = map.latLngToLayerPoint([x.lat, x.lng]);
      const g = gr.find(g => g.some(y => Math.abs(y.p.x - p.x) < NAH && Math.abs(y.p.y - p.y) < NAH));
      if (g) g.push({ x, p }); else gr.push([{ x, p }]);
    }
    for (const g of gr) {
      if (g.length < 2) continue;
      const mx = g.reduce((a, y) => a + y.p.x, 0) / g.length, my = g.reduce((a, y) => a + y.p.y, 0) / g.length;
      const reihen = Math.ceil(g.length / PRO_REIHE);
      g.forEach((y, i) => {
        const r = Math.floor(i / PRO_REIHE), inR = Math.min(PRO_REIHE, g.length - r * PRO_REIHE), c = i % PRO_REIHE;
        const px = mx + (c - (inR - 1) / 2) * ZELLE_W, py = my + (r - (reihen - 1) / 2) * ZELLE_H;
        out[y.x.id] = [Math.round(px - y.p.x), Math.round(py - y.p.y)];
      });
    }
    return out;
  }
  function html(x, c, off) {
    const s = stufe(x.t, c), col = FARBE[s], o = off || [0, 0];
    return `<div class="fwok fwok-${s}" style="position:relative;transform:translate(calc(-50% + ${o[0]}px),${o[1] - 19}px);display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none">`
      + `<div style="line-height:0;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">${symbol(x, col)}</div>`
      + `<div style="font:800 12px/1.15 Arial,Helvetica,sans-serif;color:#16181a;background:#fff;border:1.5px solid ${col};border-radius:4px;padding:1px 5px;white-space:nowrap;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.35)">${esc(x.el ? 'EL' : x.name)}`
      + `<div style="font-weight:700;font-size:10.5px;color:${col}">${alter(x.t)}</div></div></div>`;
  }
  function schicht(L, map) {
    const lay = L.layerGroup().addTo(map), mk = {}; let last = { pos: null, cfg: null };
    function set(pos, cfg) {
      last = { pos, cfg }; const l = liste(pos), ids = new Set(l.map(x => x.id));
      for (const id of Object.keys(mk)) if (!ids.has(id)) { lay.removeLayer(mk[id]); delete mk[id]; }
      const off = lagen(map, l);
      for (const x of l) {
        const icon = L.divIcon({ className: '', html: html(x, cfg, off[x.id]), iconSize: [0, 0] });
        if (mk[x.id]) { mk[x.id].setLatLng([x.lat, x.lng]); mk[x.id].setIcon(icon); }
        else mk[x.id] = L.marker([x.lat, x.lng], { icon, interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(lay);
      }
      return l;
    }
    const iv = setInterval(() => { if (last.pos) set(last.pos, last.cfg); }, 30000);
    const zoom = () => { if (last.pos) set(last.pos, last.cfg); }; map.on('zoomend', zoom);
    return { set, clear: () => { lay.clearLayers(); for (const k of Object.keys(mk)) delete mk[k]; last = { pos: null, cfg: null }; },
      remove: () => { clearInterval(iv); map.off('zoomend', zoom); map.removeLayer(lay); }, liste: () => liste(last.pos) };
  }
  function watch(F, fs, cb) {
    const S = { pos: {}, cfg: {} };
    const a = F.onSnapshot(F.doc(fs, 'ad_state', 'ma-pos'), d => { S.pos = d.exists() ? d.data() : {}; cb(S); }, () => {});
    const b = F.onSnapshot(F.doc(fs, 'ad_state', 'ma-cfg'), d => { S.cfg = d.exists() ? d.data() : {}; cb(S); }, () => {});
    return () => { a(); b(); };
  }
  window.FWOrtKarte = { STD, FARBE, grenzen, stufe, alter, liste, lagen, html, schicht, watch };
})();
