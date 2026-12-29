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
  function symbol(x, col, k) {
    k = k || 1; const d = Math.round(36 * k), e = Math.round(38 * k);
    if (x.el) return `<svg xmlns="http://www.w3.org/2000/svg" width="${e}" height="${e}" viewBox="0 0 40 40"><path d="M20 2L38 20L20 38L2 20Z" fill="${col}" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><text x="20" y="25" font-size="13" font-family="Arial, Helvetica, sans-serif" font-weight="800" text-anchor="middle" fill="#fff">EL</text></svg>`;
    const inner = window.FWFzSym ? FWFzSym.svg(x.sym || 'tlf', col, Math.round(26 * k)) : '';
    return `<div style="width:${d}px;height:${d}px;border-radius:50%;background:${col};border:2.5px solid #fff;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.45)">${inner}</div>`;
  }
  // Einzelnes Fahrzeug: Zeichen genau auf dem Standort
  function html(x, c) {
    const s = stufe(x.t, c), col = FARBE[s];
    return `<div class="fwok fwok-${s}" style="position:relative;transform:translate(-50%,-19px);display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none">`
      + `<div style="line-height:0;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">${symbol(x, col)}</div>`
      + `<div style="font:800 12px/1.15 Arial,Helvetica,sans-serif;color:#16181a;background:#fff;border:1.5px solid ${col};border-radius:4px;padding:1px 5px;white-space:nowrap;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.35)">${esc(x.el ? 'EL' : x.name)}`
      + `<div style="font-weight:700;font-size:10.5px;color:${col}">${alter(x.t)}</div></div></div>`;
  }
  /* Mehrere Zeichen, die sich auf dem Bildschirm überdecken (Bastian 2026-12-29: nebeneinander, höchstens 4 pro Reihe):
     eine gemeinsame Gruppe mit Spitze auf ihre Mitte, ohne weissen Kasten (Bastian 2026-12-29: durchsichtig, Schrift mit weissem Rand); jedes Fahrzeug zusätzlich als kleiner Punkt genau auf seinem Standort.
     So zeigt kein Zeichen auf einen falschen Ort, auch weit herausgezoomt. Beim Hineinzoomen trennen sich die Fahrzeuge wieder. */
  const NAH_X = 62, NAH_Y = 58, PRO_REIHE = 4;
  function gruppen(map, l) {
    const P = l.map(x => ({ x, p: map.latLngToLayerPoint([x.lat, x.lng]) })), gr = [];
    for (const a of P) {   // zusammenhängende Gruppen (alles, was sich direkt oder über andere überdeckt)
      const treffer = gr.filter(g => g.some(b => Math.abs(b.p.x - a.p.x) < NAH_X && Math.abs(b.p.y - a.p.y) < NAH_Y));
      if (!treffer.length) { gr.push([a]); continue; }
      const g0 = treffer[0]; g0.push(a);
      for (const g of treffer.slice(1)) { g0.push(...g); gr.splice(gr.indexOf(g), 1); }
    }
    return gr;
  }
  const RAND = 'text-shadow:' + [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].map(([x, y]) => `${x}px ${y}px 0 #fff`).join(',') + ',0 0 4px #fff';   // Schrift auf dem Luftbild lesbar
  function htmlGruppe(g, c) {
    const n = g.length, sp = Math.min(PRO_REIHE, n);
    const zellen = g.map(({ x }) => { const s = stufe(x.t, c), col = FARBE[s];
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:1px;min-width:46px"><div style="line-height:0;filter:drop-shadow(0 1px 3px rgba(0,0,0,.5))">${symbol(x, col, .72)}</div>`
        + `<div style="font:800 13px/1.15 Arial,Helvetica,sans-serif;color:#16181a;white-space:nowrap;${RAND}">${esc(x.el ? 'EL' : x.name)}</div>`
        + `<div style="font:800 11.5px/1.15 Arial,Helvetica,sans-serif;color:${col};white-space:nowrap;${RAND}">${alter(x.t)}</div></div>`; }).join('');
    return `<div class="fwok fwok-gr" style="position:absolute;width:max-content;left:0;bottom:12px;transform:translateX(-50%);pointer-events:none">`
      + `<div style="display:grid;grid-template-columns:repeat(${sp},auto);gap:4px 8px;padding:0 2px 4px">${zellen}</div>`
      + `<div style="position:absolute;left:50%;bottom:-10px;transform:translateX(-50%);width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid #16181a;filter:drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff)"></div></div>`;
  }
  const htmlPunkt = (x, c) => `<div style="position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:${FARBE[stufe(x.t, c)]};border:2px solid #fff;box-sizing:border-box;box-shadow:0 0 0 1px rgba(0,0,0,.5);pointer-events:none"></div>`;
  /* Alle Zeichen für die Karte: [{ ll: [lat, lng], html, z }] (Lagekarte, Alarmdisplay, ELW) */
  function zeichen(map, l, c) {
    const out = [];
    for (const g of gruppen(map, l)) {
      if (g.length === 1) { const x = g[0].x; out.push({ ll: [x.lat, x.lng], html: html(x, c), z: 900 }); continue; }
      const mx = g.reduce((a, y) => a + y.p.x, 0) / g.length, my = g.reduce((a, y) => a + y.p.y, 0) / g.length, m = map.layerPointToLatLng([mx, my]);
      for (const { x } of g) out.push({ ll: [x.lat, x.lng], html: htmlPunkt(x, c), z: 950 });
      out.push({ ll: [m.lat, m.lng], html: htmlGruppe(g, c), z: 900 });
    }
    return out;
  }
  function schicht(L, map) {
    const lay = L.layerGroup().addTo(map); let last = { pos: null, cfg: null }, l = [];
    function set(pos, cfg) {
      last = { pos, cfg }; l = liste(pos); lay.clearLayers();
      for (const z of zeichen(map, l, cfg)) L.marker(z.ll, { icon: L.divIcon({ className: '', html: z.html, iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: z.z }).addTo(lay);
      return l;
    }
    const iv = setInterval(() => { if (last.pos) set(last.pos, last.cfg); }, 30000);
    const zoom = () => { if (last.pos) set(last.pos, last.cfg); }; map.on('zoomend', zoom);
    return { set, clear: () => { lay.clearLayers(); last = { pos: null, cfg: null }; l = []; },
      remove: () => { clearInterval(iv); map.off('zoomend', zoom); map.removeLayer(lay); }, liste: () => liste(last.pos) };
  }
  function watch(F, fs, cb) {
    const S = { pos: {}, cfg: {} };
    const a = F.onSnapshot(F.doc(fs, 'ad_state', 'ma-pos'), d => { S.pos = d.exists() ? d.data() : {}; cb(S); }, () => {});
    const b = F.onSnapshot(F.doc(fs, 'ad_state', 'ma-cfg'), d => { S.cfg = d.exists() ? d.data() : {}; cb(S); }, () => {});
    return () => { a(); b(); };
  }
  window.FWOrtKarte = { STD, FARBE, grenzen, stufe, alter, liste, gruppen, zeichen, html, schicht, watch };
})();
