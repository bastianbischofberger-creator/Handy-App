/* Hintergrund der Startseite (Bastian 24.12.2026): Landschaft am Bodensee, die sich ändert nach
   - Tageszeit: Himmel, Sonne und Mond nach dem echten Sonnen-/Mondstand am Startort (Einstellungen › Plattform), Sterne in der Nacht, Licht in den Häusern
   - Jahreszeit: Wiesen, Bäume und Berge (Schnee im Winter, Blüten im Frühling, Glühwürmchen in Sommernächten, Laub im Herbst)
   - Feiertag/Anlass: Advent, Samichlaus, Weihnachten, Silvester, Neujahr, Fasnacht, Ostern, 1. August, Halloween und weitere (nur Name)
   Nur Zeichnung (SVG + CSS), keine Bilder aus dem Internet, läuft offline. Nur auf diesem Gerät abschaltbar: localStorage «fw-hintergrund» = 'aus'.
   Einbinden am Ende von <body>:  <script src="../shared/fwhintergrund.js?v=1"></script>
   Optional ein Element mit id="hgInfo": dort steht «Hintergrund: Heiligabend, Abend · Ändern» (öffnet Auswahl + Vorschau). */
(function () {
  'use strict';
  const KEY = 'fw-hintergrund';
  const R = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(lerp(v, hex(b)[i], clamp(t, 0, 1))).toString(16).padStart(2, '0')).join('');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Sonne und Mond (vereinfachte astronomische Formeln, genau genug fürs Bild) ---------- */
  function ort() {
    try { const h = window.FWPlattform && FWPlattform.home && FWPlattform.home([47.4655, 9.5905]); if (h && isFinite(h[0])) return h; } catch (e) {}
    return [47.4655, 9.5905];
  }
  function altAz(ra, dec, d, lat, lon) {
    const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
    const H = (gmst * 15 + lon) * R - ra;
    const alt = Math.asin(Math.sin(lat * R) * Math.sin(dec) + Math.cos(lat * R) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat * R) - Math.tan(dec) * Math.cos(lat * R)); // 0 = Süden, + = Westen
    return { alt: alt / R, az: az / R };
  }
  const eps = d => (23.439 - 0.00000036 * d) * R;
  function sonne(date, lat, lon) {
    const d = date / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, e = eps(d);
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    return Object.assign(altAz(ra, dec, d, lat, lon), { lon: L });
  }
  function mond(date, lat, lon, sunLon) {
    const d = date / 86400000 - 10957.5;
    const L = (218.316 + 13.176396 * d) * R, M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.229350 * d) * R;
    const l = L + 6.289 * R * Math.sin(M), b = 5.128 * R * Math.sin(F), e = eps(d);
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const el = (((l - sunLon) / R) % 360 + 360) % 360;   // 0 Neumond, 180 Vollmond
    return Object.assign(altAz(ra, dec, d, lat, lon), { k: (1 - Math.cos(el * R)) / 2, zu: el < 180 });
  }
  /* Sonnenaufgang/-untergang eines Tages (in 5-Minuten-Schritten gesucht) */
  function sonnenzeiten(tag, lat, lon) {
    const t0 = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate()).getTime();
    let auf = null, unter = null, prev = sonne(t0, lat, lon).alt;
    for (let m = 5; m <= 1440; m += 5) {
      const a = sonne(t0 + m * 60000, lat, lon).alt;
      if (prev < -0.8 && a >= -0.8 && auf == null) auf = t0 + m * 60000;
      if (prev >= -0.8 && a < -0.8) unter = t0 + m * 60000;
      prev = a;
    }
    return { auf: auf || t0 + 7 * 36e5, unter: unter || t0 + 17 * 36e5 };
  }

  /* ---------- Feiertage und Anlässe (Schweiz, Kanton St. Gallen) ---------- */
  function ostern(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31);
    return new Date(y, mo - 1, ((h + l - 7 * m + 114) % 31) + 1);
  }
  const tage = (a, b) => Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 864e5);
  function nterSonntag(y, mo, n) { const d = new Date(y, mo, 1); d.setDate(1 + (7 - d.getDay()) % 7 + 7 * (n - 1)); return d; }
  function anlass(dt) {
    const y = dt.getFullYear(), mo = dt.getMonth() + 1, t = dt.getDate(), h = dt.getHours();
    const o = tage(dt, ostern(y));
    const advent1 = new Date(y, 11, 25); advent1.setDate(25 - (advent1.getDay() || 7) - 21);
    if (mo === 12 && t === 31) return { id: 'silvester', name: 'Silvester' };
    if (mo === 1 && t <= 2) return { id: 'neujahr', name: t === 1 ? 'Neujahr' : 'Berchtoldstag' };
    if (mo === 12 && t >= 24 && t <= 26) return { id: 'weihnachten', name: t === 24 ? 'Heiligabend' : t === 25 ? 'Weihnachten' : 'Stephanstag' };
    if (mo === 12 && t === 6) return { id: 'samichlaus', name: 'Samichlaus' };
    if (tage(dt, advent1) >= 0 && mo === 12 && t <= 23 || tage(dt, advent1) >= 0 && mo === 11) {
      const w = Math.floor(tage(dt, advent1) / 7) + 1;
      return { id: 'advent', name: w + '. Advent' + (w === 1 ? 'swoche' : 'swoche') };
    }
    if (o >= -52 && o <= -46) return { id: 'fasnacht', name: o === -52 ? 'Schmutziger Donnerstag' : o === -46 ? 'Aschermittwoch' : 'Fasnacht' };
    if (o >= -2 && o <= 1) return { id: 'ostern', name: ['Karfreitag', 'Karsamstag', 'Ostern', 'Ostermontag'][o + 2] };
    if (mo === 8 && t === 1 || mo === 7 && t === 31 && h >= 18) return { id: 'bundesfeier', name: '1. August' };
    if (mo === 10 && t === 31) return { id: 'halloween', name: 'Halloween' };
    if (mo === 5 && t === 4) return { id: 'florian', name: 'Florianstag (Schutzpatron der Feuerwehr)' };
    if (o === 39) return { id: '', name: 'Auffahrt' };
    if (o === 49 || o === 50) return { id: '', name: o === 49 ? 'Pfingsten' : 'Pfingstmontag' };
    if (mo === 11 && t === 1) return { id: '', name: 'Allerheiligen' };
    if (tage(dt, nterSonntag(y, 8, 3)) === 0) return { id: '', name: 'Eidg. Dank-, Buss- und Bettag' };
    if (tage(dt, nterSonntag(y, 4, 2)) === 0) return { id: '', name: 'Muttertag' };
    if (mo === 2 && t === 14) return { id: '', name: 'Valentinstag' };
    return { id: '', name: '' };
  }
  const jahreszeit = dt => ['winter', 'winter', 'fruehling', 'fruehling', 'fruehling', 'sommer', 'sommer', 'sommer', 'herbst', 'herbst', 'herbst', 'winter'][dt.getMonth()];
  const JZ_NAME = { winter: 'Winter', fruehling: 'Frühling', sommer: 'Sommer', herbst: 'Herbst' };

  /* ---------- Farben ---------- */
  // Himmel nach Sonnenhöhe: [Höhe, oben, unten]
  const HIMMEL = [[-18, '#070b1c', '#141c36'], [-10, '#0d1633', '#2a2f57'], [-5, '#1f2b5c', '#a3586a'], [-1, '#3b5590', '#f08a5d'],
    [3, '#5b82bd', '#f7b979'], [10, '#6aa2d8', '#f1dfbf'], [25, '#5a9ad6', '#d4eaf9'], [60, '#4f92d2', '#cbe6fb']];
  function himmel(alt) {
    for (let i = 1; i < HIMMEL.length; i++) if (alt <= HIMMEL[i][0] || i === HIMMEL.length - 1) {
      const a = HIMMEL[i - 1], b = HIMMEL[i], t = clamp((alt - a[0]) / (b[0] - a[0]), 0, 1);
      return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
    }
  }
  const LAND = {
    winter: { berg: '#9fb3c8', huegel: '#c9d6e0', wiese: '#eef3f7', nah: '#e3eaf0', baum: '#3f5b52', laub: '#8a7f73', schnee: 1 },
    fruehling: { berg: '#8ea6c2', huegel: '#86b56b', wiese: '#a5d27c', nah: '#8cc265', baum: '#2f6b3f', laub: '#f4c6d6', schnee: .6 },
    sommer: { berg: '#86a0bf', huegel: '#5f9a4f', wiese: '#7dbb57', nah: '#66a645', baum: '#2a5e33', laub: '#3f8a3a', schnee: .2 },
    herbst: { berg: '#8f9fb6', huegel: '#9a9a52', wiese: '#b4a85a', nah: '#a09447', baum: '#3a5a3a', laub: '#d9822b', schnee: .4 }
  };

  /* ---------- Zufall mit festem Startwert (Bild bleibt beim Neuzeichnen gleich) ---------- */
  function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  /* ---------- Zeichnen ---------- */
  function szene(dt, W) {
    const [lat, lon] = ort();
    const s = sonne(+dt, lat, lon), m = mond(+dt, lat, lon, s.lon);
    const jz = jahreszeit(dt), an = anlass(dt), id = an.id;
    const winterlich = jz === 'winter' || id === 'weihnachten' || id === 'advent' || id === 'samichlaus' || id === 'silvester' || id === 'neujahr';
    const P = Object.assign({}, LAND[winterlich ? 'winter' : jz]);
    const nacht = clamp((2 - s.alt) / 12, 0, 1), daemm = clamp(1 - Math.abs(s.alt - 1) / 7, 0, 1);
    const NB = '#0e1729';
    const dunkel = c => mix(mix(c, '#e7955f', daemm * .25), NB, nacht * .78);
    const [h1, h2] = himmel(s.alt);
    const HY = 780;                                     // Horizont (viewBox-Höhe 1000)
    const X = az => W / 2 + az * (W / 2.6) / 90;        // Himmelsrichtung → x (Süden in der Mitte)
    const Y = alt => HY - 40 - alt * 11;
    const r = rnd(7);
    const o = [];
    o.push(`<defs><linearGradient id="hgS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${h1}"/><stop offset=".78" stop-color="${h2}"/></linearGradient>
      <radialGradient id="hgG"><stop offset="0" stop-color="#fff6d0" stop-opacity=".9"/><stop offset=".35" stop-color="#ffd27a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
      <radialGradient id="hgF"><stop offset="0" stop-color="#ffcf4d"/><stop offset=".5" stop-color="#ff7a1a" stop-opacity=".8"/><stop offset="1" stop-color="#ff4a00" stop-opacity="0"/></radialGradient>
      <linearGradient id="hgL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dunkel(mix(h2, '#4d7fa8', .45))}"/><stop offset="1" stop-color="${dunkel(mix(h1, '#2f5f86', .5))}"/></linearGradient></defs>`);
    o.push(`<rect width="${W}" height="1000" fill="url(#hgS)"/>`);
    // Sterne
    const st = clamp((-s.alt - 4) / 8, 0, 1);
    if (st > 0) {
      let g = '';
      for (let i = 0; i < Math.round(W / 9); i++) {
        const x = r() * W, y = r() * 600, rr = r() < .1 ? 1.9 : .9 + r() * .8;
        g += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rr.toFixed(1)}"${i % 4 === 0 ? ` class="hg-tw" style="animation-delay:-${(r() * 4).toFixed(1)}s"` : ''}/>`;
      }
      o.push(`<g fill="#fff" opacity="${(st * .9).toFixed(2)}">${g}</g>`);
    }
    // Mond
    if (m.alt > -3 && m.k > .03) {
      const cx = X(clamp(m.az, -130, 130)), cy = Y(m.alt), mr = 30, rx = mr * Math.abs(1 - 2 * m.k), z = m.zu;
      const sw1 = z ? 1 : 0, sw2 = m.k < .5 ? (z ? 0 : 1) : (z ? 1 : 0);
      o.push(`<g opacity="${(.35 + nacht * .65).toFixed(2)}"><circle cx="${cx}" cy="${cy}" r="${mr + 30}" fill="#dfe8ff" opacity=".12"/><circle cx="${cx}" cy="${cy}" r="${mr}" fill="#fff" opacity=".1"/>
        <path d="M${cx} ${cy - mr}A${mr} ${mr} 0 0 ${sw1} ${cx} ${cy + mr}A${rx.toFixed(1)} ${mr} 0 0 ${sw2} ${cx} ${cy - mr}Z" fill="#f4f1e4"/></g>`);
    }
    // Sonne
    if (s.alt > -4) {
      const cx = X(s.az), cy = Y(s.alt), col = mix('#ff9a4a', '#fff3c4', clamp(s.alt / 20, 0, 1));
      o.push(`<circle cx="${cx}" cy="${cy}" r="170" fill="url(#hgG)"/><circle cx="${cx}" cy="${cy}" r="44" fill="${col}"/>`);
    }
    // Feuerwerk (Silvester, Neujahrsnacht, 1. August) in der Nacht
    if ((id === 'silvester' && (dt.getHours() >= 17 || nacht > .6)) || (id === 'neujahr' && dt.getDate() === 1 && dt.getHours() < 6) || (id === 'bundesfeier' && nacht > .5)) {
      const farben = id === 'bundesfeier' ? ['#ff3b3b', '#ffffff', '#ff6b6b', '#ffe8e8'] : ['#ffd23f', '#ff5e8a', '#5ee0ff', '#9dff7a', '#ffffff', '#c58cff'];
      for (let i = 0; i < 7; i++) {
        const cx = (.12 + .76 * r()) * W, cy = 140 + r() * 300, col = farben[i % farben.length], n = 14, rr = 50 + r() * 45;
        let g = '';
        for (let k = 0; k < n; k++) { const a = k / n * 2 * Math.PI; g += `<line x1="0" y1="0" x2="${(Math.cos(a) * rr).toFixed(0)}" y2="${(Math.sin(a) * rr).toFixed(0)}"/><circle cx="${(Math.cos(a) * rr * 1.08).toFixed(0)}" cy="${(Math.sin(a) * rr * 1.08).toFixed(0)}" r="3.2" fill="${col}" stroke="none"/>`; }
        o.push(`<g transform="translate(${cx.toFixed(0)} ${cy.toFixed(0)})"><g class="hg-fw" style="animation-delay:-${(i * .9 + r()).toFixed(1)}s;animation-duration:${(5 + r() * 2).toFixed(1)}s" stroke="${col}" stroke-width="2.4" stroke-linecap="round">${g}</g></g>`);
      }
    }
    // Berge (Alpstein / Vorarlberg) mit Schnee
    let berg = `M0 ${HY}`, gipfel = [];
    for (let x = 0, i = 0; x <= W + 120; x += 90 + r() * 110, i++) { const y = HY - 90 - r() * 150 - (x > W * .55 && x < W * .85 ? 60 : 0); berg += `L${x.toFixed(0)} ${y.toFixed(0)}`; gipfel.push([x, y]); }
    berg += `L${W} ${HY}Z`;
    o.push(`<path d="${berg}" fill="${dunkel(P.berg)}"/>`);
    if (P.schnee > 0) {
      let sn = '';
      for (let i = 1; i < gipfel.length - 1; i++) {
        const [x, y] = gipfel[i], [xa, ya] = gipfel[i - 1], [xb, yb] = gipfel[i + 1], tl = (HY - 90 - y) < 0 ? .0 : 0;
        if (y > HY - 150 && P.schnee < 1) continue;
        const f = .32 * P.schnee + tl;
        sn += `M${lerp(x, xa, f).toFixed(0)} ${lerp(y, ya, f).toFixed(0)}L${x.toFixed(0)} ${y.toFixed(0)}L${lerp(x, xb, f).toFixed(0)} ${lerp(y, yb, f).toFixed(0)}L${(x + 6).toFixed(0)} ${(lerp(y, yb, f * .7) + 8).toFixed(0)}L${(x - 10).toFixed(0)} ${(lerp(y, ya, f * .5) + 12).toFixed(0)}Z`;
      }
      o.push(`<path d="${sn}" fill="${dunkel('#f6f9fc')}"/>`);
    }
    // Bodensee
    o.push(`<rect x="0" y="${HY - 6}" width="${W}" height="70" fill="url(#hgL)"/>`);
    if (s.alt > -4) o.push(`<ellipse cx="${X(s.az)}" cy="${HY + 22}" rx="90" ry="16" fill="#ffe2a8" opacity="${(.3 * (1 - nacht * .7)).toFixed(2)}" class="hg-gl"/>`);
    else if (m.alt > 0) o.push(`<ellipse cx="${X(clamp(m.az, -130, 130))}" cy="${HY + 22}" rx="45" ry="10" fill="#f4f1e4" opacity=".2" class="hg-gl"/>`);
    // Hügel (Appenzeller Vorderland) und Vordergrund
    const welle = (y0, amp, per, ph) => { let d = `M0 1000L0 ${y0}`; for (let x = 0; x <= W + 40; x += 40) d += `L${x} ${(y0 + Math.sin(x / per + ph) * amp + Math.sin(x / (per * .37) + ph * 2) * amp * .3).toFixed(0)}`; return d + `L${W} 1000Z`; };
    o.push(`<path d="${welle(HY + 70, 26, 210, 1.3)}" fill="${dunkel(P.huegel)}"/>`);
    o.push(`<path d="${welle(HY + 118, 18, 260, 4.1)}" fill="${dunkel(P.wiese)}"/>`);
    const bodenY = x => HY + 160 + Math.sin(x / 330 + 2) * 14;
    o.push(`<path d="${(() => { let d = `M0 1000L0 ${bodenY(0)}`; for (let x = 0; x <= W + 40; x += 40) d += `L${x} ${bodenY(x).toFixed(0)}`; return d + `L${W} 1000Z`; })()}" fill="${dunkel(P.nah)}"/>`);
    // Bäume auf dem mittleren Hügel
    const hy = x => HY + 118 + Math.sin(x / 260 + 4.1) * 18 + Math.sin(x / 96.2 + 8.2) * 5.4;
    let baeume = '';
    for (let x = 30; x < W; x += 50 + r() * 140) {
      const y = hy(x) + 2, hh = 26 + r() * 24;
      if (r() < .55) baeume += `<path d="M${x.toFixed(0)} ${(y - hh).toFixed(0)}L${(x + hh * .32).toFixed(0)} ${y.toFixed(0)}L${(x - hh * .32).toFixed(0)} ${y.toFixed(0)}Z" fill="${dunkel(P.baum)}"/>${winterlich ? `<path d="M${x.toFixed(0)} ${(y - hh).toFixed(0)}L${(x + hh * .12).toFixed(0)} ${(y - hh * .62).toFixed(0)}L${(x - hh * .12).toFixed(0)} ${(y - hh * .62).toFixed(0)}Z" fill="${dunkel('#f6f9fc')}"/>` : ''}`;
      else baeume += `<rect x="${(x - 2).toFixed(0)}" y="${(y - hh * .45).toFixed(0)}" width="4" height="${(hh * .45).toFixed(0)}" fill="${dunkel('#5a4632')}"/>${winterlich ? '' : `<circle cx="${x.toFixed(0)}" cy="${(y - hh * .6).toFixed(0)}" r="${(hh * .34).toFixed(0)}" fill="${dunkel(P.laub === '#f4c6d6' ? '#e9a9c0' : P.laub)}"/>`}`;
    }
    o.push(baeume);
    // Häuser (Dorf) im Vordergrund – nachts mit Licht
    const hausX = [.08, .15, .22, .7, .78, .86, .93].map(f => f * W);
    let haeuser = '';
    hausX.forEach((x, i) => {
      const w = 46 + (i % 3) * 12, hh = 34 + (i % 2) * 10, y = bodenY(x) + 6, wand = dunkel(['#efe6d6', '#e8d9c4', '#f2ede4'][i % 3]), dach = dunkel(['#a2483a', '#8a3c31', '#6d4c3d'][i % 3]);
      const licht = nacht > .4 && (i * 37 + dt.getHours()) % 5 !== 0;
      haeuser += `<rect x="${x - w / 2}" y="${y - hh}" width="${w}" height="${hh + 40}" fill="${wand}"/><path d="M${x - w / 2 - 6} ${y - hh}L${x} ${y - hh - 26}L${x + w / 2 + 6} ${y - hh}Z" fill="${dach}"/>`;
      if (winterlich) haeuser += `<path d="M${x - w / 2 - 6} ${y - hh}L${x} ${y - hh - 26}L${x + w / 2 + 6} ${y - hh}L${x + w / 2} ${y - hh + 4}L${x} ${y - hh - 19}L${x - w / 2} ${y - hh + 4}Z" fill="${dunkel('#f8fbfd')}"/>`;
      [-.25, .25].forEach(f => { haeuser += `<rect x="${x + f * w - 6}" y="${y - hh + 10}" width="12" height="12" fill="${licht ? '#ffd77a' : dunkel('#6d7f8f')}"/>`; });
      // Advent/Weihnachten: Lichterkette am Dach
      if (id === 'advent' || id === 'samichlaus' || id === 'weihnachten') for (let k = 0; k <= 6; k++) {
        const t = k / 6, lx = lerp(x - w / 2 - 6, x + w / 2 + 6, t), ly = y - hh - 26 * (1 - Math.abs(t - .5) * 2) + 3;
        haeuser += `<circle cx="${lx.toFixed(0)}" cy="${ly.toFixed(0)}" r="3" fill="${['#ffd23f', '#ff5e5e', '#7de37d', '#6fc8ff'][(k + i) % 4]}" class="hg-tw" style="animation-delay:-${((k + i) * .37).toFixed(2)}s"/>`;
      }
      if (id === 'bundesfeier' && i % 3 === 1) haeuser += `<line x1="${x + w / 2 - 4}" y1="${y - hh}" x2="${x + w / 2 - 4}" y2="${y - hh - 58}" stroke="${dunkel('#555')}" stroke-width="2.5"/><g transform="translate(${x + w / 2 - 4} ${y - hh - 58})" class="hg-fl"><rect width="28" height="28" fill="#e3001b"/><path d="M11.5 5h5v6.5H23v5h-6.5V23h-5v-6.5H5v-5h6.5Z" fill="#fff"/></g>`;
      if (id === 'fasnacht' && i < 3) for (let k = 0; k < 6; k++) { const lx = x - w / 2 + k * w / 6; haeuser += `<path d="M${lx} ${y - hh}l${w / 12} 12l${w / 12} -12Z" fill="${['#ff3b3b', '#ffd23f', '#3bb3ff', '#7de37d'][(k + i) % 4]}"/>`; }
      if (id === 'florian' && i === 4) haeuser += `<line x1="${x}" y1="${y - hh - 26}" x2="${x}" y2="${y - hh - 70}" stroke="${dunkel('#555')}" stroke-width="2.5"/><path d="M${x} ${y - hh - 70}l34 9l-34 9Z" fill="#c8102e"/>`;
    });
    o.push(haeuser);
    // Weihnachtsbaum
    if (id === 'weihnachten') {
      const x = W * .62, y = bodenY(x) + 14, hh = 150;
      let g = `<rect x="${x - 7}" y="${y - 22}" width="14" height="24" fill="${dunkel('#5a3b22')}"/>`;
      [[0, 1], [.28, .78], [.52, .56]].forEach(([f, b]) => { g += `<path d="M${x} ${y - hh + f * 0 - (1 - f) * 0 - hh * .0 + f * 30}L${x + 64 * b} ${y - 18 - f * hh * .55}L${x - 64 * b} ${y - 18 - f * hh * .55}Z" fill="${dunkel('#1f6b3a')}"/>`; });
      g += `<path d="M${x} ${y - hh - 20}l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z" fill="#ffd23f" class="hg-tw"/>`;
      const rr = rnd(24);
      for (let k = 0; k < 22; k++) { const t = rr(), yy = y - 26 - t * (hh - 30), half = 60 * (1 - t * .85); g += `<circle cx="${(x + (rr() * 2 - 1) * half * .85).toFixed(0)}" cy="${yy.toFixed(0)}" r="3.4" fill="${['#ffd23f', '#ff4d4d', '#ffffff', '#ffb0d0'][k % 4]}" class="hg-tw" style="animation-delay:-${(k * .29).toFixed(2)}s"/>`; }
      o.push(g);
    }
    // Ostereier, Kürbisse, Höhenfeuer
    if (id === 'ostern') { let g = ''; for (let k = 0; k < 9; k++) { const x = (.3 + .4 * r()) * W, y = bodenY(x) + 14 + r() * 22, c = ['#ff6fb1', '#ffd23f', '#4cc3ff', '#7de37d', '#c58cff', '#ff8a3d'][k % 6]; g += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${(r() * 40 - 20).toFixed(0)})"><ellipse rx="13" ry="17" fill="${c}"/><path d="M-12 -2Q0 4 12 -2" stroke="#fff" stroke-width="3" fill="none"/></g>`; } o.push(g); }
    if (id === 'halloween') { let g = ''; [.12, .2, .8, .88].forEach((f, k) => { const x = f * W, y = bodenY(x) + 20 + (k % 2) * 8; g += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)})"><ellipse rx="26" ry="20" fill="#e8741a"/><rect x="-3" y="-27" width="6" height="10" fill="#3d5a2a"/>${nacht > .3 ? '<path d="M-14 -5l6-6 3 6Zm13 0l6-6 3 6ZM-12 6q12 9 24 0l-4 0-3 3-3-3-3 3-3-3Z" fill="#ffd23f" class="hg-tw"/>' : '<path d="M-14 -5l6-6 3 6Zm13 0l6-6 3 6ZM-12 6q12 9 24 0Z" fill="#4a2a0a"/>'}</g>`; }); o.push(g); }
    if (id === 'bundesfeier') { const x = W * .58, y = hy(W * .58) - 2; o.push(`<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)})"><circle r="${60 + nacht * 40}" fill="url(#hgF)" opacity="${(.4 + nacht * .6).toFixed(2)}" class="hg-tw"/><path d="M-16 0L0 -46L16 0Z" fill="#ff8a1a" class="hg-fl"/><path d="M-8 0L0 -26L8 0Z" fill="#ffd23f"/></g>`); }
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 1000" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">${o.join('')}</svg>`, an, jz, winterlich, s, nacht };
  }

  /* Teilchen (Schnee, Blüten, Laub, Konfetti, Glühwürmchen) – nur bei Wechsel neu */
  function teilchen(art) {
    if (reduce || !art) return '';
    const r = rnd(art.length * 31), n = { schnee: 46, blueten: 14, laub: 16, konfetti: 48, gluehwuermchen: 18 }[art] || 0;
    let h = '';
    for (let i = 0; i < n; i++) {
      const x = (r() * 100).toFixed(1), d = (art === 'gluehwuermchen' ? 6 + r() * 6 : art === 'schnee' ? 9 + r() * 10 : 10 + r() * 9).toFixed(1), del = (-r() * 20).toFixed(1);
      const sz = art === 'schnee' ? 3 + r() * 5 : art === 'konfetti' ? 6 + r() * 5 : art === 'gluehwuermchen' ? 4 : 9 + r() * 6;
      const col = art === 'konfetti' ? ['#ff3b3b', '#ffd23f', '#3bb3ff', '#7de37d', '#ff6fb1', '#c58cff'][i % 6] : art === 'laub' ? ['#d9822b', '#c2551f', '#e0a63a', '#a8441d'][i % 4] : '';
      const top = art === 'gluehwuermchen' ? `top:${(62 + r() * 30).toFixed(1)}%;` : '';
      h += `<i class="hg-${art}" style="left:${x}%;${top}width:${sz.toFixed(1)}px;height:${(art === 'konfetti' ? sz * .5 : sz).toFixed(1)}px;animation-duration:${d}s;animation-delay:${del}s;--dx:${((r() * 2 - 1) * 60).toFixed(0)}px${col ? ';background:' + col : ''}"></i>`;
    }
    return h;
  }

  const CSS = `
#fwhg{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;background:#6aa2d8}
#fwhg>svg{position:absolute;inset:0;display:block}
#fwhgT{position:absolute;inset:0}
html.fwhg{background:var(--bg)}html.fwhg body{background:transparent}
html.fwhg{--tile:light-dark(rgba(246,246,245,.9),rgba(27,30,33,.88))}
html.fwhg footer,html.fwhg .zinfo{background:var(--card);border-radius:999px;padding:6px 14px;width:fit-content;max-width:100%;margin-left:auto;margin-right:auto}
#hgInfo button{font:600 13px Barlow,sans-serif;border:1px solid currentColor;border-radius:999px;background:transparent;color:inherit;padding:2px 10px;margin-left:6px;cursor:pointer;min-height:28px}
.hg-tw{animation:hgTw 2.6s ease-in-out infinite alternate}@keyframes hgTw{from{opacity:1}to{opacity:.35}}
.hg-fw{transform-box:view-box;transform-origin:0 0;animation:hgFw 6s ease-out infinite}@keyframes hgFw{0%{transform:scale(.05);opacity:0}6%{opacity:1}30%{transform:scale(1);opacity:.95}55%{transform:scale(1.08);opacity:0}100%{transform:scale(1.08);opacity:0}}
.hg-fl{animation:hgFl 1.4s ease-in-out infinite alternate}@keyframes hgFl{from{opacity:1}to{opacity:.75}}
.hg-gl{animation:hgTw 3.5s ease-in-out infinite alternate}
#fwhgT i{position:absolute;top:-4%;display:block;will-change:transform;animation:hgFall 12s linear infinite}
.hg-schnee{border-radius:50%;background:#fff;opacity:.85;box-shadow:0 0 3px rgba(255,255,255,.7)}
.hg-blueten{border-radius:60% 0 60% 0;background:#f7c3d4;opacity:.9}
.hg-laub{border-radius:0 70% 0 70%;opacity:.9}
.hg-konfetti{opacity:.9}
@keyframes hgFall{from{transform:translate(0,0) rotate(0)}to{transform:translate(var(--dx),108vh) rotate(540deg)}}
#fwhgT i.hg-gluehwuermchen{border-radius:50%;background:#e9ff7a;box-shadow:0 0 8px 3px rgba(220,255,90,.7);animation-name:hgGlow;animation-timing-function:ease-in-out;animation-direction:alternate}
@keyframes hgGlow{0%{transform:translate(0,0);opacity:0}30%{opacity:1}100%{transform:translate(var(--dx),-40px);opacity:.1}}
.hgdlg{border:0;border-radius:14px;padding:0;max-width:min(520px,94vw);width:100%;background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 50px rgba(0,0,0,.35)}
.hgdlg::backdrop{background:rgba(0,0,0,.45)}
.hgdlg form{padding:18px 18px 14px}
.hgdlg h2{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0 0 4px}
.hgdlg h3{font:700 17px/1.1 "Barlow Condensed",sans-serif;margin:14px 0 6px}
.hgdlg p{margin:0 0 8px;color:var(--mute,#5b6166);font-size:14px}
.hgdlg .row{display:flex;flex-wrap:wrap;gap:6px}
.hgdlg .row button{font:600 14px Barlow,sans-serif;min-height:36px;padding:5px 12px;border-radius:8px;border:1px solid var(--line,#d8d4ce);background:var(--tile,#f4f4f3);color:inherit;cursor:pointer}
.hgdlg .row button.on{background:#c8102e;border-color:#c8102e;color:#fff}
.hgdlg .end{display:flex;justify-content:flex-end;margin-top:14px}
.hgdlg .end button{font:600 16px Barlow,sans-serif;min-height:40px;padding:6px 18px;border-radius:8px;border:0;background:#c8102e;color:#fff;cursor:pointer}
@media (prefers-reduced-motion:reduce){.hg-tw,.hg-fw,.hg-fl,.hg-gl{animation:none}}`;

  /* ---------- Steuerung ---------- */
  const st = { vorschau: null, zeit: null, art: '', key: '' };
  const aus = () => { try { return localStorage.getItem(KEY) === 'aus'; } catch (e) { return false; } };
  let box, tl, lastW = 0;

  // Vorschau: Datum für einen Anlass/eine Jahreszeit + Tageszeit
  const VOR = [['', 'Heute'], ['advent', 'Advent'], ['weihnachten', 'Weihnachten'], ['silvester', 'Silvester'], ['neujahr', 'Neujahr'], ['fasnacht', 'Fasnacht'],
    ['ostern', 'Ostern'], ['bundesfeier', '1. August'], ['halloween', 'Halloween'], ['florian', 'Florianstag'], ['fruehling', 'Frühling'], ['sommer', 'Sommer'], ['herbst', 'Herbst'], ['winter', 'Winter']];
  const ZEIT = [['', 'Jetzt'], ['morgen', 'Morgen'], ['tag', 'Mittag'], ['abend', 'Abend'], ['nacht', 'Nacht']];
  function datum() {
    const now = new Date();
    if (!st.vorschau && !st.zeit) return now;
    const y = now.getFullYear(), e = ostern(y);
    const D = { advent: new Date(y, 11, 10), weihnachten: new Date(y, 11, 24), silvester: new Date(y, 11, 31), neujahr: new Date(y, 0, 1), fasnacht: new Date(y, e.getMonth(), e.getDate() - 50),
      ostern: new Date(y, e.getMonth(), e.getDate()), bundesfeier: new Date(y, 7, 1), halloween: new Date(y, 9, 31), florian: new Date(y, 4, 4),
      fruehling: new Date(y, 3, 22), sommer: new Date(y, 6, 10), herbst: new Date(y, 9, 12), winter: new Date(y, 1, 3) };
    const d = st.vorschau ? D[st.vorschau] : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [lat, lon] = ort(), z = sonnenzeiten(d, lat, lon);
    const t = { morgen: z.auf + 15 * 6e4, tag: (z.auf + z.unter) / 2, abend: z.unter - 5 * 6e4, nacht: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 22, 30).getTime() }[st.zeit];
    return new Date(t || (st.vorschau ? d.getTime() + (now - new Date(now.getFullYear(), now.getMonth(), now.getDate())) : now.getTime()));
  }
  function tageszeitName(s, dt) {
    if (s.alt < -6) return 'Nacht';
    if (s.alt < 4) return s.az < 0 ? 'Morgendämmerung' : 'Abenddämmerung';
    const h = dt.getHours(); return h < 11 ? 'Morgen' : h < 14 ? 'Mittag' : h < 17 ? 'Nachmittag' : 'Abend';
  }
  function zeichnen() {
    const info = document.getElementById('hgInfo');
    if (aus()) {
      if (box) { box.remove(); box = null; }
      document.documentElement.classList.remove('fwhg');
      if (info) info.innerHTML = 'Hintergrund: schlicht <button type="button" data-hg>Ändern</button>';
      return;
    }
    if (!box) { box = document.createElement('div'); box.id = 'fwhg'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = '<div id="fwhgS"></div><div id="fwhgT"></div>'; document.body.prepend(box); }
    document.documentElement.classList.add('fwhg');
    const W = Math.round(1000 * Math.max(.3, innerWidth / Math.max(1, innerHeight)));
    lastW = innerWidth;
    const dt = datum(), sz = szene(dt, W);
    box.firstChild.outerHTML = sz.svg; // ersetzt das alte Bild
    const id = sz.an.id;
    const art = id === 'fasnacht' || (id === 'neujahr' && sz.nacht < .5) ? 'konfetti' : sz.winterlich ? 'schnee' : sz.jz === 'fruehling' ? 'blueten' : sz.jz === 'herbst' ? 'laub' : sz.jz === 'sommer' && sz.nacht > .6 ? 'gluehwuermchen' : '';
    if (art !== st.art) { st.art = art; box.lastChild.innerHTML = teilchen(art); }
    if (info) {
      const teil = [sz.an.name || JZ_NAME[sz.jz], tageszeitName(sz.s, dt)];
      info.innerHTML = (st.vorschau || st.zeit ? 'Vorschau: ' : 'Hintergrund: ') + teil.map(t => t.replace(/[<&>]/g, '')).join(', ') + ' <button type="button" data-hg>Ändern</button>';
    }
  }

  function dialog() {
    let d = document.getElementById('hgDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'hgDlg'; d.className = 'hgdlg';
      d.addEventListener('click', e => {
        if (e.target === d) return d.close();
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.m) { try { localStorage.setItem(KEY, b.dataset.m); } catch (x) {} if (b.dataset.m === 'aus') { st.vorschau = st.zeit = null; } }
        if (b.dataset.v != null) { st.vorschau = b.dataset.v || null; try { localStorage.setItem(KEY, 'auto'); } catch (x) {} }
        if (b.dataset.z != null) { st.zeit = b.dataset.z || null; try { localStorage.setItem(KEY, 'auto'); } catch (x) {} }
        if (b.dataset.close != null) { d.close(); return; }
        zeichnen(); fuellen(d);
      });
      document.body.appendChild(d);
    }
    fuellen(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  function fuellen(d) {
    const a = aus(), btn = (attr, v, l, on) => `<button type="button" data-${attr}="${v}"${on ? ' class="on"' : ''}>${l}</button>`;
    d.innerHTML = `<form method="dialog" onsubmit="return false"><h2>Hintergrund</h2>
      <p>Die Landschaft ändert sich von selbst mit Tageszeit, Jahreszeit und Feiertagen. Gilt nur für dieses Gerät.</p>
      <div class="row">${btn('m', 'auto', 'Automatisch', !a)}${btn('m', 'aus', 'Schlicht (ohne Bild)', a)}</div>
      ${a ? '' : `<h3>Vorschau ansehen</h3><p>Zum Ausprobieren. Nach dem Neuladen der Seite gilt wieder «Heute, Jetzt».</p>
      <div class="row">${VOR.map(([k, l]) => btn('v', k, l, (st.vorschau || '') === k)).join('')}</div>
      <h3>Tageszeit</h3><div class="row">${ZEIT.map(([k, l]) => btn('z', k, l, (st.zeit || '') === k)).join('')}</div>`}
      <div class="end"><button type="button" data-close>Fertig</button></div></form>`;
  }

  function start() {
    const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
    // Vorschau über die Adresse, z. B. ?hg=weihnachten&hgzeit=nacht (für Bilder/Tests)
    const q = new URLSearchParams(location.search);
    if (q.get('hg') && VOR.some(v => v[0] === q.get('hg'))) st.vorschau = q.get('hg');
    if (q.get('hgzeit') && ZEIT.some(v => v[0] === q.get('hgzeit'))) st.zeit = q.get('hgzeit');
    zeichnen();
    setInterval(() => { if (!document.hidden) zeichnen(); }, 5 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) zeichnen(); });
    addEventListener('resize', () => { clearTimeout(tl); tl = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40 || true) zeichnen(); }, 250); });
    document.addEventListener('click', e => { if (e.target.closest('[data-hg]')) dialog(); });
    window.addEventListener('fw-plattform', zeichnen);
  }
  window.FWHintergrund = { anlass, jahreszeit, ostern, zeichnen };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
