/* Vermisste Personen – Feld im Einsatzleiter und im Dashboard «Führungsunterstützung» (Bastian 2026-12-23):
   «wie viele Personen werden vermisst und ggf. wo vermutet, laufend anpassen».
   Gross die Zahl der noch Vermissten, darunter die vermuteten Orte mit Anzahl. − / + passt eine Gruppe schnell an,
   «Gefunden» hakt eine Gruppe (oder einen Teil davon) ab. «Noch nicht erfasst» ist etwas anderes als «0 vermisst»
   («Keine Vermissten» bestätigt das ausdrücklich). Bewusst keine Namen und keine Gesundheitsangaben.
   Jede Änderung kommt ins Journal (opts.log(text, prio, pa)), immer als Prio-Meldung: pa 'verm' oder 'gef' (eigene Farben, Einstellungen › Plattform).
   Speicher: journale/{Journal-ID}/vermisste/{id} = { id, n, ort, t, by, upd, gef: { t, by } | null }
             journale/{Journal-ID}/vermisste/keine = { keine: true, t, by }   («Keine Vermissten» bestätigt)
   Wird nicht über «Einsatzdaten teilen» an Dritte gegeben.

   const V = FWVerm.mount(document.querySelector('#box'), { F, fs, who, log: (text, prio) => …, msg, fail, countEl, onChange });
   V.open(journalId, { closed }); V.offen() → Anzahl noch vermisst; V.text() → ['2 · 1. OG Schlafzimmer', …]; V.stop() */
