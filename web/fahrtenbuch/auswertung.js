/* Fahrtenbuch – Auswertung (Bastian 2026-12-28, Telefon):
   «Eine Auswertung pro Fahrzeug oder auch pro Person: welches Fahrzeug wurde durch welchen Fahrer im Jahr, im Monat,
   in mehreren Monaten oder in mehreren Jahren gelenkt. Das gleiche für jeweils eine Person. Als PDF darstellen:
   Zusammenfassung aller Fahrer, wie oft wurde das Fahrzeug gefahren, an welchen Tagen.» «Aufgeschlüsselt, ob es eine
   Einsatzfahrt oder Übungsfahrt war.» Nur mit dem Recht fahrtenbuch.auswertung.
   Zeitraum-Auswahl wie im Export (export.js). Eine Liste von Bausteinen wird in der App als HTML und als PDF gezeigt.

   Aufruf: FBAuswertung.render(el, O) mit O = { fahrzeuge, zeilen(fzIds), art(r), antworten(r) → [{ f, a, e }], kraftstoff(id), jahre, jahr, org, wer, msg } */
(function () {
  const X = () => window.FBExport;
  const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const OHNE = 'ohne Angabe';
  const nf = (n, d = 0) => (Number(n) || 0).toLocaleString('de-CH', { minimumFractionDigits: d, maximumFractionDigits: d });
  const lit = n => nf(n, n % 1 ? 1 : 0);
  const tag = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  let Z = null, O = null, EL = null;

  function daten() {
    const fzIds = Z.sicht === 'fz' ? O.fahrzeuge.filter(f => Z.fz.has(f.id)).map(f => f.id) : O.fahrzeuge.map(f => f.id);
    let l = O.zeilen(fzIds).filter(r => X().imZeitraum(Z, r.t));
    if (Z.sicht === 'person') l = l.filter(r => Z.pers.has(r.fahrer || 'unbekannt'));
    return l.sort((a, b) => a.t - b.t);
  }
  const fzName = id => (O.fahrzeuge.find(f => f.id === id) || {}).name || 'Fahrzeug';
  const personen = () => { const s = new Set(O.namen || []); for (const r of O.zeilen(O.fahrzeuge.map(f => f.id))) s.add(r.fahrer || 'unbekannt'); return [...s].sort((a, b) => a.localeCompare(b, 'de')); };

  function sum(l) {
    const s = { n: l.length, km: 0, liter: 0, tank: 0, aussen: 0, innen: 0, tage: new Set(), letzte: 0 };
    for (const r of l) { s.km += r.diff || 0; if (r.liter > 0) { s.liter += +r.liter; s.tank++; } if (r.aussen) s.aussen++; if (r.innen) s.innen++; s.tage.add(tag(r.t)); s.letzte = Math.max(s.letzte, r.t); }
    s.verbrauch = s.km > 0 && s.liter > 0 ? s.liter / s.km * 100 : null;
    return s;
  }
  const gruppe = (l, key) => { const m = new Map(); for (const r of l) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  const nachN = m => [...m.entries()].map(([k, l]) => [k, l, sum(l)]).sort((a, b) => b[2].n - a[2].n || b[2].km - a[2].km || String(a[0]).localeCompare(String(b[0]), 'de'));
  const artVon = r => (O.art && O.art(r)) || OHNE;
  const C = (label, art) => ({ label, art: art || 'text' });

  /* Bausteine für eine Gruppe von Fahrten (ein Fahrzeug, eine Person oder alles) */
  function teil(l, mitPartner) {
    const B = [], s = sum(l), istFz = Z.sicht === 'fz';
    // Art der Fahrt (Einsatz, Übung …)
    const arten = nachN(gruppe(l, artVon));
    if (arten.length > 1 || arten.length && arten[0][0] !== OHNE) B.push({ t: 'Art der Fahrt', cols: [C('Art'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Anteil', 'zahl')], rows: arten.map(([k, , a]) => [k, nf(a.n), nf(a.km), s.n ? nf(a.n / s.n * 100) + ' %' : '']) });
    // Wer mit welchem Fahrzeug
    if (mitPartner) {
      const p = nachN(gruppe(l, istFz ? r => r.fahrer || 'unbekannt' : r => r.fz));
      B.push({ t: istFz ? 'Lenker' : 'Fahrzeuge', cols: [C(istFz ? 'Lenker' : 'Fahrzeug'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Tage', 'zahl'), C('Letzte Fahrt')],
        rows: p.map(([k, , a]) => [istFz ? k : fzName(k), nf(a.n), nf(a.km), nf(a.tage.size), X().dmy(a.letzte)]) });
    }
    // Pro Monat, wenn der Zeitraum mehrere Monate hat
    const mon = gruppe(l, r => { const d = new Date(r.t); return d.getFullYear() * 100 + d.getMonth(); });
    if (mon.size > 1) B.push({ t: 'Pro Monat', cols: [C('Monat'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Tage', 'zahl'), C('Getankt (l)', 'zahl')],
      rows: [...mon.entries()].sort((a, b) => a[0] - b[0]).map(([k, ll]) => { const a = sum(ll); return [X().MON[k % 100] + ' ' + Math.floor(k / 100), nf(a.n), nf(a.km), nf(a.tage.size), a.liter ? lit(a.liter) : '']; }) });
    // An welchen Tagen
    const tg = gruppe(l, r => tag(r.t));
    B.push({ t: 'Gefahren an diesen Tagen', zu: true, cols: [C('Datum'), C('Tag'), C('Fahrten', 'zahl'), C('km', 'zahl'), C(istFz ? 'Lenker' : 'Fahrzeuge'), C('Art')],
      rows: [...tg.values()].map(ll => { const a = sum(ll); return [X().dmy(ll[0].t), WT[new Date(ll[0].t).getDay()], nf(a.n), nf(a.km), [...new Set(ll.map(r => istFz ? r.fahrer || 'unbekannt' : fzName(r.fz)))].join(', '), [...new Set(ll.map(artVon))].join(', ')]; }) });
    // Eigene Fragen (Antworten der Lenker)
    const fr = new Map();
    for (const r of l) for (const x of (O.antworten ? O.antworten(r) : [])) {
      if (!x || !x.f || /art der fahrt/i.test(x.f)) continue;
      const q = fr.get(x.f) || { ja: 0, nein: 0, sum: 0, n: 0, e: x.e || '' }; fr.set(x.f, q);
      if (typeof x.a === 'boolean') x.a ? q.ja++ : q.nein++; else if (Number.isFinite(+x.a) && x.a !== '') { q.sum += +x.a; q.n++; } else if (String(x.a ?? '').trim()) q.n++;
    }
    if (fr.size) B.push({ t: 'Weitere Fragen', cols: [C('Frage'), C('Ja', 'zahl'), C('Nein', 'zahl'), C('Summe / Anzahl', 'zahl')],
      rows: [...fr.entries()].map(([f, q]) => [f, q.ja || q.nein ? nf(q.ja) : '', q.ja || q.nein ? nf(q.nein) : '', q.sum ? nf(q.sum, q.sum % 1 ? 1 : 0) + (q.e ? ' ' + q.e : '') : q.n ? nf(q.n) + '×' : '']) });
    return B;
  }
  const kpi = (s, istFz) => [['Fahrten', nf(s.n)], ['Gefahrene km', nf(s.km)], ['Tage gefahren', nf(s.tage.size)], ['Getankt', lit(s.liter) + ' l · ' + nf(s.tank) + '×'],
    ...(istFz ? [['Ø Verbrauch', s.verbrauch == null ? '–' : nf(s.verbrauch, 1) + ' l/100 km']] : []), ['Gereinigt aussen / innen', nf(s.aussen) + ' / ' + nf(s.innen)]];

  function bericht() {
    const l = daten(), istFz = Z.sicht === 'fz', s = sum(l), B = [];
    const wen = istFz ? O.fahrzeuge.filter(f => Z.fz.has(f.id)).map(f => f.name) : [...Z.pers];
    const unter = [X().zeitraumText(Z), istFz ? (Z.fz.size === O.fahrzeuge.length && wen.length > 1 ? 'alle Fahrzeuge' : wen.join(', ')) : (Z.pers.size === personen().length && wen.length > 1 ? 'alle Personen' : wen.join(', '))].join(' · ');
    B.push({ h: 'Zusammenfassung' }, { kpi: kpi(s, true) });
    // Zusammenfassung aller Fahrer und aller Fahrzeuge
    const fa = nachN(gruppe(l, r => r.fahrer || 'unbekannt'));
    B.push({ t: 'Alle Fahrer', cols: [C('Lenker'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Tage', 'zahl'), C('Fahrzeuge')], summe: true,
      rows: [...fa.map(([k, ll, a]) => [k, nf(a.n), nf(a.km), nf(a.tage.size), [...new Set(ll.map(r => fzName(r.fz)))].join(', ')]), ['Total', nf(s.n), nf(s.km), nf(s.tage.size), '']] });
    const fz = nachN(gruppe(l, r => r.fz));
    B.push({ t: 'Alle Fahrzeuge', cols: [C('Fahrzeug'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Tage', 'zahl'), C('Getankt (l)', 'zahl'), C('Ø l/100 km', 'zahl'), C('Lenker', 'zahl')], summe: true,
      rows: [...fz.map(([k, ll, a]) => [fzName(k), nf(a.n), nf(a.km), nf(a.tage.size), a.liter ? lit(a.liter) : '', a.verbrauch == null ? '' : nf(a.verbrauch, 1), nf(new Set(ll.map(r => r.fahrer)).size)]), ['Total', nf(s.n), nf(s.km), nf(s.tage.size), s.liter ? lit(s.liter) : '', s.verbrauch == null ? '' : nf(s.verbrauch, 1), nf(fa.length)]] });
    const arten = nachN(gruppe(l, artVon));
    B.push({ t: 'Art der Fahrt', cols: [C('Art'), C('Fahrten', 'zahl'), C('km', 'zahl'), C('Anteil', 'zahl')], rows: arten.map(([k, , a]) => [k, nf(a.n), nf(a.km), s.n ? nf(a.n / s.n * 100) + ' %' : '']) });
    // Je Fahrzeug bzw. je Person
    const einzeln = istFz ? O.fahrzeuge.filter(f => Z.fz.has(f.id)).map(f => [f.name, l.filter(r => r.fz === f.id)]) : [...Z.pers].sort((a, b) => a.localeCompare(b, 'de')).map(p => [p, l.filter(r => (r.fahrer || 'unbekannt') === p)]);
    for (const [name, ll] of einzeln) {
      if (!ll.length && einzeln.length > 1) continue;
      B.push({ h: name, neu: true }, { kpi: kpi(sum(ll), istFz) }, ...teil(ll, true));
    }
    if (einzeln.length > 1 && einzeln.some(([, ll]) => !ll.length)) B.push({ p: 'Ohne Fahrten im Zeitraum: ' + einzeln.filter(([, ll]) => !ll.length).map(([n]) => n).join(', ') });
    return { titel: istFz ? 'Fahrtenbuch – Auswertung pro Fahrzeug' : 'Fahrtenbuch – Auswertung pro Person', unter, B, n: l.length };
  }

  /* ---------- Anzeige in der App ---------- */
  const e = s => X().esc(s);
  function html(R) {
    return R.B.map(b => {
      if (b.h) return `<h2 class="aush${b.neu ? ' neu' : ''}">${e(b.h)}</h2>`;
      if (b.p) return `<p class="mute">${e(b.p)}</p>`;
      if (b.kpi) return `<div class="kpi">${b.kpi.map(([k, v]) => `<div><small>${e(k)}</small><b style="font-size:24px">${e(v)}</b></div>`).join('')}</div>`;
      const tab = b.rows.length ? `<div style="overflow-x:auto"><table><thead><tr>${b.cols.map(c => `<th${c.art === 'zahl' ? ' class="n"' : ''}>${e(c.label)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r, i) => `<tr${b.summe && i === b.rows.length - 1 ? ' class="tot"' : ''}>${r.map((v, k) => `<td${b.cols[k].art === 'zahl' ? ' class="n"' : ''}>${e(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">Keine Fahrten.</p>';
      if (b.zu) return `<details class="card" style="margin-bottom:12px"><summary class="aust">${e(b.t)} · ${nf(b.rows.length)} Tag${b.rows.length === 1 ? '' : 'e'}</summary>${tab}</details>`;
      return `<div class="card" style="margin-bottom:12px"><h3 class="aust">${e(b.t)}</h3>${b.rows.length ? `<div style="overflow-x:auto"><table><thead><tr>${b.cols.map(c => `<th${c.art === 'zahl' ? ' class="n"' : ''}>${e(c.label)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r, i) => `<tr${b.summe && i === b.rows.length - 1 ? ' class="tot"' : ''}>${r.map((v, k) => `<td${b.cols[k].art === 'zahl' ? ' class="n"' : ''}>${e(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">Keine Fahrten.</p>'}</div>`;
    }).join('');
  }
  const pdfBl = R => R.B.flatMap(b => b.cols ? [{ h: b.t, klein: true }, b] : [b]);

  function zeichnen() {
    if (!EL) return;
    const ch = X().chip, istFz = Z.sicht === 'fz', pl = personen();
    const fehler = X().zeitraumOk(Z) || (istFz ? (!Z.fz.size ? 'Bitte mindestens ein Fahrzeug wählen.' : '') : (!Z.pers.size ? 'Bitte mindestens eine Person wählen.' : ''));
    const R = fehler ? null : bericht();
    EL.innerHTML = `<div class="card aus" style="margin-bottom:14px">
      <div class="dh"><h2 style="font-size:24px">Auswertung</h2>${R ? '<button type="button" class="pri" data-aus="pdf">Als PDF</button>' : ''}</div>
      <div class="lbl">Auswerten</div><div class="chips">${ch('data-sicht', 'fz', istFz, 'Pro Fahrzeug')}${ch('data-sicht', 'person', !istFz, 'Pro Person')}</div>
      ${istFz ? `<div class="lbl">Fahrzeuge</div><div class="chips">${ch('data-fzalle', '1', Z.fz.size === O.fahrzeuge.length, 'Alle')}${O.fahrzeuge.map(f => ch('data-fz', f.id, Z.fz.has(f.id), f.name)).join('')}</div>`
        : `<div class="lbl">Personen</div><div class="chips">${ch('data-palle', '1', Z.pers.size === pl.length, 'Alle')}${pl.map(p => ch('data-p', p, Z.pers.has(p), p)).join('')}</div>`}
      <div class="lbl">Zeitraum</div>${X().zeitraumHtml(Z, O.jahre)}
      ${fehler ? `<p class="err" style="margin-top:10px">${e(fehler)}</p>` : `<p class="mute" style="margin:10px 0 0">${e(R.unter)} · ${nf(R.n)} Fahrt${R.n === 1 ? '' : 'en'}</p>`}
    </div>${R ? html(R) : ''}`;
    EL._R = R;
  }
  async function klick(ev) {
    const b = ev.target.closest('button'); if (!b || !EL.contains(b)) return;
    const ds = b.dataset;
    if (ds.aus === 'pdf') {
      const R = EL._R; if (!R) return;
      b.disabled = true; b.textContent = 'Wird erstellt …';
      try {
        const blob = await X().pdfDoc(R.titel, R.unter, pdfBl(R), false, O);
        const j = X().jahrListe(Z);
        X().speichern(blob, X().dateiName(`Fahrtenbuch_Auswertung_${Z.sicht === 'fz' ? 'Fahrzeug' : 'Person'}_${j.length > 1 ? j[0] + '-' + j[j.length - 1] : j[0]}`) + '.pdf');
        O.msg && O.msg('PDF erstellt.');
      } catch (x) { console.warn(x); O.msg && O.msg('Das PDF konnte nicht erstellt werden.'); }
      b.disabled = false; b.textContent = 'Als PDF'; return;
    }
    const pl = personen();
    if (ds.sicht) Z.sicht = ds.sicht;
    else if (ds.fzalle) Z.fz = Z.fz.size === O.fahrzeuge.length ? new Set() : new Set(O.fahrzeuge.map(f => f.id));
    else if (ds.fz) Z.fz.has(ds.fz) ? Z.fz.delete(ds.fz) : Z.fz.add(ds.fz);
    else if (ds.palle) Z.pers = Z.pers.size === pl.length ? new Set() : new Set(pl);
    else if (ds.p) Z.pers.has(ds.p) ? Z.pers.delete(ds.p) : Z.pers.add(ds.p);
    else if (!X().zeitraumKlick(Z, ds)) return;
    zeichnen();
  }
  function render(el, o) {
    O = o;
    if (!Z) Z = { sicht: 'fz', fz: new Set(o.fahrzeuge.map(f => f.id)), pers: new Set(personen()), jahre: new Set([o.jahr]), art: 'jahr', monate: new Set([new Date().getMonth()]) };
    for (const id of o.fahrzeuge.map(f => f.id)) if (!Z.bekannt || !Z.bekannt.has(id)) Z.fz.add(id);
    Z.bekannt = new Set(o.fahrzeuge.map(f => f.id));
    if (EL !== el) { EL = el; el.addEventListener('click', klick); }
    zeichnen();
  }
  window.FBAuswertung = { render };
})();
