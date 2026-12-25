/* Alarmstufenerhöhung / Nachaufgebot (Bastian 2026-12-22).
   Gleiche Funktion im Einsatzleiter (Feld «Alarmstufe»), im Einsatzjournal und in der eigenen App «Alarmstufe».
   WICHTIG: Die App alarmiert NICHT selbst. Das Aufgebot macht die Notrufzentrale. Die App zeigt, wer kommen soll,
   einen fertigen Text zum Vorlesen und einen Anruf-Knopf, und hält das Aufgebot fest.

   Einstellungen (Firestore config/alarmstufen, bearbeitet in Einstellungen › Apps › Alarmstufe):
     { nz: { name: 'Notrufzentrale', tel: '' }, stufen: [{ id, name, bedarf, partner: [Partner-IDs] }], upd, by }
   Die Feuerwehren und weiteren Partner kommen aus Einstellungen › Grunddaten › Partner & Externe (FWStamm.partner).

   Pro Einsatz im Journal-Dokument journale/{Journal-ID}.nach =
     { stufe: { id, name, t, by }, auf: { <ID>: { name, gruppe, pid, stufe, bem, st: 'auf'|'vor'|'ab', t, tv, ta, by, frei } } }
   Dazu in der Mittelübersicht (mittel.ex) der Eintrag als «aufgeboten» (auf: true), nach dem Eintreffen «im Einsatz».
   Journal (Bastian: «Eine Alarmstufenerhöhung wird journalisiert!»): Erhöhung (Prio), Nachaufgebot, Eingetroffen, Abbestellt.

   FWNach.open(o) / FWNach.mount(el, o), o = {
     nach: () => journal.nach, mittel: () => journal.mittel (für die Anzahl AdF/Fahrzeuge), put: patch => merge in journale/{id} ({ nach, mittel }), entry: (text, prio) => Journaleintrag,
     info: () => ({ bez, adr, el }), who: () => 'Rolle (Name)', may: () => true, closed: () => false, msg, teilen: name => … } */
