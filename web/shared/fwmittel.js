/* Mittelübersicht eines Einsatzes (Bastian 2026-12-22): welche Fahrzeuge der Feuerwehr im Einsatz sind (abhaken)
   und wie viele AdF eingerückt sind (Zahl). Gleiche Daten im Einsatzjournal und im Einsatzleiter.
   Speicher: im Journal-Dokument journale/{Journal-ID}.mittel =
     { fz: { <Fahrzeug-ID>: { ein: true|false, name, t, by } }, adf: Zahl|null, adfT, adfBy }
   Fahrzeuge kommen aus Einstellungen › Grunddaten (FWStamm). Jede Änderung schreibt ins Journal (opts.log).

   Mehrfachereignis (Bastian 2026-12-22: «kein Durcheinander»): Pro Zeitpunkt nur EINE Quelle.
   Läuft ein Mehrfachereignis zum Einsatz, führt die App Mehrfachereignisse die Mittel; Journal und Einsatzleiter
   zeigen dann nur dessen Stand (mit Hinweis «aus Mehrfachereignisse»), Abhaken ist gesperrt. Die vorher im Journal
   abgehakten Fahrzeuge und die AdF-Zahl bleiben gespeichert, werden als «Vor dem Mehrfachereignis» angezeigt und
   gelten wieder, sobald das Mehrfachereignis abgeschlossen ist.
   FWMittel.mfPick(ereignisse, start) → laufendes Mehrfachereignis zum Einsatz (gleiche Regel wie Einsatzleiter)
   FWMittel.mfStand(mf, res, stamm, mfSettings) → { name, fz: [{ name, st, lab }], n, total, adf }

   FWMittel.sum(mittel)            → { fz: [Namen im Einsatz], n, adf }
   FWMittel.liste(mittel)          → [{ id, name, info, ein, t, by }] alle Fahrzeuge (Grunddaten + früher abgehakte)
   FWMittel.open({ mittel: () => aktuelles mittel, put: patch => …, log: text => …, who: () => 'Rolle (Name)',
                   may: () => true, closed: () => false, msg })  → Fenster zum Abhaken */
