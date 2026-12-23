/* Muster-Artikel fürs RTLWiki (frei erfunden, klar als MUSTER beschriftet), je mit PDF-Anhang.
   - Einstellungen › 5 · Muster / Demo: «Wiki-Artikel» einfügen / löschen (nur Einträge mit muster == true).
   - Demo-Modus: werden automatisch in die Demo-Daten geschrieben.
   Die PDF werden hier mit jsPDF erzeugt. Jedes PDF enthält ein Testwort, das NUR im PDF steht (nicht im Artikeltext),
   damit man die Volltextsuche in den Anhängen prüfen kann. Ein PDF ist absichtlich nur ein Bild (wie gescannt) → «nicht durchsuchbar».
   Inhalte sind Vorlagen und Platzhalter: keine echten Anweisungen, keine echten Telefonnummern (071 000 00 xx). */
(function () {
'use strict';
const base = new URL('./', document.currentScript ? document.currentScript.src : location.href).href;
const FW = 'Feuerwehr Rheineck-Thal-Lutzenberg';
const HINW = 'Musterdokument zum Testen des Wikis - frei erfunden, nicht gültig.';

/* Testwörter, die nur in den PDF stehen (für die Suche). */
const TESTWORT = ['Zitronenfalter', 'Kaktusgarten', 'Leuchtturmwärter', 'Pfefferminztee', 'Murmeltierbau', 'Heissluftballon', 'Seifenblase', 'Sternschnuppe', 'Wolkenkratzer'];

const L = [
  { id: 'muster-wiki-strasse-material', titel: 'MUSTER Materialliste Strassenrettung', kat: 'Strassenrettung', tags: ['Material', 'Inventar', 'Muster'],
    text: 'Muster einer Inventarliste. Die Positionen im PDF sind **Platzhalter**, keine Empfehlung.\n\n- Standort: Fahrzeug (Muster)\n- Zuständig: Materialwart (Muster)',
    pdf: [{ name: 'MUSTER_Materialliste_Strassenrettung.pdf', titel: 'Materialliste Strassenrettung', wort: 0, blocks: [
      { h: 'Inventar (Platzhalter)' },
      { table: { cols: ['Pos.', 'Material (Platzhalter)', 'Anzahl', 'Standort'], w: [45, 250, 80, 140], rows: [
        ['1', 'Material A (Muster)', '0', 'Fach 1 (Muster)'], ['2', 'Material B (Muster)', '0', 'Fach 2 (Muster)'], ['3', 'Material C (Muster)', '0', 'Fach 3 (Muster)'], ['4', 'Material D (Muster)', '0', 'Dach (Muster)']] } },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-funk', titel: 'MUSTER Funkrufnamen und Kanäle', kat: 'Funk', tags: ['Funk', 'Rufnamen', 'Muster'],
    text: 'Musterbeispiel für eine Funkübersicht. Rufnamen und Kanäle im PDF sind **erfunden**.\n\n> Muster: Hier kommt eure gültige Funkordnung hin.',
    pdf: [{ name: 'MUSTER_Funkrufnamen.pdf', titel: 'Funkrufnamen und Kanäle', wort: 1, blocks: [
      { h: 'Rufnamen (erfunden)' },
      { table: { cols: ['Funktion', 'Rufname (Muster)', 'Kanal (Muster)'], w: [190, 180, 145], rows: [
        ['Einsatzleiter', 'Muster 1', 'Kanal Muster A'], ['Atemschutz', 'Muster 2', 'Kanal Muster A'], ['Wasser', 'Muster 3', 'Kanal Muster B'], ['Verkehr', 'Muster 4', 'Kanal Muster B']] } },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-chemie', titel: 'MUSTER Kontaktblatt Chemiewehr', kat: 'Chemie', tags: ['Chemie', 'Kontakt', 'Muster'],
    text: 'Muster eines Kontaktblatts. Alle Angaben im PDF sind **erfunden**, die Nummern funktionieren nicht (071 000 00 xx).',
    pdf: [{ name: 'MUSTER_Kontaktblatt_Chemiewehr.pdf', titel: 'Kontaktblatt Chemiewehr', wort: 2, blocks: [
      { kv: [['Stützpunkt', 'Chemiewehr XY (Muster)'], ['Telefon', '071 000 00 31 (Muster)'], ['Erreichbar', 'Muster'], ['Material', 'Platzhalter (Muster)']] },
      { h: 'Notizen (leer)' }, { linien: 4 },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-autobahn', titel: 'MUSTER Abschnitte Autobahn', kat: 'Autobahn', tags: ['A1', 'Abschnitt', 'Muster'],
    text: 'Musterbeispiel, wie Autobahn-Abschnitte im Wiki stehen können. Die Einteilung im PDF ist **erfunden**.',
    pdf: [{ name: 'MUSTER_Abschnitte_Autobahn.pdf', titel: 'Abschnitte Autobahn', wort: 3, blocks: [
      { table: { cols: ['Abschnitt (Muster)', 'Von – Bis (Muster)', 'Zuständig (Muster)'], w: [160, 200, 155], rows: [
        ['Abschnitt 1', 'km 000 - km 000', 'Feuerwehr XY'], ['Abschnitt 2', 'km 000 - km 000', 'Feuerwehr XY'], ['Abschnitt 3', 'km 000 - km 000', 'Feuerwehr XY']] } },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-gewaesser', titel: 'MUSTER Saugstellen und Zugänge Gewässer', kat: 'Gewässer', tags: ['See', 'Rhein', 'Muster'],
    text: 'Muster einer Liste von Zugängen zum Wasser. Orte im PDF sind **Platzhalter**.',
    pdf: [{ name: 'MUSTER_Zugaenge_Gewaesser.pdf', titel: 'Saugstellen und Zugänge Gewässer', wort: 4, blocks: [
      { table: { cols: ['Nr.', 'Ort (Platzhalter)', 'Bemerkung (Muster)'], w: [45, 230, 240], rows: [['1', 'Zugang Muster A', 'Muster'], ['2', 'Zugang Muster B', 'Muster'], ['3', 'Zugang Muster C', 'Muster']] } },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-flughafen', titel: 'MUSTER Kontaktblatt Flugplatz', kat: 'Flughafen', tags: ['Flugplatz', 'Kontakt', 'Muster'],
    text: 'Muster eines Kontaktblatts für den Flugplatz. Alle Angaben im PDF sind **erfunden**.',
    pdf: [{ name: 'MUSTER_Kontaktblatt_Flugplatz.pdf', titel: 'Kontaktblatt Flugplatz', wort: 5, blocks: [
      { kv: [['Stelle', 'Flugplatz XY (Muster)'], ['Telefon', '071 000 00 32 (Muster)'], ['Treffpunkt', 'Tor Muster'], ['Ansprechperson', 'Muster']] },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-nachbarwehren', titel: 'MUSTER Telefonliste Nachbarwehren', kat: 'Nachbarwehren', tags: ['Telefon', 'Nachbarwehr', 'Muster'],
    text: 'Muster einer Telefonliste. Alle Nummern sind **erfunden** (071 000 00 xx) und funktionieren nicht.\n\n| Wer | Wo |\n|---|---|\n| Feuerwehr XY (Muster) | PDF |\n| Feuerwehr Z (Muster) | PDF |',
    pdf: [{ name: 'MUSTER_Telefonliste_Nachbarwehren.pdf', titel: 'Telefonliste Nachbarwehren', wort: 6, blocks: [
      { h: 'Kontakte (erfunden, Nummern funktionieren nicht)' },
      { table: { cols: ['Feuerwehr', 'Person', 'Telefon'], w: [200, 170, 145], rows: [
        ['Feuerwehr XY (Muster)', 'Kommandant (Muster)', '071 000 00 21'], ['Feuerwehr Z (Muster)', 'Pikett (Muster)', '071 000 00 22'], ['Feuerwehr Q (Muster)', 'Kommandant (Muster)', '071 000 00 23']] } },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-kurs-grundkurs', titel: 'MUSTER Kursausschreibung Grundkurs', kat: 'Ausbildung', tags: ['Kurs', 'Neueintretende', 'Muster'],
    text: 'Musterbeispiel für eine Kursausschreibung. Datum und Ort im PDF sind **erfunden**.\n\nDieser Artikel hat zwei Anhänge in **verschiedenen Kategorien**: die Ausschreibung (Ausbildung) und eine Unterlage (Funk). Wer oben «Funk» antippt, findet auch diesen Artikel.\n\nSiehe auch [[MUSTER Funkrufnamen und Kanäle]].',
    pdf: [{ name: 'MUSTER_Kursausschreibung_Grundkurs.pdf', titel: 'Kursausschreibung Grundkurs', wort: 7, blocks: [
      { h: 'Kursangaben (erfunden)' },
      { kv: [['Kurs', 'Grundkurs (Muster)'], ['Datum', 'Samstag, 1. Muster 2027'], ['Ort', 'Depot Muster'], ['Leitung', 'Kurskommandant (Muster)']] },
      { p: 'Dieses Dokument hat absichtlich zwei Seiten. Das Testwort steht auf Seite 2, damit man sieht, dass die Suche die Seite nennt.' },
      { seite: true }, { h: 'Seite 2 (Muster)' },
      { p: 'Testwort für die Suche, nur auf Seite 2: §WORT§.' }] },
      { name: 'MUSTER_Kursunterlage_Funk.pdf', titel: 'Kursunterlage Funk', kat: 'Funk', wort: 8, blocks: [
      { p: 'Unterlage zum Muster-Kurs. Inhalt frei erfunden.' }, { h: 'Notizen (leer)' }, { linien: 5 },
      { p: 'Testwort für die Suche: §WORT§.' }] }] },

  { id: 'muster-wiki-gescannt', titel: 'MUSTER Gescanntes Dokument', kat: 'Organisation', tags: ['Scan', 'Muster'],
    text: 'Dieser Artikel zeigt, was bei einem **gescannten PDF** passiert: Es besteht nur aus einem Bild, darum findet die Suche darin keine Wörter. Das Wiki markiert es mit «nicht durchsuchbar».',
    pdf: [{ name: 'MUSTER_Gescanntes_Blatt.pdf', titel: 'Gescanntes Blatt', scan: true }] }
];

let jsp = null;
const loadJsPdf = () => jsp || (jsp = new Promise((ok, no) => {
  if (window.jspdf) return ok(window.jspdf);
  const s = document.createElement('script'); s.src = new URL('../journal/vendor/jspdf.umd.min.js', base).href;
  s.onload = () => window.jspdf ? ok(window.jspdf) : no(new Error('jsPDF fehlt')); s.onerror = () => no(new Error('jsPDF nicht geladen')); document.head.appendChild(s);
}));
const clean = s => String(s || '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

/* PDF A4 hoch aus Blöcken. Gibt { b64, pages: [Text pro Seite] } zurück (der Text dient direkt dem Suchindex). */
async function pdfOf(p) {
  const { jsPDF } = await loadJsPdf();
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), X = 40, CW = W - 80;
  const wort = TESTWORT[p.wort], pages = [[]];
  const put = (s) => pages[pages.length - 1].push(clean(s));
  const T = (x, y, s, size, bold, col) => { d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(col || '#16181a'); d.text(clean(s), x, y, { baseline: 'top' }); };
  const kopf = () => {
    d.setFillColor('#0f6e5c'); d.rect(0, 0, W, 60, 'F');
    T(X, 12, (window.FWPlattform ? FWPlattform.wiki() + ' · ' + FWPlattform.name() : 'RTL Wiki · ' + FW), 10, 0, '#ffffff'); T(X, 28, p.titel, 18, 1, '#ffffff');
    d.setFillColor('#f2b705'); d.rect(W - 200, 14, 160, 32, 'F'); T(W - 188, 22, 'MUSTER - frei erfunden', 12, 1);
    d.saveGraphicsState(); d.setGState(new d.GState({ opacity: 0.07 })); d.setFont('helvetica', 'bold'); d.setFontSize(130); d.setTextColor('#c8102e');
    d.text('MUSTER', W / 2, H / 2 + 60, { align: 'center', angle: 35 }); d.restoreGraphicsState();
    T(X, H - 30, HINW + '  Seite ' + pages.length, 9, 0, '#5b6166');
    put('MUSTER - frei erfunden ' + p.titel); put(HINW);
  };
  let y = 84; kopf();
  const neu = () => { d.addPage(); pages.push([]); kopf(); y = 84; };
  const platz = h => { if (y + h > H - 50) neu(); };
  for (const b of p.blocks) {
    if (b.seite) { neu(); continue; }
    if (b.h) { platz(30); T(X, y, b.h, 14, 1, '#0f6e5c'); put(b.h); y += 24; }
    if (b.p) { const s = clean(b.p.replace('§WORT§', wort)); d.setFont('helvetica', 'normal'); d.setFontSize(11); const ls = d.splitTextToSize(s, CW); platz(ls.length * 15); d.setTextColor('#16181a'); d.text(ls, X, y, { baseline: 'top' }); put(s); y += ls.length * 15 + 10; }
    if (b.kv) for (const [k, v] of b.kv) { platz(22); T(X, y, k, 10, 1, '#5b6166'); d.setDrawColor('#9aa1a7'); d.setLineWidth(.5); d.line(X + 160, y + 15, X + CW, y + 15); if (v) T(X + 164, y, v, 11); put(k + ' ' + v); y += 22; }
    if (b.linien) { for (let i = 0; i < b.linien; i++) { platz(22); d.setDrawColor('#9aa1a7'); d.setLineWidth(.5); d.line(X, y + 16, X + CW, y + 16); y += 22; } y += 6; }
    if (b.table) {
      const t = b.table, row = (cells, bold, fill) => { platz(22); let x = X; if (fill) { d.setFillColor(fill); d.rect(X, y, CW, 22, 'F'); }
        cells.forEach((c, i) => { d.setDrawColor('#9aa1a7'); d.setLineWidth(.5); d.rect(x, y, t.w[i], 22); if (c) T(x + 5, y + 6, c, 10, bold); x += t.w[i]; }); put(cells.filter(Boolean).join(' ')); y += 22; };
      row(t.cols, 1, '#e6efe9'); t.rows.forEach(r => row(r)); y += 12;
    }
  }
  return { b64: d.output('datauristring').split(',')[1], pages: pages.map(l => l.join('\n')) };
}
/* «Gescanntes» Blatt: nur ein Bild, kein Text → die Suche erkennt «nicht durchsuchbar». */
async function scanOf(p) {
  const { jsPDF } = await loadJsPdf();
  const cv = document.createElement('canvas'); cv.width = 1240; cv.height = 1754; const g = cv.getContext('2d');
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, cv.width, cv.height);
  g.save(); g.translate(620, 877); g.rotate(-0.012); g.translate(-620, -877);
  g.fillStyle = '#f2b705'; g.fillRect(80, 80, 520, 90); g.fillStyle = '#16181a'; g.font = 'bold 48px sans-serif'; g.fillText('MUSTER - gescannt', 105, 142);
  g.font = 'bold 56px sans-serif'; g.fillText(p.titel, 80, 270); g.font = '34px sans-serif';
  ['Dieses Blatt ist nur ein Bild (wie ein Scan).', 'Darum findet die Suche hier kein Wort.', 'Das Wiki zeigt: nicht durchsuchbar.'].forEach((s, i) => g.fillText(s, 80, 360 + i * 56));
  g.strokeStyle = '#9aa1a7'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(80, 600 + i * 70); g.lineTo(1160, 600 + i * 70); g.stroke(); }
  g.restore();
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  d.addImage(cv.toDataURL('image/jpeg', 0.7), 'JPEG', 0, 0, d.internal.pageSize.getWidth(), d.internal.pageSize.getHeight());
  cv.width = cv.height = 0;
  return { b64: d.output('datauristring').split(',')[1], pages: [''] };
}

/* Speichern über eine einfache Schreib-Funktion put(pfad, daten) → Promise. Pfade wie im Wiki:
   wiki_artikel/{id}, …/dateien/{fid}_{nnn} {f,i,d}, …/texte/{fid} {f, p:[Seiten]}. */
async function saveAll(put, by, onProg) {
  const now = Date.now(), CH = 700000; let n = 0;
  for (const o of L) {
    n++; if (onProg) onProg(n, L.length);
    const anh = [], teile = o.pdf.map(p => ({ name: p.name, kat: p.kat || o.kat, mk: () => p.scan ? scanOf(p) : pdfOf(p) }));
    for (let i = 0; i < teile.length; i++) {
      const t = teile[i], fid = 'mu' + i;
      try {
        const r = await t.mk(), parts = []; for (let j = 0; j < r.b64.length; j += CH) parts.push(r.b64.slice(j, j + CH));
        for (let k = 0; k < parts.length; k++) await put(`wiki_artikel/${o.id}/dateien/${fid}_${String(k).padStart(3, '0')}`, { f: fid, i: k, d: parts[k] });
        const scan = !r.pages.join('').trim();
        if (!scan) await put(`wiki_artikel/${o.id}/texte/${fid}`, { f: fid, p: r.pages });
        anh.push({ id: fid, name: t.name, kat: t.kat, type: 'application/pdf', size: Math.round(r.b64.length * .75), n: parts.length, ts: scan ? 'scan' : 'ok', tp: r.pages.length });
      } catch (e) { console.warn('Muster-PDF', t.name, e); }
    }
    await put(`wiki_artikel/${o.id}`, { titel: o.titel, kat: o.kat, tags: o.tags, text: o.text, anh, upd: now, by: by || 'Muster', created: now, muster: true });
  }
}

window.FWMusterWiki = { list: L, testwoerter: TESTWORT, kategorien: [...new Set(L.flatMap(o => [o.kat, ...o.pdf.map(p => p.kat || o.kat)]))], saveAll };
})();
