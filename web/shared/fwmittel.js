/* Mittelübersicht eines Einsatzes (Bastian 2026-12-22): welche Fahrzeuge der Feuerwehr im Einsatz sind (abhaken)
   und wie viele AdF eingerückt sind (Zahl). Gleiche Daten im Einsatzjournal und im Einsatzleiter.
   Speicher: im Journal-Dokument journale/{Journal-ID}.mittel =
     { fz: { <Fahrzeug-ID>: { ein: true|false, name, t, by } }, adf: Zahl|null, adfT, adfBy }
   Fahrzeuge kommen aus Einstellungen › Grunddaten (FWStamm).
   KEINE Journaleinträge (Bastian 2026-12-22): die Zeit des Abhakens ist nicht die echte Ausrück-/Einrückzeit.

   Mehrfachereignis (Bastian 2026-12-22: «kein Durcheinander»): Pro Zeitpunkt nur EINE Quelle.
   Läuft ein Mehrfachereignis zum Einsatz, führt die App Mehrfachereignisse die Mittel; Journal und Einsatzleiter
   zeigen dann nur dessen Stand (mit Hinweis «aus Mehrfachereignisse»), Abhaken ist gesperrt. Die vorher im Journal
   abgehakten Fahrzeuge und die AdF-Zahl bleiben gespeichert, werden als «Vor dem Mehrfachereignis» angezeigt und
   gelten wieder, sobald das Mehrfachereignis abgeschlossen ist.
   FWMittel.mfPick(ereignisse, start) → laufendes Mehrfachereignis zum Einsatz (gleiche Regel wie Einsatzleiter)
   FWMittel.mfStand(mf, res, stamm, mfSettings) → { name, fz: [{ name, st, lab }], n, total, adf }

   Weitere Mittel (Bastian 2026-12-22): Nachbarwehren, Blaulicht (Rettung, Polizei), Spezialisten, Behörden, Partner
   aus Einstellungen › Grunddaten › Partner & Externe (FWStamm.partner), dazu freie Einträge direkt im Fenster.
   mittel.ex = { <ID>: { ein, auf, name, gruppe, bem, frei, weg, t, by } } (auf = aufgeboten über Alarmstufe, noch nicht vor Ort) – bleibt auch bei laufendem Mehrfachereignis erfassbar
   (diese App führt sie nicht).

   FWMittel.sum(mittel)            → { fz: [Namen im Einsatz], n, adf, ex: [{name, bem, gruppe}], exN }
   FWMittel.liste(mittel)          → [{ id, name, info, ein, t, by, st, stT }] alle Fahrzeuge (Grunddaten + früher abgehakte)
   st/stT = Status aus der App Maschinist ('ausgerueckt' | 'vorort' | 'bereit', Zeitpunkt), FWMittel.stLab(st)
   FWMittel.open({ mittel: () => aktuelles mittel, put: patch => …, who: () => 'Rolle (Name)',
                   may: () => true, closed: () => false, msg })  → Fenster zum Abhaken */
