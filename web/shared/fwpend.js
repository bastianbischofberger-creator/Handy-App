/* Pendenzen – offene Aufgaben eines Einsatzes (Bastian 2026-12-22).
   Ein gemeinsames Bauteil für Einsatzleiter und Einsatzjournal: gleiche Daten, live gespiegelt.
   Speicher: journale/{Journal-ID}/pendenzen/{id} = { id, txt, wer, bis, t, by, done: { t, by } | null, upd }
   (Journal-ID = ID des Einsatzjournals; im Einsatzleiter gleich wie el_einsaetze/{id}). So funktioniert es auch
   bei einem Journal ohne Einsatzleiter. Eintragen, Erledigen, Ändern und Löschen schreiben ins Journal (opts.log).
   Ist die Zeit «bis» erreicht, wird die Pendenz gelb («fällig»), 30 Min. danach rot («überfällig») und steht zuoberst;
   erledigte eingeklappt (Bastian 2027-01-02). Die Zeitachse (schicht/zeit.js) zeigt und erfasst dieselben Pendenzen.

   const P = FWPend.mount(document.querySelector('#box'), {
     F, fs,                      // Firestore-Modul und Datenbank
     who: () => 'Rolle (Name)',  // Autor
     log: text => …,             // Eintrag ins Journal
     may: () => true,            // darf eintragen / abhaken (Rechte der App)
     countEl: el,                // optional: Zähler «2 offen» im Titel
     scrollCls: 'wgb'            // optional: Klasse für die Liste (Einsatzleiter: scrollt im Feld)
   });
   P.open(journalId, { closed }); P.closed(true|false); P.offen() → [..]; P.text() → ['Was (Wer) bis 18:05', …]; P.stop() */
