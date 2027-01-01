/* Titelblatt eines Einsatzes (Bastian 2027-01-01: «Wenn der Einsatz abgeschlossen wird, will ich ein Titelblatt mit den wichtigsten Angaben»).
   Eine Seite A4 hoch, erstes Blatt im ZIP und im Einsatzarchiv (00_Titelblatt.pdf). Füllt sich selbst aus den Einsatzdaten.
   Bastian zum Muster: «Wichtig wären die Ankunftszeiten von ELW oder dem ersten Fahrzeug. Atemschutz weg. Visum weg.»

   Von Hand (freiwillig, beim Schliessen oder im Einsatzarchiv «Titelblatt ergänzen»), gespeichert im Journal-Dokument des Einsatzes
   journale/fw<Zeit>.titel (ohne Journal: el_einsaetze/fw<Zeit>.titel) = { zus, ank: { t, name } | null, ankElw: { t, name } | null, upd, by }.
   Ankunftszeiten: zuerst die echten Meldungen «vor Ort» aus der App Maschinist (Knopf oder Ortung, Journal + Mittel), sonst die von Hand
   eingetragene Zeit. Nie geschätzt: fehlt beides, steht «nicht erfasst» auf dem Blatt.

   FWTitel.ankunft(D)            → { erstes: { t, name, hand } | null, elw: … | null, auto: { erstes, elw } }
   FWTitel.frage(D, E, o)        → Dialog; Promise<{ zus, ank, ankElw } | null (Abbrechen)>   o = { knopf, abbrechen, titel }
   FWTitel.pdf(D, E, o)          → ArrayBuffer   o = { dateien: [Pfade], verm: [Dokumente], bild: { url, art, w, h } | null, logo } */