(function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const obj = v => v && typeof v === 'object' ? v : {};
  const stamm = () => { const S = window.FWStamm, d = S && S.read(); return S && S.active(d) ? (Array.isArray(d.fahrzeuge) ? d.fahrzeuge : []) : null; };

  const ST_LAB = { ausgerueckt: 'Ausgerückt', vorort: 'Vor Ort', bereit: 'Einsatzbereit' };
  const stLab = st => ST_LAB[st] || '';
  function liste(m) {
    const fz = obj(obj(m).fz), st = stamm() || [], ids = new Set();
    const L = st.filter(f => f && f.id && f.name).map(f => { ids.add(f.id); const x = obj(fz[f.id]); return { id: f.id, name: f.name, info: f.info || '', ein: !!x.ein, war: !!(x.ein || x.war), t: x.t || 0, by: x.by || '', st: x.st || '', stT: x.stT || 0 }; });
    // Fahrzeuge, die abgehakt waren und inzwischen aus den Grunddaten entfernt wurden, bleiben sichtbar
    for (const [id, x] of Object.entries(fz)) if (!ids.has(id) && x && (x.ein || x.war)) L.push({ id, name: x.name || id, info: '', ein: !!x.ein, war: true, t: x.t || 0, by: x.by || '', alt: true });
    return L;
  }
  /* Weitere Mittel: Grunddaten + freie Einträge (+ abgehakte, die aus den Grunddaten entfernt wurden) */
  const ST = () => window.FWStamm;
  const GR = () => (ST() && ST().GRUPPEN) || ['Nachbarwehr', 'Blaulicht', 'Spezialisten', 'Behörden', 'Partner'];
  const grLab = g => ST() && ST().gruppeLabel ? ST().gruppeLabel(g) : g;
  /* Anzahl AdF und Fahrzeuge einer Organisation (Bastian 2026-12-25). anzSrc 'rueck' = aus der Rückmeldung über
     «Einsatzdaten teilen» (shared/fwrueck.js), 'hand' = von Hand gesetzt (gilt dann, eine spätere Rückmeldung überschreibt sie nicht). */
  const nn = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
  const anz = y => ({ rq: !!y.rq, adf: nn(y.adf), fzn: nn(y.fzn), anzSrc: y.anzSrc || '', anzBy: y.anzBy || '', anzT: y.anzT || 0 });
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const anzTxt = x => [x.fzn != null ? plural(x.fzn, 'Fahrzeug', 'Fahrzeuge') : '', x.adf != null ? x.adf + ' AdF' : ''].filter(Boolean).join(', ');
  /* Summen: eigene (AdF-Zahl, abgehakte Fahrzeuge) + Partner & Externe vor Ort; unterwegs (aufgeboten) separat, nie doppelt */
  function totals(m, mf) {
    const L = exListe(m).filter(x => x.ein), vor = L.filter(x => !x.auf), weg = L.filter(x => x.auf);
    const s = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0), s0 = sumOwn(m);
    const own = { adf: mf ? mf.adf : s0.adf, fz: mf ? mf.n : s0.n };
    const ext = { adf: s(vor, 'adf'), fz: s(vor, 'fzn'), n: vor.length, offen: vor.filter(x => x.adf == null && x.fzn == null).length };
    return { own, ext, weg: { adf: s(weg, 'adf'), fz: s(weg, 'fzn'), n: weg.length }, adf: (own.adf || 0) + ext.adf, fz: own.fz + ext.fz };
  }
  function exListe(m) {
    const ex = obj(obj(m).ex), S = ST(), d = S && S.read(), st = S && S.active(d) && S.partner ? S.partner(d) : [], ids = new Set();
    const L = st.filter(x => x && x.id && x.name).map(x => { ids.add(x.id); const y = obj(ex[x.id]); return { id: x.id, name: x.name, gruppe: x.typ || 'Partner', info: x.info || '', ein: !!y.ein, war: !!(y.ein || y.war), auf: !!(y.ein && y.auf), bem: y.bem || '', ...anz(y) }; });
    for (const [id, y] of Object.entries(ex)) if (!ids.has(id) && y && !y.weg && (y.frei || y.ein)) L.push({ id, name: y.name || id, gruppe: y.gruppe || 'Partner', info: '', ein: !!y.ein, war: !!(y.ein || y.war), auf: !!(y.ein && y.auf), bem: y.bem || '', ...anz(y), frei: !!y.frei, alt: !y.frei });
    return L;
  }
  function sumOwn(m) { const L = liste(m), a = obj(m).adf; return { n: L.filter(f => f.ein).length, adf: typeof a === 'number' && a >= 0 ? a : null }; }
  function sum(m) {
    const L = liste(m), ein = L.filter(f => f.ein), a = obj(m).adf, ex = exListe(m).filter(x => x.ein);
    return { fz: ein.map(f => f.name), n: ein.length, total: L.filter(f => !f.alt).length, adf: typeof a === 'number' && a >= 0 ? a : null, adfT: obj(m).adfT || 0,
      ex: ex.map(x => ({ name: x.name, bem: x.bem, gruppe: x.gruppe, auf: x.auf, adf: x.adf, fzn: x.fzn })), exN: ex.length, tot: totals(m) };
  }
  // auf = über «Alarmstufe / Nachaufgebot» aufgeboten, noch nicht vor Ort (shared/fwnach.js)
  const exTxt = x => { const a = anzTxt(x), b = [a, x.bem].filter(Boolean).join(', '); return x.name + (b ? ' (' + b + ')' : '') + (x.auf ? ' – ' + (window.FWRueck ? FWRueck.status(x.name, 'auf').lab : 'aufgeboten') : ''); };
  function kurz(m, mf) {
    const s = sum(m), n = mf ? mf.n : s.n, adf = mf ? mf.adf : s.adf;
    const T = totals(m, mf), ext = T.ext.adf || T.ext.fz;
    return n + ' Fahrzeug' + (n === 1 ? '' : 'e') + ' · ' + (adf == null ? '– AdF' : adf + ' AdF') + (s.exN ? ' · ' + s.exN + ' extern' : '') + (ext ? ' · total ' + T.fz + ' Fz / ' + T.adf + ' AdF' : '');
  }

  /* Zusammenfassung «was war im Einsatz» (Bastian 2026-12-22) – ohne Uhrzeiten (die Zeit des Abhakens stimmt nicht).
     Eigene Fahrzeuge, höchste AdF-Zahl, Partner & Externe nach Gruppe mit Bemerkung. Nur gespeicherte Namen nötig. */
  function bericht(m) {
    m = obj(m); const fz = Object.values(obj(m.fz)).filter(x => x && (x.ein || x.war)).map(x => x.name).filter(Boolean);
    const ex = Object.entries(obj(m.ex)).filter(([, y]) => y && !y.weg && (y.ein || y.war)).map(([, y]) => ({ name: y.name || '', gruppe: y.gruppe || 'Partner', bem: y.bem || '', ...anz(y) }));
    const num = v => typeof v === 'number' && v >= 0 ? v : null, adf = Math.max(num(m.adfMax) || 0, num(m.adf) || 0);
    const grs = [...GR(), ...new Set(ex.map(x => x.gruppe).filter(g => !GR().includes(g)))];
    const sx = k => ex.reduce((a, x) => a + (x[k] || 0), 0), exAdf = sx('adf'), exFz = sx('fzn');
    const total = { ownAdf: adf || 0, ownFz: fz.length, exAdf, exFz, adf: (adf || 0) + exAdf, fz: fz.length + exFz, offen: ex.filter(x => x.adf == null && x.fzn == null).map(x => x.name) };
    return { total, fz: fz.sort((a, b) => a.localeCompare(b, 'de', { numeric: true })), adf: adf || (num(m.adf) === 0 ? 0 : null),
      ex: grs.map(g => [grLab(g), ex.filter(x => x.gruppe === g).map(exTxt)]).filter(x => x[1].length), leer: !fz.length && !ex.length && !adf };
  }
  /* PDF (braucht window.jspdf). meta: { title, ort, el, start, end, org } → ArrayBuffer */
  function pdf(m, meta) {
    const B = bericht(m), M = obj(meta), doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), X = 40;
    const cl = t => String(t ?? '').replace(/[–—]/g, '-').replace(/[«»]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
    let y = 40;
    const need = h => { if (y + h > H - 50) { doc.addPage(); y = 40; } };
    const tx = (t, size, bold, col, x) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(col || '#16181a'); const L = doc.splitTextToSize(cl(t), W - 2 * X - ((x || X) - X)); need(L.length * size * 1.3); doc.text(L, x || X, y, { baseline: 'top' }); y += L.length * size * 1.3; };
    tx('Mittelübersicht - was im Einsatz war', 18, 1, '#c8102e'); y += 4;
    tx(M.title || 'Einsatz', 13, 1);
    tx([M.ort, M.el ? 'Einsatzleiter: ' + M.el : '', M.start ? new Date(M.start).toLocaleDateString('de-CH') : ''].filter(Boolean).join('  -  '), 10, 0, '#5b6166');
    y += 6; doc.setFillColor('#c8102e'); doc.rect(X, y, W - 2 * X, 2, 'F'); y += 14;
    const sec = (t, lines) => { need(40); tx(t, 12, 1, '#1557c0'); y += 2; if (!lines.length) tx('keine', 10, 0, '#5b6166', X + 12); lines.forEach(l => tx('- ' + l, 10.5, 0, null, X + 12)); y += 10; };
    sec('Eigene Fahrzeuge', B.fz);
    sec('AdF (höchste eingetragene Zahl)', B.adf != null ? [B.adf + ' AdF eingerückt'] : []);
    if (B.ex.length) B.ex.forEach(([g, l]) => sec(g, l)); else sec('Partner & Externe', []);
    const T = B.total;
    sec('Total im Einsatz', [`Eigene: ${T.ownFz} Fahrzeuge, ${T.ownAdf} AdF`, `Partner & Externe: ${T.exFz} Fahrzeuge, ${T.exAdf} AdF`, `Total: ${T.fz} Fahrzeuge, ${T.adf} AdF`]
      .concat(T.offen.length ? ['Ohne Anzahl: ' + T.offen.join(', ')] : []));
    y += 4; tx('Ohne Uhrzeiten: Die Zeit des Abhakens ist nicht die echte Ausrück- oder Einrückzeit.', 8.5, 0, '#5b6166');
    const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor('#5b6166'); doc.text(cl([M.org, M.title, 'erstellt ' + new Date().toLocaleString('de-CH')].filter(Boolean).join(' - ')), X, H - 22); doc.text(`Seite ${i} / ${n}`, W - X, H - 22, { align: 'right' }); }
    return doc.output('arraybuffer');
  }

  /* Laufendes Mehrfachereignis zum Einsatz: nicht abgeschlossen und frühestens 12 h vor dem Einsatzbeginn eröffnet */
  const mfPick = (docs, start) => (docs || []).find(x => x && !x.closed && (x.created || 0) > (start || 0) - 12 * 3600e3) || null;
  const MFL = { verfuegbar: 'verfügbar', einsatz: 'im Einsatz', rueck: 'Rückfahrt', belassen: 'vor Ort belassen', ausser: 'ausser Betrieb' };
  function mfStand(mf, res, st, mfSet) {
    if (!mf) return null;
    const S = window.FWStamm;
    // nur Fahrzeuge (wie im Journal); Geräte führt die App Mehrfachereignisse weiterhin selbst
    const ms = st && S ? S.mfMittel({ fahrzeuge: st.fahrzeuge }) : Array.isArray(obj(mfSet).mittel) ? mfSet.mittel : [];
    const R = id => (res || []).find(x => x.id === id) || { status: 'verfuegbar' };
    const fz = ms.map(m => { const x = R(m.id), k = x.status === 'verfuegbar' && x.unterwegs ? 'rueck' : (x.status || 'verfuegbar'); return { name: m.name, st: k, lab: MFL[k] || k }; });
    const p = (res || []).filter(x => x.kind === 'p');
    return { name: mf.name || 'Mehrfachereignis', fz, n: fz.filter(f => f.st === 'einsatz' || f.st === 'belassen').length, total: fz.length,
      adf: p.filter(x => x.status === 'verfuegbar' || x.status === 'einsatz').length, adfEin: p.filter(x => x.status === 'einsatz').length, adfFrei: p.filter(x => x.status === 'verfuegbar').length };
  }

  const CSS = `
.fwmi-dlg{border:0;border-radius:14px;padding:0;width:min(540px,94vw);max-height:90vh;background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.fwmi-dlg[open]{display:flex;flex-direction:column}
.fwmi-dlg::backdrop{background:rgba(0,0,0,.55)}
.fwmi-h{display:flex;align-items:center;gap:10px;padding:16px 18px 8px}
.fwmi-h h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0;flex:1}
.fwmi-b{overflow:auto;padding:4px 18px 8px;flex:1 1 auto}
.fwmi-sec{font:700 13px Barlow,sans-serif;letter-spacing:.06em;color:var(--mute,#5b6166);margin:12px 0 8px}
.fwmi-adf{display:flex;align-items:center;gap:8px}
.fwmi-adf button{flex:none;min-width:56px;min-height:56px;font-size:26px;font-weight:700;padding:0}
.fwmi-adf input{flex:1;min-width:0;margin:0;text-align:center;font:700 32px/1 "Barlow Condensed",sans-serif;min-height:56px;padding:4px}
.fwmi-note{font-size:13px;color:var(--mute,#5b6166);margin:6px 0 0}
.fwmi-l{display:flex;flex-direction:column;gap:6px}
.fwmi-w{display:flex;flex-direction:column;border:1px solid var(--line,#d8d4ce);border-radius:10px;background:var(--field,#f7f6f4)}
.fwmi-w.on{border:2px solid #1557c0;background:color-mix(in srgb,#1557c0 12%,var(--field,#f7f6f4))}
.fwmi-r{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:8px 12px;text-align:left;border:0;border-radius:10px;background:transparent;color:inherit;font:600 18px Barlow,sans-serif;justify-content:flex-start}
.fwmi-r i{flex:none;width:30px;height:30px;border:2px solid var(--mute,#5b6166);border-radius:7px;display:grid;place-items:center;font-style:normal;font-size:19px;color:#fff}
.fwmi-r span{flex:1;min-width:0}
.fwmi-r small{display:block;font-size:13px;font-weight:500;color:var(--mute,#5b6166)}
.fwmi-w.on .fwmi-r i{background:#1557c0;border-color:#1557c0}
.fwmi-w.on .fwmi-r small b{color:#1557c0}
.fwmi-r:disabled{opacity:1;cursor:default}
.fwmi-bem{display:flex;gap:6px;padding:0 10px 10px 54px}
.fwmi-bem input{flex:1;margin:0;min-height:40px;padding:6px 10px;font-size:15px}
.fwmi-wx{flex:none;align-self:center;margin:0 8px;min-height:36px;padding:2px 10px;font-size:13px;font-weight:600;color:var(--mute,#5b6166);background:none;border:1px dashed var(--line,#d8d4ce);border-radius:999px}
.fwmi-x{flex:none;min-width:44px;min-height:44px;padding:0;margin-right:6px;border:0;background:none;color:var(--mute,#5b6166);font-size:18px}
.fwmi-g{border:1px solid var(--line,#d8d4ce);border-radius:10px;margin-bottom:8px}
.fwmi-g>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;padding:12px;font:700 17px Barlow,sans-serif;min-height:48px}
.fwmi-g>summary::-webkit-details-marker{display:none}
.fwmi-g>summary::before{content:"▸";color:var(--mute,#5b6166)}.fwmi-g[open]>summary::before{content:"▾"}
.fwmi-g>summary em{margin-left:auto;font-style:normal;font-size:13px;font-weight:700;padding:2px 9px;border-radius:999px;background:var(--field,#f7f6f4);border:1px solid var(--line,#d8d4ce);color:var(--mute,#5b6166)}
.fwmi-g>summary em.on{background:#1557c0;border-color:#1557c0;color:#fff}
.fwmi-g .fwmi-l{padding:0 8px 8px}
.fwmi-neu{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.fwmi-neu input{flex:1 1 180px;margin:0;min-height:44px}
.fwmi-neu select{flex:0 1 170px;min-height:44px;font:16px Barlow,sans-serif;border-radius:8px;border:1px solid var(--line,#d8d4ce);background:var(--field,#f7f6f4);color:var(--ink,#16181a);padding:6px 8px}
.fwmi-neu button{flex:none}
.fwmi-e{color:var(--mute,#5b6166);text-align:center;padding:12px 0;margin:0}
.fwmi-mf{border:2px solid #1557c0;border-radius:10px;padding:10px 12px;margin:6px 0 4px;background:color-mix(in srgb,#1557c0 8%,transparent);font-size:15px}
.fwmi-mf b{display:block;font:700 19px/1.2 "Barlow Condensed",sans-serif}
.fwmi-mf a{display:inline-block;margin-top:8px;font-weight:700;color:#1557c0}
.fwmi-st{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid var(--line,#d8d4ce);border-radius:10px;background:var(--field,#f7f6f4);font-weight:600}
.fwmi-st em{font-style:normal;font-size:14px;color:var(--mute,#5b6166);white-space:nowrap}
.fwmi-st.einsatz,.fwmi-st.belassen{border:2px solid #1557c0}.fwmi-st.einsatz em,.fwmi-st.belassen em{color:#1557c0;font-weight:700}
.fwmi-st.ausser{opacity:.55}.fwmi-st.ausser span{text-decoration:line-through}
.fwmi-page .fwmi-b{overflow:visible;padding:0}
@media(min-width:900px){.fwmi-page .fwmi-b{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start}}
.fwmi-page .fwmi-c1,.fwmi-page .fwmi-c2{background:var(--card,#fff);border:1px solid var(--line,#d8d4ce);border-radius:12px;padding:4px 14px 14px;margin-bottom:14px}
.fwmi-anz{display:flex;flex-wrap:wrap;gap:8px 14px;padding:0 10px 8px 54px}
.fwmi-sp{display:flex;align-items:center;gap:4px}
.fwmi-sp em{font-style:normal;font-size:13px;font-weight:700;color:var(--mute,#5b6166);margin-right:2px}
.fwmi-sp button{min-width:40px;min-height:40px;padding:0;font-size:20px;font-weight:700}
.fwmi-sp input{width:58px;margin:0;min-height:40px;text-align:center;font:700 20px "Barlow Condensed",sans-serif;padding:2px}
.fwmi-rm{margin:0;padding:0 10px 6px 54px;font-size:13.5px;color:var(--mute,#5b6166)}
.fwmi-pr{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0 10px 10px 54px;padding:6px 10px;border-radius:8px;font-size:14px}
.fwmi-pr.offen{border:2px solid #d35400;background:color-mix(in srgb,#d35400 10%,transparent)}.fwmi-pr.offen b{color:#d35400}
.fwmi-pr.ok{border:1px solid #1d7a46;color:#1d7a46;font-weight:600}
.fwmi-ok{min-height:36px;padding:2px 12px;font-size:14px;font-weight:700;background:#1d7a46 !important;border-color:#1d7a46 !important;color:#fff !important}
.fwmi-tot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:4px 0 8px;grid-column:1/-1}
.fwmi-tot>div{border:1px solid var(--line,#d8d4ce);border-radius:10px;padding:6px 10px;background:var(--card,#fff)}
.fwmi-tot>div.t{border:2px solid #1557c0}
.fwmi-tot span{display:block;font-size:12px;font-weight:700;letter-spacing:.04em;color:var(--mute,#5b6166)}
.fwmi-tot b{display:block;font:700 22px/1.1 "Barlow Condensed",sans-serif}
.fwmi-tot p{grid-column:1/-1;margin:0;font-size:13.5px;color:var(--mute,#5b6166)}.fwmi-tot p b{display:inline;font:inherit;font-weight:700;color:#d35400}
@media(max-width:520px){.fwmi-anz,.fwmi-rm{padding-left:12px}.fwmi-pr{margin-left:12px}.fwmi-tot{grid-template-columns:1fr 1fr}.fwmi-tot>div.t{grid-column:1/-1}}
.fwmi-f{display:flex;gap:8px;justify-content:flex-end;padding:10px 18px 16px;border-top:1px solid var(--line,#d8d4ce)}`;
  let cssDone = false;
  const addCss = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  let dlg = null, O = null, adfT = null, adfLast, opened = new Set(), pend = false, inline = false;   // adfLast: zuletzt gesendeter Wert
  const ro = () => !O || !O.may() || O.closed();
  const tippt = () => { const a = document.activeElement; return !!(dlg && a && dlg.contains(a) && a.matches('input[type=text],input:not([type]),.fwmi-bem input,.fwmi-anz input')); };
  function render() {
    if (!dlg || !O || !(inline || dlg.open)) return;
    if (tippt()) { pend = true; return; }   // nicht neu zeichnen, solange jemand tippt (nach dem Verlassen des Felds)
    pend = false;
    const mf = O.mf ? O.mf() : null;
    dlg.querySelector('.fwmi-own').hidden = !!mf; dlg.querySelector('.fwmi-mfv').hidden = !mf;
    if (mf) renderMf(mf); else renderOwn();
    renderEx();
    const r = dlg.querySelector('#fwmiRo'); r.hidden = !ro();
    r.textContent = O.closed() ? 'Einsatz abgeschlossen – nur ansehen.' : 'Deine Rolle darf hier nur ansehen.';
  }
  // «war im Einsatz» bleibt nach dem Abhaken für die Zusammenfassung; ein versehentlicher Haken lässt sich hier entfernen
  const warX = (k, id) => `<button type="button" class="fwmi-wx" data-wx="${k}:${esc(id)}" title="Nicht in der Zusammenfassung (war ein Versehen)">nicht im Einsatz gewesen</button>`;
  function renderOwn() {
    const m = O.mittel() || {}, R = ro(), L = liste(m), s = sum(m);
    const inp = dlg.querySelector('#fwmiAdf');
    if (document.activeElement !== inp && !adfT) inp.value = s.adf == null ? '' : s.adf;
    dlg.querySelectorAll('.fwmi-adf button, .fwmi-adf input').forEach(x => x.disabled = R);
    const mx = obj(m).adfMax;
    dlg.querySelector('#fwmiAdfN').innerHTML = [s.adf != null && obj(m).adfBy ? 'Zuletzt geändert von ' + esc(obj(m).adfBy) : '',
      typeof mx === 'number' && mx > (s.adf || 0) ? `Höchste Zahl bisher: <b>${mx}</b> (für die Zusammenfassung)${R ? '' : ' <button type="button" class="fwmi-wx" data-mx="1">auf ' + (s.adf || 0) + ' zurücksetzen</button>'}` : ''].filter(Boolean).join(' · ');
    dlg.querySelector('#fwmiFzN').textContent = L.length ? `EIGENE FAHRZEUGE · ${s.n} IM EINSATZ` : 'EIGENE FAHRZEUGE';
    dlg.querySelector('.fwmi-own .fwmi-l').innerHTML = L.length ? L.map(f => `<div class="fwmi-w${f.ein ? ' on' : ''}"><button type="button" class="fwmi-r" data-fz="${esc(f.id)}"${R ? ' disabled' : ''}><i>${f.ein ? '✓' : ''}</i><span>${esc(f.name)}<small>${f.ein ? '<b>im Einsatz</b>' : f.war ? 'war im Einsatz' : esc(f.info || 'nicht im Einsatz')}${f.alt ? ' · nicht mehr in den Grunddaten' : ''}</small></span></button>${!f.ein && f.war && !R ? warX('fz', f.id) : ''}</div>`).join('')
      : `<p class="fwmi-e">Die Fahrzeuge kommen aus Einstellungen › Grunddaten › Fahrzeuge. Dort sind noch keine erfasst.</p>`;
  }
  /* Mehrfachereignis führt die eigenen Fahrzeuge und AdF: nur anzeigen */
  function renderMf(mf) {
    const v = dlg.querySelector('.fwmi-mfv'), m = O.mittel() || {}, s = sum(m);
    const vor = [s.n ? s.fz.join(', ') : '', s.adf != null ? s.adf + ' AdF eingerückt' : ''].filter(Boolean).join(' · ');
    v.innerHTML = `<div class="fwmi-mf"><b>Läuft: ${esc(mf.name)}</b>Eigene Fahrzeuge und AdF führt jetzt die App Mehrfachereignisse. Hier wird nur angezeigt; ändern dort. Partner &amp; Externe (unten) trägst du weiterhin hier ein.<br><a href="${esc(O.mfHref || '../mehrfach/')}">Mehrfachereignisse öffnen →</a></div>
      <div class="fwmi-sec">AdF · ${mf.adf} EINGERÜCKT</div><p style="margin:0 0 4px;font-weight:600">${mf.adfEin} im Einsatz · ${mf.adfFrei} verfügbar</p>
      <div class="fwmi-sec">EIGENE FAHRZEUGE · ${mf.n} IM EINSATZ</div>
      <div class="fwmi-l">${mf.fz.length ? mf.fz.map(f => `<div class="fwmi-st ${esc(f.st)}"><span>${esc(f.name)}</span><em>${esc(f.lab)}</em></div>`).join('') : '<p class="fwmi-e">Keine Fahrzeuge erfasst.</p>'}</div>
      ${vor ? `<p class="fwmi-note">Vor dem Mehrfachereignis hier eingetragen: ${esc(vor)}. Bleibt gespeichert und gilt wieder, wenn das Mehrfachereignis abgeschlossen ist.</p>` : ''}`;
  }
  /* Weitere Mittel: pro Gruppe aufklappbar; Gruppen mit Abgehakten sind offen */
  function renderEx() {
    const R = ro(), L = exListe(O.mittel() || {}), box = dlg.querySelector('.fwmi-exl');
    const grs = [...GR(), ...new Set(L.map(x => x.gruppe).filter(g => !GR().includes(g)))];
    const html = grs.map(g => { const l = L.filter(x => x.gruppe === g); if (!l.length) return '';
      const n = l.filter(x => x.ein).length, open = n > 0 || opened.has(g);
      return `<details class="fwmi-g" data-g="${esc(g)}"${open ? ' open' : ''}><summary>${esc(grLab(g))}<em class="${n ? 'on' : ''}">${n ? n + ' im Einsatz' : l.length}</em></summary><div class="fwmi-l">${l.map(x => `
        <div class="fwmi-w${x.ein ? ' on' : ''}"><div style="display:flex;align-items:center"><button type="button" class="fwmi-r" data-ex="${esc(x.id)}"${R ? ' disabled' : ''}><i>${x.ein ? '✓' : ''}</i><span>${esc(x.name)}<small>${x.ein ? (x.auf ? '<b>' + esc(window.FWRueck ? FWRueck.status(x.name, 'auf').lab : 'aufgeboten') + '</b> (noch nicht vor Ort)' : '<b>im Einsatz</b>') + (x.bem ? ' · ' + esc(x.bem) : '') : x.war ? 'war im Einsatz' + (x.bem ? ' · ' + esc(x.bem) : '') : esc(x.info || (x.frei ? 'eigener Eintrag' : ''))}</small></span></button>${!x.ein && x.war && !x.frei && !R ? warX('ex', x.id) : ''}${x.frei && !R ? `<button type="button" class="fwmi-x" data-weg="${esc(x.id)}" title="Eintrag entfernen" aria-label="Entfernen">✕</button>` : ''}</div>
        ${x.ein ? anzHtml(x, R) + `<div class="fwmi-bem"><input data-bem="${esc(x.id)}" value="${esc(x.bem)}" maxlength="80" placeholder="Welche Fahrzeuge / Bemerkung, z. B. TLF, HLF"${R ? ' disabled' : ''}></div>` : ''}</div>`).join('')}</div></details>`; }).join('');
    renderTot();
    box.innerHTML = html || '<p class="fwmi-e">Noch keine Partner oder Externe. In Einstellungen › Grunddaten › Partner &amp; Externe erfassen oder unten direkt eintragen.</p>';
    dlg.querySelector('.fwmi-neu').hidden = R;
  }
  /* Anzahl AdF + Fahrzeuge pro Organisation; «noch prüfen» bis jemand (FU) die Zahlen von Hand setzt oder «Geprüft» tippt */
  const stp = (id, k, v, lab, R) => `<span class="fwmi-sp"><em>${lab}</em><button type="button" data-ad="${esc(id)}:${k}:-1"${R ? ' disabled' : ''} aria-label="${lab} eins weniger">−</button><input type="number" inputmode="numeric" min="0" max="${k === 'adf' ? 999 : 99}" data-an="${esc(id)}:${k}" value="${v == null ? '' : v}" placeholder="–" aria-label="Anzahl ${lab}"${R ? ' disabled' : ''}><button type="button" data-ad="${esc(id)}:${k}:1"${R ? ' disabled' : ''} aria-label="${lab} eins mehr">+</button></span>`;
  function anzHtml(x, R) {
    const RU = window.FWRueck, I = RU && RU.info(x.name), ok = x.anzSrc === 'hand';
    const st = [I && I.ok.length ? RU.okTxt(I.ok) : I && I.will ? 'Auftrag noch nicht bestätigt' : '', I && I.r ? 'gemeldet ' + hm(I.r.t) + ': ' + RU.meldTxt(I.r) : ''].filter(Boolean);
    const neuer = ok && I && I.r && (I.r.t || 0) > (x.anzT || 0) && x.fzn !== I.r.fzn;
    return `${x.auf && x.rq && !R ? `<div class="fwmi-anz"><button type="button" class="fwmi-ok" data-vo="${esc(x.id)}">✓ Vor Ort</button></div>` : ''}<div class="fwmi-anz">${stp(x.id, 'fzn', x.fzn, 'Fahrzeuge', R)}${stp(x.id, 'adf', x.adf, 'AdF', R)}</div>
      ${st.length ? `<p class="fwmi-rm">${st.map(esc).join(' · ')}</p>` : ''}
      <div class="fwmi-pr ${ok ? 'ok' : 'offen'}">${ok ? `✓ Zahlen geprüft${x.anzBy ? ' · ' + esc(x.anzBy) : ''}` : `<b>Noch prüfen</b>${x.anzSrc === 'rueck' ? ' · Fahrzeuge aus der Rückmeldung' : ''}`}
        ${R ? '' : ok ? (neuer ? `<button type="button" class="fwmi-wx" data-rn="${esc(x.id)}">Neue Meldung übernehmen (${esc(RU.meldTxt(I.r))})</button>` : '') : `<button type="button" class="fwmi-ok" data-pr="${esc(x.id)}">✓ Geprüft</button>`}</div>`;
  }
  function renderTot() {
    const box = dlg.querySelector('.fwmi-tot'); if (!box) return;
    const m = O.mittel() || {}, T = totals(m, O.mf ? O.mf() : null), pr = exListe(m).filter(x => x.ein && x.anzSrc !== 'hand').length;
    box.innerHTML = `<div><span>Eigene</span><b>${T.own.fz} Fz · ${T.own.adf == null ? '–' : T.own.adf} AdF</b></div><div><span>Partner &amp; Externe vor Ort</span><b>${T.ext.fz} Fz · ${T.ext.adf} AdF</b></div><div class="t"><span>Total</span><b>${T.fz} Fz · ${T.adf} AdF</b></div>
      ${T.weg.n || pr ? `<p>${[T.weg.n ? plural(T.weg.n, 'Organisation', 'Organisationen') + ' unterwegs' + (T.weg.fz ? ' (' + T.weg.fz + ' Fz)' : '') + ', zählt ab «vor Ort»' : '', pr ? `<b>${pr} noch prüfen</b>` : ''].filter(Boolean).join(' · ')}</p>` : ''}`;
  }
  function putAnz(id, patch) {
    if (ro()) return; const x = exListe(O.mittel()).find(y => y.id === id); if (!x) return;
    putEx(id, { ein: true, name: x.name, gruppe: x.gruppe, ...(x.auf ? { auf: true } : {}), ...(x.frei ? { frei: true } : {}), adf: x.adf, fzn: x.fzn, ...patch, anzSrc: 'hand', anzBy: O.who(), anzT: Date.now() });
  }
  function saveAnz(inp) {
    const [id, k] = inp.dataset.an.split(':'), raw = inp.value.trim(), v = raw === '' ? null : Math.max(0, Math.min(k === 'adf' ? 999 : 99, Math.round(+raw)));
    if (raw !== '' && !isFinite(v)) return; const x = exListe(O.mittel()).find(y => y.id === id); if (!x || (x[k] === v && x.anzSrc === 'hand')) return;
    putAnz(id, { [k]: v });
  }
  function saveAdf() {
    clearTimeout(adfT); adfT = null;
    if (ro() || (O.mf && O.mf())) return;
    const inp = dlg.querySelector('#fwmiAdf'), raw = inp.value.trim();
    const v = raw === '' ? null : Math.max(0, Math.min(999, Math.round(+raw)));
    if (raw !== '' && !isFinite(v)) return;
    const alt = adfLast !== undefined ? adfLast : sum(O.mittel()).adf;
    if (v === alt) return;
    adfLast = v;
    const mx = obj(O.mittel()).adfMax, max = Math.max(typeof mx === 'number' ? mx : 0, v || 0);
    O.put({ adf: v, adfT: Date.now(), adfBy: O.who(), adfMax: max });
  }
  const putEx = (id, patch) => O.put({ ex: { [id]: { ...patch, t: Date.now(), by: O.who() } } });
  function saveBem(inp) {
    if (ro()) return; const id = inp.dataset.bem, x = exListe(O.mittel()).find(y => y.id === id); if (!x) return;
    const v = inp.value.trim().slice(0, 80); if (v === x.bem) return;
    putEx(id, { ein: true, name: x.name, gruppe: x.gruppe, bem: v, ...(x.frei ? { frei: true } : {}) });
  }
  function build(el) {
    addCss();
    inline = !!el;
    if (el) { dlg = el; el.classList.add('fwmi-page'); }
    else { dlg = document.createElement('dialog'); dlg.className = 'fwmi-dlg'; dlg.setAttribute('aria-label', 'Mittelübersicht'); }
    dlg.innerHTML = (inline ? '' : `<div class="fwmi-h"><h3>Mittelübersicht</h3></div>`) + `
      <div class="fwmi-b"><div class="fwmi-tot"></div><div class="fwmi-c1"><div class="fwmi-mfv" hidden></div><div class="fwmi-own">
        <div class="fwmi-sec">EINGERÜCKTE AdF</div>
        <div class="fwmi-adf"><button type="button" data-d="-1" aria-label="Eins weniger">−</button><input id="fwmiAdf" type="number" inputmode="numeric" min="0" max="999" placeholder="Anzahl" aria-label="Anzahl eingerückte AdF"><button type="button" data-d="1" aria-label="Eins mehr">+</button></div>
        <p class="fwmi-note" id="fwmiAdfN"></p>
        <div class="fwmi-sec" id="fwmiFzN">EIGENE FAHRZEUGE</div>
        <div class="fwmi-l"></div>
      </div></div><div class="fwmi-c2">
        <div class="fwmi-sec">PARTNER &amp; EXTERNE</div>
        <div class="fwmi-exl"></div>
        <form class="fwmi-neu"><input name="n" maxlength="60" placeholder="Nicht auf der Liste? z. B. Feuerwehr XY" aria-label="Weiteres Mittel eintragen"><select name="g" aria-label="Gruppe">${GR().map(g => `<option value="${esc(g)}">${esc(grLab(g))}</option>`).join('')}</select><button type="submit">Hinzufügen</button></form>
      </div>
        <p class="fwmi-note" id="fwmiRo" hidden></p>
      </div>` + (inline ? '' : `<div class="fwmi-f"><button type="button" class="pri" data-a="ok">Fertig</button></div>`);
    if (!inline) document.body.appendChild(dlg);
    const inp = dlg.querySelector('#fwmiAdf');
    dlg.addEventListener('click', e => {
      if (!inline && e.target === dlg) return dlg.close();
      const d = e.target.closest('[data-d]');
      if (d) { const v = Math.max(0, (parseInt(inp.value, 10) || 0) + +d.dataset.d); inp.value = v; clearTimeout(adfT); adfT = setTimeout(saveAdf, 1200); return; }
      if (e.target.closest('[data-a=ok]')) return dlg.close();
      if (ro()) return;
      const r = e.target.closest('[data-fz]');
      if (r && !(O.mf && O.mf())) { const f = liste(O.mittel()).find(x => x.id === r.dataset.fz); if (f) O.put({ fz: { [f.id]: { ein: !f.ein, name: f.name, t: Date.now(), by: O.who(), ...(!f.ein ? { war: true } : {}) } } }); return; }
      const x = e.target.closest('[data-ex]');
      if (x) { const it = exListe(O.mittel()).find(y => y.id === x.dataset.ex); if (it) { opened.add(it.gruppe); putEx(it.id, { ein: !it.ein, auf: false, name: it.name, gruppe: it.gruppe, bem: it.bem, ...(it.frei ? { frei: true } : {}), ...(!it.ein ? { war: true } : {}) }); } return; }
      const ad = e.target.closest('[data-ad]');
      if (ad) { const [id, k, d] = ad.dataset.ad.split(':'), x = exListe(O.mittel()).find(y => y.id === id); if (x) putAnz(id, { [k]: Math.max(0, (x[k] || 0) + +d) }); return; }
      const vo = e.target.closest('[data-vo]'); if (vo) { const x = exListe(O.mittel()).find(y => y.id === vo.dataset.vo); if (x) putEx(x.id, { ein: true, war: true, auf: false, name: x.name, gruppe: x.gruppe, ...(x.frei ? { frei: true } : {}) }); return; }
      const pr = e.target.closest('[data-pr]'); if (pr) { putAnz(pr.dataset.pr, {}); return; }
      const rn = e.target.closest('[data-rn]'); if (rn) { const x = exListe(O.mittel()).find(y => y.id === rn.dataset.rn), I = x && window.FWRueck && FWRueck.info(x.name); if (I && I.r) putAnz(x.id, { fzn: typeof I.r.fzn === 'number' ? I.r.fzn : x.fzn }); return; }
      if (e.target.closest('[data-mx]')) { const a = sum(O.mittel()).adf; O.put({ adfMax: a || 0 }); return; }
      const wx = e.target.closest('[data-wx]');
      if (wx) { const [k, id] = wx.dataset.wx.split(':'); const m = O.mittel() || {};
        if (k === 'fz') { const f = liste(m).find(x => x.id === id); if (f) O.put({ fz: { [id]: { ein: false, war: false, name: f.name, t: Date.now(), by: O.who() } } }); }
        else { const it = exListe(m).find(x => x.id === id); if (it) putEx(id, { ein: false, war: false, name: it.name, gruppe: it.gruppe, bem: it.bem }); }
        return; }
      const w = e.target.closest('[data-weg]');
      if (w) { const it = exListe(O.mittel()).find(y => y.id === w.dataset.weg); if (it) putEx(it.id, { ein: false, war: false, weg: true, name: it.name, gruppe: it.gruppe, frei: true }); }
    });
    dlg.addEventListener('toggle', e => { const g = e.target.closest && e.target.closest('.fwmi-g'); if (g) { if (g.open) opened.add(g.dataset.g); else opened.delete(g.dataset.g); } }, true);
    dlg.querySelector('.fwmi-neu').addEventListener('submit', e => {
      e.preventDefault(); if (ro()) return; const f = e.target.elements, n = f.n.value.trim().slice(0, 60); if (!n) return f.n.focus();
      const g = f.g.value, id = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      opened.add(g); putEx(id, { ein: true, war: true, name: n, gruppe: g, bem: '', frei: true }); f.n.value = ''; f.n.blur(); setTimeout(render, 0);
    });
    dlg.addEventListener('change', e => { if (e.target.matches('[data-bem]')) saveBem(e.target); if (e.target.matches('[data-an]')) saveAnz(e.target); });
    dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-bem],[data-an]')) { e.preventDefault(); e.target.blur(); } });
    dlg.addEventListener('focusout', () => setTimeout(() => { if (pend && !tippt()) render(); }, 0));
    inp.addEventListener('input', () => { clearTimeout(adfT); adfT = setTimeout(saveAdf, 1500); });
    inp.addEventListener('change', () => saveAdf());
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    dlg.addEventListener('close', () => { if (adfT) saveAdf(); const b = dlg.querySelector('[data-bem]:focus'); if (b) saveBem(b); });
    addEventListener('storage', e => { if (e.key === 'fw-stammdaten') render(); });
  }
  /* Eigene App «Mittel»: dasselbe direkt in der Seite (zwei Spalten ab iPad-Breite) */
  function mount(el, o) {
    if (!dlg) build(el);
    O = o; adfT = null; adfLast = undefined; render();
  }
  /* Recht: App «Mittel» › Bearbeiten. Rollen, die die App Mittel (noch) nicht haben, dürfen wie bisher mit «Journal › Einträge schreiben». */
  function darf() {
    const Z = window.FWZugriff; if (!Z) return true;
    try { const z = Z.read(); if (!z || z.admin) return true; return Z.allows(z, 'mittel') ? Z.darf('mittel', 'bearbeiten') : Z.darf('journal', 'schreiben'); } catch (e) { return true; }
  }
  function open(o) {
    if (inline) return;
    if (!dlg) build();
    O = o; adfT = null; adfLast = undefined; opened = new Set();
    if (!dlg.open) dlg.showModal();
    render();
  }
  window.FWMittel = { liste, stLab, exListe, sum, totals, anzTxt, kurz, exTxt, bericht, pdf, open, mount, darf, mfPick, mfStand, render: () => render() };
})();