(function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const obj = v => v && typeof v === 'object' ? v : {};
  const stamm = () => { const S = window.FWStamm, d = S && S.read(); return S && S.active(d) ? (Array.isArray(d.fahrzeuge) ? d.fahrzeuge : []) : null; };

  function liste(m) {
    const fz = obj(obj(m).fz), st = stamm() || [], ids = new Set();
    const L = st.filter(f => f && f.id && f.name).map(f => { ids.add(f.id); const x = obj(fz[f.id]); return { id: f.id, name: f.name, info: f.info || '', ein: !!x.ein, t: x.t || 0, by: x.by || '' }; });
    // Fahrzeuge, die abgehakt waren und inzwischen aus den Grunddaten entfernt wurden, bleiben sichtbar
    for (const [id, x] of Object.entries(fz)) if (!ids.has(id) && x && x.ein) L.push({ id, name: x.name || id, info: '', ein: true, t: x.t || 0, by: x.by || '', alt: true });
    return L;
  }
  function sum(m) {
    const L = liste(m), ein = L.filter(f => f.ein), a = obj(m).adf;
    return { fz: ein.map(f => f.name), n: ein.length, total: L.filter(f => !f.alt).length, adf: typeof a === 'number' && a >= 0 ? a : null, adfT: obj(m).adfT || 0 };
  }
  function kurz(m) {
    const s = sum(m);
    return s.n + ' Fahrzeug' + (s.n === 1 ? '' : 'e') + ' · ' + (s.adf == null ? '– AdF' : s.adf + ' AdF');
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
.fwmi-dlg{border:0;border-radius:14px;padding:0;width:min(520px,94vw);max-height:88vh;background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.fwmi-dlg[open]{display:flex;flex-direction:column}
.fwmi-dlg::backdrop{background:rgba(0,0,0,.55)}
.fwmi-h{display:flex;align-items:center;gap:10px;padding:16px 18px 8px}
.fwmi-h h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0;flex:1}
.fwmi-b{overflow:auto;padding:4px 18px 8px;flex:1 1 auto}
.fwmi-sec{font:700 13px Barlow,sans-serif;letter-spacing:.06em;color:var(--mute,#5b6166);margin:10px 0 8px}
.fwmi-adf{display:flex;align-items:center;gap:8px}
.fwmi-adf button{flex:none;min-width:56px;min-height:56px;font-size:26px;font-weight:700;padding:0}
.fwmi-adf input{flex:1;min-width:0;margin:0;text-align:center;font:700 32px/1 "Barlow Condensed",sans-serif;min-height:56px;padding:4px}
.fwmi-adf small{display:block}
.fwmi-note{font-size:13px;color:var(--mute,#5b6166);margin:6px 0 0}
.fwmi-l{display:flex;flex-direction:column;gap:6px}
.fwmi-r{display:flex;align-items:center;gap:12px;width:100%;min-height:58px;padding:8px 12px;text-align:left;border:1px solid var(--line,#d8d4ce);border-radius:10px;background:var(--field,#f7f6f4);color:inherit;font:600 18px Barlow,sans-serif;justify-content:flex-start}
.fwmi-r i{flex:none;width:30px;height:30px;border:2px solid var(--mute,#5b6166);border-radius:7px;display:grid;place-items:center;font-style:normal;font-size:19px;color:#fff}
.fwmi-r span{flex:1;min-width:0}
.fwmi-r small{display:block;font-size:13px;font-weight:500;color:var(--mute,#5b6166)}
.fwmi-r.on{border:2px solid #1557c0;background:color-mix(in srgb,#1557c0 12%,var(--field,#f7f6f4))}
.fwmi-r.on i{background:#1557c0;border-color:#1557c0}
.fwmi-r.on small b{color:#1557c0}
.fwmi-r:disabled{opacity:1;cursor:default}
.fwmi-e{color:var(--mute,#5b6166);text-align:center;padding:12px 0;margin:0}
.fwmi-mf{border:2px solid #1557c0;border-radius:10px;padding:10px 12px;margin:6px 0 4px;background:color-mix(in srgb,#1557c0 8%,transparent);font-size:15px}
.fwmi-mf b{display:block;font:700 19px/1.2 "Barlow Condensed",sans-serif}
.fwmi-mf a{display:inline-block;margin-top:8px;font-weight:700;color:#1557c0}
.fwmi-st{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid var(--line,#d8d4ce);border-radius:10px;background:var(--field,#f7f6f4);font-weight:600}
.fwmi-st em{font-style:normal;font-size:14px;color:var(--mute,#5b6166);white-space:nowrap}
.fwmi-st.einsatz,.fwmi-st.belassen{border:2px solid #1557c0}.fwmi-st.einsatz em,.fwmi-st.belassen em{color:#1557c0;font-weight:700}
.fwmi-st.ausser{opacity:.55}.fwmi-st.ausser span{text-decoration:line-through}
.fwmi-f{display:flex;gap:8px;justify-content:flex-end;padding:10px 18px 16px;border-top:1px solid var(--line,#d8d4ce)}`;
  let cssDone = false;
  const addCss = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  let dlg = null, O = null, adfT = null, adfLast;   // adfLast: zuletzt gesendeter Wert (Server-Antwort kann noch ausstehen)
  function render() {
    if (!dlg || !O) return;
    const mf = O.mf ? O.mf() : null;
    dlg.querySelector('.fwmi-own').hidden = !!mf; dlg.querySelector('.fwmi-mfv').hidden = !mf;
    if (mf) return renderMf(mf);
    const m = O.mittel() || {}, ro = !O.may() || O.closed(), L = liste(m), s = sum(m);
    const inp = dlg.querySelector('#fwmiAdf');
    if (document.activeElement !== inp && !adfT) inp.value = s.adf == null ? '' : s.adf;
    dlg.querySelectorAll('.fwmi-adf button, .fwmi-adf input').forEach(x => x.disabled = ro);
    dlg.querySelector('#fwmiAdfN').textContent = s.adf != null && s.adfT ? 'Zuletzt geändert ' + hm(s.adfT) + (obj(m).adfBy ? ' von ' + obj(m).adfBy : '') : '';
    dlg.querySelector('#fwmiFzN').textContent = L.length ? `FAHRZEUGE · ${s.n} IM EINSATZ` : 'FAHRZEUGE';
    const st = stamm();
    dlg.querySelector('.fwmi-l').innerHTML = L.length ? L.map(f => `<button type="button" class="fwmi-r${f.ein ? ' on' : ''}" data-id="${esc(f.id)}"${ro ? ' disabled' : ''}><i>${f.ein ? '✓' : ''}</i><span>${esc(f.name)}<small>${f.ein ? `<b>im Einsatz</b>${f.t ? ' seit ' + hm(f.t) : ''}` : esc(f.info || 'nicht im Einsatz')}${f.alt ? ' · nicht mehr in den Grunddaten' : ''}</small></span></button>`).join('')
      : `<p class="fwmi-e">${st ? 'In den Einstellungen sind noch keine Fahrzeuge erfasst.' : 'Die Fahrzeuge kommen aus Einstellungen › Grunddaten › Fahrzeuge. Dort sind noch keine erfasst.'}</p>`;
    dlg.querySelector('#fwmiRo').hidden = !ro;
    dlg.querySelector('#fwmiRo').textContent = O.closed() ? 'Einsatz abgeschlossen – nur ansehen.' : 'Deine Rolle darf hier nur ansehen.';
  }
  /* Mehrfachereignis führt die Mittel: nur anzeigen */
  function renderMf(mf) {
    const v = dlg.querySelector('.fwmi-mfv'), m = O.mittel() || {}, s = sum(m);
    const vor = [s.n ? s.fz.join(', ') : '', s.adf != null ? s.adf + ' AdF eingerückt' : ''].filter(Boolean).join(' · ');
    v.innerHTML = `<div class="fwmi-mf"><b>Läuft: ${esc(mf.name)}</b>Die Mittel führt jetzt die App Mehrfachereignisse. Hier wird nur angezeigt; ändern dort.<br><a href="${esc(O.mfHref || '../mehrfach/')}">Mehrfachereignisse öffnen →</a></div>
      <div class="fwmi-sec">AdF · ${mf.adf} EINGERÜCKT</div><p style="margin:0 0 4px;font-weight:600">${mf.adfEin} im Einsatz · ${mf.adfFrei} verfügbar</p>
      <div class="fwmi-sec">FAHRZEUGE · ${mf.n} IM EINSATZ</div>
      <div class="fwmi-l">${mf.fz.length ? mf.fz.map(f => `<div class="fwmi-st ${esc(f.st)}"><span>${esc(f.name)}</span><em>${esc(f.lab)}</em></div>`).join('') : '<p class="fwmi-e">Keine Fahrzeuge erfasst.</p>'}</div>
      ${vor ? `<p class="fwmi-note">Vor dem Mehrfachereignis hier eingetragen: ${esc(vor)}. Bleibt gespeichert und gilt wieder, wenn das Mehrfachereignis abgeschlossen ist.</p>` : ''}`;
  }
  function saveAdf(force) {
    clearTimeout(adfT); adfT = null;
    if (!O || !O.may() || O.closed() || (O.mf && O.mf())) return;
    const inp = dlg.querySelector('#fwmiAdf'), raw = inp.value.trim();
    const v = raw === '' ? null : Math.max(0, Math.min(999, Math.round(+raw)));
    if (raw !== '' && !isFinite(v)) return;
    const alt = adfLast !== undefined ? adfLast : sum(O.mittel()).adf;
    if (v === alt) return;
    adfLast = v;
    const now = Date.now();
    O.put({ adf: v, adfT: now, adfBy: O.who() });
    O.log(v == null ? 'Mittel: Anzahl eingerückte AdF gelöscht' : `Mittel: ${v} AdF eingerückt`);
    void force;
  }
  function build() {
    addCss();
    dlg = document.createElement('dialog'); dlg.className = 'fwmi-dlg'; dlg.setAttribute('aria-label', 'Mittelübersicht');
    dlg.innerHTML = `<div class="fwmi-h"><h3>Mittelübersicht</h3></div>
      <div class="fwmi-b"><div class="fwmi-mfv" hidden></div><div class="fwmi-own">
        <div class="fwmi-sec">EINGERÜCKTE AdF</div>
        <div class="fwmi-adf"><button type="button" data-d="-1" aria-label="Eins weniger">−</button><input id="fwmiAdf" type="number" inputmode="numeric" min="0" max="999" placeholder="Anzahl" aria-label="Anzahl eingerückte AdF"><button type="button" data-d="1" aria-label="Eins mehr">+</button></div>
        <p class="fwmi-note" id="fwmiAdfN"></p>
        <div class="fwmi-sec" id="fwmiFzN">FAHRZEUGE</div>
        <div class="fwmi-l"></div>
        <p class="fwmi-note" id="fwmiRo" hidden></p>
      </div></div>
      <div class="fwmi-f"><button type="button" class="pri" data-a="ok">Fertig</button></div>`;
    document.body.appendChild(dlg);
    const inp = dlg.querySelector('#fwmiAdf');
    dlg.addEventListener('click', e => {
      if (e.target === dlg) return dlg.close();
      const d = e.target.closest('[data-d]');
      if (d) { const v = Math.max(0, (parseInt(inp.value, 10) || 0) + +d.dataset.d); inp.value = v; clearTimeout(adfT); adfT = setTimeout(saveAdf, 1200); return; }
      if (e.target.closest('[data-a=ok]')) return dlg.close();
      const r = e.target.closest('.fwmi-r[data-id]'); if (!r || r.disabled || !O || !O.may() || O.closed() || (O.mf && O.mf())) return;
      const f = liste(O.mittel()).find(x => x.id === r.dataset.id); if (!f) return;
      const ein = !f.ein, now = Date.now();
      O.put({ fz: { [f.id]: { ein, name: f.name, t: now, by: O.who() } } });
      O.log(ein ? `Mittel: ${f.name} im Einsatz` : `Mittel: ${f.name} nicht mehr im Einsatz`);
    });
    inp.addEventListener('input', () => { clearTimeout(adfT); adfT = setTimeout(saveAdf, 1500); });
    inp.addEventListener('change', () => saveAdf());
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); saveAdf(); } });
    dlg.addEventListener('close', () => { if (adfT) saveAdf(); });
    addEventListener('storage', e => { if (e.key === 'fw-stammdaten') render(); });
  }
  function open(o) {
    if (!dlg) build();
    O = o; adfT = null; adfLast = undefined; render();
    if (!dlg.open) dlg.showModal();
  }
  window.FWMittel = { liste, sum, kurz, open, mfPick, mfStand, render: () => render() };
})();
