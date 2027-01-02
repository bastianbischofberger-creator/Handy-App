/* Führungsstruktur im Einsatz – Feuerwehr RTL (Bastian 2026-12-22: «Führungswechsel / Aufbauorganisationsänderung»).
   Vorerst eine eigene App (web/fuehrung). Der Baustein hier ist so gebaut, dass ihn später auch Einsatzleiter, Journal
   und die Rollen benutzen können (gleiche Daten, gleiche Anzeige).

   Daten: im Einsatzjournal-Dokument journale/{Journal-ID}.fuehrung (gleich wie die Mittel, gleiche ID «fw<Zeit>» wie Einsatzleiter):
     { aktiv: true|false,          // true = Kachel 2 «Führen mit Bereichsleitung und Abschnitten» (Führungswechsel), false = Kachel 1 «Führung mit Einsatzleiter» (Standard)
       stabOf: 'Name',             // Kachel 1: Stabsoffizier (freiwillig, oben im Stab), wenn kein Login eine solche Funktion hat
       vb: [{ id, name, n }],       // Kachel 1: Verantwortungsbereiche (VB) mit Verantwortlichem, eigene Linie unter der Einsatzleitung (Bastian 2027-01-01)
       seit: Zeit,                 // ab wann der Führungswechsel gilt (Feld «Gilt ab», vorgeschlagen: jetzt)
       gilt: Zeit,                 // ab wann der aktuelle Stand gilt (letzte Änderung; beim Wechsel = seit)
       gel: 'Name', gelOrg: 'Polizei',   // Gesamteinsatzleiter und seine Organisation: nur «Polizei» (Standard) oder «Feuerwehr»; ältere andere Werte bleiben
       blPol: 'Name', blSan: 'Name',     // Bereichsleiter Polizei und Sanität (freiwillig, stehen neben dem Bereichsleiter Feuerwehr)
       bl: 'Name', blStv: 'Name',  // Bereichsleiter Feuerwehr und Stellvertretung
       ab: [{ id, name, ao: 'Name', stv: ['Name', …] }],
       fassungen: [{ nr, was, aktiv, seit, gilt, gel, …, ab, by, upd }],   // jeder gespeicherte Stand (Fassung 1, 2, …)   // Abschnitte: Name (Feuerwehr, geografisch oder frei), Abschnittsoffizier, seine Stellvertretung(en)
   Struktur (Bastian 2026-12-22): Gesamteinsatzleiter > Bereichsleiter Feuerwehr (+ Stv), daneben BL Polizei / Sanität >
   Abschnitte, jeder mit Abschnittsoffizier und der Stellvertretung, die zu ihm gehört.
       upd: Zeit, by: 'Rolle (Name)' }
   Journal (Bastian 2026-12-23): massgebend ist, ab wann die Struktur gilt. Beim Speichern ein Eintrag mit Funktionen, Namen und
   «gilt ab HH:MM» (Eintragszeit bleibt die echte); Änderungen gesammelt pro Speichern; auch «Zurück zur einfachen Führung».
   Das Erstellen des PDF wird nicht journalisiert. Optional o.entry(text) beim mount.

   Zwei Kacheln oben (Bastian 2027-01-01): 1 «Führung mit Einsatzleiter» (Standard bei jedem Einsatz, aktiv = false) und
   2 «Führen mit Bereichsleitung und Abschnitten» (Führungswechsel, aktiv = true). Kachel 1 zeigt das Organigramm der Funktionen
   (EL, EL Stv., FU 1 …, Atemschutz) mit den Namen aus «Namen zu Funktionen» (journale/{id}.fktNamen) – genau gespiegelt, gespeichert
   wird über den Baustein shared/fwfkt.js (o.fkt = { alle(), setze(id, name) }), also nichts doppelt.

   Einbinden:  FWFuehrung.mount(el, { get: () => fuehrung, put: neu => …speichern…, el: () => 'Einsatzleiter', who, may, closed, msg })
   Text:       FWFuehrung.text(f) → eine Zeile für Journal, PDF oder Kopf (später). */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const uid = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const str = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

  /* Daten bereinigen (auch was von aussen kommt) */
  /* Bastian 2027-01-01: Abschnittsoffizier und Bereichsleiter haben je 1–2 FU; die Verantwortungsbereiche gehören zu einem Abschnitt */
  const arr4 = v => (Array.isArray(v) ? v : []).map(x => str(x)).slice(0, 4);
  const vbs = v => (Array.isArray(v) ? v : []).slice(0, 20).map(v => ({ id: str(v && v.id, 30) || uid(), name: str(v && v.name, 60), n: str(v && v.n) })).filter(v => v.name || v.n);
  const voll = l => l.filter(Boolean);
  function clean(f, ohneFassungen) {
    f = f && typeof f === 'object' ? f : {};
    const ab = (Array.isArray(f.ab) ? f.ab : []).slice(0, 30).map(a => ({
      id: str(a && a.id, 30) || uid(), name: str(a && a.name, 60), ao: str(a && a.ao),
      stv: (Array.isArray(a && a.stv) ? a.stv : []).map(x => str(x)).filter(Boolean).slice(0, 10),
      fu: arr4(a && a.fu), vb: vbs(a && a.vb) }));
    const vb = vbs(f.vb);
    return { aktiv: !!f.aktiv, vb, stabOf: str(f.stabOf), asue2: str(f.asue2), seit: +f.seit || 0, gilt: +f.gilt || +f.seit || 0, gel: str(f.gel), gelOrg: str(f.gelOrg, 60), blPol: str(f.blPol), blSan: str(f.blSan), bl: str(f.bl), blStv: str(f.blStv), blFu: arr4(f.blFu), ab, upd: +f.upd || 0, by: str(f.by, 160),
      ...(ohneFassungen ? { nr: +f.nr || 0, was: str(f.was, 2000) } : { fassungen: (Array.isArray(f.fassungen) ? f.fassungen : []).slice(-60).map(x => clean(x, true)) }) };
  }
  /* Jede gespeicherte Fassung bleibt als eigener Stand (Bastian 2026-12-23: «1 Stunde später kommt ein Abschnitt dazu»),
     damit im Einsatzarchiv jede Fassung als PDF abrufbar ist. Fassung = Kopie ohne die Liste selbst + nr + was (Journaltext). */
  function mitFassung(f, n, was) {
    const alt = f.fassungen.slice();
    if (f.aktiv && !alt.length) alt.push({ ...clean(f, true), nr: 1, was: 'Führungswechsel' });   // Stand von vor den Fassungen
    const { fassungen, ...kopie } = clean(n);
    return { ...n, fassungen: [...alt, { ...kopie, nr: alt.length + 1, was }] };
  }
  const fassungen = f => clean(f).fassungen;
  const leer = f => { const c = clean(f); return !c.gel && !c.blPol && !c.blSan && !c.bl && !c.blStv && !voll(c.blFu).length && !c.ab.some(a => a.ao || a.name || a.stv.length || voll(a.fu).length || a.vb.length); };
  const abName = (a, i) => a.name || 'Abschnitt ' + (i + 1);
  /* Eine Zeile, z. B. «Bereichsleiter Feuerwehr Hptm Muster (Stv Oblt Beispiel) · Nord: AO Lt Frei (Stv Wm Huber)» */
  function text(f) {
    const c = clean(f); if (!c.aktiv) return '';
    const p = c.gel ? [`Gesamteinsatzleiter ${c.gel}${c.gelOrg ? ' (' + c.gelOrg + ')' : ''}`] : [];
    p.push('Bereichsleiter Feuerwehr ' + (c.bl || '–') + (c.blStv ? ` (Stv ${c.blStv})` : '') + (voll(c.blFu).length ? `, FU ${voll(c.blFu).join(', ')}` : ''));
    if (c.blPol) p.push('Bereichsleiter Polizei ' + c.blPol); if (c.blSan) p.push('Bereichsleiter Sanität ' + c.blSan);
    c.ab.forEach((a, i) => p.push(`${abName(a, i)}: AO ${a.ao || '–'}${a.stv.length ? ` (Stv ${a.stv.join(', ')})` : ''}${voll(a.fu).length ? `, FU ${voll(a.fu).join(', ')}` : ''}${a.vb.map(v => `, ${v.name || 'VB'} ${v.n || '–'}`).join('')}`));
    return p.join(' · ');
  }
  /* Kurz für einen Kopf: «BL Muster · 3 Abschnitte» */
  function kurz(f) {
    const c = clean(f); if (!c.aktiv) return '';
    return 'BL ' + (c.bl || '–') + ' · ' + c.ab.length + (c.ab.length === 1 ? ' Abschnitt' : ' Abschnitte');
  }
  /* Recht: App «Führungsstruktur» › Bearbeiten (Ansehen = App öffnen dürfen) */
  function darf() {
    const Z = window.FWZugriff; if (!Z) return true;
    try { const z = Z.read(); if (!z || z.admin) return true; return Z.darf('fuehrung', 'bearbeiten'); } catch (e) { return true; }
  }

  /* Was hat sich geändert? (für den Journaleintrag beim Speichern) */
  function diff(a, b) {
    a = clean(a); b = clean(b); const out = [], w = (t, x, y) => { if (x !== y) out.push(y ? `${t} ${y}${x ? ` (bisher ${x})` : ''}` : `${t} entfernt (bisher ${x})`); };
    w('Gesamteinsatzleiter', a.gel, b.gel); w('Organisation Gesamteinsatzleiter', a.gelOrg, b.gelOrg);
    w('Bereichsleiter Feuerwehr', a.bl, b.bl); w('Stellvertretung Bereichsleiter Feuerwehr', a.blStv, b.blStv);
    w('FU Bereichsleiter', voll(a.blFu).join(', '), voll(b.blFu).join(', '));
    w('Bereichsleiter Polizei', a.blPol, b.blPol); w('Bereichsleiter Sanität', a.blSan, b.blSan);
    b.ab.forEach((x, i) => { const y = a.ab.find(z => z.id === x.id), n = abName(x, i);
      if (!y) return out.push(`neuer Abschnitt ${n}: AO ${x.ao || '–'}${x.stv.length ? ` (Stv ${x.stv.join(', ')})` : ''}`);
      if (y.name !== x.name) out.push(`Abschnitt ${abName(y, a.ab.indexOf(y))} heisst neu ${n}`);
      w(`${n}: Abschnittsoffizier`, y.ao, x.ao); w(`${n}: Stellvertretung`, y.stv.join(', '), x.stv.join(', ')); w(`${n}: FU`, voll(y.fu).join(', '), voll(x.fu).join(', '));
      x.vb.forEach(v => { const u = y.vb.find(z => z.id === v.id); if (!u) return out.push(`${n}: neuer Verantwortungsbereich ${v.name || ''} ${v.n || '–'}`.replace(/\s+/g, ' '));
        if (u.name !== v.name) out.push(`${n}: ${u.name || 'Verantwortungsbereich'} heisst neu ${v.name || 'Verantwortungsbereich'}`); w(`${n}: ${v.name || 'Verantwortungsbereich'}`, u.n, v.n); });
      y.vb.forEach(u => { if (!x.vb.some(z => z.id === u.id)) out.push(`${n}: Verantwortungsbereich ${u.name || u.n} aufgehoben`); }); });
    a.ab.forEach((y, i) => { if (!b.ab.some(z => z.id === y.id)) out.push(`Abschnitt ${abName(y, i)} aufgehoben`); });
    return out;
  }
  /* «Gilt ab» (HH:MM) → Zeitpunkt: heute, oder gestern, wenn die Uhrzeit mehr als 6 Std. in der Zukunft läge */
  function zeit(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()); if (!m) return Date.now();
    const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); let t = d.getTime(); if (t > Date.now() + 6 * 3600e3) t -= 864e5; return t;
  }

  const CSS = `
.fwfo-fl h3{font:700 19px/1.1 "Barlow Condensed",sans-serif;margin:8px 0 6px;color:var(--mute,#5b6166);letter-spacing:.03em}
.fwfo-fl ul{list-style:none;margin:0;padding:0;background:var(--card,#fff);border:1px solid var(--line,#d8d4ce);border-radius:12px}
.fwfo-fl li{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid var(--line,#d8d4ce)}.fwfo-fl li:first-child{border-top:0}
.fwfo-fl li span{flex:1}.fwfo-fl li small{display:block;color:var(--mute,#5b6166);font-size:14px;line-height:1.3}
.fwfo-fl li button{flex:none;min-height:40px}
.fwfo{display:flex;flex-direction:column;gap:14px;--fo:#23407a}
.fwfo-st{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;background:var(--card,#fff);border:3px solid var(--fo);border-radius:12px;padding:12px 14px}
.fwfo-st div{flex:1 1 260px}.fwfo-st small{display:block;font-size:13px;font-weight:700;color:var(--mute,#5b6166);letter-spacing:.03em}
.fwfo-st b{display:block;font:700 22px/1.15 "Barlow Condensed",sans-serif}.fwfo-st span{font-size:15px;color:var(--mute,#5b6166)}
.fwfo-st.einfach{border-color:var(--line,#d8d4ce)}
.fwfo-bt{display:flex;gap:8px;flex-wrap:wrap}
.fwfo-bt .pri,.fwfo-bar .pri{background:var(--fo);border-color:var(--fo);color:#fff}
.fwfo-hint{color:var(--mute,#5b6166);font-size:14.5px;margin:0}
/* Organigramm */
.fwfo-org{display:flex;flex-direction:column;align-items:stretch}
.fwfo-lv{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}
.fwfo-stem{width:3px;height:18px;background:var(--fo);margin:0 auto}
.fwfo-k{background:var(--card,#fff);border:2px solid var(--line,#d8d4ce);border-radius:12px;padding:10px 14px;flex:0 1 300px;min-width:200px}
.fwfo-k>small{display:block;font-size:12.5px;font-weight:700;letter-spacing:.03em;color:var(--mute,#5b6166);text-transform:uppercase}
.fwfo-k>b{display:block;font-size:19px;line-height:1.25;word-break:break-word}
.fwfo-k .lee{color:var(--mute,#5b6166);font-weight:500}
.fwfo-k .sv{margin-top:6px;padding-top:6px;border-top:1px dashed var(--line,#d8d4ce)}
.fwfo-k .sv small{display:block;font-size:12.5px;font-weight:700;color:var(--mute,#5b6166)}.fwfo-k .sv b{display:block;font-size:16.5px;font-weight:600;word-break:break-word}
.fwfo-k.gel{border-color:#1d3a8a;flex-basis:360px}
.fwfo-k.fw{border:3px solid var(--red,#c8102e);flex-basis:340px}.fwfo-k.fw>small{color:var(--red,#c8102e)}
.fwfo-k.ne{opacity:.85}
.fwfo-lv.bl{display:grid;grid-template-columns:1fr minmax(240px,340px) 1fr;gap:12px;align-items:start}
.fwfo-lv.bl>.fwfo-k{min-width:0}.fwfo-lv.bl>.l{justify-self:end;width:100%;max-width:300px}.fwfo-lv.bl>.r{justify-self:start;width:100%;max-width:300px}
.fwfo-lv.bl>.fw{grid-column:2;grid-row:1}.fwfo-lv.bl>.l{grid-column:1;grid-row:1}.fwfo-lv.bl>.r{grid-column:3;grid-row:1}
@media(max-width:640px){.fwfo-lv.bl{grid-template-columns:1fr}.fwfo-lv.bl>*{grid-column:1 !important;grid-row:auto !important;justify-self:stretch !important;max-width:none !important}.fwfo-lv.bl>.fw{order:-1}}
.fwfo-bar2{height:3px;background:var(--fo);margin:0 6%}
.fwfo-ab{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;padding-top:12px}
.fwfo-a{background:var(--card,#fff);border:2px solid var(--fo);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:6px}
.fwfo-a>h4{margin:0;font:700 21px/1.15 "Barlow Condensed",sans-serif;color:var(--fo);word-break:break-word}
.fwfo-a .r small{display:block;font-size:12.5px;font-weight:700;color:var(--mute,#5b6166)}.fwfo-a .r b{display:block;font-size:17.5px;word-break:break-word}
.fwfo-a .r.sv b{font-size:16px;font-weight:600}
.fwfo-a .r b.lee{color:var(--mute,#5b6166);font-weight:500}
@media (prefers-color-scheme:dark){.fwfo{--fo:#7ea2ea}.fwfo-k.gel{border-color:#7ea2ea}}
/* Bearbeiten */
.fwfo-ed h3{font:700 19px/1.1 "Barlow Condensed",sans-serif;margin:0 0 8px;color:var(--mute,#5b6166);letter-spacing:.03em}
.fwfo-ed .g{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.fwfo-ed .box{background:var(--card,#fff);border:2px solid var(--line,#d8d4ce);border-radius:12px;padding:12px 14px}
.fwfo-ed .box.fw{border:3px solid var(--red,#c8102e)}
.fwfo-ed label{display:block;font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin:0 0 10px}
.fwfo-ed .box label:last-child,.fwfo-ed .fwfo-a label:last-of-type{margin-bottom:0}
.fwfo-ed .row{display:flex;gap:6px;align-items:flex-end;margin-bottom:8px}.fwfo-ed .row label{flex:1;margin:0}
.fwfo-ed .fwfo-segl{font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin:0 0 6px}
.fwfo-seg{display:flex;gap:8px}.fwfo-seg button{flex:1 1 0;min-height:52px;font-size:17px;font-weight:500;padding:6px 8px}
.fwfo-seg button.on{border:3px solid var(--red,#c8102e);font-weight:800;color:var(--ink,#16181a);background:var(--card,#fff)}
.fwfo-ed .x{flex:none;width:46px;min-height:46px;padding:0;font-size:20px;color:var(--red,#c8102e)}
.fwfo-ed .add{align-self:flex-start;min-height:40px;font-size:15px}
.fwfo-ed .fwfo-a{gap:0;padding:12px 14px}
.fwfo-ed .neu{border:2px dashed var(--line,#d8d4ce);background:transparent;min-height:120px;font-size:17px}
.fwfo-wahl{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:640px){.fwfo-wahl{grid-template-columns:1fr}}
.fwfo-wahl button{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;text-align:left;min-height:118px;padding:12px 14px;border:3px solid var(--line,#d8d4ce);border-radius:14px;background:var(--card,#fff);color:var(--ink,#16181a);font:inherit}
.fwfo-wahl button b{font:700 23px/1.1 "Barlow Condensed",sans-serif}
.fwfo-wahl button span{font-size:15px;line-height:1.3;color:var(--mute,#5b6166);font-weight:500}
.fwfo-wahl button small{font-size:12.5px;font-weight:800;letter-spacing:.04em;color:var(--mute,#5b6166)}
.fwfo-wahl button:not(.on){background:var(--bg2,#f4f3f1);opacity:.72}
.fwfo-wahl button.on{background:var(--fo);border-color:var(--fo);color:#fff;opacity:1}
.fwfo-wahl button.on b,.fwfo-wahl button.on span{color:#fff}
.fwfo-wahl button.on small{color:var(--fo);background:#fff;border-radius:6px;padding:2px 8px}
.fwfo-wahl button:disabled{opacity:1;cursor:default}
.fwfo-wahl button:not(.on):not(:disabled){cursor:pointer}
.fwfo-lv.fk .fwfo-k{border-color:var(--fo)}
.fwfo-lv.fk .fwfo-k.voll{border-width:3px}
.fwfo-k.voll>b,.fwfo-k .voll>b{font-weight:800}
/* Leer (Bastian 2027-01-01 «gutes Feld, gestrichelt und blau»): überall hellblau gestrichelt wie beim leeren Verantwortungsbereich */
.fwfo-org .fwfo-k.leer,.fwfo-org .fwfo-a.leer{background:#e6edf9;border:2px dashed var(--fo)}.fwfo-k.leer>small{color:var(--fo)}
.fwfo-k .sv.leer,.fwfo-k .r1.leer,.fwfo-stab .r.leer,.fwfo-a .r.leer{background:#e6edf9;border:2px dashed var(--fo);border-radius:8px;padding:4px 8px}
.fwfo-stab .r.leer>small,.fwfo-a .r.leer>small{color:var(--fo)}
.fwfo-a .r.leer{margin-top:2px}
.fwfo-k.neu,.fwfo-a.neu{display:flex;align-items:center;justify-content:center;min-height:74px}.fwfo-a.neu{min-height:120px}
.fwfo-k.neu .fwfo-inl2,.fwfo-a.neu .fwfo-inl2{width:100%;display:flex;flex-direction:column;gap:6px}.fwfo-inl2>input{min-height:40px;font-size:16px;margin:0}
.fwfo-a .fwfo-add small,.fwfo-k .fwfo-add small{display:block;font-size:12px;font-weight:600;color:var(--mute,#5b6166)}
.fwfo-a .r.vbz{border:2px solid #1557c0;border-radius:10px;padding:6px 10px;margin-top:6px}.fwfo-a .r.vbz>small{color:#1557c0}
.fwfo-vs{display:block;color:var(--fo);font-size:15px}
.fwfo-ed .row.vb{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end}
.fwfo-kl{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.fwfo-kl button{min-height:40px;padding:6px 14px;font-weight:700}
.fwfo-kl .pri{background:var(--fo);border-color:var(--fo);color:#fff}
/* Fuss im Organigramm (Bastian 2027-01-01: eigenes Feld darüber überflüssig): Hinweis/Stand links, Knöpfe rechts */
.fwfo-fuss{display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap;margin-top:16px;padding-top:12px;border-top:1px solid var(--line,#d8d4ce)}
.fwfo-fuss>span{flex:1 1 260px;font-size:14px;color:var(--mute,#5b6166)}.fwfo-fuss>span b{color:var(--ink,#16181a)}
/* Helles Feld hinter dem Organigramm: lesbar auch auf dem Startseiten-Foto (Bastian 2027-01-01) */
.fwfo-org{background:color-mix(in srgb,var(--card,#fff) 90%,transparent);border:1px solid var(--line,#d8d4ce);border-radius:14px;padding:16px 14px}
.fwfo-stab .r{padding:2px 8px;border:1px solid transparent}
.fwfo-stab .r.so.voll{border:2px solid var(--fo);border-radius:8px;padding:4px 8px}.fwfo-stab .r.so.voll>small{color:var(--fo)}
.fwfo-stab .r.opt .fwfo-add{font-size:14px;font-weight:600;opacity:.75;min-height:30px;line-height:30px}
.fwfo-nm{all:unset;cursor:pointer;display:block;font-weight:800;font-size:18px;line-height:1.25;word-break:break-word;min-height:28px}
.fwfo-nm:hover{text-decoration:underline dotted}.fwfo-nm:focus-visible{outline:2px solid var(--fo);outline-offset:2px;border-radius:4px}
.fwfo-k.vb .fwfo-nm{font-size:19px}
.fwfo-inl{display:flex;gap:6px;margin-top:4px}.fwfo-inl input{flex:1;min-width:0;min-height:40px;font-size:16px;margin:0}
.fwfo-inl button{flex:none;min-height:40px;padding:4px 12px}.fwfo-inl .pri{background:var(--fo);border-color:var(--fo);color:#fff}
.fwfo-add{all:unset;cursor:pointer;display:block;min-height:32px;line-height:32px;color:var(--fo);font-weight:700;font-size:16px}
.fwfo-add:focus-visible{outline:2px solid var(--fo);outline-offset:2px;border-radius:4px}
.fwfo .off{animation:fwfoBl 2.4s ease-in-out infinite;border-color:#d9a400 !important;border-style:solid !important}
@keyframes fwfoBl{0%,100%{background:#e6edf9}50%{background:#ffe27a}}
@media (prefers-reduced-motion:reduce){.fwfo .off{animation:none;background:#ffe9a0}}
/* Verantwortungsbereich: blauer Rahmen wie VB-Atemschutz (#1557c0), weiss, nicht gefüllt (Bastian 2027-01-01) */
.fwfo-lv.fk .fwfo-k.vb{background:var(--card,#fff);border:3px solid #1557c0}.fwfo-k.vb>small{color:#1557c0}
.fwfo-lv.fk .fwfo-k.vb.leer{background:#e6edf9;border:2px dashed #1557c0}.fwfo-k.vb.leer>small,.fwfo-k.vb.leer .fwfo-add,.fwfo-k.vb.leer .lee{color:#1557c0}
.fwfo-ed .fwfo-a[data-v]{border-color:#1557c0}
.fwfo-zwei{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.fwfo-zwei>.fwfo-sp{position:relative;padding-top:18px}
.fwfo-zwei>.fwfo-sp::before{content:'';position:absolute;top:0;left:50%;height:18px;border-left:3px solid var(--fo)}
.fwfo-zwei .fwfo-lv .fwfo-k{flex:1 1 200px;max-width:300px}
.fwfo-vbt{text-align:center;font:700 16px/1.2 "Barlow Condensed",sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#1557c0;margin-bottom:8px}
@media(max-width:640px){.fwfo-zwei{grid-template-columns:1fr}.fwfo-zwei>.fwfo-sp::before{display:none}}
@media (prefers-color-scheme:dark){.fwfo-vbt{color:#7ea2ea}}
/* Einsatzleitung: EL in der Mitte, Stab (FU) seitlich mit Stablinie */
.fwfo-lv.e1{display:grid;grid-template-columns:1fr minmax(260px,360px) 1fr;gap:0 24px;align-items:stretch}
.fwfo-lv.e1>.c{grid-column:2;grid-row:1;min-width:0;display:flex;flex-direction:column}.fwfo-lv.e1>.c>.fwfo-k{flex:none}.fwfo-lv.e1>.c>.fwfo-stem{flex:1 0 18px}
.fwfo-lv.e1>.fwfo-stab{align-self:start;grid-row:1;margin-bottom:24px}
.fwfo-stab{grid-column:3;position:relative;max-width:320px;background:var(--card,#fff);border:2px solid var(--fo);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:6px}
.fwfo-stab::before{content:'';position:absolute;left:-26px;top:30px;width:24px;border-top:3px dashed var(--fo)}
.fwfo-stab>small{font-size:12.5px;font-weight:700;letter-spacing:.03em;color:var(--fo);text-transform:uppercase}
.fwfo-stab .r small{display:block;font-size:12.5px;font-weight:700;color:var(--mute,#5b6166)}.fwfo-stab .r b{display:block;font-size:16.5px;word-break:break-word}
.fwfo-stab .r b.lee{color:var(--mute,#5b6166);font-weight:500}
@media(max-width:640px){.fwfo-lv.e1{grid-template-columns:1fr;gap:12px}.fwfo-lv.e1>*{grid-column:1 !important;grid-row:auto !important;max-width:none}.fwfo-lv.e1>.c>.fwfo-stem{display:none}.fwfo-stab::before{display:none}}
.fwfo-k.el{border:3px solid var(--red,#c8102e);flex-basis:360px}.fwfo-k.el>small{color:var(--red,#c8102e)}
.fwfo-k.el .r1{margin-top:4px}.fwfo-k.el .r1 small{display:block;font-size:12.5px;font-weight:700;color:var(--mute,#5b6166)}.fwfo-k.el .r1 b{display:block;font-size:19px}
.fwfo-k .qu{display:block;font-size:13px;color:var(--mute,#5b6166);font-weight:500;margin-top:2px}
.fwfo-fk{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;padding-top:12px}
.fwfo-fk .fwfo-k{min-width:0;border-color:var(--fo)}
.fwfo-bar{position:sticky;bottom:0;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:10px 0 calc(6px + env(safe-area-inset-bottom));background:var(--bg,#efedea)}
`;
  let css = false;
  const addCss = () => { if (css) return; css = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  let O = null, box = null, ed = null;   // ed = Entwurf während «Bearbeiten» (Änderungen von aussen überschreiben ihn nicht)
  const inp = (k, v, ph, lab, list, j) => `<input data-k="${k}"${j != null ? ` data-j="${j}"` : ''} value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" aria-label="${esc(lab)}"${list ? ` list="${list}"` : ''}>`;
  const nm = v => v ? `<b>${esc(v)}</b>` : '<b class="lee">nicht bestimmt</b>';
  const nurSehen = () => `<p class="fwfo-hint">${O.closed() ? 'Einsatz abgeschlossen – nur ansehen.' : 'Deine Rolle darf die Führungsstruktur nur ansehen.'}</p>`;

  /* Vorschläge: Personen (Einstellungen › Personen), Abschnittsnamen (eigene Feuerwehr + Nachbarwehren aus «Partner & Externe»), Organisation */
  function listen() {
    const add = (id, werte) => { let dl = document.getElementById(id); if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.appendChild(dl); }
      dl.replaceChildren(...[...new Set(werte.filter(Boolean))].map(v => { const o = document.createElement('option'); o.value = v; return o; })); };
    let d = null; try { d = window.FWStamm && FWStamm.active(FWStamm.read()) ? FWStamm.read() : null; } catch (e) {}
    add('fwfo-pers', d ? FWStamm.personen(d).map(FWStamm.label) : []);
    add('fwfo-vbn', ['Brandbekämpfung', 'Rettung', 'Wasserversorgung', 'Verkehr', 'Logistik', 'Sanität', 'Elementar', 'Technische Hilfe']);
    add('fwfo-abn', [d && d.org, ...(d ? FWStamm.partner(d).filter(p => p.typ === 'Nachbarwehr').map(p => p.name) : []), 'Nord', 'Süd', 'Ost', 'West', 'Wasser', 'Atemschutz', 'Logistik']);
  }

  /* Alle Fassungen mit «gilt ab», je als PDF */
  function liste(f) {
    const L = f.fassungen; if (!L.length) return '';
    return `<section class="fwfo-fl"><h3>FASSUNGEN</h3><ul>${L.slice().reverse().map(x => `<li><span><b>Fassung ${x.nr}</b> · gilt ab ${hm(x.gilt || x.seit || x.upd)}${x.by ? ' · ' + esc(x.by) : ''}<small>${esc(x.was || '')}</small></span>
      ${x.aktiv && O.pdf ? `<button type="button" data-fo="pdf" data-nr="${x.nr}">PDF</button>` : ''}</li>`).join('')}</ul></section>`;
  }

  /* Die zwei Kacheln oben (Bastian 2027-01-01). Die geltende ist markiert; die andere antippen = wechseln (nur mit Recht) */
  function wahl(f, may) {
    const k = (n, on, t, sub, zu) => `<button type="button" data-fo="k${n}" aria-pressed="${on}"${on ? ' class="on"' : ''}${!may || on ? ' disabled' : ''}>
      <small>${on ? '✓ GILT JETZT' + zu : n === 1 ? 'STANDARD' : 'BEI FÜHRUNGSWECHSEL'}</small><b>${t}</b><span>${sub}</span></button>`;
    return `<div class="fwfo-wahl" role="group" aria-label="Art der Führung">
      ${k(1, !f.aktiv, 'Führung mit Einsatzleiter', 'Standard bei jedem Einsatz: Einsatzleitung, Führungsunterstützung, Atemschutz, Verantwortungsbereiche', '')}
      ${k(2, f.aktiv, 'Führen mit Bereichsleitung und Abschnitten', 'Gesamteinsatzleiter, Bereichsleiter Feuerwehr, Abschnitte mit Abschnittsoffizieren', f.seit ? ' · AB ' + hm(f.seit) : '')}</div>`;
  }
  /* Kachel 1: alle Funktionen (Liste der Logins + was im Einsatz vorkommt, gleiche Reihenfolge wie «Namen zu Funktionen») */
  const istEl = x => x && (window.FWFkt ? FWFkt.istEl(x) : x.id === 'el');
  function fkt() {
    if (!O || !O.fkt) return [];
    let D = [], L = []; try { D = window.FWZugriff && FWZugriff.fktListe ? FWZugriff.fktListe() : []; } catch (e) {}
    try { L = O.fkt.alle() || []; } catch (e) {}
    const last = x => x && x.namen && x.namen.length ? x.namen[x.namen.length - 1].n : '';
    // Atemschutz-Funktionen der Logins nur, wenn im Einsatz benutzt – sonst stehen die festen Zeilen «Atemschutzüberwacher/-offizier» da (wie im Feld)
    const atem = d => /atemschutz/i.test(d.name || '') || /^as/i.test(String(d.kurz || '').replace(/\s/g, ''));
    const off = x => !!(x && window.FWFkt && FWFkt.offen(x));   // auf einem Gerät gewählt, Name fehlt
    const out = D.filter(d => !atem(d) || L.some(y => y.id === d.id)).map(d => { const x = L.find(y => y.id === d.id); return { id: d.id, kurz: d.kurz || d.id, name: d.name || '', stufe: +d.stufe || 9, n: last(x), off: off(x) }; });
    L.forEach(x => { if (!out.some(y => y.id === x.id)) out.push({ id: x.id, kurz: x.kurz, name: x.name || '', stufe: x.fest ? 99 : 50, n: last(x), off: off(x) }); });
    return out.sort((a, b) => a.stufe - b.stufe);
  }
  /* Atemschutz (Bastian 2027-01-01): Atemschutzoffizier untersteht dem Einsatzleiter, ihm untersteht der Atemschutzüberwacher → je eine eigene Reihe */
  const atemStufe = x => { const k = String(x.kurz || '').replace(/[\s.]/g, '').toLowerCase(), n = String(x.name || '').toLowerCase();
    return k === 'asof' || n.includes('atemschutzoffizier') || /offizier/i.test(k) && k.startsWith('atem') ? 900 : k.startsWith('asü') || k.startsWith('asue') || n.includes('atemschutzüberwach') || k.startsWith('atemschutzüberwach') ? 901 : 0; };
  const reihen = L => { const m = new Map(); L.map(x => ({ x, s: atemStufe(x) || x.stufe })).sort((a, b) => a.s - b.s).forEach(({ x, s }) => { if (!m.has(s)) m.set(s, []); m.get(s).push(x); }); return [...m.values()]; };
  const titel = x => x.name && x.name !== x.kurz ? `${esc(x.name)} · ${esc(x.kurz)}` : esc(x.kurz);
  /* Einsatzleitung = EL + Stellvertretung; die FU ist Stab und steht seitlich beim EL, nicht in der Linie darunter (Bastian 2027-01-01) */
  const nk = x => String((x && x.kurz) || '').replace(/[\s.]/g, '').toLowerCase();
  const istStv = x => x && (x.id === 'elstv' || nk(x).startsWith('elstv') || /einsatzleiter.*stellvertret/i.test(x.name || ''));
  const istSo = x => x && (nk(x).startsWith('stabof') || nk(x) === 'sof' || /stabsoffizier/i.test(x.name || ''));
  const istFu = x => x && (istSo(x) || nk(x).startsWith('fu') || /führungsunterstützung/i.test(x.name || ''));
  const teile = L => { const el = L.find(istEl), stv = L.filter(x => x !== el && istStv(x)), so = L.find(x => x !== el && !istStv(x) && istSo(x)),
      fu = L.filter(x => x !== el && x !== so && !istStv(x) && istFu(x));
    return { el, stv, so, fu, rest: L.filter(x => x !== el && x !== so && !stv.includes(x) && !fu.includes(x)) }; };
  /* Ausgefüllt = kräftig; leer = grau gestrichelt mit «＋ Name zuordnen»; gelb blinkend nur, wenn die Funktion auf einem Gerät
     gewählt ist, der Name aber fehlt (wie im Feld «Namen zu Funktionen»). Bastian 2027-01-01 */
  const may1 = () => !!(O && O.fkt && O.may() && !O.closed());
  /* Direkt im Kasten eintragen (Bastian 2027-01-01 «warum muss ich Namen zuordnen anklicken»): Kasten antippen → Eingabe an Ort und Stelle */
  let inl = null;   // { fid, v, h } = Kasten, der gerade bearbeitet wird (h = Überschrift bei neuem VB / Abschnitt)
  const mayFor = id => String(id).startsWith('k2:') ? !!(O && O.may() && !O.closed()) : may1();
  /* Gestricheltes Feld «＋ …» am Ende der Verantwortungsbereiche / Abschnitte: Überschrift und Name direkt eintragen */
  function neuKarte(fid, txt, lh, lv, cls, dl) {
    if (!mayFor(fid)) return '';
    if (!(inl && inl.fid === fid)) return `<div class="${cls} leer neu"><button type="button" class="fwfo-add" data-fo="inl" data-fid="${fid}">＋ ${txt}</button></div>`;
    return `<div class="${cls} leer neu"><div class="fwfo-inl2"><input data-inlh value="${esc(inl.h || '')}" placeholder="${esc(lh)}" maxlength="60" autocomplete="off" list="${dl}" aria-label="${esc(lh)}">
      <div class="fwfo-inl"><input data-inl value="${esc(inl.v)}" placeholder="${esc(lv)}" list="fwfo-pers" maxlength="60" autocomplete="off" aria-label="${esc(lv)}">
      <button type="button" class="pri" data-fo="inlok">OK</button><button type="button" data-fo="inlx" aria-label="Abbrechen" title="Abbrechen">✕</button></div></div></div>`;
  }
  const wert = (v, id, ph) => {
    if (inl && inl.fid === id) return `<div class="fwfo-inl"><input data-inl value="${esc(inl.v)}" placeholder="Vorname Name"${id === 'k2:gel' && clean(O.get()).gelOrg !== 'Feuerwehr' ? '' : ' list="fwfo-pers"'} maxlength="60" autocomplete="off" aria-label="Name">
      <button type="button" class="pri" data-fo="inlok">OK</button><button type="button" data-fo="inlx" aria-label="Abbrechen" title="Abbrechen">✕</button></div>`;
    if (!mayFor(id)) return v ? `<b>${esc(v)}</b>` : '<b class="lee">nicht bestimmt</b>';
    return v ? `<button type="button" class="fwfo-nm" data-fo="inl" data-fid="${esc(id)}" data-val="${esc(v)}" title="Name ändern">${esc(v)}</button>`
      : `<button type="button" class="fwfo-add" data-fo="inl" data-fid="${esc(id)}">＋ ${ph || 'Name zuordnen'}</button>`;
  };
  const zu = (x, v) => v ? ' voll' : ' leer' + (x && x.off ? ' off' : '');
  /* Stabsoffizier (Bastian 2027-01-01 «optional Stabsoffizier oben zur Auswahl»): Funktion eines Logins, sonst freies Feld fuehrung.stabOf.
     Leer: nur ein kleiner blasser Hinweis (freiwillig, blinkt nie) */
  function soZeile(T, f) {
    const n = T.so ? T.so.n : f.stabOf;
    const id = T.so ? T.so.id : 'so:';
    if (n) return `<div class="r so voll"><small>Stabsoffizier</small>${wert(n, id)}</div>`;
    if ((T.so && T.so.off) || (inl && inl.fid === id)) return `<div class="r so leer${T.so && T.so.off ? ' off' : ''}"><small>Stabsoffizier</small>${wert('', id)}</div>`;
    return may1() ? `<div class="r so opt">${wert('', id, 'Stabsoffizier (freiwillig)')}</div>` : '';
  }
  /* Zweiter Atemschutzüberwacher (Bastian 2027-01-01 «zweite Atemschutzüberwacher fehlt als Option»): freiwilliges Feld unter dem Offizier.
     Gespeichert in fuehrung.asue2 (nicht in einer Login-Funktion ASÜ 1/2: die würde die feste Zeile «Atemschutzüberwacher» verdrängen). */
  const ASUE2 = 'asue2:';
  function mitAsue2(rest, f, m) {
    const ue = rest.filter(x => atemStufe(x) === 901);
    if (ue.length !== 1 || (!m && !f.asue2)) return rest;
    return [...rest, { id: ASUE2, kurz: 'Atemschutzüberwacher 2', name: '', stufe: 901, n: f.asue2 || '' }];
  }
  /* Knöpfe oben links im Organigramm (Bastian 2027-01-01 «Bearbeiten übersichtlicher hier als unten»; Drucken bleibt oben beim Einsatz) */
  const kopfLeiste = edit => edit ? `<div class="fwfo-kl">${edit}</div>` : '';
  function org1(L, elN, f, fuss, kopf) {
    const T = teile(L), R = reihen(mitAsue2(T.rest, f, may1())), V = (f && f.vb) || [];
    const stv = T.stv.map(x => `<div class="sv${zu(x, x.n)}"><small>${esc(x.name || 'Stellvertretung')}</small>${wert(x.n, x.id)}</div>`).join('');
    const k = x => `<div class="fwfo-k${zu(x, x.n)}"><small>${titel(x)}</small>${wert(x.n, x.id)}</div>`;
    // Unter der Einsatzleitung zwei eigene Linien: Verantwortungsbereiche (links) und Atemschutz (Offizier → Überwacher)
    const atem = R.length ? `<div class="fwfo-sp">${R.map((r, i) => `${i ? '<div class="fwfo-stem"></div>' : ''}<div class="fwfo-lv fk">${r.map(k).join('')}</div>`).join('')}</div>` : '';
    const vneu = neuKarte('vbneu', 'Verantwortungsbereich', 'Überschrift, z. B. Verkehr', 'Name', 'fwfo-k vb', 'fwfo-vbn');
    const vbs = V.length || vneu ? `<div class="fwfo-sp"><div class="fwfo-vbt">Verantwortungsbereiche</div><div class="fwfo-lv fk">${V.map(v => `<div class="fwfo-k vb${v.n ? ' voll' : ' leer'}"><small>${esc(v.name || 'Verantwortungsbereich')}</small>${wert(v.n, 'vb:' + v.id)}</div>`).join('')}${vneu}</div></div>` : '';
    const zwei = atem && vbs, el = T.el;
    return `<div class="fwfo-org" role="tree" aria-label="Führung mit Einsatzleitung">${kopf || ''}
      <div class="fwfo-lv e1">
        <div class="c"><div class="fwfo-k el"><small>Einsatzleitung</small><div class="r1${zu(el, elN)}"><small>Einsatzleiter</small>${wert(elN, el ? el.id : 'el')}</div>${stv}</div>${atem || vbs ? '<div class="fwfo-stem"></div>' : ''}</div>
        ${T.fu.length || T.so || f.stabOf ? `<div class="fwfo-stab"><small>Stab · Führungsunterstützung</small>${soZeile(T, f)}${T.fu.map(x => `<div class="r${zu(x, x.n)}"><small>${esc(x.kurz)}</small>${wert(x.n, x.id)}</div>`).join('')}</div>` : ''}</div>
      ${zwei ? `<div class="fwfo-bar2" style="margin:0 25%"></div><div class="fwfo-zwei">${vbs}${atem}</div>` : atem || vbs}
      ${!O.fkt ? '<p class="fwfo-hint" style="text-align:center;margin-top:12px">Die Funktionen werden geladen …</p>' : ''}${fuss || ''}</div>`;
  }
  function renderEd1() {
    const L = fkt(), P = 'fwfo-pers'; listen();
    const T = teile(L), el = T.el || { id: 'el', kurz: 'EL', name: 'Einsatzleiter', n: O.el() }, R = reihen(T.rest);
    const feld = x => `<label>${titel(x)}<input data-id="${esc(x.id)}" value="${esc(ed.n[x.id] ?? '')}" placeholder="Name" autocomplete="off" maxlength="60" list="${P}" aria-label="Name für ${esc(x.kurz)}"></label>`;
    box.innerHTML = `<div class="fwfo fwfo-ed">
      <div class="fwfo-st einfach"><div><small>NAMEN ZUORDNEN</small><b>Wer hat welche Funktion?</b>
        <span>Namen eintippen oder aus den Personen der Einstellungen wählen. Gilt genau gleich im Feld «Namen zu Funktionen». Wechselt jemand, bleibt der frühere Name mit Uhrzeit erhalten.</span></div></div>
      <section><h3>EINSATZLEITUNG</h3><div class="g"><div class="box fw">${feld(el)}</div>${T.stv.map(x => `<div class="box">${feld(x)}</div>`).join('')}</div></section>
      <section><h3>STAB · FÜHRUNGSUNTERSTÜTZUNG</h3><div class="g">${T.so ? `<div class="box">${feld({ ...T.so, name: 'Stabsoffizier' })}</div>`
        : `<div class="box"><label>Stabsoffizier (freiwillig)<input data-so value="${esc(ed.so)}" placeholder="Name" autocomplete="off" maxlength="120" list="${P}" aria-label="Stabsoffizier"></label></div>`}${T.fu.map(x => `<div class="box">${feld(x)}</div>`).join('')}</div></section>
      ${R.map(r => `<section><div class="g">${r.map(x => `<div class="box">${feld(x)}</div>`).join('')}</div></section>`).join('')}
      <section><h3>VERANTWORTUNGSBEREICHE (VB)</h3><div class="fwfo-ab" style="padding-top:0">${ed.vb.map((v, i) => `<div class="fwfo-a" data-v="${i}">
        <div class="row"><label>Überschrift (leer = «Verantwortungsbereich»)<input data-vk="name" value="${esc(v.name)}" placeholder="z. B. Brandbekämpfung, Wasser" autocomplete="off" maxlength="60" list="fwfo-vbn" aria-label="Name Verantwortungsbereich ${i + 1}"></label>
          <button type="button" class="x" data-fo="vbweg" title="Verantwortungsbereich entfernen" aria-label="Verantwortungsbereich ${i + 1} entfernen">✕</button></div>
        <div class="row"><label>Verantwortlich<input data-vk="n" value="${esc(v.n)}" placeholder="Name" autocomplete="off" maxlength="120" list="${P}" aria-label="Verantwortlich für Verantwortungsbereich ${i + 1}"></label></div></div>`).join('')}
        <button type="button" class="neu" data-fo="vb">+ Verantwortungsbereich hinzufügen</button></div></section>
      <div class="fwfo-bar"><button type="button" data-fo="abbr">Abbrechen</button><button type="button" class="pri" data-fo="save">Speichern</button></div></div>`;
  }

  function render() {
    if (!box || !O) return;
    const f = clean(O.get()), may = O.may() && !O.closed();
    if (ed) return renderEd();
    if (!f.aktiv) {
      const L = fkt(), el = L.find(istEl), elN = (el && el.n) || O.el();
      box.innerHTML = `<div class="fwfo">${wahl(f, may)}
        ${!may ? nurSehen() : ''}
        ${org1(L, elN, f, `<div class="fwfo-fuss"><span>${may && O.fkt ? 'Kasten antippen und den Namen direkt eintragen. ' : ''}Gleiche Namen wie im Feld «Namen zu Funktionen».</span></div>`,
          kopfLeiste(may && O.fkt ? '<button type="button" class="pri" data-fo="edit1" title="Alle Namen auf einmal, Verantwortungsbereiche hinzufügen">✎ Bearbeiten</button>' : ''))}
        ${liste(f)}
        ${!leer(f) ? '<p class="fwfo-hint">Eine frühere Bereichsleitung mit Abschnitten ist gespeichert. Die Kachel «Führen mit Bereichsleitung und Abschnitten» übernimmt sie als Vorschlag.</p>' : ''}</div>`;
      return;
    }
    const neben = (t, v, lr) => v ? `<div class="fwfo-k ne ${lr}"><small>${t}</small>${nm(v)}</div>` : '';
    const fuss2 = `<div class="fwfo-fuss"><span><b>Führungswechsel${f.seit ? ' gilt ab ' + hm(f.seit) : ''}</b>${f.gilt && f.gilt !== f.seit ? ' · letzte Änderung gilt ab ' + hm(f.gilt) : ''}${f.upd ? ` · zuletzt geändert ${hm(f.upd)}${f.by ? ' · ' + esc(f.by) : ''}` : ''}</span>
      ${may ? '<div class="fwfo-bt"><button type="button" data-fo="einfach">Zurück zur Führung mit Einsatzleiter</button></div>' : ''}</div>`;
    box.innerHTML = `<div class="fwfo">${wahl(f, may)}
      ${!may ? nurSehen() : ''}
      <div class="fwfo-org" role="tree" aria-label="Führungsstruktur">${kopfLeiste(may ? '<button type="button" class="pri" data-fo="edit" title="Bereichsleitung und Abschnitte bearbeiten">✎ Bearbeiten</button>' : '')}
        <div class="fwfo-lv"><div class="fwfo-k gel${f.gel ? ' voll' : ' leer'}"><small>Gesamteinsatzleiter${f.gelOrg ? ' · ' + esc(f.gelOrg) : ''}</small>${wert(f.gel, 'k2:gel')}</div></div>
        <div class="fwfo-stem"></div>
        <div class="fwfo-lv bl">${neben('Bereichsleiter Polizei', f.blPol, 'l')}
          <div class="fwfo-k fw"><small>Bereichsleiter Feuerwehr</small><div class="r1${f.bl ? ' voll' : ' leer'}">${wert(f.bl, 'k2:bl')}</div><div class="sv${f.blStv ? ' voll' : ' leer'}"><small>Stellvertretung</small>${wert(f.blStv, 'k2:blStv', 'Stellvertretung zuordnen')}</div>${fuZeilen(f.blFu, 'k2:blFu', 'sv')}</div>
          ${neben('Bereichsleiter Sanität', f.blSan, 'r')}</div>
        ${(() => { const aneu = neuKarte('k2:abneu', 'Abschnitt', 'Name des Abschnitts, z. B. Nord', 'Abschnittsoffizier', 'fwfo-a', 'fwfo-abn');
          return f.ab.length || aneu ? `<div class="fwfo-stem"></div>${f.ab.length + (aneu ? 1 : 0) > 1 ? '<div class="fwfo-bar2"></div>' : ''}<div class="fwfo-ab">${f.ab.map((a, i) => `<div class="fwfo-a"><h4>${esc(abName(a, i))}</h4>
          <div class="r${a.ao ? ' voll' : ' leer'}"><small>Abschnittsoffizier</small>${wert(a.ao, `k2:ab:${a.id}:ao`)}</div>
          <div class="r sv${a.stv.length ? ' voll' : ' leer'}"><small>${a.stv.length > 1 ? 'Stellvertretungen' : 'Stellvertretung'}</small>${a.stv.length ? a.stv.map((s, j) => wert(s, `k2:ab:${a.id}:stv:${j}`)).join('') : wert('', `k2:ab:${a.id}:stv:0`, 'Stellvertretung zuordnen')}</div>
          ${fuZeilen(a.fu, `k2:ab:${a.id}:fu`, 'r sv')}${a.vb.map(v => `<div class="r vbz${v.n ? ' voll' : ' leer'}"><small>${esc(v.name || 'Verantwortungsbereich')}</small>${wert(v.n, `k2:ab:${a.id}:vb:${v.id}`)}</div>`).join('')}</div>`).join('')}${nachKarten(f)}${aneu}</div>`
          : '<p class="fwfo-hint" style="text-align:center;margin-top:12px">Noch keine Abschnitte erfasst.</p>'; })()}
      ${fuss2}</div>${liste(f)}</div>`;
  }

  /* FU beim Bereichsleiter / Abschnittsoffizier: zwei Plätze (leer gestrichelt, wenn bearbeitbar; sonst nur ausgefüllte) */
  function fuZeilen(l, id, cls) {
    const m = mayFor(id); return [0, 1].map(j => { const v = l[j] || ''; if (!v && !m && !(inl && inl.fid === id + ':' + j)) return '';
      return `<div class="${cls} fu${v ? ' voll' : ' leer'}"><small>FU ${j + 1}</small>${wert(v, id + ':' + j, 'FU zuordnen')}</div>`; }).join('');
  }
  /* Aufgebotene Nachbarfeuerwehren (Alarmstufe / Nachaufgebot): Vorschlag für einen weiteren Abschnitt (Bastian 2027-01-01) */
  const nachbarn = () => { try { const a = (O.nach && O.nach() || {}).auf || {}; return Object.values(a).filter(x => x && x.name && x.gruppe === 'Nachbarwehr' && x.st !== 'ab').map(x => str(x.name, 60)); } catch (e) { return []; } };
  const abNamen = f => f.ab.map(a => a.name.toLowerCase());
  function nachKarten(f) {
    if (!mayFor('k2:')) return ''; const da = abNamen(f);
    return nachbarn().filter(n => !da.includes(n.toLowerCase())).map(n => inl && inl.fid === 'k2:abneu' && inl.h === n ? '' :
      `<div class="fwfo-a leer neu"><button type="button" class="fwfo-add" data-fo="nachab" data-n="${esc(n)}">＋ Abschnitt ${esc(n)}<small>aufgeboten · Vorschlag</small></button></div>`).join('');
  }
  /* Führungswechsel (Bastian 2027-01-01): Vorschlag aus «Führung mit Einsatzleiter». EL → Abschnittsoffizier des ersten Abschnitts
     (Name = Kurzname der Feuerwehr), EL Stv. → Bereichsleiter Feuerwehr, FU 1+2 beim Abschnittsoffizier, FU 3+4 beim Bereichsleiter,
     Verantwortungsbereiche und Atemschutz im ersten Abschnitt. Stellvertretungen neu. Aufgebotene Nachbarwehren = weitere Abschnitte. */
  function vorschlag() {
    const L = fkt(), T = teile(L), f = clean(O.get()), nm = x => (x && x.n) || '', fu = T.fu.filter(x => !istSo(x)).map(nm);
    const el = nm(T.el) || O.el() || '', stv = T.stv.map(nm).find(Boolean) || '';
    const atem = reihen(mitAsue2(T.rest, f, false)).flat().filter(x => x.n && atemStufe(x)).map(x => ({ id: uid(), name: atemStufe(x) === 900 ? 'Atemschutzoffizier' : 'Atemschutzüberwacher', n: x.n }));
    const org = (O.org && O.org()) || '';
    const ab = [{ id: uid(), name: org, ao: el, stv: [''], fu: [fu[0] || '', fu[1] || ''], vb: [...f.vb.map(v => ({ ...v })), ...atem] }];
    nachbarn().forEach(n => { if (n.toLowerCase() !== org.toLowerCase()) ab.push({ id: uid(), name: n, ao: '', stv: [''], fu: ['', ''], vb: [] }); });
    return { bl: stv, blStv: '', blFu: [fu[2] || '', fu[3] || ''], ab };
  }
  function renderEd() {
    if (ed.m === 1) return renderEd1();
    const e = ed, P = 'fwfo-pers';
    listen();
    box.innerHTML = `<div class="fwfo fwfo-ed">
      <div class="fwfo-st"><div><small>${e.neu ? 'FÜHRUNGSWECHSEL ERFASSEN' : 'FÜHRUNGSSTRUKTUR ÄNDERN'}</small><b>Wer führt?</b>
        <span>${e.vor ? '<b class="fwfo-vs">Vorschlag aus «Führung mit Einsatzleiter»</b> Einsatzleiter → Abschnittsoffizier, Stellvertreter → Bereichsleiter Feuerwehr. Alle Namen prüfen und bei Bedarf ändern. Gilt erst mit «Führungswechsel speichern».' : 'Namen eintippen oder aus den Personen der Einstellungen wählen. Leere Felder bleiben einfach leer. Beim Speichern kommt ein Eintrag ins Journal.'}</span></div>
        <label style="flex:0 0 150px;margin:0">${e.neu ? 'Gilt ab' : 'Änderung gilt ab'}<input type="time" data-k="giltAb" value="${esc(e.giltAb)}" aria-label="Gilt ab (Uhrzeit)"></label></div>
      <section><h3>GESAMTEINSATZLEITUNG</h3><div class="g"><div class="box">
        <label>Gesamteinsatzleiter${inp('gel', e.gel, 'Name', 'Gesamteinsatzleiter', e.gelOrg === 'Feuerwehr' ? P : '')}</label>
        <div class="fwfo-segl">Organisation</div><div class="fwfo-seg" role="radiogroup" aria-label="Organisation des Gesamteinsatzleiters">${[...new Set(['Polizei', 'Feuerwehr', e.gelOrg].filter(Boolean))].map(o => `<button type="button" role="radio" data-org="${esc(o)}" aria-checked="${o === e.gelOrg}"${o === e.gelOrg ? ' class="on"' : ''}>${esc(o)}</button>`).join('')}</div></div></div></section>
      <section><h3>BEREICHSLEITER</h3><div class="g">
        <div class="box fw"><label>Bereichsleiter Feuerwehr${inp('bl', e.bl, 'Name', 'Bereichsleiter Feuerwehr', P)}</label>
          <label>Stellvertretung${inp('blStv', e.blStv, 'Name', 'Stellvertretung Bereichsleiter Feuerwehr', P)}</label>
          ${[0, 1].map(j => `<label>FU ${j + 1}${inp('blFu', e.blFu[j] || '', 'Name', 'FU ' + (j + 1) + ' Bereichsleiter', P, j)}</label>`).join('')}</div>
        <div class="box"><label>Bereichsleiter Polizei (freiwillig)${inp('blPol', e.blPol, 'Name', 'Bereichsleiter Polizei')}</label>
          <label>Bereichsleiter Sanität (freiwillig)${inp('blSan', e.blSan, 'Name', 'Bereichsleiter Sanität')}</label></div></div></section>
      <section><h3>ABSCHNITTE (unter dem Bereichsleiter Feuerwehr)</h3><div class="fwfo-ab" style="padding-top:0">${e.ab.map((a, i) => `<div class="fwfo-a" data-a="${esc(a.id)}">
        <div class="row"><label>Name des Abschnitts${inp('name', a.name, 'z. B. Feuerwehr XY, Nord, Wasser', 'Name Abschnitt ' + (i + 1), 'fwfo-abn')}</label>
          <button type="button" class="x" data-fo="abweg" title="Abschnitt entfernen" aria-label="Abschnitt ${i + 1} entfernen">✕</button></div>
        <div class="row"><label>Abschnittsoffizier${inp('ao', a.ao, 'Name', 'Abschnittsoffizier', P)}</label></div>
        ${a.stv.map((s, j) => `<div class="row"><label>Stellvertretung${a.stv.length > 1 ? ' ' + (j + 1) : ''}${inp('stv', s, 'Name', 'Stellvertretung', P, j)}</label>
          ${a.stv.length > 1 ? `<button type="button" class="x" data-fo="stvweg" data-j="${j}" title="Stellvertretung entfernen" aria-label="Stellvertretung entfernen">✕</button>` : ''}</div>`).join('')}
        ${''/* eine Stellvertretung pro Abschnitt genügt (Bastian 2027-01-01); ältere mit mehreren bleiben sichtbar */}
        ${[0, 1].map(j => `<div class="row"><label>FU ${j + 1}${inp('fu', a.fu[j] || '', 'Name', 'FU ' + (j + 1), P, j)}</label></div>`).join('')}
        ${a.vb.map((v, j) => `<div class="row vb"><label>Verantwortungsbereich${inp('vbn', v.name, 'z. B. Verkehr, Atemschutz', 'Verantwortungsbereich', 'fwfo-vbn', j)}</label><label>Verantwortlich${inp('vbv', v.n, 'Name', 'Verantwortlich', P, j)}</label>
          <button type="button" class="x" data-fo="abvbweg" data-j="${j}" title="Verantwortungsbereich entfernen" aria-label="Verantwortungsbereich entfernen">✕</button></div>`).join('')}
        <button type="button" class="add" data-fo="abvb">+ Verantwortungsbereich</button></div>`).join('')}
        <button type="button" class="neu" data-fo="ab">+ Abschnitt hinzufügen</button></div></section>
      <div class="fwfo-bar"><button type="button" data-fo="abbr">Abbrechen</button><button type="button" class="pri" data-fo="save">${e.neu ? 'Führungswechsel speichern' : 'Speichern'}</button></div></div>`;
  }

  /* Eingaben laufend in den Entwurf übernehmen */
  function onInput(ev) {
    if (inl && ev.target.matches('input[data-inl]')) { inl.v = ev.target.value; return; }
    if (inl && ev.target.matches('input[data-inlh]')) { inl.h = ev.target.value; return; }
    if (ed && ed.m === 1) {
      if (ev.target.matches('input[data-so]')) { ed.so = ev.target.value; return; }
      const v = ev.target.closest('input[data-vk]'), c = v && v.closest('[data-v]'); if (c && ed.vb[+c.dataset.v]) { ed.vb[+c.dataset.v][v.dataset.vk] = v.value; return; }
      const x = ev.target.closest('input[data-id]'); if (x) ed.n[x.dataset.id] = x.value; return; }
    const i = ev.target.closest('input[data-k], select[data-k]'); if (!i || !ed) return;
    const k = i.dataset.k, card = i.closest('[data-a]');
    if (!card) { if (k === 'blFu') ed.blFu[+i.dataset.j] = i.value; else ed[k] = i.value; return; }
    const a = ed.ab.find(x => x.id === card.dataset.a); if (!a) return;
    if (k === 'stv') a.stv[+i.dataset.j] = i.value; else if (k === 'fu') a.fu[+i.dataset.j] = i.value;
    else if (k === 'vbn' || k === 'vbv') { const v = a.vb[+i.dataset.j]; if (v) v[k === 'vbn' ? 'name' : 'n'] = i.value; } else a[k] = i.value;
  }
  function onClick(ev) {
    { const g = ev.target.closest('[data-org]'); if (g && ed) { ed.gelOrg = g.dataset.org; g.parentNode.querySelectorAll('[data-org]').forEach(b => { const on = b === g; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      // Polizei: keine Namensvorschläge (im Personalstamm ist nur die Feuerwehr, Bastian 2027-01-01)
      const gi = box.querySelector('input[data-k="gel"]'); if (gi) { if (ed.gelOrg === 'Feuerwehr') gi.setAttribute('list', 'fwfo-pers'); else gi.removeAttribute('list'); } return; } }   // grosse Knöpfe statt Auswahlfeld (Bastian 2026-12-26)
    const b = ev.target.closest('[data-fo]'); if (!b || !O) return;
    const act = b.dataset.fo, f = clean(O.get());
    if (act === 'pdf') { const x = f.fassungen.find(y => y.nr === +b.dataset.nr); if (x && O.pdf) O.pdf(x); return; }
    const card = b.closest('[data-a]'), a = card && ed && ed.ab ? ed.ab.find(x => x.id === card.dataset.a) : null;
    // Kachel antippen: 2 = Führungswechsel erfassen, 1 = zurück zur Führung mit Einsatzleiter
    return onAct(act === 'k2' ? (f.aktiv ? '' : 'neu') : act === 'k1' ? (f.aktiv ? 'einfach' : '') : act, b, f, a);
  }
  async function inlSpeichern() {
    if (!inl) return; const fid = inl.fid, v = str(inl.v, 60), h = str(inl.h, 60); inl = null;
    const f = clean(O.get()), by = O.who(), now = Date.now();
    if (fid === 'vbneu') {
      if (h || v) { O.put({ ...f, vb: [...f.vb, { id: uid(), name: h, n: v }], upd: now, by });
        if (O.entry) O.entry(`Führung mit Einsatzleiter: neuer Verantwortungsbereich${h ? ' ' + h : ''}: ${v || '–'}`); O.msg('Verantwortungsbereich gespeichert'); }
      render(); return;
    }
    if (fid.startsWith('k2:')) {
      // Führen mit Bereichsleitung und Abschnitten: jede Änderung = neue Fassung, gilt ab jetzt, Journaleintrag (wie «Ändern»)
      const n = JSON.parse(JSON.stringify(f)), p = fid.split(':');
      if (fid === 'k2:abneu') { if (!h && !v) { render(); return; } n.ab.push({ id: uid(), name: h, ao: v, stv: [], fu: [], vb: [] }); }
      else if (!v) { render(); return; }
      else if (p[1] === 'ab') { const a = n.ab.find(x => x.id === p[2]); if (!a) { render(); return; }
        if (p[3] === 'ao') a.ao = v; else if (p[3] === 'fu') a.fu[+p[4] || 0] = v; else if (p[3] === 'vb') { const x = a.vb.find(y => y.id === p[4]); if (x) x.n = v; } else a.stv[+p[4] || 0] = v; }
      else if (p[1] === 'blFu') n.blFu[+p[2] || 0] = v;
      else n[p[1]] = v;
      const c = clean({ ...n, fassungen: f.fassungen }), d = diff(f, c);
      if (!d.length) { render(); return; }
      const was = `Führungsstruktur geändert, gilt ab ${hm(now)}: ${d.join('; ')}`;
      O.put(mitFassung(f, { ...c, gilt: now, upd: now, by }, was)); if (O.entry) O.entry(was);
      render(); O.msg('Gespeichert'); return;
    }
    if (!v) { render(); return; }
    if (fid === ASUE2) {
      if (v !== f.asue2) { O.put({ ...f, asue2: v, upd: Date.now(), by }); if (O.entry) O.entry(`Führung mit Einsatzleiter: Atemschutzüberwacher 2 ${v}${f.asue2 ? ` (bisher ${f.asue2})` : ''}`); }
    } else if (fid === 'so:') {
      if (v !== f.stabOf) { O.put({ ...f, stabOf: v, upd: Date.now(), by }); if (O.entry) O.entry(`Führung mit Einsatzleiter: Stabsoffizier ${v}${f.stabOf ? ` (bisher ${f.stabOf})` : ''}`); }
    } else if (fid.startsWith('vb:')) {
      const a = f.vb.find(x => x.id === fid.slice(3));
      if (a && a.n !== v) { O.put({ ...f, vb: f.vb.map(x => x === a ? { ...x, n: v } : x), upd: Date.now(), by });
        if (O.entry) O.entry(`Führung mit Einsatzleiter: ${a.name || 'Verantwortungsbereich'}: ${v}${a.n ? ` (bisher ${a.n})` : ''}`); }
    } else {
      const x = fkt().find(y => y.id === fid), alt = x ? x.n || (istEl(x) ? O.el() : '') : (fid === 'el' ? O.el() : '');
      if (v !== alt && O.fkt) { render(); try { await O.fkt.setze(fid, v); } catch (e) { console.warn('Name', e); } }
    }
    render(); O.msg('Name gespeichert');
  }
  function onAct(act, b, f, a) {
    if (act === 'inl') { const fid = b.dataset.fid || ''; if (!mayFor(fid)) return; inl = { fid, v: b.dataset.val || '', h: '' }; listen(); render();
      const i = box.querySelector('input[data-inlh]') || box.querySelector('input[data-inl]'); if (i) { i.focus(); i.select(); } return; }
    if (act === 'inlx') { inl = null; render(); return; }
    if (act === 'druck') { if (O.druck) O.druck(); return; }
    if (act === 'nachab') { if (!mayFor('k2:')) return; inl = { fid: 'k2:abneu', v: '', h: b.dataset.n || '' }; listen(); render(); const i = box.querySelector('input[data-inl]'); if (i) i.focus(); return; }
    if (act === 'inlok') { inlSpeichern(); return; }
    if (act === 'edit1') {
      if (!O.may() || O.closed() || !O.fkt) return; inl = null;
      const L = fkt(), el = L.find(istEl); ed = { m: 1, n: {}, o: {}, vb: f.vb.map(v => ({ ...v })), so: f.stabOf, vb0: f.vb.map(v => ({ ...v })), so0: f.stabOf };
      L.forEach(x => { ed.n[x.id] = ed.o[x.id] = x.n || ''; });
      if (!el) ed.n.el = ed.o.el = O.el() || '';
      else if (!ed.n[el.id]) ed.n[el.id] = ed.o[el.id] = O.el() || '';
      render();
      // «＋ Name zuordnen» an einem Kasten: gleich in dieses Feld
      const fid = b.dataset.fid || '', vi = fid.startsWith('vb:') ? ed.vb.findIndex(v => v.id === fid.slice(3)) : -1;
      const ziel = fid === 'so:' ? box.querySelector('input[data-so]') : vi >= 0 ? box.querySelector(`[data-v="${vi}"] input[data-vk="n"]`) : fid ? [...box.querySelectorAll('input[data-id]')].find(i => i.dataset.id === fid) : null;
      const first = ziel || box.querySelector('input'); if (first) { first.focus(); if (ziel) first.scrollIntoView({ block: 'center' }); } return;
    }
    if (ed && ed.m === 1 && act === 'vb') { ed.vb.push({ id: uid(), name: '', n: '' }); render(); const l = box.querySelectorAll('[data-v] input[data-vk="name"]'); if (l.length) l[l.length - 1].focus(); return; }
    if (ed && ed.m === 1 && act === 'vbweg') { const c = b.closest('[data-v]'), v = c && ed.vb[+c.dataset.v]; if (!v) return;
      if ((v.name || v.n) && !confirm(`Verantwortungsbereich «${v.name || v.n}» entfernen?`)) return; ed.vb.splice(+c.dataset.v, 1); render(); return; }
    if (act === 'save' && ed && ed.m === 1) {
      const neu = Object.keys(ed.n).map(id => [id, str(ed.n[id], 60)]).filter(([id, v]) => v && v !== str(ed.o[id], 60));
      // Verantwortungsbereiche: in der Führungsstruktur des Einsatzes, Änderungen als Journaleintrag
      let vb = clean({ vb: ed.vb }).vb; const d = [];
      // Was ein anderes Gerät inzwischen geändert hat, bleibt (Bastian 2027-01-02)
      if (window.FWMerge) vb = FWMerge(ed.vb0, vb, f.vb);
      vb.forEach(v => { const a = f.vb.find(x => x.id === v.id), n = v.name || 'Verantwortungsbereich';
        if (!a) return d.push(`neuer Verantwortungsbereich${v.name ? ' ' + v.name : ''}: ${v.n || '–'}`);
        if (a.name !== v.name) d.push(`${a.name || 'Verantwortungsbereich'} heisst neu ${v.name || 'Verantwortungsbereich'}`);
        if (a.n !== v.n) d.push(v.n ? `${n}: ${v.n}${a.n ? ` (bisher ${a.n})` : ''}` : `${n}: Verantwortlich entfernt (bisher ${a.n})`); });
      const so = window.FWMerge ? FWMerge(ed.so0, str(ed.so), f.stabOf) : str(ed.so);
      if (so !== f.stabOf) d.push(so ? `Stabsoffizier ${so}${f.stabOf ? ` (bisher ${f.stabOf})` : ''}` : `Stabsoffizier entfernt (bisher ${f.stabOf})`);
      f.vb.forEach(a => { if (!vb.some(v => v.id === a.id)) d.push(`Verantwortungsbereich${a.name ? ' ' + a.name : ''} aufgehoben`); });
      ed = null;
      if (!neu.length && !d.length) { render(); O.msg('Nichts geändert'); return; }
      if (d.length) { O.put({ ...f, vb, stabOf: so, upd: Date.now(), by: O.who() }); if (O.entry) O.entry('Führung mit Einsatzleiter: ' + d.join('; ')); }
      (async () => { for (const [id, v] of neu) { try { await O.fkt.setze(id, v); } catch (e) { console.warn('Name', e); } } render(); O.msg('Gespeichert'); })();
      return;
    }
    if (act === 'neu' || act === 'edit') {
      if (!O.may() || O.closed()) return;
      ed = JSON.parse(JSON.stringify(f)); ed.neu = act === 'neu'; ed.warAktiv = !!f.aktiv; ed.basis = clean({ ...f, blFu: [(f.blFu || [])[0] || '', (f.blFu || [])[1] || ''] });
      if (ed.neu && leer(f) && O.fkt) { Object.assign(ed, vorschlag()); ed.vor = true; }   // nie eine schon erfasste Struktur überschreiben
      else if (ed.neu) { const da = abNamen(f); nachbarn().filter(n => !da.includes(n.toLowerCase())).forEach(n => ed.ab.push({ id: uid(), name: n, ao: '', stv: [''], fu: ['', ''], vb: [] })); }
      ed.blFu = [ed.blFu[0] || '', ed.blFu[1] || '']; ed.ab.forEach(x => { x.fu = [x.fu[0] || '', x.fu[1] || '']; }); if (!ed.gelOrg) ed.gelOrg = 'Polizei'; { const d = new Date(); ed.giltAb = pad(d.getHours()) + ':' + pad(d.getMinutes()); }   // Bastian: Gesamteinsatzleitung = Polizei oder Feuerwehr, in der Regel Polizei
      if (!ed.ab.length) ed.ab.push({ id: uid(), name: '', ao: '', stv: [''] });
      ed.ab.forEach(x => { if (!x.stv.length) x.stv.push(''); });
      if (!ed.neu) ed.basis = clean(ed);   // Vergleich mit dem aufgefüllten Formular: Unberührtes gilt nicht als geändert
      render(); const first = box.querySelector('input'); if (first) first.focus(); return;
    }
    if (act === 'einfach') {
      if (!confirm('Zurück zur Führung mit Einsatzleiter?\nDie Bereichsleitung und die Abschnitte bleiben gespeichert und lassen sich später wieder übernehmen.')) return;
      const was = `Zurück zur Führung mit Einsatzleiter, gilt ab ${hm(Date.now())}: Einsatzleiter ${O.el() || '–'}`;
      O.put(mitFassung(f, { ...f, aktiv: false, gilt: Date.now(), upd: Date.now(), by: O.who() }, was));
      if (O.entry) O.entry(was);
      O.msg('Führung mit Einsatzleiter'); return;
    }
    if (!ed) return;
    if (act === 'abvb' && a) { a.vb.push({ id: uid(), name: '', n: '' }); render(); const c = box.querySelector(`[data-a="${a.id}"]`); if (c) { const l = c.querySelectorAll('input[data-k="vbn"]'); if (l.length) l[l.length - 1].focus(); } return; }
    if (act === 'abvbweg' && a) { a.vb.splice(+b.dataset.j, 1); render(); return; }
    if (act === 'ab') { ed.ab.push({ id: uid(), name: '', ao: '', stv: [''], fu: ['', ''], vb: [] }); render(); const l = box.querySelectorAll('.fwfo-a[data-a]'); const c = l[l.length - 1]; if (c) { const inp = c.querySelector('input'); if (inp) inp.focus(); } return; }
    if (act === 'abweg' && a) { if ((a.ao || a.name || a.stv.some(Boolean)) && !confirm(`Abschnitt «${a.name || a.ao || 'ohne Name'}» entfernen?`)) return; ed.ab = ed.ab.filter(x => x !== a); render(); return; }
    if (act === 'stv' && a) { a.stv.push(''); render(); const c = box.querySelector(`[data-a="${a.id}"]`); if (c) { const l = c.querySelectorAll('input[data-k="stv"]'); if (l.length) l[l.length - 1].focus(); } return; }
    if (act === 'stvweg' && a) { a.stv.splice(+b.dataset.j, 1); if (!a.stv.length) a.stv.push(''); render(); return; }
    if (act === 'abbr') { ed = null; render(); return; }
    if (act === 'save') {
      const ab = zeit(ed.giltAb);
      let n = clean({ ...ed, fassungen: f.fassungen, aktiv: true, seit: f.aktiv && f.seit ? f.seit : ab, gilt: ab, upd: Date.now(), by: O.who() });
      // Hat inzwischen ein anderes Gerät gespeichert: zusammenführen, nicht überschreiben (Bastian 2027-01-02)
      if (window.FWMerge && f.aktiv && (!ed.neu || !ed.warAktiv)) n = clean(FWMerge(ed.basis, n, f));
      n.ab = n.ab.filter(x => x.ao || x.name || x.stv.length || voll(x.fu).length || x.vb.length);
      if (leer(n)) { O.msg('Bitte mindestens einen Namen eintragen.'); return; }
      const d = f.aktiv ? diff(f, n) : null;
      if (f.aktiv && !d.length) { ed = null; render(); O.msg('Nichts geändert'); return; }
      const was = f.aktiv ? `Führungsstruktur geändert, gilt ab ${hm(ab)}: ${d.join('; ')}` : `Führungswechsel, gilt ab ${hm(ab)}: ${text(n)}`;
      ed = null; O.put(mitFassung(f, n, was)); render();
      if (O.entry) O.entry(was);
      O.msg(f.aktiv ? 'Führungsstruktur gespeichert' : 'Führungswechsel gespeichert');
    }
  }

  /* PDF des Organigramms, A4 quer (braucht window.jspdf). meta: { title, ort, org } → ArrayBuffer.
     Viele Abschnitte: 5 pro Reihe, weitere Reihen und Seiten nach Bedarf (Kopf mit Einsatz, Adresse und Stand auf jeder Seite). */
  /* Format (Bastian 2027-01-01 «Druckfunktion mit Formatwahl»): A4, A3 oder A1 quer. Gezeichnet wird immer auf 297 × 210 mm,
     grössere Formate sind dieselbe Seite vergrössert (A-Formate haben alle dasselbe Seitenverhältnis). */
  const FORMATE = ['a4', 'a3', 'a1'];
  function neuDoc(fmt) {
    const f = FORMATE.includes(String(fmt || '').toLowerCase()) ? String(fmt).toLowerCase() : 'a4';
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: f, orientation: 'landscape' }), k = doc.internal.pageSize.getWidth() / 297, n = v => typeof v === 'number' ? v * k : v;
    if (k === 1) return doc;
    return new Proxy(doc, { get(t, key) {
      if (key === 'text') return (x, a, b, o) => t.text(x, a * k, b * k, o);
      if (key === 'setFontSize') return z => t.setFontSize(z * k);
      if (key === 'setLineWidth') return w => t.setLineWidth(w * k);
      if (key === 'line' || key === 'rect' || key === 'roundedRect') return (...a) => t[key](...a.map(n));
      if (key === 'addImage') return (img, ty, x, y, w, h) => t.addImage(img, ty, x * k, y * k, w * k, h * k);
      if (key === 'splitTextToSize') return (x, w, o) => t.splitTextToSize(x, w * k, o);
      if (key === 'setLineDashPattern') return (a, ph) => t.setLineDashPattern((a || []).map(n), ph * k);
      const v = t[key]; return typeof v === 'function' ? v.bind(t) : v; } });
  }
  function pdf(f, meta) {
    const c = { ...clean(f), nr: +(f && f.nr) || 0 }, M = meta || {}, doc = neuDoc(M.format);
    const W = 297, H = 210, X = 12;
    const cl = t => String(t ?? '').replace(/[–—]/g, '-').replace(/[«»]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
    const now = new Date(), stand = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${hm(now)}`;
    const RED = '#c8102e', BLUE = '#23407a', GREY = '#5b6166', INK = '#16181a';
    const dmyhm = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${hm(t)}`; };
    // Logo der Feuerwehr im Kopf (wie in der App: eigenes Logo aus Einstellungen › Plattform, sonst das Feuerwehr-Logo der Seite)
    const logo = M.logo || (() => { try { const i = document.querySelector('img[data-fw-logo]'); if (!i || !i.complete || !i.naturalWidth) return null;
      const cv = document.createElement('canvas'); cv.width = i.naturalWidth; cv.height = i.naturalHeight; cv.getContext('2d').drawImage(i, 0, 0); return cv.toDataURL('image/png'); } catch (e) { return null; } })();
    let seite = 0;
    const kopf = fort => {
      if (seite++) doc.addPage();
      doc.setFillColor(RED); doc.rect(0, 0, W, 17, 'F');
      let tx = X; if (logo) { try { doc.addImage(logo, 'PNG', X, 1.5, 13.5, 14); tx = X + 17; } catch (e) {} }
      doc.setTextColor('#ffffff'); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
      doc.text(cl((M.kopf || 'Führungsstruktur' + (c.nr ? ' - Fassung ' + c.nr : '')) + (fort ? ' (Fortsetzung)' : '')), tx, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(cl((!M.k1 && (c.gilt || c.seit) ? 'Gilt ab ' + dmyhm(c.gilt || c.seit) + '   -   ' : '') + 'Stand ' + stand), W - X, 11, { align: 'right' });
      doc.setTextColor(INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
      doc.text(doc.splitTextToSize(cl(M.title || 'Einsatz'), W - 2 * X)[0], X, 25);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(GREY);
      const z = M.k1 ? [M.ort, 'Führung mit Einsatzleiter', M.org].filter(Boolean).join('  -  ') : [M.ort, c.nr ? 'Fassung ' + c.nr : '', c.seit ? 'Führungswechsel gilt ab ' + dmyhm(c.seit) : '', c.gilt && c.gilt !== c.seit ? (c.nr ? 'diese Fassung gilt ab ' : 'letzte Änderung gilt ab ') + dmyhm(c.gilt) : '', M.org].filter(Boolean).join('  -  ');
      if (z) doc.text(doc.splitTextToSize(cl(z), W - 2 * X)[0], X, 30.5);
      doc.setFontSize(8); doc.text(cl(`${M.org || 'Feuerwehr'} - Führungsstruktur - Stand ${stand} - Seite ${seite}`), W / 2, H - 6, { align: 'center' });
      return 37;
    };
    /* Kasten: Zeilen [{t, size, bold, col}], gibt Höhe zurück (draw=false nur messen) */
    const kasten = (x, y, w, zeilen, rand, dicke, draw) => {
      let h = 3.5; const L = zeilen.map(z => { doc.setFont('helvetica', z.bold ? 'bold' : 'normal'); doc.setFontSize(z.size); const l = doc.splitTextToSize(cl(z.t), w - 6).slice(0, 3); const hh = l.length * z.size * 0.42 + (z.gap || 0.8); h += hh; return { ...z, l, hh }; });
      h += 2.5;
      if (draw === false) return h;
      doc.setDrawColor(rand); doc.setLineWidth(dicke); doc.setFillColor('#ffffff'); doc.roundedRect(x, y, w, h, 2, 2, 'FD');
      let yy = y + 3.5;
      L.forEach(z => { doc.setFont('helvetica', z.bold ? 'bold' : 'normal'); doc.setFontSize(z.size); doc.setTextColor(z.col || INK); doc.text(z.l, x + 3, yy, { baseline: 'top', lineHeightFactor: 1.18 }); yy += z.hh; });
      return h;
    };
    const P = (rolle, name, col) => [{ t: rolle.toUpperCase(), size: 8.5, bold: true, col: col || GREY, gap: 1 }, { t: name || 'nicht bestimmt', size: 13, bold: !!name, col: name ? INK : GREY }];
    const linie = (x1, y1, x2, y2) => { doc.setDrawColor(BLUE); doc.setLineWidth(0.7); doc.line(x1, y1, x2, y2); };

    let y = kopf(false);
    if (M.k1) { k1Zeichnen(M.k1, { doc, W, H, X, kasten, P, linie, kopf, y, BLUE, RED, GREY }); return doc.output('arraybuffer'); }
    // Gesamteinsatzleiter
    const gw = 96, gz = P('Gesamteinsatzleiter' + (c.gelOrg ? ' - ' + c.gelOrg : ''), c.gel), gh = kasten(0, 0, gw, gz, BLUE, 0.6, false);
    kasten((W - gw) / 2, y, gw, gz, BLUE, 0.6); y += gh;
    linie(W / 2, y, W / 2, y + 6); y += 6;
    // Bereichsleiter: Feuerwehr in der Mitte, Polizei / Sanität daneben (nur wenn eingetragen)
    const bw = 86, fz = [...P('Bereichsleiter Feuerwehr', c.bl, RED), { t: 'STELLVERTRETUNG', size: 8.5, bold: true, col: GREY, gap: 1 }, { t: c.blStv || 'keine', size: 11.5, bold: !!c.blStv, col: c.blStv ? INK : GREY },
      ...voll(c.blFu).flatMap((x, j) => [{ t: 'FU ' + (j + 1), size: 8.5, bold: true, col: GREY, gap: 1 }, { t: x, size: 11.5, bold: true }])];
    const pz = c.blPol ? P('Bereichsleiter Polizei', c.blPol) : null, sz = c.blSan ? P('Bereichsleiter Sanität', c.blSan) : null;
    const bh = Math.max(kasten(0, 0, bw, fz, RED, 1, false), pz ? kasten(0, 0, bw, pz, GREY, 0.4, false) : 0, sz ? kasten(0, 0, bw, sz, GREY, 0.4, false) : 0);
    if (pz) kasten(W / 2 - bw * 1.5 - 6, y, bw, pz, GREY, 0.4);
    if (sz) kasten(W / 2 + bw / 2 + 6, y, bw, sz, GREY, 0.4);
    kasten((W - bw) / 2, y, bw, fz, RED, 1); y += bh;
    if (!c.ab.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(GREY); doc.text('Noch keine Abschnitte erfasst.', W / 2, y + 10, { align: 'center' }); return doc.output('arraybuffer'); }
    // Abschnitte: bis 5 pro Reihe
    const N = Math.min(5, c.ab.length), gap = 5, aw = (W - 2 * X - (N - 1) * gap) / N;
    const az = c.ab.map((a, i) => [{ t: abName(a, i), size: 13.5, bold: true, col: BLUE, gap: 1.6 }, ...P('Abschnittsoffizier', a.ao),
      { t: a.stv.length > 1 ? 'STELLVERTRETUNGEN' : 'STELLVERTRETUNG', size: 8.5, bold: true, col: GREY, gap: 1 }, { t: a.stv.length ? a.stv.join(', ') : 'keine', size: 11.5, bold: !!a.stv.length, col: a.stv.length ? INK : GREY },
      ...(voll(a.fu).length ? [{ t: 'FU', size: 8.5, bold: true, col: GREY, gap: 1 }, { t: voll(a.fu).join(', '), size: 11.5, bold: true }] : []),
      ...a.vb.flatMap(v => [{ t: (v.name || 'Verantwortungsbereich').toUpperCase(), size: 8.5, bold: true, col: '#1557c0', gap: 1 }, { t: v.n || 'nicht bestimmt', size: 11.5, bold: !!v.n, col: v.n ? INK : GREY }])]);
    linie(W / 2, y, W / 2, y + 6); y += 6;
    let erste = true;
    for (let r = 0; r < c.ab.length; r += N) {
      const reihe = az.slice(r, r + N), rh = Math.max(...reihe.map(z => kasten(0, 0, aw, z, BLUE, 0.6, false)));
      const off = (W - 2 * X - (reihe.length * aw + (reihe.length - 1) * gap)) / 2;
      if (y + 5 + rh > H - 12) { y = kopf(true); erste = false; }
      const mid = i => X + off + i * (aw + gap) + aw / 2;
      if (erste) { linie(Math.min(mid(0), W / 2), y, Math.max(mid(reihe.length - 1), W / 2), y); reihe.forEach((_, i) => linie(mid(i), y, mid(i), y + 5)); erste = false; }
      y += 5;
      reihe.forEach((z, i) => kasten(X + off + i * (aw + gap), y, aw, z, BLUE, 0.6));
      y += rh + 2;
    }
    return doc.output('arraybuffer');
  }

  /* Kachel 1 «Führung mit Einsatzleiter» als PDF (Bastian 2027-01-01 «Organigramm in den Einsatzdokumenten»): nur ausgefüllte Felder.
     j = Journal-Dokument (fktNamen, el, fuehrung.vb / stabOf); L = Liste der Funktionen aus der App (sonst aus FWFkt.liste(j)). */
  function daten1(j, L, atem) {
    const last = x => x && x.namen && x.namen.length ? x.namen[x.namen.length - 1].n : '';
    if (!L) { let D = []; try { D = window.FWZugriff && FWZugriff.fktListe ? FWZugriff.fktListe() : []; } catch (e) {}
      let X = []; try { X = window.FWFkt && FWFkt.liste ? FWFkt.liste(j || {}) : []; } catch (e) {}
      L = X.map(x => { const d = D.find(y => y.id === x.id) || {}; return { id: x.id, kurz: x.kurz || x.id, name: x.name || d.name || '', stufe: +d.stufe || (x.fest ? 99 : 50), n: last(x) }; });
      // Einsatzarchiv: Atemschutz-Namen auch aus der Atemschutz-App (einsaetze/{id}.aso/.asue), falls nicht gespiegelt
      if (atem) [['x_aso', 'Atemschutzoffizier', atem.aso], ['x_asue', 'Atemschutzüberwacher', atem.asue]].forEach(([id, kurz, n]) => { n = String(n || '').trim(); if (!n) return;
        const x = L.find(y => y.id === id); if (x) { if (!x.n) x.n = n; } else if (!L.some(y => y.n && atemStufe(y) === (id === 'x_aso' ? 900 : 901))) L.push({ id, kurz, name: '', stufe: 99, n }); }); }
    const f = clean((j && j.fuehrung) || {}), T = teile(L), voll = x => x && x.n;
    return { el: (T.el && T.el.n) || (j && j.el) || '', stv: T.stv.filter(voll), so: (T.so && T.so.n) || f.stabOf || '', fu: T.fu.filter(voll),
      rest: reihen(mitAsue2(T.rest, f, false).filter(voll)), vb: f.vb.filter(v => v.n || v.name) };
  }
  const leer1 = d => !d || !(d.el || d.stv.length || d.so || d.fu.length || d.rest.length || d.vb.length);
  function k1Zeichnen(d, g) {
    const { doc, W, H, X, kasten, P, linie, kopf, BLUE, RED, GREY } = g; let y = g.y;
    const zl = (rolle, n) => [{ t: rolle.toUpperCase(), size: 8, bold: true, col: GREY, gap: 0.8 }, { t: n, size: 11.5, bold: true }];
    // Einsatzleitung (rot) in der Mitte, Stab rechts daneben (Stablinie gestrichelt)
    const ew = 92, ez = [{ t: 'EINSATZLEITUNG', size: 9, bold: true, col: RED, gap: 1.2 }, ...zl('Einsatzleiter', d.el || 'nicht bestimmt'), ...d.stv.flatMap(x => zl(x.name || 'Stellvertretung', x.n))];
    const sz = [{ t: 'STAB - FÜHRUNGSUNTERSTÜTZUNG', size: 9, bold: true, col: BLUE, gap: 1.2 }, ...(d.so ? zl('Stabsoffizier', d.so) : []), ...d.fu.flatMap(x => zl(x.kurz, x.n))];
    const stab = sz.length > 1, ex = (W - ew) / 2, sw = 78, sx = Math.min(W - X - sw, ex + ew + 14);
    const eh = kasten(0, 0, ew, ez, RED, 1, false), sh = stab ? kasten(0, 0, sw, sz, BLUE, 0.6, false) : 0;
    kasten(ex, y, ew, ez, RED, 1);
    if (stab) { doc.setLineDashPattern([1.6, 1.2], 0); linie(ex + ew, y + 10, sx, y + 10); doc.setLineDashPattern([], 0); kasten(sx, y, sw, sz, BLUE, 0.6); }
    const links = d.vb.map(v => [{ t: (v.name || 'Verantwortungsbereich').toUpperCase(), size: 8.5, bold: true, col: BLUE, gap: 1 }, { t: v.n || 'nicht bestimmt', size: 12, bold: !!v.n, col: v.n ? undefined : GREY }]);
    const rechts = d.rest.map(r => r.map(x => [{ t: (x.name && x.name !== x.kurz ? x.name : x.kurz).toUpperCase(), size: 8.5, bold: true, col: GREY, gap: 1 }, { t: x.n, size: 12, bold: true }]));
    let yb = y + Math.max(eh, stab ? Math.min(sh, eh + 8) : 0);
    if (!links.length && !rechts.length) return;
    const col2 = links.length && rechts.length, cw = col2 ? (W - 2 * X - 10) / 2 : W - 2 * X, cx = [X, col2 ? X + cw + 10 : X];
    const mid = i => cx[i] + cw / 2;
    linie(W / 2, y + eh, W / 2, yb + 6); yb += 6;
    if (col2) { linie(mid(0), yb, mid(1), yb); linie(mid(0), yb, mid(0), yb + 5); linie(mid(1), yb, mid(1), yb + 5); }
    else linie(W / 2, yb, W / 2, yb + 5);
    yb += 5;
    // Spalte: Kästen in Reihen (VB bis 3 nebeneinander; Atemschutz: je Stufe eine Reihe, Offizier über Überwacher)
    const spalte = (i, reihen, rand, titel) => {
      let yy = yb; const gap = 4;
      if (titel) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(BLUE); doc.text(titel, mid(i), yy + 3, { align: 'center' }); yy += 6; }
      reihen.forEach((r, ri) => {
        const n = r.length, bw = Math.min(70, (cw - (n - 1) * gap) / n), off = cx[i] + (cw - (n * bw + (n - 1) * gap)) / 2;
        const rh = Math.max(...r.map(z => kasten(0, 0, bw, z, rand, 0.6, false)));
        if (yy + rh > H - 12) { yy = kopf(true); }
        if (ri && !titel) { linie(mid(i), yy - gap, mid(i), yy); }
        r.forEach((z, k) => kasten(off + k * (bw + gap), yy, bw, z, rand, 0.6));
        yy += rh + gap;
      });
    };
    const vbR = []; for (let k = 0; k < links.length; k += 3) vbR.push(links.slice(k, k + 3));
    if (links.length) spalte(0, vbR, '#1557c0', 'VERANTWORTUNGSBEREICHE');
    if (rechts.length) spalte(col2 ? 1 : 0, rechts, BLUE, '');
  }
  function pdf1(j, meta, L, atem) {
    const d = daten1(j, L, atem);
    return pdf({}, { ...(meta || {}), kopf: 'Führungsstruktur - Führung mit Einsatzleiter', k1: d });
  }

  function mount(el, o) {
    addCss(); O = o;
    if (box !== el) { box = el; ed = null; el.addEventListener('input', onInput); el.addEventListener('click', onClick);
      el.addEventListener('keydown', ev => {
        if (inl && ev.target.matches('input[data-inlh]') && ev.key === 'Enter') { ev.preventDefault(); const i = el.querySelector('input[data-inl]'); if (i) i.focus(); return; }
        if (inl && ev.target.matches('input[data-inlh]') && ev.key === 'Escape') { inl = null; render(); return; }
        if (!inl || !ev.target.matches('input[data-inl]')) return;
        if (ev.key === 'Enter') { ev.preventDefault(); inlSpeichern(); } else if (ev.key === 'Escape') { inl = null; render(); } }); }
    render();
  }
  /* Anderer Einsatz gewählt: Entwurf verwerfen */
  const reset = () => { ed = null; inl = null; render(); };
  const editing = () => !!ed || !!inl;

  window.FWFuehrung = { diff, fassungen, clean, leer, text, kurz, darf, mount, render, reset, editing, pdf, pdf1, daten1, leer1, FORMATE, liste1: () => fkt() };
})();
