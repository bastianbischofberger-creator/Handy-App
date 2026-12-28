/* Fahrtenbuch – Export (Bastian 2026-12-28, Telefon):
   «Das Format soll man auswählen können: Excel, PDF, Word oder Textdatei. Dann welches Fahrzeug oder welche Fahrzeuge
   und welchen Monat oder welche Monate oder welches Jahr.» «Alle Parameter vom Fahrtenbuch sollen exportiert werden können.»
   Nur mit dem Recht fahrtenbuch.export. Alles läuft im Browser, ohne fremden Dienst:
   Excel (.xlsx) und Word (.docx) baut JSZip (vendor), PDF baut jsPDF (journal/vendor), Text = Tabulator-getrennt (.txt).

   Aufruf aus app.js: FBExport.open({ fahrzeuge, zeilen, spalten, jahre, jahr, org, wer, msg })
   - fahrzeuge: [{ id, name }]
   - zeilen(fzIds): alle Fahrten dieser Fahrzeuge (mit diff, flag, vorher …), beliebige Reihenfolge
   - spalten: [{ id, label, art: 'datum'|'zahl'|'text', get(r) }]  ← neue Angaben (z. B. eigene Fragen) hier anhängen
   - jahre: [2026, 2025 …], jahr: vorgewählt */