(function () {
  'use strict';
  const KEY = 'fw-alarmstufen';
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const obj = v => v && typeof v === 'object' ? v : {};
  const arr = v => Array.isArray(v) ? v : [];
  const str = (v, n) => String(v ?? '').trim().slice(0, n || 200);

  /* ---------- Einstellungen ---------- */
  function clean(v) {
    v = obj(v); const nz = obj(v.nz);
    return { nz: { name: str(nz.name, 60) || 'Notrufzentrale', tel: str(nz.tel, 30) },
      stufen: arr(v.stufen).filter(s => s && s.id && s.name).map(s => ({ id: str(s.id, 40), name: str(s.name, 60), bedarf: str(s.bedarf, 200), partner: arr(s.partner).map(x => str(x, 60)).filter(Boolean), ...(s.muster ? { muster: true } : {}) })),
      upd: +v.upd || 0, by: str(v.by, 120) };
  }
  const cfg = () => { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return clean(null); } };
  const write = v => { try { if (v) localStorage.setItem(KEY, JSON.stringify(clean(v))); else localStorage.removeItem(KEY); } catch (e) {} };
  function watch(F, fs, cb) {
    // includeMetadataChanges: sonst kommt nach «nicht im Zwischenspeicher» keine zweite Meldung, wenn das Dokument auch auf dem Server fehlt
    try { return F.onSnapshot(F.doc(fs, 'config', 'alarmstufen'), { includeMetadataChanges: true }, d => {
      if (!d.exists() && d.metadata.fromCache) return;
      // Demo-Modus: Muster-Alarmstufen sind von Anfang an da (nur im Demo-Speicher)
      if (!d.exists() && window.FWDemo && FWDemo.on && ST()) {
        const P = ST().musterPartner(), idVon = n => (P.find(x => x.name === n) || {}).id || '';
        F.setDoc(F.doc(fs, 'config', 'alarmstufen'), { nz: { name: 'Notrufzentrale (Demo)', tel: '' }, stufen: musterStufen(idVon), upd: Date.now(), by: 'Demo' }).catch(() => {});
      }
      write(d.exists() ? d.data() : null); cb && cb(cfg()); render(); }, () => {}); }
    catch (e) { return () => {}; }
  }
  const telHref = t => 'tel:' + String(t || '').replace(/[^0-9+]/g, '');
  /* Reihe einer Stufe: Name ohne die Nummer am Schluss («Alst. 3» → «alst», «StrRe. 0.2» → «strre»).
     Jede Reihe hat ihre eigene aktuelle Stufe (z. B. Brand und Strassenrettung unabhängig). */
  const reihe = s => String(s && s.name || '').replace(/[\d.\s]+$/, '').trim().toLowerCase().replace(/[^a-z0-9äöü]+/g, '') || 'stufe';

  /* Muster-Alarmstufen (Bastian 2026-12-23: «Alst. 1–5, StrRe. 0.1, 0.2»). Zugeordnet sind nur Muster-Partner
     (Namen aus FWStamm.musterPartner, z. B. «Feuerwehr XY»), Bedarf frei erfunden. Mit «Muster» markiert. */
  const MUSTER = [
    ['Alst. 1', 'Eigene Feuerwehr (Grundalarm)', []],
    ['Alst. 2', '1 TLF, 8 AdF', ['Feuerwehr XY']],
    ['Alst. 3', '2 TLF, 16 AdF, Atemschutz', ['Feuerwehr XY', 'Feuerwehr Z', 'Rettungsdienst']],
    ['Alst. 4', 'Grossbrand: 30 AdF, ADL', ['Feuerwehr XY', 'Feuerwehr Z', 'Rettungsdienst', 'Notarzt', 'Kantonspolizei']],
    ['Alst. 5', 'Katastrophe: alle verfügbaren Mittel', ['Feuerwehr XY', 'Feuerwehr Z', 'Rettungsdienst', 'Notarzt', 'Kantonspolizei', 'Care Team', 'Zivilschutz']],
    ['StrRe. 0.1', 'Strassenrettung klein: 1 HLF', ['Rettungsdienst', 'Kantonspolizei']],
    ['StrRe. 0.2', 'Strassenrettung gross: 2 HLF, Rettungsgeräte', ['Feuerwehr XY', 'Rettungsdienst', 'Notarzt', 'Kantonspolizei', 'Abschleppdienst']]
  ];
  /* idVon(name) → Partner-ID (oder leer, wenn der Partner fehlt) */
  const musterStufen = idVon => MUSTER.map(([name, bedarf, p], i) => ({ id: 'ms' + i, name, bedarf, partner: p.map(idVon).filter(Boolean), muster: true }));
  const musterNamen = () => [...new Set(MUSTER.flatMap(m => m[2]))];

  /* ---------- Partner (Grunddaten) ---------- */
  const ST = () => window.FWStamm;
  const partner = () => { const S = ST(), d = S && S.read(); return S && S.active(d) && S.partner ? S.partner(d).filter(x => x && x.id && x.name) : []; };
  const GR = () => (ST() && ST().GRUPPEN) || ['Nachbarwehr', 'Blaulicht', 'Spezialisten', 'Behörden', 'Partner'];
  const grLab = g => ST() && ST().gruppeLabel ? ST().gruppeLabel(g) : g;
  const isWehr = g => g === 'Nachbarwehr';

  /* ---------- Stand eines Einsatzes ---------- */
  function liste(n) {
    return Object.entries(obj(obj(n).auf)).filter(([, x]) => x && x.name).map(([id, x]) => ({ id, name: x.name, gruppe: x.gruppe || 'Partner', pid: x.pid || '', stufe: x.stufe || '', bem: x.bem || '',
      st: ['auf', 'vor', 'ab'].includes(x.st) ? x.st : 'auf', t: x.t || 0, tv: x.tv || 0, ta: x.ta || 0, by: x.by || '', frei: !!x.frei })).sort((a, b) => a.t - b.t);
  }
  function sum(n) {
    const s = obj(obj(n).stufe), L = liste(n);
    const andere = Object.values(obj(obj(n).reihen)).filter(x => x && x.name && x.id !== s.id).sort((a, b) => (b.t || 0) - (a.t || 0));
    return { stufe: s.name || '', alle: [s.name, ...andere.map(x => x.name)].filter(Boolean).join(' · '), stufeT: s.t || 0, stufeBy: s.by || '', andere, L, auf: L.filter(x => x.st === 'auf'), vor: L.filter(x => x.st === 'vor'), n: L.filter(x => x.st !== 'ab').length };
  }
  const aktiv = (n, pid) => liste(n).find(x => (x.pid === pid || x.id === pid) && x.st !== 'ab') || null;

  /* ---------- Fenster ---------- */
  const CSS = `
.fwna-dlg{border:0;border-radius:14px;padding:0;width:min(620px,95vw);max-height:92vh;background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.fwna-dlg[open]{display:flex;flex-direction:column}
.fwna-dlg::backdrop{background:rgba(0,0,0,.55)}
.fwna-h{display:flex;align-items:center;gap:10px;padding:16px 18px 8px}
.fwna-h h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0;flex:1}
.fwna-b{overflow:auto;padding:4px 18px 10px;flex:1 1 auto}
.fwna-f{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:10px 18px 16px;border-top:1px solid var(--line,#d8d4ce)}
.fwna-sec{font:700 13px Barlow,sans-serif;letter-spacing:.06em;color:var(--mute,#5b6166);margin:14px 0 8px}
.fwna-nz{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;border:2px solid #c8102e;border-radius:10px;padding:10px 12px;background:color-mix(in srgb,#c8102e 7%,transparent);font-size:15px}
.fwna-nz span{flex:1 1 220px}.fwna-nz b{color:#c8102e}
.fwna-tel{background:#1d7a46 !important;border-color:#1d7a46 !important;color:#fff !important;font-weight:700;text-decoration:none}
.fwna-cur{display:flex;align-items:center;gap:12px;border:3px solid #d35400;border-radius:12px;padding:10px 14px}
.fwna-cur div{flex:1}.fwna-cur small{display:block;font-size:12.5px;font-weight:700;letter-spacing:.05em;color:var(--mute,#5b6166)}
.fwna-cur b{display:block;font:700 28px/1.1 "Barlow Condensed",sans-serif;color:#d35400}.fwna-cur b.no{color:var(--mute,#5b6166);font-size:22px}
.fwna-cur em{display:block;font-style:normal;font-size:13px;color:var(--mute,#5b6166)}
.fwna-st{display:flex;flex-direction:column;gap:6px}
.fwna-sb{display:flex;align-items:center;gap:12px;width:100%;min-height:58px;text-align:left;justify-content:flex-start;padding:8px 12px;border:2px solid #d35400;border-radius:10px;background:var(--field,#f7f6f4);color:inherit;font:600 18px Barlow,sans-serif}
.fwna-sb span{flex:1;min-width:0}.fwna-sb small{display:block;font-size:13px;font-weight:500;color:var(--mute,#5b6166)}
.fwna-sb i{flex:none;font-style:normal;font-weight:700;color:#d35400;font-size:15px}
.fwna-sb:disabled{border-color:var(--line,#d8d4ce);opacity:.6}.fwna-sb:disabled i{color:var(--mute,#5b6166)}
.fwna-g{border:1px solid var(--line,#d8d4ce);border-radius:10px;margin-bottom:8px}
.fwna-g>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;padding:12px;font:700 17px Barlow,sans-serif;min-height:48px}
.fwna-g>summary::-webkit-details-marker{display:none}
.fwna-g>summary::before{content:"▸";color:var(--mute,#5b6166)}.fwna-g[open]>summary::before{content:"▾"}
.fwna-g .fwna-pl{display:flex;flex-direction:column;gap:6px;padding:0 8px 8px}
.fwna-p{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;text-align:left;justify-content:flex-start;padding:6px 12px;border:1px solid var(--line,#d8d4ce);border-radius:10px;background:var(--field,#f7f6f4);color:inherit;font:600 17px Barlow,sans-serif}
.fwna-p span{flex:1;min-width:0}.fwna-p small{display:block;font-size:13px;font-weight:500;color:var(--mute,#5b6166)}
.fwna-p em{flex:none;font-style:normal;font-size:14px;font-weight:700;color:#d35400}
.fwna-p:disabled{opacity:.65}
.fwna-neu{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.fwna-neu input{flex:1 1 180px;margin:0;min-height:44px}
.fwna-neu select{flex:0 1 170px;min-height:44px;font:16px Barlow,sans-serif;border-radius:8px;border:1px solid var(--line,#d8d4ce);background:var(--field,#f7f6f4);color:var(--ink,#16181a);padding:6px 8px}
.fwna-a{display:flex;flex-direction:column;gap:6px}
.fwna-ai{border:2px solid #d35400;border-radius:10px;padding:8px 12px;background:var(--field,#f7f6f4)}
.fwna-ai.vor{border-color:#1557c0}.fwna-ai.ab{border:1px solid var(--line,#d8d4ce);opacity:.6}
.fwna-ai b{font-size:17px}.fwna-ai small{display:block;font-size:13.5px;color:var(--mute,#5b6166)}
.fwna-ai .lab{font-weight:700;color:#d35400}.fwna-ai.vor .lab{color:#1557c0}.fwna-ai.ab .lab{color:var(--mute,#5b6166)}
.fwna-ab{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.fwna-ab button{min-height:40px;padding:4px 12px;font-size:15px}
.fwna-chk{display:flex;align-items:center;gap:10px;min-height:48px;padding:4px 10px;border:1px solid var(--line,#d8d4ce);border-radius:10px;margin-bottom:6px;font-weight:600;color:var(--ink,#16181a);font-size:16.5px}
.fwna-chk input{width:24px;height:24px;min-height:0;margin:0;flex:none}
.fwna-chk small{display:block;font-size:13px;font-weight:500;color:var(--mute,#5b6166)}
.fwna-txt{border:2px solid #1557c0;border-radius:10px;padding:12px 14px;font-size:17px;line-height:1.5;background:color-mix(in srgb,#1557c0 6%,transparent);white-space:pre-wrap}
.fwna-note{font-size:13.5px;color:var(--mute,#5b6166);margin:6px 0 0}
.fwna-e{color:var(--mute,#5b6166);text-align:center;padding:10px 0;margin:0}
.fwna-e a{color:inherit;font-weight:700}
.fwna-pri{background:#d35400 !important;border-color:#d35400 !important;color:#fff !important}
.fwna-share{display:flex;flex-direction:column;gap:8px;margin-top:8px}.fwna-share button{justify-content:flex-start;min-height:52px;font-size:17px}
.fwna-sps{display:flex;flex-wrap:wrap;gap:12px 24px}
.fwna-sp{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:700;color:var(--mute,#5b6166)}
.fwna-sp .r{display:flex;align-items:center;gap:6px}
.fwna-sp button{min-width:52px;min-height:52px;padding:0;font-size:24px;font-weight:700}
.fwna-sp input{width:84px;margin:0;min-height:52px;text-align:center;font:700 28px "Barlow Condensed",sans-serif;padding:2px;color:var(--ink,#16181a)}
.fwna-page .fwna-b{overflow:visible;padding:0}
@media(min-width:900px){.fwna-page .fwna-main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px;align-items:start}}
.fwna-page .fwna-c{background:var(--card,#fff);border:1px solid var(--line,#d8d4ce);border-radius:12px;padding:4px 14px 14px;margin-bottom:14px}
.fwna-page .fwna-step{background:var(--card,#fff);border:1px solid var(--line,#d8d4ce);border-radius:12px;padding:4px 14px 14px;margin-bottom:14px;max-width:760px}
.fwna-page .fwna-stepf{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}`;
  let cssDone = false;
  const addCss = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  let dlg = null, O = null, inline = false, step = null, opened = new Set();
  const ro = () => !O || !O.may() || O.closed();
  const N = () => (O && O.nach && O.nach()) || {};
  const nzName = () => cfg().nz.name;

  function nzBox() {
    const C = cfg(), t = C.nz.tel;
    return `<div class="fwna-nz"><span><b>Die App alarmiert nicht.</b> Das Aufgebot macht die ${esc(C.nz.name)}. Hier wählen, wer kommen soll, dann anrufen und den Text vorlesen.${t ? '' : ' <br><small>Telefonnummer in Einstellungen › Alarmstufen erfassen.</small>'}</span>${t ? `<a class="btn fwna-tel" href="${esc(telHref(t))}">📞 ${esc(C.nz.name)} anrufen</a>` : ''}</div>`;
  }
  function render() {
    if (!dlg || !O || !(inline || dlg.open)) return;
    const a = document.activeElement; if (a && dlg.contains(a) && a.matches('input[type=text],input:not([type]),textarea,[data-vn]')) { render.pend = true; return; }
    render.pend = false;
    const b = dlg.querySelector('.fwna-b');
    b.innerHTML = step ? renderStep() : renderMain();
    const f = dlg.querySelector('.fwna-f'); if (f) f.hidden = !!step;
  }
  /* Status unterwegs: aufgeboten → Auftrag erhalten → unterwegs (Fahrzeuge gemeldet), aus «Einsatzdaten teilen» (shared/fwrueck.js) */
  const labAuf = x => { const R = window.FWRueck, st = R ? R.status(x.name, 'auf') : null, I = R && R.info(x.name);
    return (st && st.k !== 'auf' ? st.lab : 'aufgeboten ' + hm(x.t) + (st && / noch nicht/.test(st.lab) ? ' · noch nicht bestätigt' : '')) + (I && I.r ? ' · ' + R.meldTxt(I.r) : ''); };
  const exOf = x => { const m = O && O.mittel ? O.mittel() : null, ex = obj(obj(m).ex); return obj(ex[x.id]); };
  const nz = v => typeof v === 'number' && v >= 0 ? v : null;
  const anzOf = x => { const y = exOf(x), f = nz(y.fzn), a = nz(y.adf); return [f != null ? f + ' Fz' : '', a != null ? a + ' AdF' : ''].filter(Boolean).join(' · ') + (f != null || a != null ? (y.anzSrc === 'hand' ? '' : ' (noch prüfen)') : ''); };
  function renderMain() {
    const C = cfg(), n = N(), s = sum(n), R = ro();
    // pro Reihe (z. B. «Alst.» und «StrRe.») gilt die zuletzt erhöhte Stufe dieser Reihe
    const rh = obj(n.reihen), last = obj(n.stufe), curId = {};
    for (const [k, v] of Object.entries(rh)) if (v && v.id) curId[k] = v.id;
    if (last.id) { const ls = C.stufen.find(x => x.id === last.id); if (ls && !curId[reihe(ls)]) curId[reihe(ls)] = last.id; }
    const idx = id => C.stufen.findIndex(x => x.id === id);
    const stufen = C.stufen.length ? `<div class="fwna-st">${C.stufen.map((x, i) => {
      const names = x.partner.map(id => (partner().find(p => p.id === id) || {}).name).filter(Boolean);
      const ci = curId[reihe(x)] ? idx(curId[reihe(x)]) : -1, done = ci >= 0 && i <= ci;
      return `<button type="button" class="fwna-sb" data-stufe="${esc(x.id)}"${R || done ? ' disabled' : ''}><span>${esc(x.name)}<small>${esc([names.join(', '), x.bedarf].filter(Boolean).join(' · ') || 'Noch niemand zugeordnet')}</small></span><i>${i === ci ? 'aktuell' : done ? 'erreicht' : 'Erhöhen →'}</i></button>`; }).join('')}</div>`
      : `<p class="fwna-e">Noch keine Alarmstufen erfasst. In <a href="../einstellungen/#alarmstufen">Einstellungen › Apps › Alarmstufe</a> erfassen (Name, wer aufgeboten wird).</p>`;
    const P = partner(), grs = [...GR(), ...new Set(P.map(x => x.typ).filter(g => g && !GR().includes(g)))];
    const einzeln = P.length ? grs.map(g => { const l = P.filter(x => (x.typ || 'Partner') === g); if (!l.length) return '';
      return `<details class="fwna-g" data-g="${esc(g)}"${opened.has(g) || (isWehr(g) && !opened.size) ? ' open' : ''}><summary>${esc(grLab(g))}</summary><div class="fwna-pl">${l.map(x => { const ak = aktiv(n, x.id);
        return `<button type="button" class="fwna-p" data-p="${esc(x.id)}"${R || ak ? ' disabled' : ''}><span>${esc(x.name)}<small>${esc(x.info || '')}</small></span><em>${ak ? (ak.st === 'vor' ? 'vor Ort' : 'aufgeboten') : 'Aufbieten →'}</em></button>`; }).join('')}</div></details>`; }).join('')
      : '<p class="fwna-e">Noch keine Partner. In Einstellungen › Grunddaten › Partner &amp; Externe erfassen oder unten direkt eintragen.</p>';
    const auf = s.L.length ? `<div class="fwna-a">${s.L.slice().reverse().map(x => `<div class="fwna-ai ${x.st}"><b>${esc(x.name)}</b>${x.bem ? ' · ' + esc(x.bem) : ''}
      <small><span class="lab">${x.st === 'vor' ? 'vor Ort seit ' + hm(x.tv) : x.st === 'ab' ? 'abbestellt ' + hm(x.ta) : esc(labAuf(x))}</span>${x.st === 'vor' && anzOf(x) ? ' · ' + esc(anzOf(x)) : ''}${x.stufe ? ' · ' + esc(x.stufe) : ''}${x.st !== 'auf' ? ' · aufgeboten ' + hm(x.t) : ''}</small>
      ${R || x.st === 'ab' ? (isWehr(x.gruppe) && x.st !== 'ab' && O.teilen ? `<div class="fwna-ab"><button type="button" data-sh="${esc(x.name)}">Einsatzdaten teilen</button></div>` : '') : `<div class="fwna-ab">${x.st === 'auf' ? `<button type="button" data-vor="${esc(x.id)}">✓ Vor Ort</button><button type="button" class="danger" data-abb="${esc(x.id)}">Abbestellen</button>` : ''}${isWehr(x.gruppe) && O.teilen ? `<button type="button" data-sh="${esc(x.name)}">Einsatzdaten teilen</button>` : ''}</div>`}</div>`).join('')}</div>`
      : '<p class="fwna-e">Noch niemand nachalarmiert.</p>';
    return `${nzBox()}<div class="fwna-main"><div class="fwna-c">
      <div class="fwna-sec">AKTUELLE ALARMSTUFE</div>
      <div class="fwna-cur"><div>${s.stufe ? `<b>${esc(s.stufe)}</b><em>erhöht ${hm(s.stufeT)}${s.stufeBy ? ' · ' + esc(s.stufeBy) : ''}</em>${s.andere.map(x => `<em>Auch: <b style="display:inline;font-size:15px">${esc(x.name)}</b> seit ${hm(x.t)}</em>`).join('')}` : '<b class="no">Keine Erhöhung</b><em>Grundalarm</em>'}</div></div>
      <div class="fwna-sec">ALARMSTUFE ERHÖHEN</div>${stufen}
      <div class="fwna-sec">AUFGEBOTEN · ${s.auf.length} UNTERWEGS · ${s.vor.length} VOR ORT</div>${auf}
    </div><div class="fwna-c">
      <div class="fwna-sec">EINZELN NACHALARMIEREN</div>${einzeln}
      ${R ? '' : `<form class="fwna-neu"><input name="n" maxlength="60" placeholder="Nicht auf der Liste? z. B. Feuerwehr XY" aria-label="Weitere Feuerwehr oder Partner"><select name="g" aria-label="Gruppe">${GR().map(g => `<option value="${esc(g)}">${esc(grLab(g))}</option>`).join('')}</select><button type="submit">Weiter</button></form>`}
      ${R ? `<p class="fwna-note">${O.closed() ? 'Einsatz abgeschlossen – nur ansehen.' : 'Deine Rolle darf hier nur ansehen.'}</p>` : ''}
    </div></div>`;
  }
  /* Schritt «Vorbereiten»: wer, Bedarf, Text für die Notrufzentrale → «Aufgeboten» */
  function text() {
    const I = (O.info && O.info()) || {}, org = window.FWPlattform ? FWPlattform.kurz() : '', st = step, sel = st.list.filter(x => st.sel.has(x.id)).map(x => x.name);
    return [`Hier ${I.el ? 'Einsatzleiter ' + I.el + ', ' : ''}${org || 'Feuerwehr'}.`,
      `Einsatz: ${I.bez || '–'}${I.adr ? ', ' + I.adr : ''}.`,
      st.kind === 'stufe' ? `Wir erhöhen auf ${st.name}.` : 'Wir brauchen Unterstützung.',
      sel.length ? `Bitte aufbieten: ${sel.join(', ')}.` : '',
      st.bedarf ? `Bedarf: ${st.bedarf}.` : ''].filter(Boolean).join('\n');
  }
  function renderStep() {
    const st = step;
    if (st.kind === 'vor') {
      const sp = (k, lab, max) => `<label class="fwna-sp"><span>${lab}</span><span class="r"><button type="button" data-vd="${k}:-1" aria-label="${lab} eins weniger">−</button><input type="number" inputmode="numeric" min="0" max="${max}" data-vn="${k}" value="${st[k] == null ? '' : st[k]}" placeholder="–"><button type="button" data-vd="${k}:1" aria-label="${lab} eins mehr">+</button></span></label>`;
      return `<div class="fwna-step"><div class="fwna-sec">EINGETROFFEN</div><div class="fwna-cur"><div><b>${esc(st.name)}</b>${st.meld ? `<em>Gemeldet: ${esc(st.meld)}</em>` : ''}</div></div>
        <div class="fwna-sec">MIT WIE VIELEN IST SIE VOR ORT?</div><div class="fwna-sps">${sp('fzn', 'Fahrzeuge', 99)}${sp('adf', 'AdF', 999)}</div>
        <p class="fwna-note">Kommt mit der Uhrzeit ins Journal und zu den Mitteln (dort später änderbar). Weisst du es noch nicht: «Ohne Anzahl» – die Organisation steht dann bei den Mitteln auf «noch prüfen».</p>
        <div class="fwna-stepf"><button type="button" data-a="zurueck">Abbrechen</button><button type="button" data-a="vor0">Ohne Anzahl</button><button type="button" class="fwna-pri" data-a="vor">✓ Vor Ort – ins Journal</button></div></div>`;
    }
    if (st.kind === 'teilen') return `<div class="fwna-step"><div class="fwna-sec">AUFGEBOTEN ✓</div><h3 style="font:700 24px/1.15 'Barlow Condensed',sans-serif;margin:0 0 6px">Einsatzdaten teilen?</h3>
      <p style="margin:0">Die Nachbarwehr bekommt einen Link und sieht die Einsatzdaten <b>nur an</b>. Deine Standard-Auswahl aus den Einstellungen ist schon angehakt, du kannst sie noch anpassen.</p>
      <div class="fwna-share">${st.names.map(x => `<button type="button" class="fwna-pri" data-sh="${esc(x)}">Ja, mit ${esc(x)} teilen →</button>`).join('')}<button type="button" data-a="fertig">Nein, jetzt nicht</button></div></div>`;
    const C = cfg();
    return `<div class="fwna-step">${nzBox()}
      <div class="fwna-sec">${st.kind === 'stufe' ? 'ERHÖHEN AUF' : 'NACHALARMIEREN'}</div>
      ${st.kind === 'stufe' ? `<div class="fwna-cur"><div><b>${esc(st.name)}</b></div></div>` : ''}
      <div class="fwna-sec">WER WIRD AUFGEBOTEN</div>
      ${st.list.length ? st.list.map(x => { const ak = aktiv(N(), x.pid || x.id); return `<label class="fwna-chk"><input type="checkbox" data-sel="${esc(x.id)}"${st.sel.has(x.id) ? ' checked' : ''}${ak ? ' disabled' : ''}><span>${esc(x.name)}<small>${ak ? 'schon aufgeboten' : esc(grLab(x.gruppe))}</small></span></label>`; }).join('') : '<p class="fwna-note" style="margin:0 0 8px">Bei dieser Stufe ist niemand zugeordnet (Einstellungen › Alarmstufen). Einzelne Partner kannst du danach unter «Einzeln nachalarmieren» aufbieten.</p>'}
      <label style="display:block;font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin:10px 0 0">Bedarf (freiwillig)<input data-bedarf value="${esc(st.bedarf)}" maxlength="200" placeholder="z. B. 1 TLF, 8 AdF mit Atemschutz" style="margin-top:4px"></label>
      <div class="fwna-sec">TEXT FÜR DIE ${esc(C.nz.name.toUpperCase())} (VORLESEN)</div>
      <div class="fwna-txt" id="fwnaTxt">${esc(text())}</div>
      <p class="fwna-note">Erst «Aufgeboten» tippen, wenn die ${esc(C.nz.name)} das Aufgebot bestätigt hat. Dann steht es mit der Uhrzeit im Journal${st.kind === 'stufe' ? ' (als Prio-Meldung)' : ''}.</p>
      <div class="fwna-stepf"><button type="button" data-a="zurueck">Abbrechen</button><button type="button" class="fwna-pri" data-a="ok">✓ Aufgeboten – ins Journal</button></div></div>`;
  }
  function stepStufe(id) {
    const x = cfg().stufen.find(s => s.id === id); if (!x) return;
    const P = partner(), list = x.partner.map(pid => P.find(p => p.id === pid)).filter(Boolean).map(p => ({ id: p.id, pid: p.id, name: p.name, gruppe: p.typ || 'Partner' }));
    step = { kind: 'stufe', id: x.id, name: x.name, bedarf: x.bedarf, list, sel: new Set(list.filter(p => !aktiv(N(), p.id)).map(p => p.id)) }; render(); top();
  }
  function stepEinzeln(p) { step = { kind: 'einzeln', bedarf: '', list: [p], sel: new Set([p.id]) }; render(); top(); }
  const top = () => { const b = dlg.querySelector('.fwna-b'); if (b && !inline) b.scrollTop = 0; if (inline) window.scrollTo(0, 0); };

  function confirmStep() {
    if (ro() || !step) return;
    const st = step, now = Date.now(), by = O.who(), sel = st.list.filter(x => st.sel.has(x.id) && !aktiv(N(), x.pid || x.id));
    if (st.kind === 'einzeln' && !sel.length) return O.msg && O.msg('Niemand ausgewählt.');
    const bem = str(st.bedarf, 200), nach = { auf: {} }, ex = {};
    for (const x of sel) {
      const id = x.pid || x.id;
      nach.auf[id] = { name: x.name, gruppe: x.gruppe, pid: x.pid || '', stufe: st.kind === 'stufe' ? st.name : '', bem: st.kind === 'einzeln' ? bem : '', st: 'auf', t: now, by, ...(x.frei ? { frei: true } : {}) };
      ex[id] = { ein: true, war: true, auf: true, name: x.name, gruppe: x.gruppe, bem: st.kind === 'einzeln' ? bem.slice(0, 80) : '', t: now, by, ...(x.frei ? { frei: true } : {}) };
    }
    if (st.kind === 'stufe') { nach.stufe = { id: st.id, name: st.name, t: now, by }; const x = cfg().stufen.find(y => y.id === st.id); nach.reihen = { [reihe(x || st)]: { id: st.id, name: st.name, t: now, by } }; }
    O.put({ nach, ...(sel.length ? { mittel: { ex } } : {}) });
    const names = sel.map(x => x.name).join(', ');
    if (st.kind === 'stufe') O.entry(`Alarmstufenerhöhung auf «${st.name}»${names ? '. Aufgeboten über ' + nzName() + ': ' + names : ''}${bem ? '. Bedarf: ' + bem : ''}`, true);
    else O.entry(`Nachaufgebot über ${nzName()}: ${names}${bem ? ' (' + bem + ')' : ''}`, false);
    const wehren = sel.filter(x => isWehr(x.gruppe)).map(x => x.name);
    step = wehren.length && O.teilen ? { kind: 'teilen', names: wehren } : null;
    if (O.msg) O.msg(st.kind === 'stufe' ? 'Alarmstufe im Journal festgehalten' : 'Nachaufgebot im Journal festgehalten');
    render();
  }
  function setStatus(id, neu) {
    if (ro()) return; const x = liste(N()).find(y => y.id === id); if (!x) return;
    const now = Date.now(), by = O.who();
    if (neu === 'vor') {
      const y = exOf(x), I = window.FWRueck && FWRueck.info(x.name), r = I && I.r;
      step = { kind: 'vor', id, name: x.name, fzn: nz(y.fzn) != null ? y.fzn : r && nz(r.fzn) != null ? r.fzn : null, adf: nz(y.adf), meld: r ? FWRueck.meldTxt(r) : '' };
      render(); top(); return;
    }
    if (neu === 'vor!') {
      const st = step || {}, mit = st.mit, fzn = mit ? st.fzn : null, adf = mit ? st.adf : null;
      const anz = mit && (fzn != null || adf != null) ? { fzn, adf, anzSrc: 'hand', anzBy: by, anzT: now } : {};
      step = null;
      O.put({ nach: { auf: { [id]: { st: 'vor', tv: now, byV: by } } }, mittel: { ex: { [id]: { ein: true, war: true, auf: false, name: x.name, gruppe: x.gruppe, t: now, by, ...anz, ...(x.frei ? { frei: true } : {}) } } } });
      const at = [fzn != null ? fzn + (fzn === 1 ? ' Fahrzeug' : ' Fahrzeugen') : '', adf != null ? adf + ' AdF' : ''].filter(Boolean).join(' und ');
      O.entry(`Eingetroffen: ${x.name}${at ? ' mit ' + at : ''}`, false);
      render(); return;
    } else {
      if (!confirm(`«${x.name}» abbestellen? Das steht dann im Journal. Die ${nzName()} musst du selbst informieren.`)) return;
      O.put({ nach: { auf: { [id]: { st: 'ab', ta: now, byA: by } } }, mittel: { ex: { [id]: { ein: false, war: false, auf: false, name: x.name, gruppe: x.gruppe, t: now, by, ...(x.frei ? { frei: true, weg: true } : {}) } } } });
      O.entry(`Nachaufgebot abbestellt: ${x.name}`, false);
    }
  }
  function build(el) {
    addCss(); inline = !!el;
    if (el) { dlg = el; el.classList.add('fwna-page'); dlg.innerHTML = '<div class="fwna-b"></div>'; }
    else {
      dlg = document.createElement('dialog'); dlg.className = 'fwna-dlg'; dlg.setAttribute('aria-label', 'Alarmstufe und Nachaufgebot');
      dlg.innerHTML = '<div class="fwna-h"><h3>Alarmstufe · Nachaufgebot</h3></div><div class="fwna-b"></div><div class="fwna-f"><button type="button" class="pri" data-a="schliessen">Fertig</button></div>';
      document.body.appendChild(dlg);
    }
    dlg.addEventListener('click', e => {
      if (!inline && e.target === dlg) return dlg.close();
      const a = e.target.closest('[data-a]');
      if (a) { const k = a.dataset.a; if (k === 'schliessen') return dlg.close(); if (k === 'zurueck' || k === 'fertig') { step = null; return render(); } if (k === 'ok') return confirmStep(); if ((k === 'vor' || k === 'vor0') && step && step.kind === 'vor') { step.mit = k === 'vor'; return setStatus(step.id, 'vor!'); } }
      const vd = e.target.closest('[data-vd]'); if (vd && step && step.kind === 'vor') { const [f, d] = vd.dataset.vd.split(':'); step[f] = Math.max(0, (step[f] || 0) + +d); const i = dlg.querySelector(`[data-vn="${f}"]`); if (i) i.value = step[f]; return; }
      const sh = e.target.closest('[data-sh]'); if (sh && O.teilen) { step = null; if (!inline) dlg.close(); return O.teilen(sh.dataset.sh); }
      if (ro()) return;
      const s = e.target.closest('[data-stufe]'); if (s) return stepStufe(s.dataset.stufe);
      const p = e.target.closest('[data-p]'); if (p) { const x = partner().find(y => y.id === p.dataset.p); if (x) stepEinzeln({ id: x.id, pid: x.id, name: x.name, gruppe: x.typ || 'Partner' }); return; }
      const v = e.target.closest('[data-vor]'); if (v) return setStatus(v.dataset.vor, 'vor');
      const ab = e.target.closest('[data-abb]'); if (ab) return setStatus(ab.dataset.abb, 'ab');
    });
    dlg.addEventListener('change', e => { const c = e.target.closest('[data-sel]'); if (c && step) { c.checked ? step.sel.add(c.dataset.sel) : step.sel.delete(c.dataset.sel); const t = dlg.querySelector('#fwnaTxt'); if (t) t.textContent = text(); } });
    dlg.addEventListener('input', e => { if (e.target.matches('[data-vn]') && step && step.kind === 'vor') { const v = e.target.value.trim(); step[e.target.dataset.vn] = v === '' ? null : Math.max(0, Math.min(999, Math.round(+v) || 0)); return; }
      if (e.target.matches('[data-bedarf]') && step) { step.bedarf = e.target.value; const t = dlg.querySelector('#fwnaTxt'); if (t) t.textContent = text(); } });
    dlg.addEventListener('toggle', e => { const g = e.target.closest && e.target.closest('.fwna-g'); if (g) { if (g.open) opened.add(g.dataset.g); else opened.delete(g.dataset.g); } }, true);
    dlg.addEventListener('submit', e => {
      const f = e.target.closest('.fwna-neu'); if (!f) return; e.preventDefault(); if (ro()) return;
      const n = str(f.elements.n.value, 60); if (!n) return f.elements.n.focus();
      const id = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      f.elements.n.blur(); stepEinzeln({ id, pid: '', name: n, gruppe: f.elements.g.value, frei: true });
    });
    dlg.addEventListener('focusout', () => setTimeout(() => { if (render.pend) render(); }, 0));
    if (!inline) dlg.addEventListener('close', () => { step = null; });
    addEventListener('storage', e => { if (e.key === 'fw-stammdaten' || e.key === KEY) render(); });
  }
  function mount(el, o) { if (!dlg) build(el); O = o; render(); }
  function open(o) { if (inline) return; if (!dlg) build(); O = o; step = null; if (!dlg.open) dlg.showModal(); render(); }
  /* Recht: App «Alarmstufe» › Aufbieten. Rollen ohne diese App dürfen wie im Journal mit «Journal › Einträge schreiben». */
  function darf() {
    const Z = window.FWZugriff; if (!Z) return true;
    try { const z = Z.read(); if (!z || z.admin) return true; return Z.allows(z, 'alarmstufe') ? Z.darf('alarmstufe', 'aufbieten') : Z.darf('journal', 'schreiben'); } catch (e) { return true; }
  }
  /* Einsatzdaten teilen mit vorgewähltem Empfänger (Mailadresse aus Partner & Externe, Standard-Auswahl aus den Einstellungen) */
  const teilenHref = name => '../teilen/?emp=' + encodeURIComponent(name) + '&von=alarmstufe';
  window.FWNach = { cfg, clean, write, watch, reihe, musterStufen, musterNamen, liste, sum, open, mount, darf, teilenHref, telHref, render: () => render() };
})();