(function () {
'use strict';
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const dt = t => t ? dmy(t) + ' ' + hm(t) : '-';
const TAG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[«»„“”]/g, '"').replace(/[‘’]/g, "'").replace(/·/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
const obj = v => v && typeof v === 'object' ? v : {};
const str = (v, n) => String(v ?? '').trim().slice(0, n || 120);
const ZUS_MAX = 600;

/* ---------- Daten ---------- */
const haupt = D => (D.journale || []).find(j => j.id === 'fw' + D.t0) || (D.journale || [])[0] || null;
const titelDaten = D => { const j = haupt(D); return obj((j && j.titel) || (D.el && D.el.titel)); };
const istElw = n => /\bELW\b|Einsatzleit|Kommandofahrzeug|\bKdoF\b/i.test(String(n || ''));
// Echte Meldungen «vor Ort» (App Maschinist: Journal «<Fahrzeug> am Einsatzort» / «<Fahrzeug> Status vor Ort», Mittel st = vorort)
function autoAnkunft(D) {
  const L = [], t0 = (D.t0 || 0) - 60000;
  (D.journale || []).forEach(j => {
    (j.eintraege || []).forEach(e => { const m = /^(.+?) (am Einsatzort|Status vor Ort)$/.exec(String(e.text || ''));
      if (m && /^Maschinist /.test(String(e.dev || '')) && e.t >= t0) L.push({ t: e.t, name: String(e.dev).slice(11) || m[1] }); });
    Object.values(obj(obj(j.mittel).fz)).forEach(x => { if (x && x.st === 'vorort' && x.stT >= t0) L.push({ t: x.stT, name: x.name || '' }); });
  });
  L.sort((a, b) => a.t - b.t);
  return { erstes: L[0] || null, elw: L.find(x => istElw(x.name)) || null };
}
function ankunft(D) {
  const a = autoAnkunft(D), h = titelDaten(D), ok = x => x && typeof x.t === 'number' && x.t > 0;
  return { erstes: a.erstes || (ok(h.ank) ? { ...h.ank, hand: true } : null), elw: a.elw || (ok(h.ankElw) ? { ...h.ankElw, hand: true } : null), auto: a };
}
// Ende: geschlossen = spätestes Ende der Teile (oder fw_abschluss-Merker), sonst noch offen
function ende(D) {
  const T = [...(D.journale || []), ...(D.mf || []), ...(D.asue || [])], zu = T.length ? T.every(x => x.closed) : !!(D.el && D.el.closed);
  const e = Math.max(0, ...T.map(x => +x.end || 0), D.el && D.el.closed ? +D.el.end || 0 : 0, +D.abschluss || 0);
  return zu || D.abschluss ? (e || null) : null;
}
function fuehrung(D) {
  const j = haupt(D) || {}, at = (D.asue || [])[0] || null;
  let d = null; try { d = window.FWFuehrung && FWFuehrung.daten1 ? FWFuehrung.daten1(j, null, at) : null; } catch (e) {}
  const zeilen = [['Einsatzleiter', (d && d.el) || j.el || (D.el && D.el.el) || '']];
  if (d) { if (d.stv.length) zeilen.push(['Stellvertretung', d.stv.map(x => x.n).join(', ')]);
    d.fu.slice(0, 3).forEach(x => zeilen.push([x.kurz || 'Führungsunterstützung', x.n]));
    (d.rest || []).flat().filter(x => /atemschutzoff/i.test(x.name || x.kurz || '')).slice(0, 1).forEach(x => zeilen.push(['Atemschutzoffizier', x.n])); }
  if (!zeilen.some(z => /Atemschutzoff/.test(z[0])) && at && at.aso) zeilen.push(['Atemschutzoffizier', at.aso]);
  let f = null; try { f = window.FWFuehrung && j.fuehrung ? FWFuehrung.clean(j.fuehrung) : j.fuehrung; } catch (e) { f = j.fuehrung; }
  const wechsel = f && f.aktiv ? { seit: f.seit || f.gilt || 0, text: [f.gel ? 'Gesamteinsatzleitung ' + (f.gelOrg || 'Polizei') + ' ' + f.gel : '', f.bl ? 'Bereichsleiter Feuerwehr ' + f.bl : '',
    (f.ab || []).length ? ((f.ab || []).length === 1 ? 'Abschnitt ' : (f.ab || []).length + ' Abschnitte: ') + f.ab.map(a => a.name + (a.ao ? ' (' + a.ao + ')' : '')).join(', ') : ''].filter(Boolean).join(', ') } : null;
  return { zeilen: zeilen.filter(z => z[1]), wechsel };
}
function kraefte(D) {
  const j = (D.journale || []).find(x => x.mittel && window.FWMittel && !FWMittel.bericht(x.mittel).leer);
  if (!j) return null;
  const B = FWMittel.bericht(j.mittel), T = B.total;
  return { adf: T.adf, fz: T.fz, eigen: { adf: T.ownAdf, fz: T.ownFz, liste: B.fz }, ex: B.ex, offen: T.offen };
}
function stufe(D) { const j = (D.journale || []).find(x => x.nach && x.nach.stufe && x.nach.stufe.name); return (j && j.nach.stufe.name) || (D.el && D.el.stufe) || ''; }
function personen(verm) {
  const V = (verm || []).filter(v => v && v.id !== 'keine' && +v.n > 0);
  if (!V.length) return (verm || []).some(v => v && v.keine) ? { keine: true } : null;
  const n = V.reduce((s, v) => s + (+v.n || 0), 0), gef = V.filter(v => v.gef).reduce((s, v) => s + (+v.n || 0), 0);
  return { n, gef, offen: n - gef };
}
function prio(D) {
  let R = []; try { R = window.FWArchiv && FWArchiv.gesamtRows ? FWArchiv.gesamtRows(D) : []; } catch (e) {}
  return R.filter(r => r.prio);
}
// Inhalt der Einsatzakte aus der Dateiliste (ohne das Titelblatt selbst)
function inhalt(paths) {
  const n = re => paths.filter(p => re.test(p)).length, L = [];
  const add = (c, a, b) => { if (c) L.push(c === 1 ? a : `${b || a} (${c})`); };
  add(n(/^01_Gesamtjournal/), 'Gesamtjournal');
  add(n(/^Journale\//), 'Einsatzjournal', 'Einsatzjournale');
  add(n(/^Mittel\//), 'Mittelübersicht');
  add(n(/^Fuehrung\//), 'Führungsstruktur');
  add(n(/^Mehrfachereignisse\/(Ereignisrapport|Journal)/), 'Mehrfachereignis-Rapport', 'Mehrfachereignis-Rapporte');
  add(n(/^Atemschutz\//), 'Atemschutzüberwachung');
  const f = n(/^Bilder\//); if (f) L.push(f === 1 ? 'Einsatzbilder (1 Datei)' : `Einsatzbilder (${f} Dateien)`);
  add(n(/^Lageskizze\//), 'Lageskizze', 'Lageskizze');
  add(n(/^Brandwache\//), 'Schichtplan Brandwache', 'Schichtpläne Brandwache');
  const a = n(/^Mehrfachereignisse\/Anhaenge\//); if (a) L.push(`Anhänge (${a})`);
  return L;
}

/* ---------- PDF ---------- */
function logoBild() {
  try { const l = window.FWPlattform && FWPlattform.logo(); if (l && /^data:image\/(png|jpe?g)/.test(l)) return l; } catch (e) {}
  try { const i = document.querySelector('img[data-fw-logo]'); if (!i || !i.complete || !i.naturalWidth) return null;
    const cv = document.createElement('canvas'); cv.width = i.naturalWidth; cv.height = i.naturalHeight; cv.getContext('2d').drawImage(i, 0, 0); return cv.toDataURL('image/png'); } catch (e) { return null; }
}
function pdf(D, E, o) {
  o = o || {};
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = 210, H = 297, X = 14, CW = W - 2 * X;
  const RED = '#c8102e', BLUE = '#1557c0', GREY = '#5b6166', INK = '#16181a', LINE = '#c9ccd0';
  const font = (size, b, col) => { doc.setFont('helvetica', b === 'i' ? 'italic' : b ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(col || INK); };
  const T = (t, x, y, size, b, col, opt) => { font(size, b, col); doc.text(clean(t), x, y, Object.assign({ baseline: 'top' }, opt || {})); };
  const wrap = (t, w, size, b) => { font(size, b); return doc.splitTextToSize(clean(t), w); };
  const box = (x, y, w, h) => { doc.setDrawColor(LINE); doc.setLineWidth(.35); doc.setFillColor('#ffffff'); doc.roundedRect(x, y, w, h, 2, 2, 'FD'); };
  const head = (t, x, y) => T(t.toUpperCase(), x, y, 9, 1, BLUE);
  const lab = (t, x, y) => T(t.toUpperCase(), x, y, 6.8, 1, GREY);
  const now = Date.now(), t0 = (D.el && D.el.t) || D.t0, tEnd = ende(D), ueb = !!(E.uebung || (D.el && D.el.uebung === true));
  const org = window.FWPlattform ? FWPlattform.name() : 'Feuerwehr', kurz = window.FWPlattform ? FWPlattform.kurz() : '';
  const h = titelDaten(D), A = ankunft(D), FU = fuehrung(D), K = kraefte(D), P = personen(o.verm), PR = prio(D), IN = inhalt(o.dateien || []);

  // Kopfband
  doc.setFillColor(RED); doc.rect(0, 0, W, 21, 'F');
  const logo = o.logo || logoBild(); let tx = X; if (logo) { try { doc.addImage(logo, /jpe?g/.test(logo.slice(0, 20)) ? 'JPEG' : 'PNG', X, 2.5, 15, 15.6); tx = X + 19; } catch (e) {} }
  T(ueb ? 'Übung - Titelblatt' : 'Einsatz - Titelblatt', tx, 4.2, 17, 1, '#ffffff');
  T(org, tx, 12.2, 9.5, 0, '#ffffff');
  T(tEnd ? 'ABGESCHLOSSEN' : 'NOCH OFFEN', W - X, 4.8, 9, 1, '#ffffff', { align: 'right' });
  T(tEnd ? dt(tEnd) : 'Stand ' + dt(now), W - X, 10.6, 11, 1, '#ffffff', { align: 'right' });

  // Titel
  let y = 27;
  const tw = ueb ? CW - 40 : CW, tl = wrap(E.bez || 'Einsatz', tw, 22, 1).slice(0, 2);
  font(22, 1); doc.text(tl, X, y, { baseline: 'top', lineHeightFactor: 1.1 });
  if (ueb) { doc.setDrawColor(RED); doc.setLineWidth(1); doc.roundedRect(W - X - 36, y - 1, 36, 11, 2, 2, 'S'); T('ÜBUNG', W - X - 18, y + 1.2, 17, 1, RED, { align: 'center' }); }
  y += tl.length * 9.5 + .5;
  const d0 = new Date(t0);
  T([E.adr, `${TAG[d0.getDay()]}, ${dmy(t0)}`, ueb ? 'Übung' : 'Einsatz'].filter(Boolean).join('   -   '), X, y, 10, 0, GREY); y += 7;
  doc.setFillColor(RED); doc.rect(X, y, CW, .8, 'F'); y += 4;

  // Zeiten
  const Z = [['Alarm', hm(t0), ''], ['Ankunft 1. Fahrzeug', A.erstes ? hm(A.erstes.t) : '', A.erstes ? [A.erstes.name, A.erstes.hand ? 'von Hand' : ''].filter(Boolean).join(' - ') : 'nicht erfasst'],
    ['Ankunft ELW', A.elw ? hm(A.elw.t) : '', A.elw ? [A.elw.name, A.elw.hand ? 'von Hand' : ''].filter(Boolean).join(' - ') : 'nicht erfasst'],
    ['Einsatzende', tEnd ? hm(tEnd) : '', tEnd ? (dmy(tEnd) !== dmy(t0) ? dmy(tEnd) : '') : 'noch offen'],
    ['Dauer', tEnd ? (m => (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min')(Math.round((tEnd - t0) / 60000)) : '', tEnd ? '' : 'noch offen'],
    ['Höchste Alarmstufe', stufe(D), stufe(D) ? '' : 'nicht erfasst']];
  const zw = (CW - 5 * 2.5) / 6;
  // Beschriftung bei Bedarf auf zwei Zeilen (z. B. «Ankunft / 1. Fahrzeug»), alle Kästen gleich hoch
  const zl = Z.map(([l]) => wrap(l.toUpperCase(), zw - 5, 6.6, 1).slice(0, 2)), l2 = zl.some(x => x.length > 1) ? 2.6 : 0, hZt = 17 + l2;
  Z.forEach(([l, v, s], i) => { const x = X + i * (zw + 2.5); box(x, y, zw, hZt); font(6.6, 1, GREY); doc.text(zl[i], x + 2.5, y + 2.4, { baseline: 'top', lineHeightFactor: 1.15 });
    const vs = v.length > 8 ? 10.5 : 14, vl = wrap(v || '-', zw - 5, vs, 1)[0]; T(vl, x + 2.5, y + 6 + l2, vs, 1, v ? INK : GREY);
    if (s) T(wrap(s, zw - 5, 7)[0], x + 2.5, y + 12.3 + l2, 7, 0, GREY); });
  y += hZt + 3;

  // Führung | Kräfte
  const cw2 = (CW - 4) / 2;
  const fuL = []; FU.zeilen.slice(0, 5).forEach(([l, v]) => fuL.push({ l, v }));
  let hF = 9.5 + fuL.length * 8.6, wL = [];
  if (FU.wechsel) { wL = wrap(FU.wechsel.text || 'Führungswechsel', cw2 - 7, 9).slice(0, 4); hF += 3.5 + wL.length * 3.9 + 1; }
  const kL = [];
  if (K) { kL.push(['Eigene (' + (K.eigen.adf || 0) + ' AdF, ' + K.eigen.fz + ' Fz)', K.eigen.liste.join(', ') || '-']); K.ex.forEach(([g, l]) => kL.push([g, l.join(', ')])); }
  const kW = kL.map(([l, v]) => [l, wrap(v, cw2 - 7, 9.5).slice(0, 3)]);
  const hKr = K ? 19 + kW.reduce((s, [, L]) => s + 3 + L.length * 4.1 + 2.2, 0) : 17;
  const hK = Math.max(hF, hKr, 30);
  box(X, y, cw2, hK); box(X + cw2 + 4, y, cw2, hK);
  { let yy = y + 3.2, x = X + 3.5; head('Führung', x, yy); yy += 6;
    if (!fuL.length) { T('nicht erfasst', x, yy, 10, 0, GREY); yy += 6; }
    fuL.forEach(({ l, v }) => { lab(l, x, yy); T(wrap(v, cw2 - 7, 11, 1)[0], x, yy + 3, 11, 1); yy += 8.6; });
    if (FU.wechsel) { lab('Führungswechsel' + (FU.wechsel.seit ? ' ' + hm(FU.wechsel.seit) : ''), x, yy); yy += 3.2; font(9); doc.text(wL, x, yy, { baseline: 'top', lineHeightFactor: 1.2 }); } }
  { let x = X + cw2 + 4 + 3.5, yy = y + 3.2; head('Kräfte', x, yy); yy += 6;
    if (!K) T('In «Mittel» nichts erfasst.', x, yy, 10, 0, GREY);
    else { T(String(K.adf), x, yy, 20, 1); font(20, 1); let xx = x + doc.getTextWidth(String(K.adf)) + 1.8; T('AdF', xx, yy + 2.8, 10, 0, GREY);
      xx += 14; T(String(K.fz), xx, yy, 20, 1); font(20, 1); xx += doc.getTextWidth(String(K.fz)) + 1.8; T(K.fz === 1 ? 'Fahrzeug' : 'Fahrzeuge', xx, yy + 2.8, 10, 0, GREY); yy += 10;
      kW.forEach(([l, L]) => { lab(l, x, yy); yy += 3; font(9.5); doc.text(L, x, yy, { baseline: 'top', lineHeightFactor: 1.2 }); yy += L.length * 4.1 + 2.2; }); } }
  y += hK + 3;

  // Personen | Zusammenfassung
  const wP = 50, wZ = CW - wP - 4, zus = str(h.zus, ZUS_MAX), zL = zus ? wrap(zus, wZ - 7, 10).slice(0, 8) : [];
  const hZ = Math.max(19, 11 + Math.max(1, zL.length) * 4.5);
  box(X, y, wP, hZ); box(X + wP + 4, y, wZ, hZ);
  { const x = X + 3.5; head('Vermisste Personen', x, y + 3.2);
    if (!P) T('nicht erfasst', x, y + 10, 9.5, 0, GREY);
    else if (P.keine) T('keine', x, y + 9.5, 12, 1);
    else { T(String(P.n), x, y + 9, 15, 1); T('vermisst', x + 7, y + 11, 8.5, 0, GREY); T(String(P.gef), x + 23, y + 9, 15, 1); T('gefunden', x + 30, y + 11, 8.5, 0, GREY);
      if (P.offen > 0) T(`${P.offen} beim Abschluss noch vermisst`, x, y + 15.5, 7.5, 1, RED); } }
  { const x = X + wP + 4 + 3.5; head('Zusammenfassung', x, y + 3.2);
    if (zL.length) { font(10); doc.text(zL, x, y + 8.6, { baseline: 'top', lineHeightFactor: 1.27 }); } else T('Keine Zusammenfassung eingetragen.', x, y + 9, 9.5, 'i', GREY); }
  y += hZ + 3;

  // Inhalt (unten) – Höhe vorab
  const iCols = 3, iRows = Math.max(1, Math.ceil(IN.length / iCols)), hI = 10.5 + iRows * 5.4;
  const yMax = H - 11 - hI;

  // Wichtigste Ereignisse | Bild: so hoch wie nötig, höchstens bis zum Inhalt
  const bild = o.bild, wB = bild ? 72 : 0, wE = CW - (bild ? wB + 4 : 0);
  const evH = PR.reduce((a, r) => a + wrap(r.text, wE - 24, 9.2, 1).slice(0, 3).length * 4 + 2.8, 0) + 14;
  const bH = bild ? 9 + (wB - 7) * (bild.h || 700) / (bild.w || 1180) + 6 : 0;
  const hE = Math.min(yMax - 3 - y, Math.max(evH, bH, 22)), yI = y + hE + 3;
  box(X, y, wE, hE);
  { const x = X + 3.5, tw2 = wE - 24; let yy = y + 3.2; head('Wichtigste Ereignisse', x, yy); T('Prio-Meldungen aus dem Journal', X + wE - 3.5, yy + .2, 7, 'i', GREY, { align: 'right' }); yy += 6.5;
    if (!PR.length) T('Keine Prio-Meldungen im Journal.', x, yy, 9.5, 'i', GREY);
    const bis = y + hE - 3; let i = 0;
    for (; i < PR.length; i++) { const r = PR[i], L = wrap(r.text, tw2, 9.2, 1).slice(0, 3), hh = L.length * 4 + 1.6, rest = PR.length - i - 1;
      if (yy + hh + (rest ? 6 : 0) > bis) break;
      const pc = window.FWPlattform ? (FWPlattform.prioFor || FWPlattform.prio)(r) : { bg: '#ffe600', ink: INK };
      doc.setFillColor(pc.bg); doc.rect(x + 12.5, yy - .8, wE - 19.5, hh - .3, 'F');
      T(hm(r.t), x, yy, 9.5, 1); font(9.2, 1, pc.ink); doc.text(L, x + 14, yy, { baseline: 'top', lineHeightFactor: 1.2 }); yy += hh + 1.2; }
    if (i < PR.length) T(`+ ${PR.length - i} weitere Prio-Meldung${PR.length - i === 1 ? '' : 'en'} im Gesamtjournal`, x + 14, yy + .5, 8.5, 'i', GREY); }
  if (bild) { const x = X + wE + 4; box(x, y, wB, hE); head(bild.art === 'foto' ? 'Foto' : 'Lageskizze', x + 3.5, y + 3.2);
    const iw = wB - 7, ih0 = iw * (bild.h || 700) / (bild.w || 1180), ih = Math.min(ih0, hE - 17), iw2 = ih < ih0 ? ih * (bild.w || 1180) / (bild.h || 700) : iw;
    try { doc.addImage(bild.url, 'JPEG', x + 3.5 + (iw - iw2) / 2, y + 9, iw2, ih); doc.setDrawColor(LINE); doc.setLineWidth(.2); doc.rect(x + 3.5 + (iw - iw2) / 2, y + 9, iw2, ih); } catch (e) {}
    if (bild.zeile) T(wrap(bild.zeile, iw, 7)[0], x + 3.5, y + 10 + ih, 7, 'i', GREY); }

  // Inhalt der Einsatzakte
  box(X, yI, CW, hI);
  { const x = X + 3.5; head('Inhalt dieser Einsatzakte', x, yI + 3.2); const cw = (CW - 7) / iCols;
    if (!IN.length) T('Keine weiteren Dokumente.', x, yI + 9.5, 9, 'i', GREY);
    IN.forEach((s, i) => { const xx = x + (i % iCols) * cw, yr = yI + 9.6 + Math.floor(i / iCols) * 5.4;
      doc.setDrawColor(GREY); doc.setLineWidth(.3); doc.rect(xx, yr + .2, 3, 3); doc.setDrawColor(INK); doc.setLineWidth(.5); doc.line(xx + .6, yr + 1.8, xx + 1.3, yr + 2.6); doc.line(xx + 1.3, yr + 2.6, xx + 2.6, yr + .8);
      T(wrap(s, cw - 6, 9)[0], xx + 4.5, yr + .1, 9); }); }

  font(7.5, 0, GREY);
  doc.text(clean([kurz, 'Titelblatt', E.bez, E.adr, 'erstellt ' + dt(now)].filter(Boolean).join(' - ')), W / 2, H - 6, { align: 'center' });
  return doc.output('arraybuffer');
}

/* ---------- Dialog beim Schliessen ---------- */
const CSS = `
.fwt{border:0;border-radius:14px;padding:18px 20px;width:min(560px,94vw);max-height:92vh;overflow:auto;background:#fff;color:#16181a;box-shadow:0 20px 60px rgba(0,0,0,.4);font:16px/1.45 Barlow,system-ui,sans-serif}
.fwt::backdrop{background:rgba(0,0,0,.55)}
.fwt h3{font:700 24px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 4px}.fwt .sub{color:#5b6166;margin:0 0 12px;font-size:14.5px}
.fwt label{display:block;font-weight:700;font-size:14.5px;margin:10px 0 4px}.fwt label small{font-weight:500;color:#5b6166}
.fwt textarea{width:100%;box-sizing:border-box;min-height:96px;font:16px/1.4 Barlow,sans-serif;padding:8px 10px;border:1px solid #d8d4ce;border-radius:8px;background:#f7f6f4;color:inherit;resize:vertical}
.fwt .an{border:1px solid #e5e1dc;border-radius:10px;padding:8px 12px;margin:10px 0 0}
.fwt .an b{display:block;font-size:14.5px}.fwt .an .ok{color:#1d7a46;font-weight:600}.fwt .an .mute{color:#5b6166;font-size:13.5px;margin:2px 0 6px}
.fwt .an .row{display:flex;gap:8px;flex-wrap:wrap}.fwt .an input{font:16px Barlow,sans-serif;min-height:42px;padding:4px 10px;border:1px solid #d8d4ce;border-radius:8px;background:#f7f6f4;color:inherit}
.fwt .an input[type=time]{width:120px}.fwt .an input[type=text]{flex:1;min-width:120px}
.fwt .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}
.fwt button{font:600 16px Barlow,sans-serif;min-height:46px;padding:8px 14px;border-radius:8px;border:1px solid #d8d4ce;background:#f7f6f4;color:#16181a;cursor:pointer}
.fwt button.pri{background:#c8102e;border-color:#c8102e;color:#fff}`;
let css = false;
// Zeit HH:MM zum Einsatz: Tag des Alarms, vor dem Alarm (mehr als 1 Std.) = nach Mitternacht
const zeitAus = (v, t0) => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); if (!m) return null; const d = new Date(t0); d.setHours(+m[1], +m[2], 0, 0); let t = d.getTime(); if (t < t0 - 3600e3) t += 864e5; return t; };
function frage(D, E, o) {
  o = o || {};
  if (!css) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); css = true; }
  const h = titelDaten(D), A = autoAnkunft(D), t0 = (D.el && D.el.t) || D.t0;
  const feld = (k, titel, auto, hand) => auto
    ? `<div class="an"><b>${esc(titel)}</b><span class="ok">${esc(hm(auto.t))}${auto.name ? ' · ' + esc(auto.name) : ''}</span> <small class="mute">(gemeldet in der App Maschinist)</small></div>`
    : `<div class="an"><b>${esc(titel)}</b><p class="mute">Nicht automatisch gemeldet. Nur eintragen, wenn die Zeit bekannt ist, sonst leer lassen («nicht erfasst»).</p>
       <div class="row"><input type="time" data-t="${k}" value="${hand && hand.t ? hm(hand.t) : ''}" aria-label="${esc(titel)}: Uhrzeit"><input type="text" data-n="${k}" maxlength="40" placeholder="Fahrzeug (freiwillig)" value="${esc(hand && hand.name || '')}" aria-label="${esc(titel)}: Fahrzeug"></div></div>`;
  const d = document.createElement('dialog'); d.className = 'fwt';
  d.innerHTML = `<h3>${esc(o.titel || 'Titelblatt')}</h3><p class="sub">Das Titelblatt ist das erste Blatt im Einsatzarchiv. Es füllt sich selbst aus. Hier nur, was fehlt, alles freiwillig.</p>
    <label for="fwtZus">Zusammenfassung <small>(2 bis 3 Sätze, freiwillig)</small></label><textarea id="fwtZus" maxlength="${ZUS_MAX}" placeholder="Was ist passiert, was wurde gemacht?">${esc(h.zus || '')}</textarea>
    ${feld('ank', 'Ankunft erstes Fahrzeug', A.erstes, h.ank)}${feld('ankElw', 'Ankunft ELW', A.elw, h.ankElw)}
    <div class="bt"><button type="button" data-x>${esc(o.abbrechen || 'Abbrechen')}</button><button type="button" class="pri" data-ok>${esc(o.knopf || 'Speichern')}</button></div>`;
  document.body.appendChild(d);
  return new Promise(res => {
    const zu = v => { d.close(); d.remove(); res(v); };
    d.addEventListener('cancel', e => { e.preventDefault(); zu(null); });
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) return zu(null);
      const an = k => { const i = d.querySelector(`[data-t=${k}]`); if (!i) return null; const t = zeitAus(i.value, t0); return t ? { t, name: str(d.querySelector(`[data-n=${k}]`).value, 40) } : null; };
      zu({ zus: str(d.querySelector('#fwtZus').value, ZUS_MAX), ank: an('ank'), ankElw: an('ankElw') }); });
    d.showModal();
  });
}
window.FWTitel = { pdf, frage, ankunft, autoAnkunft, titelDaten, haupt, inhalt, ende, ZUS_MAX, _t: { zeitAus, personen, fuehrung, kraefte } };
})();