(function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const P = n => n === 1 ? '1 Person' : n + ' Personen';
  const ortT = g => g.ort ? g.ort : 'Ort unbekannt';
  const KEINE = 'keine', NMAX = 999, OMAX = 120;

  const CSS = `
.fwvm{display:flex;flex-direction:column;min-height:0;flex:1 1 auto;gap:6px;--vm-o:#d9670b;--vm-r:var(--red,#c8102e);--vm-g:var(--ok,#1d7a46)}
.fwvm-s{flex:none;display:flex;align-items:center;gap:8px;min-height:38px;padding:2px 4px 2px 10px;border-radius:8px;border:2px solid var(--vm-o);background:color-mix(in srgb,var(--vm-o) 12%,var(--card,#fff))}
.fwvm-s b{font:700 24px/1 "Barlow Condensed",sans-serif;min-width:16px;text-align:center;color:var(--vm-o)}
.fwvm-s span{flex:1;min-width:0;font-weight:700;font-size:15px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fwvm-s small{font-weight:600;font-size:12.5px;color:var(--mute,#5b6166);margin-left:6px}
.fwvm-s button{flex:none;min-height:34px;padding:3px 8px;font-size:13px}
.fwvm-s.rot{border-color:var(--vm-r);background:color-mix(in srgb,var(--vm-r) 10%,var(--card,#fff))}.fwvm-s.rot b{color:var(--vm-r)}
.fwvm-s.ok{border-color:var(--vm-g);background:color-mix(in srgb,var(--vm-g) 9%,var(--card,#fff))}.fwvm-s.ok b{color:var(--vm-g)}
.fwvm-l{display:flex;flex-direction:column}
.fwvm-r{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;padding:3px 0;border-bottom:1px solid var(--line,#d8d4ce)}
.fwvm-r .pm{display:flex;align-items:center;flex:none}
.fwvm-r .pm button{width:34px;min-height:34px;padding:0;font-size:18px;font-weight:700}
.fwvm-r .pm em{font:700 20px/1 "Barlow Condensed",sans-serif;font-style:normal;min-width:28px;text-align:center;color:var(--vm-r)}
.fwvm-r .o{display:block;flex:1 1 90px;min-width:0;min-height:34px;text-align:left;border:0;background:transparent;padding:1px 2px;font-weight:700;font-size:15px;line-height:1.2;color:inherit;overflow-wrap:anywhere}
.fwvm-r .o small{display:block;font-size:12px;font-weight:600;color:var(--mute,#5b6166)}
.fwvm-r .g{flex:none;min-height:34px;padding:3px 10px;font-size:13px}
.fwvm-r .wv{flex:1 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:13px;font-weight:600;color:var(--mute,#5b6166)}
.fwvm-r .wv button{min-height:34px;min-width:38px;padding:3px 10px;border-radius:999px;font-size:13px}
.fwvm-r.gef .o{color:var(--mute,#5b6166);font-weight:600;font-size:14px}
.fwvm-r.gef .ck{flex:none;width:22px;height:22px;border-radius:6px;background:var(--vm-g);color:#fff;display:grid;place-items:center;font-weight:700;font-size:13px}
.fwvm-d>summary{cursor:pointer;color:var(--mute,#5b6166);font-weight:600;font-size:13px;padding:4px 0;list-style:none}
.fwvm-d>summary::-webkit-details-marker{display:none}.fwvm-d>summary::before{content:"▸ "}.fwvm-d[open]>summary::before{content:"▾ "}
.fwvm-in{flex:none;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fwvm-in .an{display:flex;align-items:center;flex:none}
.fwvm-in .an button{width:34px;min-height:38px;padding:0;font-size:18px;font-weight:700}
.fwvm-in .an input{width:44px;min-height:38px;margin:0 2px;text-align:center;font-weight:700;font-size:15px;padding:4px 2px}
.fwvm-in .ot{flex:1 1 110px;min-width:0;margin:0;min-height:38px;padding:6px 10px;font-size:15px}
.fwvm-in .ad{flex:none;min-height:38px;padding:6px 12px;font-size:15px}
.fwvm-k,.fwvm-s .gr{display:none}
.wg>.card[data-h="1"]:not(.zu) .fwvm{gap:3px}
.wg>.card[data-h="1"]:not(.zu) .fwvm>.fwvm-in,.wg>.card[data-h="1"]:not(.zu) .fwvm>.fwvm-l{display:none}
.wg>.card[data-h="1"]:not(.zu) .fwvm-s{cursor:pointer}
.wg>.card[data-h="1"]:not(.zu) .fwvm-s .gr{display:inline-block}
.wg>.card[data-h="1"]:not(.zu) .fwvm-k{display:block;flex:none;font-size:13px;font-weight:600;line-height:18px;color:var(--ink,#16181a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;padding:0 2px}
.fwvm-gd{width:min(560px,94vw)}.fwvm-gb{max-height:65vh;overflow:auto}.fwvm-gb .fwvm-l{max-height:none}
.fwvm.zu .fwvm-in,.fwvm.zu .pm button,.fwvm.zu .g,.fwvm.zu .wv,.fwvm.zu .fwvm-s button{display:none !important}
.fwvm-n{font:700 13px Barlow,sans-serif;padding:3px 9px;border-radius:999px;background:var(--red,#c8102e);color:#fff;vertical-align:middle}
.fwvm-n.ok{background:var(--ok,#1d7a46)}.fwvm-n.offen{background:#d9670b}
.wg:not(.edit)>.card.vm-offen{border:2px solid #d9670b}.wg:not(.edit)>.card.vm-rot{border:2px solid var(--red,#c8102e)}.wg:not(.edit)>.card.vm-ok{border:2px solid var(--ok,#1d7a46)}
.fwvm-dlg{border:0;border-radius:14px;padding:18px;width:min(440px,92vw);background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.fwvm-dlg::backdrop{background:rgba(0,0,0,.55)}
.fwvm-dlg h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0 0 10px}
.fwvm-dlg label{display:block;font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin-bottom:12px}
.fwvm-dlg .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}
.fwvm-dlg .del{color:var(--red,#c8102e);margin-right:auto}
.fwvm-dlg p{font-size:14px;margin:0;color:var(--mute,#5b6166)}`;
  let cssDone = false;
  const addCss = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  function mount(root, o) {
    addCss();
    const { F, fs } = o;
    let jid = null, unsub = null, L = [], keine = null, zu = false, wieviel = null, cur = null, openGef = false, nNeu = 1;
    const pend = {};   // − / +: erst nach kurzer Pause ins Journal (mehrmals tippen = ein Eintrag)
    root.classList.add('fwvm');
    root.innerHTML = `<div class="fwvm-s" role="status" aria-live="polite"></div><div class="fwvm-k"></div>
      <div class="fwvm-in"><span class="an"><button type="button" data-a="n-" aria-label="eine weniger">−</button><input type="number" class="nn" min="1" max="${NMAX}" value="1" inputmode="numeric" aria-label="Anzahl vermisste Personen"><button type="button" data-a="n+" aria-label="eine mehr">+</button></span>
        <input class="ot" placeholder="Vermutet wo? (optional)" autocomplete="off" enterkeyhint="done" maxlength="${OMAX}" aria-label="Vermuteter Ort (optional)">
        <button type="button" class="pri ad" data-a="add">Erfassen</button></div>
      <div class="fwvm-l ${o.scrollCls || ''}"></div>`;
    const dlg = document.createElement('dialog'); dlg.className = 'fwvm-dlg';
    dlg.innerHTML = `<form method="dialog"><h3>Vermisste Personen</h3>
      <label>Anzahl<input name="n" type="number" min="1" max="${NMAX}" inputmode="numeric" required></label>
      <label>Vermutet wo<input name="ort" autocomplete="off" maxlength="${OMAX}" placeholder="optional"></label>
      <p class="info"></p>
      <div class="bt"><button type="button" class="del">Löschen (Irrtum)</button><button value="cancel" formnovalidate>Abbrechen</button><button class="pri" value="ok">Speichern</button></div></form>`;
    document.body.appendChild(dlg);
    const q = s => root.querySelector(s), sum = q('.fwvm-s'), kz = q('.fwvm-k'), lst = q('.fwvm-l'), inR = q('.fwvm-in'), nIn = q('.nn'), oIn = q('.ot');
    /* Kleinste Höhe (Bastian 2026-12-25): im Feld nur Status + Orte; antippen öffnet Erfassen und Liste in einem Fenster */
    const gd = document.createElement('dialog'); gd.className = 'fwvm-dlg fwvm-gd';
    gd.innerHTML = `<h3>Vermisste Personen</h3><div class="fwvm fwvm-gb"></div><div class="bt"><button type="button" class="pri" data-a="zu">Schliessen</button></div>`;
    document.body.appendChild(gd);
    const gb = gd.querySelector('.fwvm-gb');
    const klein = () => { const c = root.closest('.card'); return !!c && c.dataset.h === '1' && !c.classList.contains('zu'); };
    function gross(fokus) {
      if (gd.open) return;
      gb.classList.toggle('zu', zu); gb.append(inR, lst); gd.showModal();
      if (fokus && !zu) setTimeout(() => oIn.focus(), 50);
    }
    gd.querySelector('[data-a="zu"]').onclick = () => gd.close();
    gd.addEventListener('close', () => { root.append(inR, lst); });
    kz.addEventListener('click', () => gross(true));

    const ref = id => F.doc(fs, 'journale', jid, 'vermisste', id);
    const fail = e => o.fail && o.fail(e);
    const put = g => F.setDoc(ref(g.id), { ...g, upd: Date.now() }).catch(fail);
    const offenL = () => L.filter(g => !g.gef).sort((a, b) => a.t - b.t);
    const gefL = () => L.filter(g => g.gef).sort((a, b) => b.gef.t - a.gef.t);
    const offen = () => offenL().reduce((s, g) => s + g.n, 0);
    const gefN = () => gefL().reduce((s, g) => s + g.n, 0);
    const tot = () => { const n = offen(); return n ? ` – total ${n} vermisst` : ' – keine Vermissten mehr'; };
    // Alle Einträge sind Prio-Meldungen (Bastian 2026-12-30), mit eigener Farbe: pa 'verm' (vermisst) oder 'gef' (gefunden / keine)
    const log = (t, pa) => o.log(t, true, pa || 'verm');
    const nur = () => { if (o.msg) o.msg('Einsatz beendet – nur noch ansehen.'); };

    const GR = '<button type="button" class="gr" data-a="gross" aria-label="Vermisste erfassen und anpassen">Erfassen</button>';
    function render() {
      const of = offenL(), n = offen(), gf = gefL(), ng = gefN(), erfasst = L.length > 0 || !!keine;
      if (!erfasst) { sum.className = 'fwvm-s'; sum.innerHTML = `<b>?</b><span>Nicht erfasst</span><button type="button" data-a="keine">Keine Vermissten</button>${GR}`; }
      else if (n) { sum.className = 'fwvm-s rot'; sum.innerHTML = `<b>${n}</b><span>${n === 1 ? 'Person vermisst' : 'Personen vermisst'}${ng ? `<small>${ng} gefunden</small>` : ''}</span>${GR}`; }
      else { sum.className = 'fwvm-s ok'; sum.innerHTML = `<b>0</b><span>${ng ? 'Keine Vermissten mehr' : 'Keine Vermissten'}<small>${ng ? `alle ${ng} gefunden` : keine ? `bestätigt ${hm(keine.t)}${keine.by ? ' · ' + esc(keine.by) : ''}` : ''}</small></span>${GR}`; }
      // Kleinste Höhe: darunter eine Zeile mit den vermuteten Orten (antippen = alles im Fenster)
      kz.textContent = of.length ? of.map(g => g.n + '× ' + ortT(g)).join(' · ') : n || erfasst ? (ng ? 'gefunden: ' + gf.map(g => g.n + '× ' + ortT(g)).join(' · ') : '') : 'Anzahl unbekannt – antippen zum Erfassen';
      lst.innerHTML = of.map(g => `<div class="fwvm-r" data-g="${esc(g.id)}"><span class="pm"><button type="button" data-a="-" aria-label="eine Person weniger">−</button><em>${g.n}</em><button type="button" data-a="+" aria-label="eine Person mehr">+</button></span>
          <button type="button" class="o" data-a="edit"><span>${esc(ortT(g))}</span><small>erfasst ${hm(g.t)}${g.by ? ' · ' + esc(g.by) : ''}</small></button>
          <button type="button" class="g" data-a="gef">✓ Gefunden</button>
          ${wieviel === g.id ? `<div class="wv">Wie viele gefunden? ${Array.from({ length: Math.min(g.n - 1, 9) }, (_, i) => `<button type="button" data-a="gk" data-k="${i + 1}">${i + 1}</button>`).join('')}<button type="button" class="pri" data-a="gk" data-k="${g.n}">Alle ${g.n}</button><button type="button" data-a="gx">Abbrechen</button></div>` : ''}</div>`).join('')
        + (gf.length ? `<details class="fwvm-d"${openGef ? ' open' : ''}><summary>Gefunden (${ng})</summary>${gf.map(g => `<div class="fwvm-r gef" data-g="${esc(g.id)}"><span class="ck" aria-hidden="true">✓</span><button type="button" class="o" data-a="wieder"><span>${P(g.n)} · ${esc(ortT(g))}</span><small>gefunden ${hm(g.gef.t)}${g.gef.by ? ' · ' + esc(g.gef.by) : ''}</small></button></div>`).join('')}</details>` : '');
      const card = o.cardEl || root.closest('.card');
      if (card) { card.classList.toggle('vm-offen', !!jid && !erfasst); card.classList.toggle('vm-rot', !!n); card.classList.toggle('vm-ok', erfasst && !n); }
      root.classList.toggle('zu', zu);
      if (o.countEl) { o.countEl.textContent = n ? n + ' vermisst' : erfasst ? '0 vermisst' : 'offen'; o.countEl.hidden = !jid; o.countEl.classList.add('fwvm-n'); o.countEl.classList.toggle('ok', erfasst && !n); o.countEl.classList.toggle('offen', !erfasst); }
      if (o.onChange) o.onChange(api);
    }
    lst.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('fwvm-d')) openGef = e.target.open; }, true);

    // Neue Gruppe erfassen
    const nVal = () => Math.max(1, Math.min(NMAX, Math.round(+nIn.value) || 1));
    q('.an').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; nIn.value = Math.max(1, Math.min(NMAX, nVal() + (b.dataset.a === 'n+' ? 1 : -1))); });
    function add() {
      if (!jid) return; if (zu) return nur();
      const g = { id: uid(), n: nVal(), ort: oIn.value.trim().slice(0, OMAX), t: Date.now(), by: o.who(), gef: null };
      L = [...L, g]; put(g);
      if (keine) { keine = null; F.deleteDoc(ref(KEINE)).catch(fail); }
      log(`Vermisst: ${P(g.n)}${g.ort ? ' · vermutet: ' + g.ort : ''}${tot()}`);
      nIn.value = 1; oIn.value = ''; render(); if (o.msg) o.msg('Vermisste erfasst ✓');
    }
    q('[data-a="add"]').onclick = add;
    oIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    sum.addEventListener('click', e => {
      if (e.target.closest('[data-a="gross"]')) return gross(true);
      if (!e.target.closest('[data-a="keine"]')) { if (klein()) gross(false); return; }
      if (!jid) return; if (zu) return nur();
      keine = { keine: true, t: Date.now(), by: o.who() };
      F.setDoc(ref(KEINE), keine).catch(fail); log('Keine vermissten Personen gemeldet', 'gef'); render();
    });

    // − / + : sofort speichern, Journal nach 4 s Ruhe (ein Eintrag «2 → 4»)
    function flush(id) {
      const p = pend[id]; if (!p) return; clearTimeout(p.tm); delete pend[id];
      const g = L.find(x => x.id === id); if (!g || g.n === p.von) return;
      log(`Vermisste angepasst: ${ortT(g)} ${p.von} → ${g.n}${tot()}`);
    }
    const flushAll = () => Object.keys(pend).forEach(flush);
    function step(g, d) {
      const n = g.n + d;
      if (n < 1) {
        if (!confirm(`Eintrag «${P(g.n)} · ${ortT(g)}» löschen? Wurde die Person gefunden, «✓ Gefunden» antippen.`)) return;
        return del(g);
      }
      if (n > NMAX) return;
      if (!pend[g.id]) pend[g.id] = { von: g.n };
      clearTimeout(pend[g.id].tm); pend[g.id].tm = setTimeout(() => flush(g.id), 4000);
      g.n = n; put(g); render();
    }
    function del(g) {
      flush(g.id); L = L.filter(x => x.id !== g.id);
      F.deleteDoc(ref(g.id)).catch(fail); log(`Vermisste gelöscht (Irrtum): ${P(g.n)} · ${ortT(g)}${tot()}`); render();
    }
    // Gefunden: ganze Gruppe oder ein Teil davon (Rest bleibt vermisst)
    function gefunden(g, k) {
      flush(g.id); wieviel = null;
      const f = { t: Date.now(), by: o.who() };
      if (k >= g.n) { g.gef = f; put(g); }
      else { g.n -= k; put(g); const h = { id: uid(), n: k, ort: g.ort, t: g.t, by: g.by, gef: f }; L = [...L, h]; put(h); }
      log(`Gefunden: ${P(k)} · ${ortT(g)}${tot()}`, 'gef'); render(); if (o.msg) o.msg('Gefunden ✓');
    }
    lst.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'), r = b && b.closest('[data-g]'); if (!r) return;
      const g = L.find(x => x.id === r.dataset.g); if (!g) return;
      const a = b.dataset.a;
      if (a === 'edit') return edit(g);
      if (zu) return nur();
      if (a === '+' || a === '-') return step(g, a === '+' ? 1 : -1);
      if (a === 'gef') { if (g.n === 1) return gefunden(g, 1); wieviel = wieviel === g.id ? null : g.id; return render(); }
      if (a === 'gk') return gefunden(g, +b.dataset.k);
      if (a === 'gx') { wieviel = null; return render(); }
      if (a === 'wieder') {
        if (!confirm(`«${P(g.n)} · ${ortT(g)}» wieder als vermisst führen?`)) return;
        g.gef = null; put(g); log(`Wieder vermisst: ${P(g.n)} · ${ortT(g)}${tot()}`); render();
      }
    });
    function edit(g) {
      cur = g; const f = dlg.querySelector('form'); f.n.value = g.n; f.ort.value = g.ort || '';
      [f.n, f.ort].forEach(x => { x.readOnly = zu; }); dlg.querySelector('.del').hidden = zu; dlg.querySelector('[value="ok"]').hidden = zu;
      dlg.querySelector('.info').textContent = `Erfasst ${hm(g.t)}${g.by ? ' von ' + g.by : ''}`;
      dlg.showModal();
    }
    dlg.querySelector('.del').onclick = () => { const g = cur; if (!g || !confirm(`«${P(g.n)} · ${ortT(g)}» löschen (Irrtum)?`)) return; dlg.close(); del(g); };
    dlg.addEventListener('close', () => {
      const g = cur; cur = null; if (dlg.returnValue !== 'ok' || !g || !jid || zu) return;
      const f = dlg.querySelector('form'), n = Math.max(1, Math.min(NMAX, Math.round(+f.n.value) || g.n)), ort = f.ort.value.trim().slice(0, OMAX);
      if (n === g.n && ort === (g.ort || '')) return;
      flush(g.id); const alt = { ...g }; g.n = n; g.ort = ort; put(g);
      const t = [];
      if (ort !== (alt.ort || '')) t.push(`vermuteter Ort ${ortT(alt)} → ${ortT(g)}`);
      if (n !== alt.n) t.push(`Anzahl ${alt.n} → ${n}`);
      log(`Vermisste geändert: ${t.join(', ')}${tot()}`); render();
    });
    addEventListener('pagehide', flushAll);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });

    const api = {
      open(id, st) {
        if (st) zu = !!st.closed;
        if (id === jid) return render();
        flushAll(); if (unsub) unsub(); unsub = null; jid = id; L = []; keine = null; wieviel = null; render();
        if (!id) return;
        unsub = F.onSnapshot(F.collection(fs, 'journale', id, 'vermisste'), qq => {
          const all = qq.docs.map(d => ({ id: d.id, ...d.data() }));
          keine = all.find(d => d.id === KEINE && d.keine) || null;
          L = all.filter(d => d.id !== KEINE && d.n >= 1).map(d => ({ id: d.id, n: Math.round(d.n), ort: typeof d.ort === 'string' ? d.ort : '', t: d.t || 0, by: d.by || '', gef: d.gef && d.gef.t ? d.gef : null }));
          render();
        }, fail);
      },
      closed(v) { if (zu !== !!v) { zu = !!v; render(); } },
      render, offen, gefunden: gefN,
      erfasst: () => L.length > 0 || !!keine,
      text: () => offenL().map(g => g.n + ' · ' + ortT(g)),
      stop() { flushAll(); if (unsub) unsub(); unsub = null; dlg.remove(); gd.remove(); }
    };
    render();
    return api;
  }
  window.FWVerm = { mount };
})();
