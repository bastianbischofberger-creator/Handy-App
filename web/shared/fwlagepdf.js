/* Lageskizze als PDF fürs Einsatzarchiv (Bastian 2026-12-29: «kannst du die Lageskizze nicht als PDF speichern?», «darfst auch mehrere speichern:
   mit Fahrzeugen ein-/ausgeblendet, Nahaufnahme, Weitaufnahme»). Zeichnet mit derselben Routine wie Einsatzleiter und Archiv
   (lagetypen.js, drawReadOnly): die liefert hier nur die Formen, gezeichnet wird auf eine Bildfläche mit Kartenkacheln von swisstopo.
   FWLagePdf.varianten(skizze) → [{ id, name, weit, ohne }] · FWLagePdf.pdf(skizze, variante, { titel, zeilen, fuss }) → Inhalt der Datei */
(function () {
'use strict';
const W = 1180, H = 700, SC = 2, R0 = 156543.03392;   // Kartenfeld in Bildschirmpunkten, doppelt scharf
const QUELLE = { nah: ['ch.swisstopo.swissimage', 20], weit: ['ch.swisstopo.pixelkarte-farbe', 18] };
const T = () => window.LAGE_TYPEN;
const istFz = s => { const t = T().SIGN_TYPES.find(x => x.id === s.typeId); return !!(t ? t.vehicle : s.img && s.fz); };
const proj = (la, lo) => { const s = Math.sin(la * Math.PI / 180); return { x: (lo + 180) / 360, y: .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }; };   // Welt = 0…1
const LL = p => Array.isArray(p) ? p : [p.lat, p.lng];

function varianten(d) {
  if (!d || !T() || !T().bounds(d)) return [];
  const fz = (d.symbols || []).some(istFz), rest = T().bounds({ ...d, symbols: (d.symbols || []).filter(s => !istFz(s)), pin: null }), V = [];
  for (const weit of [false, true]) for (const ohne of [false, true]) { if (ohne && (!fz || !rest)) continue;
    V.push({ id: (weit ? 'weit' : 'nah') + (ohne ? '-ohne' : ''), name: (weit ? 'Weitaufnahme' : 'Nahaufnahme') + (ohne ? ' ohne Fahrzeuge' : fz ? ' mit Fahrzeugen' : ''), weit, ohne }); }
  return V;
}
/* Ausschnitt: nah = alles Gezeichnete füllt das Blatt; weit = gleiche Mitte, Umgebung sichtbar, inkl. Einsatzort und Gefahrenradius.
   Der Ausschnitt ist mit und ohne Fahrzeuge gleich, damit man die Blätter nebeneinander legen kann. */
function sicht(d, weit) {
  const B = T().bounds, voll = B(d), eng = B({ ...d, circles: [], pin: null }) || voll;
  const rand = (d.symbols || []).some(s => s.aus) ? 320 : 180;   // Platz für Ausbreitungs-Pfeile am Rand
  const fit = (b, max) => { const a = proj(b[1][0], b[0][1]), c = proj(b[0][0], b[1][1]), z = Math.log2(Math.min((W - rand) / 256 / Math.max(c.x - a.x, 1e-9), (H - rand) / 256 / Math.max(c.y - a.y, 1e-9)));
    return { z: Math.max(8, Math.min(max, z)), x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; };
  const n = fit(eng, 18.5); if (!weit) return n;
  const w = fit(voll, 16); return { ...w, z: Math.min(w.z, n.z - 1.5) };
}
/* Nimmt die Zeichenbefehle für Leaflet entgegen */
function aufnehmen(d, V) {
  const px = 256 * Math.pow(2, V.z), pt = ll => { const p = proj(...LL(ll)); return { x: (p.x - V.x) * px + W / 2, y: (p.y - V.y) * px + H / 2 }; };
  const zurueck = p => { const x = Array.isArray(p) ? p : [p.x, p.y], mx = (x[0] - W / 2) / px + V.x, my = (x[1] - H / 2) / px + V.y; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI, mx * 360 - 180]; };
  const form = [], mark = [], in_ = (L, o) => ({ addTo() { L.push(o); return this; } });
  const L = { polyline: (p, o) => in_(form, { p: p.map(pt), o }), polygon: (p, o) => in_(form, { p: p.map(pt), o, zu: true }),
    circle: (c, o) => in_(form, { c: pt(c), r: o.radius * px / (256 * R0 * Math.cos(LL(c)[0] * Math.PI / 180)), o }), circleMarker: (c, o) => in_(form, { c: pt(c), r: o.radius, o }),
    divIcon: o => o, marker: (ll, o) => in_(mark, { q: pt(ll), i: o.icon }) };
  const map = { getZoom: () => V.z, latLngToContainerPoint: pt, containerPointToLatLng: zurueck,
    distance: (a, b) => { const k = Math.PI / 180, [la, lo] = LL(a), [lb, lp] = LL(b), h = Math.sin((lb - la) * k / 2) ** 2 + Math.cos(la * k) * Math.cos(lb * k) * Math.sin((lp - lo) * k / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); } };
  T().drawReadOnly(L, map, null, d, {});
  return { form, mark: mark.sort((a, b) => a.q.y - b.q.y) };
}
const bild = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function kachel(url) {
  const a = new AbortController(), t = setTimeout(() => a.abort(), 12000);
  try { const r = await fetch(url, { signal: a.signal }); if (!r.ok) throw 0; const u = URL.createObjectURL(await r.blob()); try { return await bild(u); } finally { URL.revokeObjectURL(u); } } finally { clearTimeout(t); }
}
async function karte(g, V, art) {
  const [layer, max] = QUELLE[art], z = Math.min(max, Math.ceil(V.z + .4)), n = Math.pow(2, z), s = 256 * Math.pow(2, V.z - z), x0 = V.x * n - W / 2 / s, y0 = V.y * n - H / 2 / s, J = [];
  for (let x = Math.floor(x0); x < x0 + W / s; x++) for (let y = Math.floor(y0); y < y0 + H / s; y++) J.push([x, y]);
  let fehlt = 0; const los = async () => { while (J.length) { const [x, y] = J.shift();
    try { const i = await kachel(`https://wmts.geo.admin.ch/1.0.0/${layer}/default/current/3857/${z}/${x}/${y}.jpeg`); g.drawImage(i, (x - x0) * s, (y - y0) * s, s + .6, s + .6); } catch (e) { fehlt++; } } };
  await Promise.all(Array.from({ length: 8 }, los)); return fehlt;
}
function formen(g, F) {
  for (const { p, c, r, o, zu } of F) {
    g.save(); g.globalAlpha = o.opacity ?? 1; g.lineWidth = o.weight || 3; g.lineCap = o.lineCap || 'round'; g.lineJoin = 'round'; if (o.dashArray) g.setLineDash(String(o.dashArray).split(/[ ,]+/).map(Number));
    g.beginPath(); if (c) g.arc(c.x, c.y, r, 0, 7); else { p.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); if (zu) g.closePath(); }
    if ((c || zu) && o.fill !== false && (o.fillOpacity ?? .2) > 0) { g.save(); g.globalAlpha = o.fillOpacity ?? .2; g.fillStyle = o.fillColor || o.color; g.fill(); g.restore(); }
    g.strokeStyle = o.color; g.stroke(); g.restore();
  }
}
function kasten(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/* Zeichen, Texte und Beschriftungen: die kleinen HTML-Stücke aus lagetypen.js nachzeichnen */
async function marken(g, M) {
  for (const { q, i } of M) {
    const t = document.createElement('template'); t.innerHTML = i.html; const el = t.content.firstElementChild, st = el.style, svg = el.querySelector('svg'), txt = el.textContent.trim(), abs = st.position === 'absolute';
    const rot = /rotate\((-?[\d.e-]+)(deg|rad)\)/.exec(st.transform || ''), grad = rot ? rot[1] * (rot[2] === 'deg' ? Math.PI / 180 : 1) : 0;
    g.save();
    if (!svg && !txt) { g.translate(q.x, q.y); g.beginPath(); g.moveTo(0, 0); g.lineTo(-7, -11); g.arc(0, -14, 8, Math.PI * .85, Math.PI * .15); g.closePath(); g.fillStyle = '#d32f2f'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.fill(); g.stroke(); g.restore(); continue; }   // Einsatzort
    g.translate(q.x, q.y); if (grad) g.rotate(grad);
    if (svg) { const w = +svg.getAttribute('width'), h = +svg.getAttribute('height'), b = parseFloat(st.width);
      if (st.background && st.background !== 'transparent') { kasten(g, -b / 2, -b / 2, b, b, 6); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 4 * SC; g.fill(); g.shadowColor = 'transparent'; }
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', w * SC); svg.setAttribute('height', h * SC);
      // Eigene Signatur (Bild im SVG): das Bild direkt zeichnen, damit die Bildfläche auch in Safari exportierbar bleibt
      const im = svg.querySelector('image'), src = im && im.getAttribute('href');
      if (src && T().okImg && T().okImg(src)) { const b0 = await bild(src), f = Math.min(w / b0.width, h / b0.height); g.drawImage(b0, -b0.width * f / 2, -b0.height * f / 2, b0.width * f, b0.height * f); }
      else g.drawImage(await bild('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML.replace(/xmlns="[^"]*"(?=[^>]*xmlns=)/, ''))), -w / 2, -h / 2, w, h);
    } else { const fs = parseFloat(st.fontSize) || 12; g.font = `800 ${fs}px Arial,Helvetica,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const bg = st.backgroundColor || st.background; if (bg) { const w = abs ? g.measureText(txt).width + 14 : parseFloat(st.width), h = abs ? fs + 8 : parseFloat(st.height); kasten(g, -w / 2, -h / 2, w, h, Math.min(h / 2, parseFloat(st.borderRadius) || 0)); g.fillStyle = bg; g.fill();
        const rand = st.borderColor && parseFloat(st.borderWidth) ? st.borderColor : abs ? '' : st.color; if (rand) { g.strokeStyle = rand; g.lineWidth = abs ? 2 : 1.5; g.stroke(); } }
      else { g.lineWidth = Math.max(3, fs / 6); g.lineJoin = 'round'; g.strokeStyle = /^(rgb\(255, 255, 255\)|rgb\(255, 214, 0\))$/.test(st.color) ? '#000' : '#fff'; g.strokeText(txt, 0, 0); }
      g.fillStyle = st.color || '#000'; g.fillText(txt, 0, 1); }
    g.restore();
  }
}
/* Massstabsbalken und Nordpfeil */
function beiwerk(g, V) {
  const mpp = R0 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * V.y)))) / Math.pow(2, V.z), m = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter(x => x / mpp <= 220).pop() || 5, w = m / mpp;
  g.save(); g.fillStyle = 'rgba(255,255,255,.9)'; kasten(g, 14, H - 52, w + 28, 38, 6); g.fill(); g.fillStyle = '#16181a'; g.fillRect(28, H - 26, w, 4); g.fillRect(28, H - 32, 2.5, 10); g.fillRect(28 + w - 2.5, H - 32, 2.5, 10); g.font = '700 14px Arial,sans-serif'; g.textBaseline = 'alphabetic'; g.fillText(T().fmtM(m), 34, H - 34);
  g.fillStyle = 'rgba(255,255,255,.9)'; kasten(g, W - 52, 14, 38, 54, 6); g.fill(); g.fillStyle = '#16181a'; g.beginPath(); g.moveTo(W - 33, 19); g.lineTo(W - 24, 41); g.lineTo(W - 33, 36); g.lineTo(W - 42, 41); g.fill(); g.font = '800 17px Arial,sans-serif'; g.textAlign = 'center'; g.fillText('N', W - 33, 61); g.restore();
}
async function flaeche(d, v) {
  const V = sicht(d, v.weit), cv = document.createElement('canvas'); cv.width = W * SC; cv.height = H * SC; const g = cv.getContext('2d'); g.scale(SC, SC); g.fillStyle = '#e9e7e2'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  const fehlt = await karte(g, V, v.weit ? 'weit' : 'nah');
  // Weit weg würden die Zeichen unleserlich klein: mindestens halbe Normalgrösse
  const sym = (d.symbols || []).filter(s => !(v.ohne && istFz(s))).map(s => { const f = Math.pow(2, V.z - (s.z != null ? s.z : 17)) * (s.scale || 1); return f >= .5 ? s : { ...s, z: V.z + 1, scale: 1 }; });
  const A = aufnehmen({ ...d, symbols: sym, ...(v.weit ? { measures: [] } : {}) }, V);   // Distanzen nur auf der Nahaufnahme
  formen(g, A.form); await marken(g, A.mark); beiwerk(g, V);
  return { cv, fehlt };
}
async function pdf(d, v, o) {
  const { cv, fehlt } = await flaeche(d, v), doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' }), PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 28, bw = PW - 2 * M, bh = bw * H / W;
  const txt = (s, x, y, size, b, c, a) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(c); doc.text(String(s), x, y, a); };
  txt('Lageskizze - ' + (o.titel || ''), M, 38, 16, 1, '#16181a', { maxWidth: bw - 190 }); txt(v.name, PW - M, 38, 11, 1, '#c8102e', { align: 'right' }); txt(o.zeile || '', M, 53, 9.5, 0, '#5b6166');
  doc.addImage(cv.toDataURL('image/jpeg', .88), 'JPEG', M, 62, bw, bh); doc.setDrawColor('#16181a'); doc.setLineWidth(.7); doc.rect(M, 62, bw, bh);
  txt(o.fuss || '', M, PH - 20, 7.5, 0, '#5b6166'); txt('Karte: \u00a9 swisstopo' + (fehlt ? ' - Kartenhintergrund unvollständig (kein Internet)' : ''), PW - M, PH - 20, 7.5, 0, fehlt ? '#c8102e' : '#5b6166', { align: 'right' });
  return doc.output('arraybuffer');
}
/* Als Bild (JPEG) für das Titelblatt (shared/fwtitel.js): halbe Schärfe reicht, hält das PDF klein */
async function alsBild(d, v) {
  const { cv, fehlt } = await flaeche(d, v), k = document.createElement('canvas'); k.width = W; k.height = H; k.getContext('2d').drawImage(cv, 0, 0, W, H);
  return { url: k.toDataURL('image/jpeg', .82), w: W, h: H, fehlt };
}
window.FWLagePdf = { varianten, pdf, bild: alsBild, _t: { flaeche, sicht } };
})();
