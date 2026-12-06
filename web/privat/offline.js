/* Polizei Lagekarte: Offline-Karten für gewählte Gebiete.
   - Gebiete wählen unter Optionen › Einstellungen › Offline-Karten: Kartenausschnitt (Rahmen), Gemeinde oder Kanton.
   - Gespeichert wird nur innerhalb des Gebiets (Umriss), nie die ganze Schweiz. Luftbild bis zur gewählten Detailstufe,
     Vektorkarte bis Stufe 14 (wird darüber von MapLibre selbst vergrössert).
   - Kacheln liegen im Cache «pol-karten». Luftbild liefert der Service Worker (privat/sw.js) daraus, die Vektorkarte
     läuft über ein eigenes MapLibre-Protokoll (transformRequest), weil MapLibre im Worker lädt.
   - Nutzungsbedingungen geo.admin.ch (Fair Use): lokales Zwischenspeichern ist vorgesehen, «Bots mit hohen
     Abfrageintensitäten» nicht. Darum: nur auf Knopfdruck, gebremst (max. 4 gleichzeitig, ca. 15 pro Sekunde),
     Obergrenze pro Gebiet, Grösse vorher anzeigen.
   Wird nur von der Polizei-Version geladen (web/index.html, CFG.privat). */
(function () {
  'use strict';
  const CACHE = 'pol-karten';
  const MIN_Z = 7;                 // kleinste Zoomstufe der Karte (map.minZoom)
  const VEC_MIN = 6, VEC_MAX = 14; // MapLibre: eine Stufe weniger als Leaflet, Kacheln gibt es bis 14
  const MAX_TILES = 30000;         // Obergrenze Luftbild-Kacheln pro Gebiet (ca. 700 MB)
  const PARALLEL = 4, PER_SEC = 15;
  const RASTER_KB = 25;            // gemessen in St. Gallen: 20–27 KB pro Luftbild-Kachel
  const VEC_KB = (z) => (z >= 14 ? 185 : z === 13 ? 260 : z === 12 ? 500 : 1260); // base + relief
  const LEVELS = [
    { z: 15, name: 'Übersicht', hint: 'Strassen und Plätze erkennbar' },
    { z: 16, name: 'Quartier', hint: 'Häuser erkennbar' },
    { z: 17, name: 'Strasse', hint: 'Einfahrten, Hauseingänge' },
    { z: 18, name: 'Gebäude', hint: 'Details wie Autos, Fenster' },
    { z: 19, name: 'Sehr fein', hint: 'fast volle Schärfe, 4× grösser als «Gebäude»' },
  ];
  const fmt = (n) => Math.round(n).toLocaleString('de-CH');
  const mb = (bytes) => (bytes >= 1e9 ? (bytes / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(bytes / 1e6)) + ' MB');
  const pad2 = (n) => String(n).padStart(2, '0');
  const dateStr = (t) => { const d = new Date(t); return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear(); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  // vectortiles0…4.geo.admin.ch sind dieselben Kacheln: unter einem Namen speichern
  const keyOf = (url) => { const u = new URL(url); u.hostname = u.hostname.replace(/^vectortiles\d\./, 'vectortiles.'); return u.href; };

  // ---------- Geometrie (Web-Mercator, 0…1) ----------
  const mx = (lon) => (lon + 180) / 360;
  const my = (lat) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
  // Ringe [[lat,lng],…] → Kanten in Mercator
  function edgesOf(rings) {
    const e = [];
    rings.forEach((ring) => {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        e.push([mx(a[1]), my(a[0]), mx(b[1]), my(b[0])]);
      }
    });
    return e;
  }
  // Liegt ein Teil der Strecke im Rechteck? (Liang-Barsky)
  function segHits(s, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1;
    const dx = s[2] - s[0], dy = s[3] - s[1];
    const p = [-dx, dx, -dy, dy], q = [s[0] - x0, x1 - s[0], s[1] - y0, y1 - s[1]];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return false; continue; }
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  function inside(edges, x, y) {
    let c = false;
    for (const s of edges) if ((s[1] > y) !== (s[3] > y) && x < (s[2] - s[0]) * (y - s[1]) / (s[3] - s[1]) + s[0]) c = !c;
    return c;
  }
  // Alle Kacheln von zMin bis zMax, die das Gebiet berühren. cb(z, x, y); ohne cb nur zählen.
  function walk(area, zMin, zMax, cb) {
    const all = area._edges || (area._edges = edgesOf(area.rings));
    const counts = {};
    for (let z = zMin; z <= zMax; z++) counts[z] = 0;
    (function rec(z, x, y, edges, full) {
      const n = Math.pow(2, z);
      if (!full) {
        const x0 = x / n, y0 = y / n, x1 = (x + 1) / n, y1 = (y + 1) / n;
        const hit = edges.filter((s) => segHits(s, x0, y0, x1, y1));
        if (!hit.length) {
          if (!inside(all, (x + 0.5) / n, (y + 0.5) / n)) return; // ganz ausserhalb
          full = true;                                           // ganz innerhalb
        }
        edges = hit;
      }
      if (full && !cb) { // nur zählen: ganzer Teilbaum
        for (let k = Math.max(z, zMin); k <= zMax; k++) counts[k] += Math.pow(4, k - z);
        return;
      }
      if (z >= zMin) { counts[z]++; if (cb) cb(z, x, y); }
      if (z < zMax) for (let i = 0; i < 4; i++) rec(z + 1, x * 2 + (i & 1), y * 2 + (i >> 1), edges, full);
    })(0, 0, 0, all, false);
    return counts;
  }
  const sum = (c) => Object.values(c).reduce((a, b) => a + b, 0);
  // Douglas-Peucker, Toleranz in Grad (vereinfacht grosse Umrisse wie Kantone)
  function simplify(ring, tol) {
    // geschlossener Ring: Endpunkt weg, am weitesten entfernten Punkt teilen, beide Hälften vereinfachen
    let pts = ring.slice();
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    if (pts.length < 5) return pts;
    let far = 0, fd = -1;
    pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; far = i; } });
    return dp(pts.slice(0, far + 1), tol).concat(dp(pts.slice(far).concat([pts[0]]), tol).slice(1, -1));
  }
  function dp(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let max = 0, idx = -1;
      const [ay, ax] = pts[a], [by, bx] = pts[b];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs(dy * (pts[i][1] - ax) - dx * (pts[i][0] - ay)) / len;
        if (d > max) { max = d; idx = i; }
      }
      if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }

  window.PolOffline = function (api) {
    // api: { map, dialog, button, esc, PFX, rasterUrl, vectorStyle, getLayer, isVector }
    const { map, dialog, esc } = api;
    const AREA_KEY = api.PFX + 'offlineGebiete';
    const VSRC_KEY = api.PFX + 'offlineVektorQuellen';
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    let areas = lsGet(AREA_KEY, []);
    const saveAreas = () => lsSet(AREA_KEY, areas.map((a) => { const c = Object.assign({}, a); delete c._edges; return c; }));
    const hasRaster = () => areas.some((a) => a.luftbild);
    const hasVector = () => areas.some((a) => a.vektor);
    const rasterUrl = (z, x, y) => api.rasterUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const fill = (t, z, x, y) => keyOf(t.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    let job = null; // laufender Download

    const st = document.createElement('style');
    st.textContent =
      '#dialogBox{max-height:calc(100vh - 48px);overflow-y:auto;-webkit-overflow-scrolling:touch}' +
      '.offList{display:flex;flex-direction:column;gap:8px}' +
      '.offItem{display:flex;align-items:center;gap:8px;background:#f1f4f9;border:1px solid #dbe2ee;border-radius:12px;padding:8px 10px}' +
      '.offItem div{flex:1;min-width:0}.offItem b{display:block;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.offItem span{display:block;font-size:12px;color:#555}.offItem .warn{color:#c62828}' +
      '.offItem button{flex:0 0 40px;height:40px;border:0;border-radius:10px;background:#fff;font-size:18px;padding:0}' +
      '.offNote{font-size:13px;color:#555;line-height:1.35}' +
      '.offInput{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:10px 12px;border:1px solid #ccc;border-radius:10px}' +
      '.offRes{display:flex;flex-direction:column;gap:6px}.offRes button{text-align:left;border:0;border-radius:10px;background:#f1f4f9;padding:10px 12px;font:inherit;font-size:15px}' +
      '.offRes button small{display:block;color:#666;font-size:12px}' +
      '.offLevels{display:flex;flex-direction:column;gap:6px}' +
      '.offLevels button{display:flex;justify-content:space-between;gap:8px;text-align:left;border:2px solid transparent;border-radius:10px;background:#eee;padding:8px 10px;font:inherit;font-size:14px}' +
      '.offLevels button small{color:#555;font-size:12px;text-align:right}.offLevels button.active{border-color:#D32F2F;background:#fdecea}' +
      '.offLevels button:disabled{opacity:.4}' +
      '.offChk{display:flex;align-items:center;gap:8px;font-size:15px}.offChk input{width:20px;height:20px}' +
      '.offEst{font-size:14px;background:#f6f6f6;border-radius:10px;padding:8px 10px}.offEst.bad{background:#fdecea;color:#b71c1c}' +
      '#offFrame{position:fixed;z-index:1800;inset:0;pointer-events:none}' +
      '#offFrame .box{position:absolute;left:8%;right:8%;top:16%;bottom:24%;border:3px dashed #D32F2F;border-radius:6px;box-shadow:0 0 0 9999px rgba(0,0,0,.28)}' +
      '#offFrame .bar{position:absolute;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));pointer-events:auto;background:#fff;border-radius:14px;padding:12px;box-shadow:0 4px 18px rgba(0,0,0,.25)}' +
      '#offFrame .bar p{margin:0 0 10px;font-size:14px;color:#333}#offFrame .bar .row{display:flex;gap:8px}#offFrame .bar .btn{flex:1}' +
      '#offFrame .top{position:absolute;left:76px;right:12px;top:calc(12px + env(safe-area-inset-top));text-align:center;color:#fff;font-weight:700;text-shadow:0 1px 3px #000}' +
      '#offBanner{position:fixed;z-index:1700;left:50%;transform:translateX(-50%);top:calc(70px + env(safe-area-inset-top));max-width:calc(100% - 24px);' +
      'background:#1f2a44;color:#fff;border-radius:12px;padding:8px 10px 8px 12px;font-size:13px;display:flex;align-items:center;gap:10px;box-shadow:0 3px 12px rgba(0,0,0,.3)}' +
      '#offBanner .bar{height:4px;background:rgba(255,255,255,.25);border-radius:2px;margin-top:5px;overflow:hidden}#offBanner .bar i{display:block;height:100%;background:#4fc3f7}' +
      '#offBanner button{border:0;border-radius:8px;background:#fff;color:#1f2a44;font-weight:700;padding:6px 10px;font-size:13px}';
    document.head.appendChild(st);

    function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
    const extra = () => document.getElementById('dialogExtra');
    const closeDialog = () => document.getElementById('dialog').classList.remove('open');
    async function storageInfo() {
      try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) }; } catch (e) { return null; }
    }

    // ---------- Übersicht ----------
    function menu() {
      dialog('Offline-Karten', 'Gespeicherte Gebiete gehen auch ohne Internet. Nur speichern, was gebraucht wird, nicht die ganze Schweiz.', [
        { label: '▭  Kartenausschnitt wählen', primary: true, onClick: () => setTimeout(pickFrame) },
        { label: '🏛  Gemeinde oder Kanton', primary: true, onClick: () => setTimeout(pickPlace) },
      ], true);
      document.getElementById('dialogButtons').classList.add('stack');
      const cx = document.querySelector('#dialogButtons .cancel'); if (cx) cx.textContent = 'Schliessen';
      const x = extra();
      if (!areas.length) x.appendChild(el('div', 'offNote', 'Noch kein Gebiet gespeichert.'));
      const list = el('div', 'offList');
      areas.forEach((a) => {
        const it = el('div', 'offItem');
        const parts = [];
        if (a.luftbild) parts.push('Luftbild bis ' + levelName(a.maxZ));
        if (a.vektor) parts.push('Vektor');
        const info = el('div', '', '<b>' + esc(a.name) + '</b><span>' + esc(parts.join(' · ')) + '</span><span>' +
          (a.bytes ? mb(a.bytes) + ' · ' : '') + 'Stand ' + dateStr(a.date) + (a.complete ? '' : ' · <span class="warn" style="display:inline">unvollständig</span>') + '</span>');
        const show = el('button', '', '🔎'); show.title = 'Auf der Karte zeigen';
        show.onclick = () => { closeDialog(); showArea(a); };
        const upd = el('button', '', '↻'); upd.title = 'Aktualisieren';
        upd.onclick = () => updateMenu(a);
        const del = el('button', '', '🗑'); del.title = 'Löschen';
        del.onclick = () => dialog('«' + a.name + '» löschen?', 'Die gespeicherten Kartenbilder dieses Gebiets werden vom Gerät entfernt (ausser andere Gebiete brauchen sie auch).', [
          { label: 'Löschen', danger: true, onClick: () => removeArea(a) },
          { label: 'Abbrechen', onClick: () => setTimeout(menu) },
        ]);
        it.append(info, show, upd, del);
        list.appendChild(it);
      });
      x.appendChild(list);
      const sto = el('div', 'offNote', '');
      x.appendChild(sto);
      storageInfo().then((s) => {
        const own = areas.reduce((n, a) => n + (a.bytes || 0), 0);
        if (s) sto.textContent = (own ? 'Offline-Karten: ' + mb(own) + '. ' : '') + 'Noch frei für diese App: ca. ' + mb(s.free) + '.';
      });
      x.appendChild(el('div', 'offNote', '<b>iPhone:</b> Die App über «Zum Home-Bildschirm» öffnen, sonst kann Safari die Karten nach einigen Tagen ohne Nutzung löschen. ' +
        'Luftbild über der gespeicherten Stufe wird offline vergrössert (unschärfer).'));
      if (job) x.appendChild(el('div', 'offNote', '<b>Es wird gerade ein Gebiet geladen.</b> Neues Gebiet erst danach.'));
      const box = document.getElementById('dialogBox');
      box.insertBefore(x, document.getElementById('dialogButtons'));
    }
    const levelName = (z) => { const l = LEVELS.find((l) => l.z === z); return l ? '«' + l.name + '» (Stufe ' + z + ')' : 'Stufe ' + z; };

    function showArea(a) {
      const pts = a.rings.flat();
      map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
      const shape = L.polygon(a.rings, { color: '#D32F2F', weight: 3, dashArray: '8 6', fill: true, fillOpacity: 0.08, interactive: false }).addTo(map);
      setTimeout(() => map.removeLayer(shape), 5000);
    }

    // ---------- Gebiet wählen: Rahmen auf der Karte ----------
    function pickFrame() {
      if (job) return menu();
      const f = el('div', '', '<div class="box"></div><div class="top">Karte so verschieben und zoomen, dass das Gebiet im Rahmen liegt</div>' +
        '<div class="bar"><p>Alles im roten Rahmen wird gespeichert.</p><div class="row"></div></div>');
      f.id = 'offFrame';
      const r = f.querySelector('.row');
      r.append(api.button('Abbrechen', '', () => { f.remove(); menu(); }), api.button('Übernehmen', 'primary', () => {
        const b = f.querySelector('.box').getBoundingClientRect();
        const c = map.getContainer().getBoundingClientRect();
        const pt = (x, y) => { const ll = map.containerPointToLatLng([x - c.left, y - c.top]); return [+ll.lat.toFixed(5), +ll.lng.toFixed(5)]; };
        const ring = [pt(b.left, b.top), pt(b.right, b.top), pt(b.right, b.bottom), pt(b.left, b.bottom)];
        f.remove();
        const d = new Date();
        options({ name: 'Ausschnitt ' + dateStr(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()), type: 'rahmen', rings: [ring] });
      }));
      document.body.appendChild(f);
    }

    // ---------- Gebiet wählen: Gemeinde oder Kanton ----------
    const SEARCH = 'https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&sr=4326&origins=gg25,kantone&limit=10&searchText=';
    const LAYER = { gg25: 'ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill', kantone: 'ch.swisstopo.swissboundaries3d-kanton-flaeche.fill' };
    function pickPlace() {
      if (job) return menu();
      dialog('Gemeinde oder Kanton', 'Namen eingeben, z. B. «St. Gallen», «Gossau» oder «Appenzell». Mehrere Gemeinden einzeln hinzufügen.', [{ label: 'Zurück', onClick: () => setTimeout(menu) }]);
      const x = extra();
      const inp = el('input', 'offInput'); inp.type = 'search'; inp.placeholder = 'Gemeinde oder Kanton';
      const res = el('div', 'offRes');
      x.append(inp, res);
      let timer = null, seq = 0;
      inp.oninput = () => {
        clearTimeout(timer);
        const q = inp.value.trim();
        if (q.length < 2) { res.innerHTML = ''; return; }
        timer = setTimeout(async () => {
          const my = ++seq;
          try {
            const j = await withTimeout(fetch(SEARCH + encodeURIComponent(q)).then((r) => r.json()), 10000);
            if (my !== seq) return;
            res.innerHTML = '';
            const list = (j.results || []).map((r) => r.attrs).filter((a) => LAYER[a.origin]);
            if (!list.length) res.appendChild(el('div', 'offNote', 'Nichts gefunden.'));
            list.forEach((a) => {
              const name = a.label.replace(/<[^>]+>/g, '').trim();
              const b = el('button', '', esc(name) + '<small>' + (a.origin === 'kantone' ? 'Kanton' : 'Gemeinde') + '</small>');
              b.onclick = () => loadPlace(a, name, b);
              res.appendChild(b);
            });
          } catch (e) { if (my === seq) res.innerHTML = '<div class="offNote">Suche geht nicht (keine Verbindung?).</div>'; }
        }, 300);
      };
      setTimeout(() => inp.focus(), 50);
    }
    async function loadPlace(a, name, btn) {
      btn.disabled = true; btn.querySelector('small').textContent = 'Umriss wird geladen …';
      try {
        const url = 'https://api3.geo.admin.ch/rest/services/api/MapServer/' + LAYER[a.origin] + '/' + encodeURIComponent(a.featureId) + '?geometryFormat=geojson&sr=4326';
        const j = await withTimeout(fetch(url).then((r) => r.json()), 20000);
        const g = (j.feature || j).geometry;
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
        // Kantone stärker vereinfachen (ca. 30 m), Gemeinden ca. 10 m. Randkacheln kommen ohnehin ganz dazu.
        const tol = a.origin === 'kantone' ? 0.0003 : 0.0001;
        const rings = [];
        polys.forEach((p) => p.forEach((ring) => {
          const s = simplify(ring.map((c) => [+c[1].toFixed(5), +c[0].toFixed(5)]), tol);
          if (s.length >= 3) rings.push(s);
        }));
        if (!rings.length) throw new Error('leer');
        closeDialog();
        options({ name: (a.origin === 'kantone' ? 'Kanton ' : '') + name, type: a.origin === 'kantone' ? 'kanton' : 'gemeinde', rings });
      } catch (e) {
        console.warn('Offline-Karte Umriss', e);
        btn.disabled = false; btn.querySelector('small').textContent = 'Umriss konnte nicht geladen werden. Nochmals antippen.';
      }
    }

    // ---------- Optionen: Detailstufe, Luftbild/Vektor, Grösse ----------
    function estimate(area, maxZ, luftbild, vektor) {
      const r = luftbild ? sum(walk(area, MIN_Z, maxZ)) : 0;
      let vt = 0, vb = 0;
      if (vektor) { const c = walk(area, VEC_MIN, VEC_MAX); for (const z in c) { vt += c[z] * 2; vb += c[z] * VEC_KB(+z) * 1000; } }
      const bytes = r * RASTER_KB * 1000 + vb;
      return { raster: r, tiles: r + vt, bytes, secs: (r + vt) / PER_SEC };
    }
    function options(area) {
      showArea(area);
      const counts = {};
      LEVELS.forEach((l) => { counts[l.z] = sum(walk(area, MIN_Z, l.z)); });
      // Standard: feinste Stufe bis ca. 8000 Kacheln (ca. 200 MB), mindestens «Übersicht»
      let maxZ = LEVELS[0].z;
      LEVELS.forEach((l) => { if (l.z <= 18 && counts[l.z] <= 8000) maxZ = l.z; });
      let luftbild = true, vektor = true;
      dialog('Gebiet speichern', '', [
        { label: '⬇️  Herunterladen', primary: true, onClick: () => {
          const est = estimate(area, maxZ, luftbild, vektor);
          if (!luftbild && !vektor) return setTimeout(() => options(area));
          if (est.raster > MAX_TILES) return setTimeout(() => options(area));
          area.name = (nameInp.value.trim() || area.name).slice(0, 60);
          start(Object.assign(area, { id: 'g' + Date.now().toString(36), maxZ, luftbild, vektor, date: Date.now(), complete: false, bytes: 0 }), false);
        } },
        { label: 'Abbrechen', onClick: () => setTimeout(menu) },
      ]);
      const x = extra();
      x.appendChild(el('div', 'optLabel', 'Name'));
      const nameInp = el('input', 'offInput'); nameInp.value = area.name; x.appendChild(nameInp);
      x.appendChild(el('div', 'optLabel', 'Detailstufe Luftbild'));
      const lv = el('div', 'offLevels');
      LEVELS.forEach((l) => {
        const b = el('button', '', '<span><b>' + l.name + '</b> · Stufe ' + l.z + '<br><small style="text-align:left">' + l.hint + '</small></span><small>ca. ' + mb(counts[l.z] * RASTER_KB * 1000) + '</small>');
        if (counts[l.z] > MAX_TILES) { b.disabled = true; b.querySelector('small:last-child').textContent = 'zu gross'; }
        b.onclick = () => { maxZ = l.z; upd(); };
        b.dataset.z = l.z;
        lv.appendChild(b);
      });
      x.appendChild(lv);
      const c1 = el('label', 'offChk', '<input type="checkbox" checked> Luftbild speichern');
      const c2 = el('label', 'offChk', '<input type="checkbox" checked> Vektorkarte speichern (bis Stufe 14, darüber vergrössert)');
      c1.querySelector('input').onchange = (e) => { luftbild = e.target.checked; upd(); };
      c2.querySelector('input').onchange = (e) => { vektor = e.target.checked; upd(); };
      x.append(c1, c2);
      const estEl = el('div', 'offEst');
      x.appendChild(estEl);
      function upd() {
        lv.querySelectorAll('button').forEach((b) => { b.classList.toggle('active', +b.dataset.z === maxZ); b.style.display = luftbild ? '' : 'none'; });
        const e = estimate(area, maxZ, luftbild, vektor);
        const bad = e.raster > MAX_TILES || (!luftbild && !vektor);
        estEl.className = 'offEst' + (bad ? ' bad' : '');
        estEl.innerHTML = !luftbild && !vektor ? 'Bitte Luftbild oder Vektorkarte wählen.'
          : 'ca. <b>' + mb(e.bytes) + '</b> · ' + fmt(e.tiles) + ' Kartenstücke · Dauer ca. ' + Math.max(1, Math.round(e.secs / 60)) + ' Min. (je nach Verbindung)' +
            (e.raster > MAX_TILES ? '<br>Zu gross für diese Stufe. Gröbere Stufe oder kleineres Gebiet wählen.' : '') +
            (e.bytes > 300e6 ? '<br>Gross: besser im WLAN laden.' : '');
        storageInfo().then((s) => { if (s && s.free && e.bytes > s.free * 0.8) { estEl.className = 'offEst bad'; estEl.innerHTML += '<br>Zu wenig Speicher frei auf dem Gerät (ca. ' + mb(s.free) + ').'; } });
      }
      upd();
    }

    function updateMenu(a) {
      if (job) return menu();
      dialog('«' + a.name + '» aktualisieren', 'Stand vom ' + dateStr(a.date) + '. «Fehlendes ergänzen» lädt nur, was noch nicht gespeichert ist (z. B. nach einem Abbruch). «Alles neu laden» holt neue Luftbilder und Karten.', [
        { label: 'Fehlendes ergänzen', primary: true, onClick: () => start(a, false) },
        { label: 'Alles neu laden', primary: true, onClick: () => start(a, true) },
        { label: 'Zurück', onClick: () => setTimeout(menu) },
      ]);
      document.getElementById('dialogButtons').classList.add('stack');
    }

    // ---------- Herunterladen ----------
    async function vectorMeta() {
      // Stil, Quellen (tiles.json), Symbole und Schriften der Vektorkarte; Kachel-Vorlagen merken
      const urls = [api.vectorStyle];
      const style = await fetch(api.vectorStyle).then((r) => r.json());
      const templates = [];
      for (const k in style.sources) {
        const s = style.sources[k];
        if (s.type !== 'vector') continue;
        let tiles = s.tiles;
        if (s.url) { urls.push(s.url); const tj = await fetch(s.url).then((r) => r.json()); tiles = tj.tiles; }
        if (tiles && tiles[0]) templates.push(tiles[0]);
      }
      const sprites = Array.isArray(style.sprite) ? style.sprite.map((s) => s.url) : style.sprite ? [style.sprite] : [];
      sprites.forEach((s) => ['.json', '.png', '@2x.json', '@2x.png'].forEach((e) => urls.push(s + e)));
      const stacks = new Set();
      const collect = (v) => {
        if (!Array.isArray(v)) return;
        if (v[0] === 'literal' && Array.isArray(v[1])) { stacks.add(v[1].join(',')); return; }
        if (v.length && v.every((s) => typeof s === 'string') && !/^(match|case|get|coalesce|step|interpolate)$/.test(v[0])) { stacks.add(v.join(',')); return; }
        v.forEach(collect);
      };
      (style.layers || []).forEach((l) => l.layout && collect(l.layout['text-font']));
      if (style.glyphs) stacks.forEach((f) => ['0-255', '256-511', '8192-8447'].forEach((r) => urls.push(style.glyphs.replace('{fontstack}', f).replace('{range}', r))));
      lsSet(VSRC_KEY, templates);
      return { urls, templates };
    }
    function* tileUrls(a, templates) {
      const list = [];
      if (a.luftbild) walk(a, MIN_Z, a.maxZ, (z, x, y) => list.push(rasterUrl(z, x, y)));
      if (a.vektor) walk(a, VEC_MIN, VEC_MAX, (z, x, y) => templates.forEach((t) => list.push(fill(t, z, x, y))));
      yield* list;
    }

    let wake = null;
    async function start(a, force) {
      if (job) return;
      if (!areas.includes(a)) { areas.push(a); saveAreas(); }
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
      try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) {}
      job = { area: a, stop: false, done: 0, total: 0, failed: 0, bytes: 0, t0: Date.now() };
      banner();
      const cache = await caches.open(CACHE);
      let list = [];
      try {
        let templates = lsGet(VSRC_KEY, []);
        if (a.vektor) {
          const meta = await vectorMeta();
          templates = meta.templates;
          for (const u of meta.urls) {
            try { const r = await fetch(u); if (r.ok) await cache.put(keyOf(u), r); } catch (e) {}
          }
        }
        list = Array.from(tileUrls(a, templates));
      } catch (e) {
        job = null; banner(); releaseWake();
        dialog('Laden geht nicht', 'Die Karteninformationen konnten nicht geladen werden. Besteht eine Internetverbindung?', [{ label: 'OK', primary: true }]);
        return;
      }
      job.total = list.length;
      let next = 0, lastTick = Date.now(), inTick = 0;
      const worker = async () => {
        while (!job.stop && next < list.length) {
          const url = list[next++];
          // Bremse: höchstens PER_SEC Anfragen pro Sekunde (Fair Use geo.admin.ch)
          if (Date.now() - lastTick >= 1000) { lastTick = Date.now(); inTick = 0; }
          if (++inTick > PER_SEC) { await sleep(1000 - (Date.now() - lastTick) + 5); }
          try {
            if (!force) { const hit = await cache.match(url); if (hit) { job.done++; job.bytes += +(hit.headers.get('content-length') || 0) || RASTER_KB * 1000; continue; } }
            let r = null;
            for (let i = 0; i < 2 && !r; i++) { try { r = await withTimeout(fetch(url, { cache: force ? 'reload' : 'default' }), 20000); } catch (e) { await sleep(800); } }
            if (r && r.ok) {
              const blob = await r.blob();
              job.bytes += blob.size;
              await cache.put(url, new Response(blob, { headers: { 'Content-Type': r.headers.get('content-type') || '', 'Content-Length': String(blob.size) } }));
            } else if (!r || (r.status !== 404 && r.status !== 204 && r.status !== 400)) job.failed++;
          } catch (e) {
            job.failed++;
            if (e && e.name === 'QuotaExceededError') { job.stop = true; job.quota = true; }
          }
          job.done++;
        }
      };
      const tick = setInterval(banner, 500);
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      clearInterval(tick);
      const stopped = job.stop, failed = job.failed, quota = job.quota;
      a.bytes = Math.round(job.bytes);
      a.complete = !stopped && failed === 0;
      if (force && !stopped) a.date = Date.now();
      saveAreas();
      job = null; banner(); releaseWake();
      if (api.onChange) api.onChange();
      const msg = quota ? 'Der Speicher auf dem Gerät ist voll. Es ist nur ein Teil gespeichert. Ein kleineres Gebiet oder eine gröbere Stufe wählen.'
        : stopped ? 'Abgebrochen. Was schon geladen ist, bleibt gespeichert. Unter Offline-Karten › ↻ › «Fehlendes ergänzen» weiterladen.'
        : failed ? fmt(failed) + ' Kartenstücke konnten nicht geladen werden. Unter Offline-Karten › ↻ › «Fehlendes ergänzen» nochmals versuchen.'
        : '«' + a.name + '» ist gespeichert (' + mb(a.bytes) + ') und geht jetzt auch ohne Internet.';
      dialog(stopped || failed || quota ? 'Offline-Karte unvollständig' : 'Offline-Karte gespeichert', msg, [{ label: 'OK', primary: true }]);
    }
    function releaseWake() { try { if (wake) wake.release(); } catch (e) {} wake = null; }
    document.addEventListener('visibilitychange', async () => {
      if (job && document.visibilityState === 'visible' && navigator.wakeLock) try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}
    });

    function banner() {
      let b = document.getElementById('offBanner');
      if (!job) { if (b) b.remove(); return; }
      if (!b) {
        b = el('div', '', '<div style="flex:1;min-width:0"><div class="t"></div><div class="bar"><i></i></div></div>');
        b.id = 'offBanner';
        const stop = el('button', '', 'Stopp');
        stop.onclick = () => { if (job) job.stop = true; };
        b.appendChild(stop);
        document.body.appendChild(b);
      }
      const p = job.total ? job.done / job.total : 0;
      const el2 = (Date.now() - job.t0) / 1000;
      const rest = p > 0.02 ? Math.round(el2 / p * (1 - p) / 60) : null;
      b.querySelector('.t').textContent = job.total
        ? '⬇️ «' + job.area.name + '»: ' + Math.floor(p * 100) + ' % · ' + mb(job.bytes) + (rest != null ? ' · noch ca. ' + Math.max(1, rest) + ' Min.' : '')
        : '⬇️ «' + job.area.name + '» wird vorbereitet …';
      b.querySelector('.bar i').style.width = (p * 100).toFixed(1) + '%';
    }

    // ---------- Löschen ----------
    async function removeArea(a) {
      areas = areas.filter((x) => x !== a);
      saveAreas();
      if (api.onChange) api.onChange();
      const note = el('div', '', '<div style="flex:1">🗑 Offline-Karte wird gelöscht …</div>'); note.id = 'offBanner';
      document.body.appendChild(note);
      try { await prune(); } catch (e) {}
      note.remove();
      menu();
    }
    async function prune() {
      const cache = await caches.open(CACHE);
      if (!areas.length) { await caches.delete(CACHE); return; }
      const need = new Set();
      const templates = lsGet(VSRC_KEY, []);
      areas.forEach((a) => { for (const u of tileUrls(a, templates)) need.add(u); });
      const keys = await cache.keys();
      const vec = hasVector();
      for (const k of keys) {
        const u = k.url;
        const isTile = u.startsWith(api.rasterUrl.split('{z}')[0]) || /\/tiles\/.+\/\d+\/\d+\/\d+\.pbf$/.test(u);
        if (isTile ? !need.has(u) : !vec) await cache.delete(k);
      }
    }

    // ---------- Vektorkarte: eigenes Protokoll «polkarte://» ----------
    // MapLibre lädt Kacheln im Worker, den ein Service Worker auf dem iPhone nicht sicher sieht.
    // Anfragen mit eigenem Protokoll schickt MapLibre an diese Seite: zuerst Cache, sonst Internet.
    let proto = false;
    function transformRequest(url) {
      if (!hasVector() || !/^https:\/\/vectortiles\d?\.geo\.admin\.ch\//.test(url)) return undefined;
      if (!proto && window.maplibregl && maplibregl.addProtocol) {
        proto = true;
        maplibregl.addProtocol('polkarte', async (params, ctl) => {
          const real = params.url.replace(/^polkarte:\/\//, 'https://');
          const key = keyOf(real);
          const tile = /\/tiles\/.+\.pbf$/.test(key);
          const cache = await caches.open(CACHE);
          const out = async (r) => {
            if (params.type === 'json') return { data: await r.json() };
            if (params.type === 'string') return { data: await r.text() };
            return { data: await r.arrayBuffer() };
          };
          if (tile) { const hit = await cache.match(key); if (hit) return out(hit); }
          try {
            const r = await withTimeout(fetch(real, { signal: ctl && ctl.signal }), tile ? 20000 : 6000);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            // Stil/Symbole/Schriften: neue Version auch für offline merken
            if (!tile && await cache.match(key)) cache.put(key, r.clone());
            return out(r);
          } catch (e) {
            const hit = await cache.match(key);
            if (hit) return out(hit);
            throw e;
          }
        });
      }
      return proto ? { url: url.replace(/^https:\/\//, 'polkarte://') } : undefined;
    }

    // ---------- Luftbild offline über der gespeicherten Stufe: gröbere Stufe vergrössern ----------
    let probe = null, probeAt = 0, lowered = null;
    function online() {
      if (navigator.onLine === false) return Promise.resolve(false);
      if (probe && Date.now() - probeAt < 15000) return probe;
      probeAt = Date.now();
      return (probe = withTimeout(fetch(api.vectorStyle, { cache: 'no-store', mode: 'cors' }), 5000).then((r) => r.ok, () => false));
    }
    async function onTileError(layer, c, fallback) {
      if (!hasRaster() || !c) return fallback();
      try {
        const cache = await caches.open(CACHE);
        if (await cache.match(rasterUrl(c.z, c.x, c.y))) return fallback();
        let best = null;
        for (let z = c.z - 1; z >= MIN_Z && best == null; z--) {
          const s = c.z - z;
          if (await cache.match(rasterUrl(z, c.x >> s, c.y >> s))) best = z;
        }
        if (best == null || await online()) return fallback();
        if (layer !== api.getLayer()) return;
        if (layer.options.maxNativeZoom > best) {
          if (!lowered) lowered = { layer, z: layer.options.maxNativeZoom };
          layer.options.maxNativeZoom = best;
          layer.redraw();
        }
      } catch (e) { fallback(); }
    }
    function restore() {
      if (!lowered) return;
      const l = lowered; lowered = null;
      if (l.layer === api.getLayer()) { l.layer.options.maxNativeZoom = l.z; l.layer.redraw(); }
    }
    window.addEventListener('online', restore);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && lowered) online().then((on) => on && restore()); });

    return { menu, transformRequest, onTileError, areas: () => areas, _walk: walk, _estimate: estimate };
  };
})();