(function () {
  const JSZIP = '../vendor/jszip/jszip.min.js', JSPDF = '../journal/vendor/jspdf.umd.min.js';
  const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const FORMATE = [
    { id: 'xlsx', name: 'Excel', ext: 'xlsx' },
    { id: 'pdf', name: 'PDF', ext: 'pdf' },
    { id: 'docx', name: 'Word', ext: 'docx' },
    { id: 'txt', name: 'Text', ext: 'txt' }
  ];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const xml = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const laden = (src, ok) => ok() ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Modul nicht geladen')); document.head.appendChild(s); });
  const dateiName = s => String(s).replace(/[^A-Za-z0-9äöüÄÖÜ._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

  let O = null, W = null; // Optionen aus app.js, Auswahl im Dialog
  /* Text einer Zelle (für PDF, Word, Text); Zahlen schweizerisch */
  function txt(sp, r) {
    const v = sp.get(r);
    if (v == null || v === '') return '';
    if (sp.art === 'datum') return dmy(v);
    if (sp.art === 'zahl') return Number.isFinite(+v) ? (+v).toLocaleString('de-CH', { maximumFractionDigits: 2 }) : String(v);
    return String(v);
  }

  /* Zeitraum (gleich in Export und Auswertung): ein oder mehrere Jahre, ganz oder nur gewählte Monate */
  const jahrListe = Z => [...Z.jahre].sort((a, b) => a - b);
  const jahreText = l => l.length > 2 && l.every((y, i) => !i || y === l[i - 1] + 1) ? l[0] + '–' + l[l.length - 1] : l.join(', ');
  function zeitraumText(Z = W) {
    const j = jahrListe(Z), m = [...Z.monate].sort((a, b) => a - b);
    if (Z.art === 'jahr' || m.length === 12) return (j.length > 1 ? 'Jahre ' : 'Jahr ') + jahreText(j);
    return m.map(i => MON[i]).join(', ') + ' ' + jahreText(j);
  }
  const imZeitraum = (Z, t) => { const d = new Date(t); return Z.jahre.has(d.getFullYear()) && (Z.art === 'jahr' || Z.monate.has(d.getMonth())); };
  const zeitraumOk = Z => !Z.jahre.size ? 'Bitte mindestens ein Jahr wählen.' : Z.art === 'monate' && !Z.monate.size ? 'Bitte mindestens einen Monat wählen.' : '';
  const zeitraumHtml = (Z, jahre) => `<div class="chips">${jahre.map(y => chip('data-jahr', y, Z.jahre.has(y), y)).join('')}</div>
      <div class="chips" style="margin-top:6px">${chip('data-art', 'jahr', Z.art === 'jahr', 'Ganzes Jahr')}${chip('data-art', 'monate', Z.art === 'monate', 'Monate wählen')}</div>
      ${Z.art === 'monate' ? `<div class="chips" style="margin-top:6px">${MON.map((m, i) => chip('data-mon', i, Z.monate.has(i), m.slice(0, 3))).join('')}</div>` : ''}`;
  /* Klick auf einen Zeitraum-Knopf; true = geändert */
  function zeitraumKlick(Z, ds) {
    if (ds.jahr) { const y = +ds.jahr; Z.jahre.has(y) ? Z.jahre.delete(y) : Z.jahre.add(y); return true; }
    if (ds.art) { Z.art = ds.art; return true; }
    if (ds.mon) { const m = +ds.mon; Z.monate.has(m) ? Z.monate.delete(m) : Z.monate.add(m); return true; }
    return false;
  }
  function auswahl() {
    const fz = O.fahrzeuge.filter(f => W.fz.has(f.id));
    const sp = O.spalten.filter(s => s.fix || W.sp.has(s.id));
    const name = Object.fromEntries(O.fahrzeuge.map((f, i) => [f.id, i]));
    const rows = O.zeilen(fz.map(f => f.id)).filter(r => imZeitraum(W, r.t)).sort((a, b) => (name[a.fz] ?? 999) - (name[b.fz] ?? 999) || a.t - b.t);
    return { fz, sp, rows, titel: 'Fahrtenbuch', unter: [zeitraumText(), fz.length === O.fahrzeuge.length && fz.length > 1 ? 'alle Fahrzeuge' : fz.map(f => f.name).join(', ')].join(' · ') };
  }

  /* ---------- Excel (.xlsx) ---------- */
  const spalteBuchst = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const excelDatum = t => { const d = new Date(t); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5; };
  async function xlsx(A) {
    await laden(JSZIP, () => window.JSZip);
    const z = new JSZip();
    const zeile = (n, zellen) => `<row r="${n}">${zellen.join('')}</row>`;
    const str = (ref, v, s) => `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    const out = [];
    out.push(zeile(1, [str('A1', A.titel + ' · ' + A.unter + (O.org ? ' · ' + O.org : ''), 1)]));
    out.push(zeile(2, [str('A2', 'Erstellt ' + dmy(Date.now()) + ' ' + hm(Date.now()) + (O.wer ? ' von ' + O.wer : ''), 0)]));
    out.push(zeile(4, A.sp.map((s, i) => str(spalteBuchst(i) + 4, s.label, 1))));
    A.rows.forEach((r, k) => {
      const n = k + 5;
      out.push(zeile(n, A.sp.map((s, i) => {
        const ref = spalteBuchst(i) + n, v = s.get(r);
        if (v == null || v === '') return '';
        if (s.art === 'datum') return `<c r="${ref}" s="2"><v>${excelDatum(v)}</v></c>`;
        if (s.art === 'zahl' && Number.isFinite(+v)) return `<c r="${ref}"><v>${+v}</v></c>`;
        return str(ref, String(v), 3);
      }).filter(Boolean)));
    });
    const breite = A.sp.map(s => s.art === 'text' && /Bemerkung|Hinweis/.test(s.label) ? 40 : Math.max(10, Math.min(28, s.label.length + 2)));
    const last = spalteBuchst(A.sp.length - 1) + (A.rows.length + 4);
    z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    z.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Fahrtenbuch" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Fahrtenbuch!$A$4:$' + last.replace(/(\D+)(\d+)/, '$1$$$2') + '</definedName></definedNames></workbook>');
    z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>');
    z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${breite.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('')}</cols><sheetData>${out.join('')}</sheetData><autoFilter ref="A4:${last}"/></worksheet>`);
    return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /* ---------- Word (.docx), A4 quer, Tabelle mit Kopfzeile auf jeder Seite ---------- */
  async function docx(A) {
    await laden(JSZIP, () => window.JSZip);
    const z = new JSZip();
    const nSp = A.sp.length, pt = nSp > 14 ? 14 : nSp > 10 ? 16 : 18; // halbe Punkte: 7 / 8 / 9 pt
    const run = (t, b) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}<w:sz w:val="${pt}"/></w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
    const zelle = (t, b) => `<w:tc><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${String(t).split('\n').map((x, i) => (i ? '<w:r><w:br/></w:r>' : '') + run(x, b)).join('')}</w:p></w:tc>`;
    const kopf = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${A.sp.map(s => zelle(s.label, true).replace('<w:tc>', '<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="E6E6E6"/></w:tcPr>')).join('')}</w:tr>`;
    const body = A.rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${A.sp.map(s => zelle(txt(s, r))).join('')}</w:tr>`).join('');
    const rand = 'w:val="single" w:sz="4" w:space="0" w:color="999999"';
    const p = (t, sz, b) => `<w:p><w:r><w:rPr>${b ? '<w:b/>' : ''}<w:sz w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r></w:p>`;
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      ${p(A.titel + (O.org ? ' · ' + O.org : ''), 32, true)}${p(A.unter, 22)}${p('Erstellt ' + dmy(Date.now()) + ' ' + hm(Date.now()) + (O.wer ? ' von ' + O.wer : '') + ' · ' + A.rows.length + ' Fahrten', 18)}
      ${A.rows.length ? `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top ${rand}/><w:left ${rand}/><w:bottom ${rand}/><w:right ${rand}/><w:insideH ${rand}/><w:insideV ${rand}/></w:tblBorders><w:tblCellMar><w:left w:w="50" w:type="dxa"/><w:right w:w="50" w:type="dxa"/></w:tblCellMar></w:tblPr>${kopf}${body}</w:tbl>` : p('Keine Fahrten in diesem Zeitraum.', 20)}
      <w:p/><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/document.xml', doc.replace(/\n\s*/g, ''));
    return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------- PDF, A4 quer: allgemein (auch für die Auswertung) ----------
     blocks: [{ h: 'Titel' } | { p: 'Text' } | { kpi: [[Bezeichnung, Wert], …] } | { cols: [{ label, art }], rows: [[…]] }] */
  async function pdfDoc(titel, unter, blocks, quer = true, meta) {
    const M = meta || O || {};
    await laden(JSPDF, () => window.jspdf);
    const d = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: quer ? 'landscape' : 'portrait' });
    const PW = d.internal.pageSize.getWidth(), PH = d.internal.pageSize.getHeight(), X = 28, B = PW - 2 * X, UNTEN = PH - 30;
    const jetzt = 'Erstellt ' + dmy(Date.now()) + ' ' + hm(Date.now()) + (M.wer ? ' von ' + M.wer : '');
    let y = 0, seite = 0;
    const fuss = () => { d.setFont('helvetica', 'normal'); d.setFontSize(7.5); d.setTextColor(110); d.text(`${titel} · ${unter} · Seite ${seite}`, X, PH - 14, { maxWidth: B - 150 }); d.text(jetzt, PW - X, PH - 14, { align: 'right' }); d.setTextColor(0); };
    const neueSeite = () => {
      if (seite) { fuss(); d.addPage(); } seite++; y = 30;
      if (seite === 1) {
        d.setFont('helvetica', 'bold'); d.setFontSize(16); d.text(titel + (M.org ? ' · ' + M.org : ''), X, y + 12);
        d.setFont('helvetica', 'normal'); d.setFontSize(10.5); const u = d.splitTextToSize(unter, B); d.text(u, X, y + 28); y += 28 + u.length * 13;
        d.setFontSize(8); d.setTextColor(110); d.text(jetzt, X, y); d.setTextColor(0); y += 12;
      }
    };
    const platz = h => { if (y + h > UNTEN) { neueSeite(); return true; } return false; };
    neueSeite();
    for (const bl of blocks) {
      if (bl.h) { platz(40); y += 8; d.setFont('helvetica', 'bold'); d.setFontSize(12.5); d.text(bl.h, X, y + 10); y += 18; d.setFont('helvetica', 'normal'); continue; }
      if (bl.p) { d.setFont('helvetica', 'normal'); d.setFontSize(9.5); const l = d.splitTextToSize(bl.p, B); platz(l.length * 12); d.text(l, X, y + 9); y += l.length * 12 + 4; continue; }
      if (bl.kpi) {
        const n = Math.min(bl.kpi.length, quer ? 6 : 4), w = B / n, h = 34; let i = 0;
        for (const [k, v] of bl.kpi) {
          if (i % n === 0) { if (i) y += h + 4; platz(h + 4); }
          const x = X + (i % n) * w; d.setDrawColor(46, 107, 62); d.setLineWidth(1); d.roundedRect(x, y, w - 6, h, 4, 4, 'S');
          d.setFontSize(7.5); d.setTextColor(90); d.text(String(k), x + 6, y + 11, { maxWidth: w - 16 }); d.setTextColor(0);
          d.setFont('helvetica', 'bold'); d.setFontSize(12.5); d.text(String(v), x + 6, y + 27, { maxWidth: w - 16 }); d.setFont('helvetica', 'normal'); i++;
        }
        y += h + 10; d.setLineWidth(0.5); continue;
      }
      if (!bl.cols) continue;
      const nSp = bl.cols.length, fs = nSp > 14 ? 6.5 : nSp > 10 ? 7.5 : 8.5, lh = fs * 1.22, pd = 3;
      if (!bl.rows.length) { d.setFontSize(9.5); platz(14); d.setTextColor(110); d.text('Keine Einträge.', X, y + 9); d.setTextColor(0); y += 16; continue; }
      d.setFontSize(fs);
      const wunsch = bl.cols.map((s, i) => { d.setFont('helvetica', 'bold'); let w = Math.min(d.getTextWidth(s.label), 70); d.setFont('helvetica', 'normal'); for (const z of bl.rows) w = Math.max(w, Math.min(d.getTextWidth(String(z[i] ?? '')), s.art === 'text' ? 170 : 90)); return w + 2 * pd; });
      const sum = wunsch.reduce((a, b) => a + b, 0), breit = wunsch.map(w => sum < B && !bl.voll ? w * Math.min(B / sum, 1.6) : w * B / sum), TB = breit.reduce((a, b) => a + b, 0);
      const zelleX = (x, i, t) => bl.cols[i].art === 'zahl' ? [x + breit[i] - pd, { align: 'right' }] : [x + pd, undefined];
      const kopf = () => {
        d.setFont('helvetica', 'bold'); d.setFontSize(fs);
        const ls = bl.cols.map((s, i) => d.splitTextToSize(s.label, breit[i] - 2 * pd)), h = Math.max(...ls.map(l => l.length)) * lh + 2 * pd;
        d.setFillColor(230, 230, 230); d.rect(X, y, TB, h, 'F');
        let x = X; ls.forEach((l, i) => { const [tx, o] = zelleX(x, i); d.text(l, tx, y + pd + fs * 0.85, o); x += breit[i]; });
        y += h; d.setDrawColor(120); d.line(X, y, X + TB, y); d.setFont('helvetica', 'normal'); d.setDrawColor(200);
      };
      platz(4 * lh + 20); kopf();
      bl.rows.forEach((z, k) => {
        d.setFontSize(fs);
        const fett = bl.summe && k === bl.rows.length - 1;
        const ls = z.map((t, i) => d.splitTextToSize(String(t ?? ''), breit[i] - 2 * pd)), h = Math.max(1, ...ls.map(l => l.length)) * lh + 2 * pd;
        if (platz(h)) kopf();
        if (k % 2) { d.setFillColor(246, 246, 246); d.rect(X, y, TB, h, 'F'); }
        if (fett) d.setFont('helvetica', 'bold');
        let x = X; ls.forEach((l, i) => { if (l.length) { const [tx, o] = zelleX(x, i); d.text(l, tx, y + pd + fs * 0.85, o); } x += breit[i]; });
        if (fett) d.setFont('helvetica', 'normal');
        y += h; d.line(X, y, X + TB, y);
      });
      y += 8;
    }
    fuss();
    return d.output('blob');
  }
  const pdf = A => pdfDoc(A.titel, A.unter + ' · ' + A.rows.length + ' Fahrten', A.rows.length ? [{ cols: A.sp, rows: A.rows.map(r => A.sp.map(s => txt(s, r))), voll: true }] : [{ p: 'Keine Fahrten in diesem Zeitraum.' }]);

  /* ---------- Text (.txt): Kopf + Tabulator-getrennt (lässt sich auch in Excel einfügen) ---------- */
  function text(A) {
    const zz = s => String(s).replace(/[\t\r\n]+/g, ' ');
    const l = [A.titel + (O.org ? ' · ' + O.org : ''), A.unter, 'Erstellt ' + dmy(Date.now()) + ' ' + hm(Date.now()) + (O.wer ? ' von ' + O.wer : '') + ' · ' + A.rows.length + ' Fahrten', '',
      A.sp.map(s => zz(s.label)).join('\t'), ...A.rows.map(r => A.sp.map(s => zz(txt(s, r))).join('\t'))];
    return new Blob(['\ufeff' + l.join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' });
  }

  function speichern(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  /* ---------- Dialog ---------- */
  const chip = (attr, v, on, t) => `<button type="button" ${attr}="${esc(v)}" class="${on ? 'on' : ''}" aria-pressed="${on}">${esc(t)}</button>`;
  function zeichnen() {
    const dl = document.getElementById('dlg'), box = document.getElementById('dlgIn');
    const wahl = O.spalten.filter(s => !s.fix);
    box.innerHTML = `<h2>Exportieren</h2><form id="fExp" class="exp">
      <div class="lbl">Format</div><div class="chips">${FORMATE.map(f => chip('data-fmt', f.id, W.fmt === f.id, f.name)).join('')}</div>
      <div class="lbl">Fahrzeuge</div><div class="chips">${chip('data-fzalle', '1', W.fz.size === O.fahrzeuge.length, 'Alle')}${O.fahrzeuge.map(f => chip('data-fz', f.id, W.fz.has(f.id), f.name)).join('')}</div>
      <div class="lbl">Zeitraum</div>
      ${zeitraumHtml(W, O.jahre)}
      <div class="lbl">Angaben <button type="button" class="klein" data-spalle="1">${W.sp.size === wahl.length ? 'Keine' : 'Alle'}</button></div>
      <p class="mute" style="margin:0 0 6px;font-size:14px">Datum und Fahrzeug sind immer dabei.</p>
      <div class="sp">${wahl.map(s => `<label class="ck"><input type="checkbox" data-sp="${esc(s.id)}"${W.sp.has(s.id) ? ' checked' : ''}> ${esc(s.label)}</label>`).join('')}</div>
      <p class="mute" id="eInfo" style="margin:10px 0 0;font-size:15px"></p>
      <p class="err" id="eErr"></p>
      <div class="row"><button type="button" data-ab="1">Abbrechen</button><button class="pri" id="eGo">Herunterladen</button></div></form>`;
    info();
    if (!dl.open) dl.showModal();
  }
  function info() {
    const el = document.getElementById('eInfo'); if (!el) return;
    if (!W.fz.size) return el.textContent = 'Bitte mindestens ein Fahrzeug wählen.';
    if (zeitraumOk(W)) return el.textContent = zeitraumOk(W);
    const A = auswahl(); el.textContent = `${A.rows.length} Fahrt${A.rows.length === 1 ? '' : 'en'} · ${A.unter}`;
  }
  function klick(e) {
    if (!document.getElementById('fExp')) return;
    const b = e.target.closest('button'); if (!b) return;
    const ds = b.dataset; let neu = true;
    if (ds.fmt) W.fmt = ds.fmt;
    else if (ds.fzalle) W.fz = W.fz.size === O.fahrzeuge.length ? new Set() : new Set(O.fahrzeuge.map(f => f.id));
    else if (ds.fz) W.fz.has(ds.fz) ? W.fz.delete(ds.fz) : W.fz.add(ds.fz);
    else if (zeitraumKlick(W, ds)) {}
    else if (ds.spalle) W.sp = W.sp.size === O.spalten.filter(s => !s.fix).length ? new Set() : new Set(O.spalten.filter(s => !s.fix).map(s => s.id));
    else if (ds.ab) { document.getElementById('dlg').close(); neu = false; }
    else neu = false;
    if (neu) zeichnen();
  }
  function aendern(e) {
    if (e.target.dataset && e.target.dataset.sp) { e.target.checked ? W.sp.add(e.target.dataset.sp) : W.sp.delete(e.target.dataset.sp); const b = document.querySelector('[data-spalle]'); if (b) b.textContent = W.sp.size === O.spalten.filter(s => !s.fix).length ? 'Keine' : 'Alle'; }
  }
  async function los(e) {
    if (e.target.id !== 'fExp') return;
    e.preventDefault();
    const err = document.getElementById('eErr'); err.textContent = '';
    if (!W.fz.size) return err.textContent = 'Bitte mindestens ein Fahrzeug wählen.';
    if (zeitraumOk(W)) return err.textContent = zeitraumOk(W);
    const A = auswahl(), f = FORMATE.find(x => x.id === W.fmt), go = document.getElementById('eGo');
    go.disabled = true; go.textContent = 'Wird erstellt …';
    try {
      const blob = W.fmt === 'xlsx' ? await xlsx(A) : W.fmt === 'docx' ? await docx(A) : W.fmt === 'pdf' ? await pdf(A) : text(A);
      const j = jahrListe(W), teil = (j.length > 1 ? j[0] + '-' + j[j.length - 1] : j[0]) + (W.art === 'jahr' || W.monate.size === 12 ? '' : '_' + [...W.monate].sort((a, b) => a - b).map(m => pad(m + 1)).join('-'));
      const fzT = A.fz.length === 1 ? '_' + A.fz[0].name : A.fz.length === O.fahrzeuge.length ? '' : '_' + A.fz.length + '_Fahrzeuge';
      speichern(blob, dateiName(`Fahrtenbuch_${teil}${fzT}`) + '.' + f.ext);
      document.getElementById('dlg').close();
      O.msg && O.msg(`${f.name}-Datei mit ${A.rows.length} Fahrt${A.rows.length === 1 ? '' : 'en'} erstellt.`);
    } catch (x) {
      console.warn(x); err.textContent = navigator.onLine ? 'Die Datei konnte nicht erstellt werden.' : 'Die Datei konnte nicht erstellt werden. Beim ersten Mal braucht es Internet.';
      go.disabled = false; go.textContent = 'Herunterladen';
    }
  }
  let verbunden = false;
  function open(o) {
    O = o;
    const alt = W;
    W = {
      fmt: alt ? alt.fmt : 'xlsx', art: alt ? alt.art : 'jahr', jahre: alt && alt.jahre.size ? alt.jahre : new Set([o.jahr]), monate: alt ? alt.monate : new Set([new Date().getMonth()]),
      fz: new Set(o.vorwahl ? [o.vorwahl] : o.fahrzeuge.map(f => f.id)),
      sp: alt ? new Set([...alt.sp].filter(id => o.spalten.some(s => s.id === id)).concat(o.spalten.filter(s => !s.fix && !alt.alle.has(s.id)).map(s => s.id))) : new Set(o.spalten.filter(s => !s.fix).map(s => s.id))
    };
    W.alle = new Set(o.spalten.map(s => s.id));
    if (!verbunden) { verbunden = true; const box = document.getElementById('dlgIn'); box.addEventListener('click', klick); box.addEventListener('change', aendern); box.addEventListener('submit', los); }
    zeichnen();
  }
  window.FBExport = { open, pdfDoc, speichern, dateiName, chip, zeitraumHtml, zeitraumKlick, zeitraumText, zeitraumOk, imZeitraum, jahrListe, MON, dmy, hm, esc,
    _test: { xlsx, docx, pdf, text, setO: o => { O = o; } } };
})();
