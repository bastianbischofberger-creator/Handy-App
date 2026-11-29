/* Muster-Einsatzpläne (frei erfunden, klar als MUSTER beschriftet) für Rheineck, Thal und Lutzenberg.
   - App «Einsatzpläne»: Knopf «Musterpläne» speichert sie in der Datenbank (nur Konten).
   - Demo-Modus: werden automatisch in die Demo-Daten geschrieben.
   Das PDF pro Objekt wird hier mit jsPDF erzeugt (1 Seite A4 quer: Objektdaten, Merkmale, Skizze). */
(function () {
'use strict';
const base = new URL('./', document.currentScript ? document.currentScript.src : location.href).href;
const L = [
  { id: 'muster-mfh-rheineck', name: 'MUSTER Mehrfamilienhaus Hauptstrasse 12', typ: 'Wohnen', adr: 'Hauptstrasse 12, 9424 Rheineck', lat: 47.46695, lng: 9.59135, radius: 60, geo: 'punkt',
    tags: ['Schlüsseldepot', 'Photovoltaik', 'Personen nachts'], bem: '12 Wohnungen, Treppenhaus Mitte, Photovoltaik auf dem Dach (DC-Leitungen Ostseite). Hauptschalter im Keller links.',
    zufahrt: 'Zufahrt über Hauptstrasse, Aufstellfläche ADL vor dem Haus', wasser: 'Hydrant H-112 vor Hauptstrasse 10', kontakt: 'Hauswart (Muster) 071 000 00 01' },
  { id: 'muster-altersheim-thal', name: 'MUSTER Alters- und Pflegeheim Thal', typ: 'Heim', adr: 'Dorfstrasse 30, 9425 Thal', lat: 47.4669, lng: 9.5675, radius: 100, geo: 'punkt',
    tags: ['BMA', 'Schlüsseldepot', 'Aufzug', 'Personen nachts', 'RWA'], bem: '45 Bewohner, nachts 3 Pflegende. Brandabschnitte pro Stockwerk, horizontale Evakuierung.',
    zufahrt: 'Feuerwehrzufahrt Nordseite, BMA-Tableau beim Haupteingang', wasser: 'Hydranten H-301 und H-302', kontakt: 'Heimleitung (Muster) 071 000 00 02' },
  { id: 'muster-lager-buriet', name: 'MUSTER Gewerbe- und Lagerhalle Buriet', typ: 'Gewerbe', adr: 'Buriet, 9425 Thal', lat: 47.4730, lng: 9.5605, radius: 150, geo: 'punkt',
    tags: ['BMA', 'Sprinkler', 'Gefahrstoffe', 'RWA'], bem: 'Lager mit Farben und Lösungsmitteln (Raum 3). Sprinklerzentrale Westseite.',
    zufahrt: 'Tor 1 (Süd), Umfahrung möglich', wasser: 'Löschwasserbecken 300 m³ Westseite', kontakt: 'Betrieb (Muster) 071 000 00 03' },
  { id: 'muster-schule-lutzenberg', name: 'MUSTER Schulhaus Haufen', typ: 'Schule', adr: 'Haufen, 9426 Lutzenberg', lat: 47.4620, lng: 9.5790, radius: 120, geo: 'punkt',
    tags: ['BMA', 'Schlüsseldepot', 'Aufzug'], bem: 'Tagsüber bis 180 Personen. Sammelplatz Pausenplatz Süd.',
    zufahrt: 'Zufahrt über Schulstrasse, Wendeplatz', wasser: 'Hydrant H-410 beim Parkplatz', kontakt: 'Hauswart (Muster) 071 000 00 04' },
  { id: 'muster-tg-staad', name: 'MUSTER Tiefgarage Hafenstrasse', typ: 'Tiefgarage', adr: 'Hafenstrasse 8, 9422 Staad', lat: 47.4795, lng: 9.5462, radius: 80, geo: 'punkt',
    tags: ['RWA', 'Gas', 'Photovoltaik'], bem: '2 Untergeschosse, 80 Plätze, Ladestationen für E-Autos im UG -1. Pumpensumpf bei Einfahrt.',
    zufahrt: 'Einfahrt Hafenstrasse, Durchfahrtshöhe 2.10 m', wasser: 'Hydrant H-505', kontakt: 'Verwaltung (Muster) 071 000 00 05' },
  { id: 'muster-bahn-rheineck-staad', name: 'MUSTER Bahnstrecke Rheineck–Staad', typ: 'Bahn', adr: 'Bahnlinie, 9424 Rheineck', lat: 47.4740, lng: 9.5730, radius: 60, geo: 'linie',
    line: [[47.4685, 9.5945], [47.4720, 9.5800], [47.4760, 9.5650], [47.4795, 9.5480]],
    tags: ['Hydrant'], bem: 'Fahrleitung 15 kV: vor dem Einsatz Erdung durch die Bahn verlangen. Zugang über Bahnübergänge.',
    zufahrt: 'Zugänge bei den Bahnübergängen Rheineck und Staad', wasser: 'Hydranten entlang Hauptstrasse', kontakt: 'Bahn-Notfallnummer (Muster) 0800 000 000' }
];
const STAND = '11.2026', PRUEF = '11.2028';

let jsp = null;
const loadJsPdf = () => jsp || (jsp = new Promise((ok, no) => {
  if (window.jspdf) return ok(window.jspdf);
  const s = document.createElement('script'); s.src = new URL('../journal/vendor/jspdf.umd.min.js', base).href;
  s.onload = () => window.jspdf ? ok(window.jspdf) : no(new Error('jsPDF fehlt')); s.onerror = () => no(new Error('jsPDF nicht geladen')); document.head.appendChild(s);
}));
const clean = s => String(s || '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
async function pdfB64(o) {
  const { jsPDF } = await loadJsPdf();
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  const T = (x, y, s, size, b, col) => { d.setFont('helvetica', b ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(col || '#16181a'); d.text(clean(s), x, y, { baseline: 'top' }); };
  d.setFillColor('#c8102e'); d.rect(0, 0, W, 56, 'F');
  T(28, 14, 'Einsatzplan', 13, 0, '#ffffff'); T(28, 30, o.name, 18, 1, '#ffffff');
  d.setFillColor('#f2b705'); d.rect(W - 190, 12, 162, 32, 'F'); T(W - 178, 20, 'MUSTER - frei erfunden', 12, 1);
  let y = 76;
  const row = (k, v) => { T(28, y, k, 10, 1, '#5b6166'); const lines = d.splitTextToSize(clean(v || '-'), 300); d.setFont('helvetica', 'normal'); d.setFontSize(11); d.setTextColor('#16181a'); d.text(lines, 130, y, { baseline: 'top' }); y += Math.max(18, lines.length * 14 + 6); };
  row('Adresse', o.adr); row('Objekttyp', o.typ); row('Merkmale', o.tags.join(', ')); row('Zufahrt', o.zufahrt); row('Löschwasser', o.wasser); row('Kontakt', o.kontakt); row('Hinweise', o.bem); row('Stand', STAND + ' · Überprüfung ' + PRUEF);
  // Skizze
  const X = 470, Y = 76, SW = W - X - 28, SH = H - Y - 60;
  d.setDrawColor('#16181a'); d.setLineWidth(1); d.rect(X, Y, SW, SH);
  T(X + 8, Y + 6, 'Situationsskizze (Muster)', 10, 1, '#5b6166');
  d.setFillColor('#d9d4cc'); d.rect(X + 20, Y + SH - 70, SW - 40, 34, 'F'); T(X + 30, Y + SH - 60, o.zufahrt.split(',')[0], 9);
  d.setFillColor('#e9e2d4'); d.setLineWidth(2); d.rect(X + SW * .25, Y + 50, SW * .5, SH * .45, 'FD'); T(X + SW * .25 + 8, Y + 58, o.typ, 11, 1);
  d.setFillColor('#1557c0'); d.circle(X + 40, Y + SH - 90, 7, 'F'); T(X + 52, Y + SH - 96, 'Hydrant', 9);
  if (o.tags.includes('Schlüsseldepot')) { d.setFillColor('#f2b705'); d.rect(X + SW * .25 - 10, Y + 50 + SH * .45 - 20, 14, 14, 'F'); T(X + SW * .25 + 8, Y + 50 + SH * .45 - 18, 'SD', 9, 1); }
  if (o.tags.includes('BMA')) { d.setFillColor('#c8102e'); d.rect(X + SW * .75 - 18, Y + 50 + SH * .45 - 20, 14, 14, 'F'); T(X + SW * .75 - 46, Y + 50 + SH * .45 - 18, 'BMA', 9, 1); }
  d.setFillColor('#c8102e'); d.triangle(X + SW - 30, Y + 20, X + SW - 38, Y + 40, X + SW - 22, Y + 40, 'F'); T(X + SW - 34, Y + 42, 'N', 10, 1);
  T(28, H - 30, 'Feuerwehr Rheineck-Thal-Lutzenberg · Musterplan für Test und Demo - kein echtes Objekt', 9, 0, '#5b6166');
  return d.output('datauristring').split(',')[1];
}
/* Speichern über eine einfache Schreib-Funktion put(pfad, daten) → Promise */
async function saveAll(put, by, onProg) {
  const now = Date.now(); let n = 0;
  for (const o of L) {
    n++; if (onProg) onProg(n, L.length);
    let pdf = null;
    try { const b64 = await pdfB64(o), CH = 700000, parts = []; for (let i = 0; i < b64.length; i += CH) parts.push(b64.slice(i, i + CH));
      for (let k = 0; k < parts.length; k++) await put(`pl_objekte/${o.id}/chunks/${now}_${String(k).padStart(3, '0')}`, { d: parts[k], v: now });
      pdf = { name: o.name.replace(/[^\wäöüÄÖÜ\- ]+/g, '').replace(/\s+/g, '_') + '.pdf', size: Math.round(b64.length * .75), n: parts.length, t: now, v: now }; } catch (e) {}
    await put(`pl_objekte/${o.id}`, data(o, now, by, pdf));
  }
}
function data(o, now, by, pdf) {
  return { name: o.name, typ: o.typ, adr: o.adr, gemeinde: (o.adr.match(/\d{4}\s+([^,]+)$/) || [])[1] || '', lat: o.lat, lng: o.lng, radius: o.radius, geo: o.geo, line: (o.line || []).map(p => ({ la: p[0], lo: p[1] })),
    stand: STAND, pruef: PRUEF, tags: o.tags, bem: o.bem, trig: '', upd: now, by: by || 'Muster', test: true, muster: true, created: now, pdf: pdf || null };
}
/* Index für den Hinweis «Einsatzplan vorhanden» (gleiches Format wie die App «Einsatzpläne») */
const index = () => L.map(o => ({ id: o.id, name: o.name, adr: o.adr, lat: o.lat, lng: o.lng, radius: o.radius, stand: STAND, tags: o.tags, geo: o.geo, pts: o.line || [], trig: '', pdf: true }));
const hits = id => { const o = L.find(x => x.id === id); return o ? [{ name: o.name, tags: o.tags.slice(0, 4) }] : []; };
window.FWMuster = { list: L, saveAll, index, hits };
})();
