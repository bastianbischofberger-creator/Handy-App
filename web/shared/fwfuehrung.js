/* Führungsorganisation im Einsatz – Feuerwehr RTL (Bastian 2026-12-22: «Führungswechsel / Aufbauorganisationsänderung»).
   Vorerst eine eigene App (web/fuehrung). Der Baustein hier ist so gebaut, dass ihn später auch Einsatzleiter, Journal
   und die Rollen benutzen können (gleiche Daten, gleiche Anzeige).

   Daten: im Einsatzjournal-Dokument journale/{Journal-ID}.fuehrung (gleich wie die Mittel, gleiche ID «fw<Zeit>» wie Einsatzleiter):
     { aktiv: true|false,          // true = Führungswechsel erfolgt (Bereichsleitung + Abschnitte), false = einfache Führung (Einsatzleiter)
       seit: Zeit,                 // wann der Führungswechsel erfasst wurde
       gel: 'Name', gelOrg: 'Polizei',   // Gesamteinsatzleiter (in der Regel ein Polizist) und seine Organisation
       blPol: 'Name', blSan: 'Name',     // Bereichsleiter Polizei und Sanität (freiwillig, stehen neben dem Bereichsleiter Feuerwehr)
       bl: 'Name', blStv: 'Name',  // Bereichsleiter Feuerwehr und Stellvertretung
       ab: [{ id, name, ao: 'Name', stv: ['Name', …] }],   // Abschnitte: Name (Feuerwehr, geografisch oder frei), Abschnittsoffizier, seine Stellvertretung(en)
   Struktur (Bastian 2026-12-22): Gesamteinsatzleiter > Bereichsleiter Feuerwehr (+ Stv), daneben BL Polizei / Sanität >
   Abschnitte, jeder mit Abschnittsoffizier und der Stellvertretung, die zu ihm gehört.
       upd: Zeit, by: 'Rolle (Name)' }
   Kein Journaleintrag (Bastian hat noch nicht entschieden, ob der Wechsel automatisch ins Journal kommt).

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
  function clean(f) {
    f = f && typeof f === 'object' ? f : {};
    const ab = (Array.isArray(f.ab) ? f.ab : []).slice(0, 30).map(a => ({
      id: str(a && a.id, 30) || uid(), name: str(a && a.name, 60), ao: str(a && a.ao),
      stv: (Array.isArray(a && a.stv) ? a.stv : []).map(x => str(x)).filter(Boolean).slice(0, 10) }));
    return { aktiv: !!f.aktiv, seit: +f.seit || 0, gel: str(f.gel), gelOrg: str(f.gelOrg, 60), blPol: str(f.blPol), blSan: str(f.blSan), bl: str(f.bl), blStv: str(f.blStv), ab, upd: +f.upd || 0, by: str(f.by, 160) };
  }
  const leer = f => { const c = clean(f); return !c.gel && !c.blPol && !c.blSan && !c.bl && !c.blStv && !c.ab.some(a => a.ao || a.name || a.stv.length); };
  const abName = (a, i) => a.name || 'Abschnitt ' + (i + 1);
  /* Eine Zeile, z. B. «Bereichsleiter Feuerwehr Hptm Muster (Stv Oblt Beispiel) · Nord: AO Lt Frei (Stv Wm Huber)» */
  function text(f) {
    const c = clean(f); if (!c.aktiv) return '';
    const p = c.gel ? [`Gesamteinsatzleiter ${c.gel}${c.gelOrg ? ' (' + c.gelOrg + ')' : ''}`] : [];
    p.push('Bereichsleiter Feuerwehr ' + (c.bl || '–') + (c.blStv ? ` (Stv ${c.blStv})` : ''));
    if (c.blPol) p.push('Bereichsleiter Polizei ' + c.blPol); if (c.blSan) p.push('Bereichsleiter Sanität ' + c.blSan);
    c.ab.forEach((a, i) => p.push(`${abName(a, i)}: AO ${a.ao || '–'}${a.stv.length ? ` (Stv ${a.stv.join(', ')})` : ''}`));
    return p.join(' · ');
  }
  /* Kurz für einen Kopf: «BL Muster · 3 Abschnitte» */
  function kurz(f) {
    const c = clean(f); if (!c.aktiv) return '';
    return 'BL ' + (c.bl || '–') + ' · ' + c.ab.length + (c.ab.length === 1 ? ' Abschnitt' : ' Abschnitte');
  }
  /* Recht: App «Führungsorganisation» › Bearbeiten (Ansehen = App öffnen dürfen) */
  function darf() {
    const Z = window.FWZugriff; if (!Z) return true;
    try { const z = Z.read(); if (!z || z.admin) return true; return Z.darf('fuehrung', 'bearbeiten'); } catch (e) { return true; }
  }

  const CSS = `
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
.fwfo-ed .x{flex:none;width:46px;min-height:46px;padding:0;font-size:20px;color:var(--red,#c8102e)}
.fwfo-ed .add{align-self:flex-start;min-height:40px;font-size:15px}
.fwfo-ed .fwfo-a{gap:0;padding:12px 14px}
.fwfo-ed .neu{border:2px dashed var(--line,#d8d4ce);background:transparent;min-height:120px;font-size:17px}
.fwfo-bar{position:sticky;bottom:0;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:10px 0 calc(6px + env(safe-area-inset-bottom));background:var(--bg,#efedea)}
`;
  let css = false;
  const addCss = () => { if (css) return; css = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  let O = null, box = null, ed = null;   // ed = Entwurf während «Bearbeiten» (Änderungen von aussen überschreiben ihn nicht)
  const inp = (k, v, ph, lab, list, j) => `<input data-k="${k}"${j != null ? ` data-j="${j}"` : ''} value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" aria-label="${esc(lab)}"${list ? ` list="${list}"` : ''}>`;
  const nm = v => v ? `<b>${esc(v)}</b>` : '<b class="lee">nicht bestimmt</b>';
  const nurSehen = () => `<p class="fwfo-hint">${O.closed() ? 'Einsatz abgeschlossen – nur ansehen.' : 'Deine Rolle darf die Führungsorganisation nur ansehen.'}</p>`;

  /* Vorschläge: Personen (Einstellungen › Personen), Abschnittsnamen (eigene Feuerwehr + Nachbarwehren aus «Partner & Externe»), Organisation */
  function listen() {
    const add = (id, werte) => { let dl = document.getElementById(id); if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.appendChild(dl); }
      dl.replaceChildren(...[...new Set(werte.filter(Boolean))].map(v => { const o = document.createElement('option'); o.value = v; return o; })); };
    let d = null; try { d = window.FWStamm && FWStamm.active(FWStamm.read()) ? FWStamm.read() : null; } catch (e) {}
    add('fwfo-pers', d ? FWStamm.personen(d).map(FWStamm.label) : []);
    add('fwfo-abn', [d && d.org, ...(d ? FWStamm.partner(d).filter(p => p.typ === 'Nachbarwehr').map(p => p.name) : []), 'Nord', 'Süd', 'Ost', 'West', 'Wasser', 'Atemschutz', 'Logistik']);
    add('fwfo-org', ['Polizei', 'Kantonspolizei', 'Feuerwehr', 'Sanität', 'Gemeinde']);
  }

  function render() {
    if (!box || !O) return;
    const f = clean(O.get()), may = O.may() && !O.closed();
    if (ed) return renderEd();
    if (!f.aktiv) {
      box.innerHTML = `<div class="fwfo">
        <div class="fwfo-st einfach"><div><small>EINFACHE FÜHRUNG</small><b>Einsatzleiter: ${esc(O.el() || '–')}</b>
          <span>Bei einem Führungswechsel führt ein Gesamteinsatzleiter. Darunter führt der Bereichsleiter Feuerwehr die Abschnitte mit ihren Abschnittsoffizieren.</span></div>
          ${may ? '<div class="fwfo-bt" style="flex:0 0 auto"><button type="button" class="pri" data-fo="neu">Führungswechsel erfassen</button></div>' : ''}</div>
        ${!may ? nurSehen() : ''}
        ${!leer(f) ? '<p class="fwfo-hint">Eine frühere Führungsorganisation ist gespeichert. «Führungswechsel erfassen» übernimmt sie als Vorschlag.</p>' : ''}</div>`;
      return;
    }
    const neben = (t, v, lr) => v ? `<div class="fwfo-k ne ${lr}"><small>${t}</small>${nm(v)}</div>` : '';
    box.innerHTML = `<div class="fwfo">
      <div class="fwfo-st"><div><small>FÜHRUNGSWECHSEL${f.seit ? ' SEIT ' + hm(f.seit) : ''}</small><b>Führungsorganisation mit ${f.ab.length} ${f.ab.length === 1 ? 'Abschnitt' : 'Abschnitten'}</b>
        ${f.upd ? `<span>Zuletzt geändert ${hm(f.upd)}${f.by ? ' · ' + esc(f.by) : ''}</span>` : ''}</div>
        ${may ? '<div class="fwfo-bt" style="flex:0 0 auto"><button type="button" class="pri" data-fo="edit">Ändern</button><button type="button" data-fo="einfach">Zurück zur einfachen Führung</button></div>' : ''}</div>
      ${!may ? nurSehen() : ''}
      <div class="fwfo-org" role="tree" aria-label="Führungsorganisation">
        <div class="fwfo-lv"><div class="fwfo-k gel"><small>Gesamteinsatzleiter${f.gelOrg ? ' · ' + esc(f.gelOrg) : ''}</small>${nm(f.gel)}</div></div>
        <div class="fwfo-stem"></div>
        <div class="fwfo-lv bl">${neben('Bereichsleiter Polizei', f.blPol, 'l')}
          <div class="fwfo-k fw"><small>Bereichsleiter Feuerwehr</small>${nm(f.bl)}<div class="sv"><small>Stellvertretung</small>${f.blStv ? `<b>${esc(f.blStv)}</b>` : '<b class="lee">keine</b>'}</div></div>
          ${neben('Bereichsleiter Sanität', f.blSan, 'r')}</div>
        ${f.ab.length ? `<div class="fwfo-stem"></div>${f.ab.length > 1 ? '<div class="fwfo-bar2"></div>' : ''}<div class="fwfo-ab">${f.ab.map((a, i) => `<div class="fwfo-a"><h4>${esc(abName(a, i))}</h4>
          <div class="r"><small>Abschnittsoffizier</small>${a.ao ? `<b>${esc(a.ao)}</b>` : '<b class="lee">nicht bestimmt</b>'}</div>
          <div class="r sv"><small>${a.stv.length > 1 ? 'Stellvertretungen' : 'Stellvertretung'}</small>${a.stv.length ? a.stv.map(s => `<b>${esc(s)}</b>`).join('') : '<b class="lee">keine</b>'}</div></div>`).join('')}</div>`
          : '<p class="fwfo-hint" style="text-align:center;margin-top:12px">Noch keine Abschnitte erfasst.</p>'}
      </div></div>`;
  }

  function renderEd() {
    const e = ed, P = 'fwfo-pers';
    listen();
    box.innerHTML = `<div class="fwfo fwfo-ed">
      <div class="fwfo-st"><div><small>${e.neu ? 'FÜHRUNGSWECHSEL ERFASSEN' : 'FÜHRUNGSORGANISATION ÄNDERN'}</small><b>Wer führt?</b>
        <span>Namen eintippen oder aus den Personen der Einstellungen wählen. Leere Felder bleiben einfach leer.</span></div></div>
      <section><h3>GESAMTEINSATZLEITUNG</h3><div class="g"><div class="box">
        <label>Gesamteinsatzleiter${inp('gel', e.gel, 'Name', 'Gesamteinsatzleiter', P)}</label>
        <label>Organisation${inp('gelOrg', e.gelOrg, 'z. B. Polizei', 'Organisation des Gesamteinsatzleiters', 'fwfo-org')}</label></div></div></section>
      <section><h3>BEREICHSLEITER</h3><div class="g">
        <div class="box fw"><label>Bereichsleiter Feuerwehr${inp('bl', e.bl, 'Name', 'Bereichsleiter Feuerwehr', P)}</label>
          <label>Stellvertretung${inp('blStv', e.blStv, 'Name', 'Stellvertretung Bereichsleiter Feuerwehr', P)}</label></div>
        <div class="box"><label>Bereichsleiter Polizei (freiwillig)${inp('blPol', e.blPol, 'Name', 'Bereichsleiter Polizei')}</label>
          <label>Bereichsleiter Sanität (freiwillig)${inp('blSan', e.blSan, 'Name', 'Bereichsleiter Sanität')}</label></div></div></section>
      <section><h3>ABSCHNITTE (unter dem Bereichsleiter Feuerwehr)</h3><div class="fwfo-ab" style="padding-top:0">${e.ab.map((a, i) => `<div class="fwfo-a" data-a="${esc(a.id)}">
        <div class="row"><label>Name des Abschnitts${inp('name', a.name, 'z. B. Feuerwehr XY, Nord, Wasser', 'Name Abschnitt ' + (i + 1), 'fwfo-abn')}</label>
          <button type="button" class="x" data-fo="abweg" title="Abschnitt entfernen" aria-label="Abschnitt ${i + 1} entfernen">✕</button></div>
        <div class="row"><label>Abschnittsoffizier${inp('ao', a.ao, 'Name', 'Abschnittsoffizier', P)}</label></div>
        ${a.stv.map((s, j) => `<div class="row"><label>Stellvertretung${a.stv.length > 1 ? ' ' + (j + 1) : ''}${inp('stv', s, 'Name', 'Stellvertretung', P, j)}</label>
          ${a.stv.length > 1 ? `<button type="button" class="x" data-fo="stvweg" data-j="${j}" title="Stellvertretung entfernen" aria-label="Stellvertretung entfernen">✕</button>` : ''}</div>`).join('')}
        <button type="button" class="add" data-fo="stv">+ weitere Stellvertretung</button></div>`).join('')}
        <button type="button" class="neu" data-fo="ab">+ Abschnitt hinzufügen</button></div></section>
      <div class="fwfo-bar"><button type="button" data-fo="abbr">Abbrechen</button><button type="button" class="pri" data-fo="save">Speichern</button></div></div>`;
  }

  /* Eingaben laufend in den Entwurf übernehmen */
  function onInput(ev) {
    const i = ev.target.closest('input[data-k]'); if (!i || !ed) return;
    const k = i.dataset.k, card = i.closest('[data-a]');
    if (!card) { ed[k] = i.value; return; }
    const a = ed.ab.find(x => x.id === card.dataset.a); if (!a) return;
    if (k === 'stv') a.stv[+i.dataset.j] = i.value; else a[k] = i.value;
  }
  function onClick(ev) {
    const b = ev.target.closest('[data-fo]'); if (!b || !O) return;
    const act = b.dataset.fo, f = clean(O.get());
    const card = b.closest('[data-a]'), a = card && ed ? ed.ab.find(x => x.id === card.dataset.a) : null;
    if (act === 'neu' || act === 'edit') {
      if (!O.may() || O.closed()) return;
      ed = JSON.parse(JSON.stringify(f)); ed.neu = act === 'neu';
      if (!ed.ab.length) ed.ab.push({ id: uid(), name: '', ao: '', stv: [''] });
      ed.ab.forEach(x => { if (!x.stv.length) x.stv.push(''); });
      render(); const first = box.querySelector('input'); if (first) first.focus(); return;
    }
    if (act === 'einfach') {
      if (!confirm('Zurück zur einfachen Führung mit Einsatzleiter?\nDie Bereichsleitung und die Abschnitte bleiben gespeichert und lassen sich später wieder übernehmen.')) return;
      O.put({ ...f, aktiv: false, upd: Date.now(), by: O.who() }); O.msg('Einfache Führung'); return;
    }
    if (!ed) return;
    if (act === 'ab') { ed.ab.push({ id: uid(), name: '', ao: '', stv: [''] }); render(); const l = box.querySelectorAll('.fwfo-a[data-a]'); const c = l[l.length - 1]; if (c) { const inp = c.querySelector('input'); if (inp) inp.focus(); } return; }
    if (act === 'abweg' && a) { if ((a.ao || a.name || a.stv.some(Boolean)) && !confirm(`Abschnitt «${a.name || a.ao || 'ohne Name'}» entfernen?`)) return; ed.ab = ed.ab.filter(x => x !== a); render(); return; }
    if (act === 'stv' && a) { a.stv.push(''); render(); const c = box.querySelector(`[data-a="${a.id}"]`); if (c) { const l = c.querySelectorAll('input[data-k="stv"]'); if (l.length) l[l.length - 1].focus(); } return; }
    if (act === 'stvweg' && a) { a.stv.splice(+b.dataset.j, 1); if (!a.stv.length) a.stv.push(''); render(); return; }
    if (act === 'abbr') { ed = null; render(); return; }
    if (act === 'save') {
      const n = clean({ ...ed, aktiv: true, seit: f.aktiv && f.seit ? f.seit : Date.now(), upd: Date.now(), by: O.who() });
      n.ab = n.ab.filter(x => x.ao || x.name || x.stv.length);
      if (leer(n)) { O.msg('Bitte mindestens einen Namen eintragen.'); return; }
      ed = null; O.put(n); render(); O.msg(f.aktiv ? 'Führungsorganisation gespeichert' : 'Führungswechsel gespeichert');
    }
  }

  /* PDF des Organigramms, A4 quer (braucht window.jspdf). meta: { title, ort, org } → ArrayBuffer.
     Viele Abschnitte: 5 pro Reihe, weitere Reihen und Seiten nach Bedarf (Kopf mit Einsatz, Adresse und Stand auf jeder Seite). */
  function pdf(f, meta) {
    const c = clean(f), M = meta || {}, doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), X = 12;
    const cl = t => String(t ?? '').replace(/[–—]/g, '-').replace(/[«»]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
    const now = new Date(), stand = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${hm(now)}`;
    const RED = '#c8102e', BLUE = '#23407a', GREY = '#5b6166', INK = '#16181a';
    let seite = 0;
    const kopf = fort => {
      if (seite++) doc.addPage();
      doc.setFillColor(RED); doc.rect(0, 0, W, 17, 'F');
      doc.setTextColor('#ffffff'); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
      doc.text(cl('Führungsorganisation' + (fort ? ' (Fortsetzung)' : '')), X, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(cl('Stand ' + stand), W - X, 11, { align: 'right' });
      doc.setTextColor(INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
      doc.text(doc.splitTextToSize(cl(M.title || 'Einsatz'), W - 2 * X)[0], X, 25);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(GREY);
      const z = [M.ort, c.seit ? 'Führungswechsel ' + hm(c.seit) : '', M.org].filter(Boolean).join('  -  ');
      if (z) doc.text(doc.splitTextToSize(cl(z), W - 2 * X)[0], X, 30.5);
      doc.setFontSize(8); doc.text(cl(`${M.org || 'Feuerwehr'} - Führungsorganisation - Stand ${stand} - Seite ${seite}`), W / 2, H - 6, { align: 'center' });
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
    // Gesamteinsatzleiter
    const gw = 96, gz = P('Gesamteinsatzleiter' + (c.gelOrg ? ' - ' + c.gelOrg : ''), c.gel), gh = kasten(0, 0, gw, gz, BLUE, 0.6, false);
    kasten((W - gw) / 2, y, gw, gz, BLUE, 0.6); y += gh;
    linie(W / 2, y, W / 2, y + 6); y += 6;
    // Bereichsleiter: Feuerwehr in der Mitte, Polizei / Sanität daneben (nur wenn eingetragen)
    const bw = 86, fz = [...P('Bereichsleiter Feuerwehr', c.bl, RED), { t: 'STELLVERTRETUNG', size: 8.5, bold: true, col: GREY, gap: 1 }, { t: c.blStv || 'keine', size: 11.5, bold: !!c.blStv, col: c.blStv ? INK : GREY }];
    const pz = c.blPol ? P('Bereichsleiter Polizei', c.blPol) : null, sz = c.blSan ? P('Bereichsleiter Sanität', c.blSan) : null;
    const bh = Math.max(kasten(0, 0, bw, fz, RED, 1, false), pz ? kasten(0, 0, bw, pz, GREY, 0.4, false) : 0, sz ? kasten(0, 0, bw, sz, GREY, 0.4, false) : 0);
    if (pz) kasten(W / 2 - bw * 1.5 - 6, y, bw, pz, GREY, 0.4);
    if (sz) kasten(W / 2 + bw / 2 + 6, y, bw, sz, GREY, 0.4);
    kasten((W - bw) / 2, y, bw, fz, RED, 1); y += bh;
    if (!c.ab.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(GREY); doc.text('Noch keine Abschnitte erfasst.', W / 2, y + 10, { align: 'center' }); return doc.output('arraybuffer'); }
    // Abschnitte: bis 5 pro Reihe
    const N = Math.min(5, c.ab.length), gap = 5, aw = (W - 2 * X - (N - 1) * gap) / N;
    const az = c.ab.map((a, i) => [{ t: abName(a, i), size: 13.5, bold: true, col: BLUE, gap: 1.6 }, ...P('Abschnittsoffizier', a.ao),
      { t: a.stv.length > 1 ? 'STELLVERTRETUNGEN' : 'STELLVERTRETUNG', size: 8.5, bold: true, col: GREY, gap: 1 }, { t: a.stv.length ? a.stv.join(', ') : 'keine', size: 11.5, bold: !!a.stv.length, col: a.stv.length ? INK : GREY }]);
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

  function mount(el, o) {
    addCss(); O = o;
    if (box !== el) { box = el; ed = null; el.addEventListener('input', onInput); el.addEventListener('click', onClick); }
    render();
  }
  /* Anderer Einsatz gewählt: Entwurf verwerfen */
  const reset = () => { ed = null; render(); };
  const editing = () => !!ed;

  window.FWFuehrung = { clean, leer, text, kurz, darf, mount, render, reset, editing, pdf };
})();