(function () {
  'use strict';
  const BIS = [0, 5, 10, 15, 30, 60];
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const lab = p => p.txt + (p.wer ? ' (' + p.wer + ')' : '');
  const FAELLIG = 30 * 60000;   // so lange gelb, danach rot
  const rot = p => !p.done && p.bis && p.bis + FAELLIG < Date.now();
  const gelb = p => !p.done && p.bis && p.bis <= Date.now() && !rot(p);
  const bisT = n => n ? Date.now() + n * 60000 : null;
  // Eigene Uhrzeit «19:30»: heute; ist sie schon vorbei, dann morgen
  const uhr = v => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); if (!m) return null; const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); };
  const morgen = t => { const a = new Date(t), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); const n = Math.round((a - b) / 864e5); return n === 1 ? ' (morgen)' : n > 1 ? ' (' + a.getDate() + '.' + (a.getMonth() + 1) + '.)' : ''; };
  const hmB = t => hm(t) + morgen(t);
  const chip = (n, on, dis) => `<button type="button" data-n="${n}" class="${on ? 'on' : ''}"${dis ? ' disabled' : ''}>${n ? n + "'" : 'ohne Zeit'}</button>`;

  const CSS = `
.fwpz{display:flex;flex-direction:column;min-height:0;flex:1 1 auto}
.fwpz-l{display:flex;flex-direction:column}
.fwpz-l .fwpz-e{padding:8px;text-align:center;color:var(--mute,#5b6166);margin:0;font-size:14px}
.fwpz-r{display:flex;align-items:stretch;border-bottom:1px solid var(--line,#d8d4ce)}
.fwpz-r.rot{background:color-mix(in srgb,var(--red,#c8102e) 9%,transparent);box-shadow:inset 0 0 0 2px var(--red,#c8102e)}
.fwpz-r .c{flex:none;width:40px;min-height:40px;padding:0;border:0;background:transparent;display:grid;place-items:center}
.fwpz-r .c i{width:22px;height:22px;border:2px solid var(--mute,#5b6166);border-radius:6px;display:grid;place-items:center;font-style:normal;font-size:14px;color:#fff}
.fwpz-r.rot .c i{border-color:var(--red,#c8102e)}
.fwpz-r.gelb{background:color-mix(in srgb,var(--warn,#f2b705) 18%,transparent);box-shadow:inset 0 0 0 2px var(--warn,#f2b705)}
.fwpz-r.gelb .c i{border-color:var(--or,#d96c00)}.fwpz-r.gelb .x small b{color:var(--or,#d96c00)}
.fwpz-r.ok .c i{background:var(--ok,#1d7a46);border-color:var(--ok,#1d7a46)}
.fwpz-r .x{flex:1;display:flex;align-items:baseline;gap:8px;text-align:left;border:0;background:transparent;padding:6px 6px 6px 0;min-height:40px;font:600 15px/1.25 Barlow,sans-serif;color:inherit;min-width:0}
.fwpz-r .x>span{flex:1;min-width:0}.fwpz-r .x em{font-style:normal;font-weight:500;font-size:13px;color:var(--mute,#5b6166)}
.fwpz-r .x small{flex:none;font-size:12.5px;font-weight:600;color:var(--mute,#5b6166);white-space:nowrap}
.fwpz-r.rot .x small b{color:var(--red,#c8102e)}
.fwpz-r.ok .x{color:var(--mute,#5b6166);font-weight:500}.fwpz-r.ok .x>span{text-decoration:line-through}
.fwpz-d>summary{cursor:pointer;color:var(--mute,#5b6166);font-weight:600;font-size:14px;padding:6px 2px;list-style:none}
.fwpz-d>summary::-webkit-details-marker{display:none}.fwpz-d>summary::before{content:"▸ "}.fwpz-d[open]>summary::before{content:"▾ "}
.fwpz-d>summary{font-size:13px;padding:4px 2px}
.fwpz-in{flex:none;margin-top:6px}
.fwpz-q{display:flex;gap:6px}.fwpz-q input{flex:1;margin:0;min-height:38px;padding:6px 10px}.fwpz-q button{flex:none}.fwpz-q .fwpz-a{width:44px;min-height:38px;padding:0;font-size:24px;line-height:1}
.fwpz-o{display:flex;gap:6px;margin-top:6px;align-items:center;flex-wrap:wrap}
.fwpz-o input{flex:1 1 130px;margin:0;min-height:40px;padding:6px 10px}
.fwpz-ch{display:flex;flex-wrap:wrap;gap:6px}
.fwpz-ch button{min-height:40px;padding:4px 10px;border-radius:999px}
.fwpz-u,.fwpz-dlg label.fwpz-u{display:flex;white-space:nowrap;align-items:center;gap:6px;font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin:0}
.fwpz-u input{width:auto;min-width:112px;min-height:40px;margin:0;padding:4px 8px}
.fwpz-u.on input{border:2px solid var(--c,#44546a);font-weight:700;color:var(--ink,#16181a)}
.fwpz-u em{font-style:normal;color:var(--ink,#16181a)}
.fwpz-ch button.on{background:var(--c,#44546a);border-color:var(--c,#44546a);color:#fff}
.fwpz-n{font:700 13px Barlow,sans-serif;padding:3px 9px;border-radius:999px;background:var(--field,#f7f6f4);border:1px solid var(--line,#d8d4ce);color:var(--mute,#5b6166);vertical-align:middle}
.fwpz-n:not(.rot){background:none;border-color:transparent;padding:0;font-size:14px;white-space:nowrap;color:var(--red,#c8102e)}.fwpz-n.ok:not(.rot){color:var(--ok,#1d7a46)}
.fwpz-n.rot{background:var(--red,#c8102e);border-color:var(--red,#c8102e);color:#fff}
.fwpz-dlg{border:0;border-radius:14px;padding:18px;width:min(460px,92vw);background:var(--card,#fff);color:var(--ink,#16181a);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.fwpz-dlg::backdrop{background:rgba(0,0,0,.55)}
.fwpz-dlg h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;margin:0 0 10px}
.fwpz-dlg label{display:block;font-size:14px;font-weight:600;color:var(--mute,#5b6166);margin-bottom:12px}
.fwpz-dlg .sec{font:700 13px Barlow,sans-serif;letter-spacing:.06em;color:var(--mute,#5b6166);margin:4px 0 8px}
.fwpz-dlg .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}
.fwpz-dlg .del{color:var(--red,#c8102e);margin-right:auto}
.fwpz.zu .fwpz-in{display:none}
.fwpz:not(.tipp) .fwpz-o{display:none}`;
  let cssDone = false;
  const addCss = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

  function mount(root, o) {
    addCss();
    const { F, fs } = o;
    let jid = null, unsub = null, L = [], zu = false, bis = 0, bisAbs = null, openDone = false, geladen = false, cur = null, eBis, eAbs = null;
    root.classList.add('fwpz');
    root.innerHTML = `<div class="fwpz-l ${o.scrollCls || ''}"></div>
      <div class="fwpz-in"><div class="fwpz-q"><input class="fwpz-t" placeholder="Pendenz eintragen …" autocomplete="off" enterkeyhint="done" maxlength="300" aria-label="Neue Pendenz"><button type="button" class="pri fwpz-a" title="Pendenz hinzufügen" aria-label="Pendenz hinzufügen">+</button></div>
        <div class="fwpz-o"><input class="fwpz-w" placeholder="Wer (optional)" autocomplete="off" maxlength="80" aria-label="Wer erledigt die Pendenz"><div class="fwpz-ch fwpz-b" aria-label="Bis wann"></div><label class="fwpz-u">oder Uhrzeit <input type="time" class="fwpz-ut" aria-label="Bis Uhrzeit"><em></em></label></div></div>`;
    const dlg = document.createElement('dialog'); dlg.className = 'fwpz-dlg';
    dlg.innerHTML = `<form method="dialog"><h3>Pendenz</h3>
      <label>Was<input name="txt" autocomplete="off" required maxlength="300"></label>
      <label>Wer<input name="wer" class="fwpz-w2" autocomplete="off" placeholder="optional" maxlength="80"></label>
      <div class="sec">BIS WANN</div><div class="fwpz-ch fwpz-eb"></div><label class="fwpz-u" style="margin-top:8px">oder Uhrzeit <input type="time" class="fwpz-et" aria-label="Bis Uhrzeit"><em></em></label>
      <p class="fwpz-info" style="font-size:14px;margin:10px 0 0;color:var(--mute,#5b6166)"></p>
      <div class="bt"><button type="button" class="del">Löschen</button><button value="cancel" formnovalidate>Abbrechen</button><button class="pri" value="ok">Speichern</button></div></form>`;
    document.body.appendChild(dlg);
    const q = s => root.querySelector(s), lst = q('.fwpz-l'), tIn = q('.fwpz-t'), wIn = q('.fwpz-w');
    if (window.FWStamm) FWStamm.vorschlaege([wIn, dlg.querySelector('.fwpz-w2')].map(e => { e.id = e.id || 'fwpz' + uid(); return '#' + e.id; }));

    const may = () => !o.may || o.may();
    const no = () => { if (o.msg) o.msg('Das darf deine Rolle nicht.'); };
    const ref = id => F.doc(fs, 'journale', jid, 'pendenzen', id);
    const put = p => F.setDoc(ref(p.id), { ...p, upd: Date.now() }).catch(e => o.fail && o.fail(e));
    const offen = () => L.filter(p => !p.done).sort((a, b) => (a.bis || Infinity) - (b.bis || Infinity) || a.t - b.t);
    const wann = p => { if (!p.bis) return ''; const m = Math.round((p.bis - Date.now()) / 60000);
      return m < 0 || p.bis <= Date.now() ? `<b>${rot(p) ? 'über' : ''}fällig seit ${m <= -60 ? Math.floor(-m / 60) + ' Std. ' + (-m % 60) : Math.max(0, -m)} Min.</b> (bis ${hmB(p.bis)})` : `bis ${hmB(p.bis)} · noch ${m >= 60 ? Math.floor(m / 60) + ' Std. ' + (m % 60) : m} Min.`; };
    const row = p => `<div class="fwpz-r${rot(p) ? ' rot' : gelb(p) ? ' gelb' : ''}${p.done ? ' ok' : ''}" data-pz="${esc(p.id)}"><button type="button" class="c" data-a="tick" aria-label="${p.done ? 'wieder öffnen' : 'erledigt'}"><i>${p.done ? '✓' : ''}</i></button>
      <button type="button" class="x" data-a="edit" title="${esc(p.done ? `erledigt ${hm(p.done.t)}${p.done.by ? ' · ' + p.done.by : ''}` : [p.wer || '', wann(p).replace(/<[^>]+>/g, ''), 'eingetragen ' + hm(p.t)].filter(Boolean).join(' · '))}"><span>${esc(p.txt)}${p.wer ? ` <em>${esc(p.wer)}</em>` : ''}</span><small>${kz(p)}</small></button></div>`;
    // kurz rechts (Bastian 2026-12-23 «schlanker»): überfällig rot «seit 6 Std.», mit Frist «bis 10:55», sonst Eintragezeit
    function kz(p) { if (p.done) return '✓ ' + hm(p.done.t); if (!p.bis) return hm(p.t); const m = Math.round((p.bis - Date.now()) / 60000);
      return rot(p) ? `<b>seit ${m <= -60 ? Math.floor(-m / 60) + ' Std.' : -m + ' Min.'}</b>` : gelb(p) ? `<b>fällig ${hmB(p.bis)}</b>` : 'bis ' + hmB(p.bis); }
    function render() {
      const of = offen(), r = of.filter(rot), done = L.filter(p => p.done).sort((a, b) => b.done.t - a.done.t);
      if (o.countEl) { o.countEl.textContent = (r.length ? r.length + ' überfällig · ' : '') + of.length + ' offen'; o.countEl.hidden = !jid || !geladen; o.countEl.classList.toggle('ok', !of.length);   // immer eine Zahl, auch «0 offen» (Bastian 2026-12-29)
        o.countEl.classList.add('fwpz-n'); o.countEl.classList.toggle('rot', r.length > 0); }
      lst.innerHTML = ([...r, ...of.filter(p => !rot(p))].map(row).join('') || '<p class="fwpz-e">Keine offenen Pendenzen.</p>')
        + (done.length ? `<details class="fwpz-d"${openDone ? ' open' : ''}><summary>Erledigt (${done.length})</summary>${done.map(row).join('')}</details>` : '');
      root.classList.toggle('zu', zu || !may());
      q('.fwpz-b').innerHTML = BIS.map(n => chip(n, bisAbs == null && bis === n)).join('');
      uSet(q('.fwpz-u'), bisAbs);
      if (o.onChange) o.onChange(api);
    }
    lst.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('fwpz-d')) openDone = e.target.open; }, true);
    // Uhrzeit-Feld: markiert, mit «heute/morgen»; Schnellwahl löscht die Uhrzeit
    function uSet(l, abs) { const i = l.querySelector('input'); if (abs == null) i.value = ''; l.classList.toggle('on', abs != null); l.querySelector('em').textContent = abs != null ? (morgen(abs) ? 'morgen' : 'heute') : ''; }
    q('.fwpz-b').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { bis = +b.dataset.n; bisAbs = null; render(); } });
    q('.fwpz-ut').addEventListener('change', e => { bisAbs = uhr(e.target.value); render(); });
    function add() {
      const txt = tIn.value.trim(); if (!txt || !jid || zu) return; if (!may()) return no();
      const p = { id: uid(), txt: txt.slice(0, 300), wer: wIn.value.trim().slice(0, 80), bis: bisAbs != null ? bisAbs : bisT(bis), t: Date.now(), by: o.who(), done: null };
      put(p); o.log(`Pendenz: ${lab(p)}${p.bis ? ' · bis ' + hmB(p.bis) : ''}`);
      L = [...L.filter(x => x.id !== p.id), p]; tIn.value = ''; wIn.value = ''; bis = 0; bisAbs = null; tipp(); render();
      if (o.msg) o.msg('Pendenz eingetragen ✓');
    }
    q('.fwpz-a').onclick = add; tIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    // Wer und Bis-wann erst zeigen, wenn etwas eingetippt ist (spart Platz im Feld)
    const tipp = () => root.classList.toggle('tipp', !!tIn.value.trim() || !!wIn.value.trim());
    tIn.addEventListener('input', tipp); wIn.addEventListener('input', tipp);
    lst.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'), r = b && b.closest('[data-pz]'); if (!r) return;
      const p = L.find(x => x.id === r.dataset.pz); if (!p) return;
      if (zu) return o.msg && o.msg('Abgeschlossen – nur noch ansehen.');
      if (!may()) return no();
      if (b.dataset.a === 'tick') {
        if (p.done) { if (!confirm(`Pendenz «${p.txt}» wieder öffnen?`)) return; put({ ...p, done: null }); o.log(`Pendenz wieder offen: ${lab(p)}`); }
        else { put({ ...p, done: { t: Date.now(), by: o.who() } }); o.log(`Pendenz erledigt: ${lab(p)}`); if (o.msg) o.msg('Erledigt ✓'); }
        return;
      }
      cur = p; eBis = undefined; eAbs = null; const f = dlg.querySelector('form'); f.txt.value = p.txt; f.wer.value = p.wer || '';
      dlg.querySelector('.fwpz-info').textContent = `Eingetragen ${hm(p.t)}${p.by ? ' von ' + p.by : ''}${p.bis ? ' · bis ' + hmB(p.bis) : ''}${p.done ? ' · erledigt ' + hm(p.done.t) : ''}`;
      renderE(); dlg.showModal();
    });
    const renderE = () => { dlg.querySelector('.fwpz-eb').innerHTML = `<button type="button" data-n="-1" class="${eBis === undefined && eAbs == null ? 'on' : ''}">unverändert</button>` + BIS.map(n => chip(n, eAbs == null && eBis === n)).join(''); uSet(dlg.querySelector('.fwpz-u'), eAbs); };
    dlg.querySelector('.fwpz-eb').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { eBis = +b.dataset.n < 0 ? undefined : +b.dataset.n; eAbs = null; renderE(); } });
    dlg.querySelector('.fwpz-et').addEventListener('change', e => { eAbs = uhr(e.target.value); renderE(); });
    dlg.querySelector('.del').onclick = () => {
      const p = cur; if (!p || !confirm(`Pendenz «${p.txt}» löschen?`)) return; dlg.close();
      F.deleteDoc(ref(p.id)).catch(e => o.fail && o.fail(e)); o.log(`Pendenz gelöscht: ${lab(p)}`);
    };
    dlg.addEventListener('close', () => {
      const p = cur; cur = null; if (dlg.returnValue !== 'ok' || !p || !jid) return;
      const f = dlg.querySelector('form'), txt = f.txt.value.trim().slice(0, 300), wer = f.wer.value.trim().slice(0, 80), b = eAbs != null ? eAbs : eBis === undefined ? p.bis : bisT(eBis);
      if (!txt || (txt === p.txt && wer === (p.wer || '') && b === p.bis)) return;
      const n = { ...p, txt, wer, bis: b }; put(n); o.log(`Pendenz geändert: ${lab(n)}${b ? ' · bis ' + hmB(b) : ''}`);
    });
    const timer = setInterval(() => { if (L.length) render(); }, 20000);

    const api = {
      open(id, st) {
        if (st) zu = !!st.closed;
        if (id === jid) return render();
        if (unsub) unsub(); unsub = null; jid = id; L = []; geladen = false; render();
        if (!id) return;
        unsub = F.onSnapshot(F.collection(fs, 'journale', id, 'pendenzen'), qq => { geladen = true; L = qq.docs.map(d => d.data()).filter(p => p && p.id && p.txt); render(); }, e => o.fail && o.fail(e));
      },
      closed(v) { if (zu !== !!v) { zu = !!v; render(); } },
      render,
      offen,
      alle: () => L.slice(),
      text: () => offen().map(p => lab(p) + (p.bis ? ' bis ' + hmB(p.bis) : '')),
      stop() { if (unsub) unsub(); unsub = null; clearInterval(timer); dlg.remove(); }
    };
    render();
    return api;
  }
  window.FWPend = { mount, label: lab, FAELLIG };
})();
