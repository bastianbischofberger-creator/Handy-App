/* Fahrtenbuch: Fragen beim Erfassen als Ablauf (Flussdiagramm) – Bastian 2026-12-28.
   Gemeinsames Bauteil für die App Fahrtenbuch (⚙ Einstellungen, Recht «fragen») und die Kachel Einstellungen › Apps › Fahrtenbuch.
   Gespeichert in config/fahrtenbuch { fragen, maxKm, maxLiter } und als Kopie in jedem QR-Code (fb_codes), weil das Handy ohne Login
   nur fb_codes lesen darf. Eine Frage: { id, text, art: 'jn' | 'zahl' | 'text', einheit, pflicht, key, ja: [...], nein: [...] }.
   Bei «Ja»/«Nein» erscheinen die Fragen der jeweiligen Liste (beliebig tief). key = feste Frage, die die Statistik braucht:
   fahrtart (Auswahl, Antwort in antworten.fahrtart.a), tank (getankt?) + liter (Literzahl, Grenze «Rückfrage ab Liter») dürfen nicht gelöscht werden; aussen/innen schon.
   Antworten: getankt/Liter/aussen/innen in den festen Feldern der Fahrt, alle anderen in fahrt.antworten { id: { f: Fragetext, a } } –
   so bleiben sie auch nach dem Löschen einer Frage lesbar. */
(function () {
  const FAHRTART = () => ({ id: 'fahrtart', key: 'fahrtart', text: 'Art der Fahrt?', art: 'wahl', optionen: ['Einsatzfahrt', 'Übungsfahrt', 'Andere Fahrt'], pflicht: true, ja: [], nein: [] });
  const DEFAULT = () => [
    FAHRTART(),
    { id: 'tank', key: 'tank', text: 'Getankt?', art: 'jn', pflicht: true, ja: [{ id: 'liter', key: 'liter', text: 'Wie viel Liter?', art: 'zahl', einheit: 'Liter', pflicht: true, ja: [], nein: [] }], nein: [] },
    { id: 'aussen', key: 'aussen', text: 'Aussen gereinigt?', art: 'jn', pflicht: true, ja: [], nein: [] },
    { id: 'innen', key: 'innen', text: 'Innen gereinigt?', art: 'jn', pflicht: true, ja: [], nein: [] }
  ];
  const ARTEN = { jn: 'Ja / Nein', wahl: 'Auswahl', zahl: 'Zahl', text: 'Text' };
  const MAXKM0 = 500, MAXL0 = 300, MAXN = 40;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nid = () => 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = x => JSON.parse(JSON.stringify(x));

  // Aufräumen: nur gültige Felder, feste Fragen vorhanden (tank mit liter unter «Ja»)
  function norm(list) {
    const seen = new Set();
    const one = q => {
      if (!q || typeof q !== 'object') return null;
      const id = String(q.id || nid()).slice(0, 40); if (seen.has(id)) return null; seen.add(id);
      const art = ARTEN[q.art] ? q.art : 'jn';
      const r = { id, text: String(q.text || '').slice(0, 120), art, pflicht: q.pflicht !== false, ja: [], nein: [] };
      if (q.key) r.key = String(q.key);
      if (art === 'zahl') r.einheit = String(q.einheit || '').slice(0, 20);
      if (art === 'wahl') r.optionen = (Array.isArray(q.optionen) ? q.optionen : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 12);
      if (art === 'jn') { r.ja = (q.ja || []).map(one).filter(Boolean); r.nein = (q.nein || []).map(one).filter(Boolean); }
      return r;
    };
    let l = Array.isArray(list) && list.length ? list.map(one).filter(Boolean) : DEFAULT();
    const all = alle(l);
    if (!all.some(q => q.key === 'tank')) l.unshift(DEFAULT()[0]);
    else if (!alle(l).some(q => q.key === 'liter')) { const t = alle(l).find(q => q.key === 'tank'); t.art = 'jn'; t.ja.unshift(DEFAULT()[0].ja[0]); }
    // Art der Fahrt (Bastian 2026-12-28): feste Frage, Kennung «fahrtart» bleibt immer gleich (Auswertung/Export)
    if (!alle(l).some(q => q.key === 'fahrtart')) l.unshift(FAHRTART());
    for (const q of alle(l)) if (q.key === 'fahrtart') { q.art = 'wahl'; if (!q.optionen || q.optionen.length < 2) q.optionen = FAHRTART().optionen; }
    for (const q of alle(l)) if (q.key === 'tank') q.art = 'jn'; else if (q.key === 'liter') { q.art = 'zahl'; q.einheit = q.einheit || 'Liter'; } else if (q.key === 'aussen' || q.key === 'innen') q.art = 'jn';
    return l;
  }
  const alle = (l, out = []) => { for (const q of l || []) { out.push(q); alle(q.ja, out); alle(q.nein, out); } return out; };
  const zahl = (v, d) => Number.isFinite(+v) && +v > 0 ? +v : d;
  const cfg = d => ({ fragen: norm(d && d.fragen), maxKm: zahl(d && d.maxKm, MAXKM0), maxLiter: zahl(d && d.maxLiter, MAXL0) });

  /* ---------- Handy: Fragen zeigen, Antworten einsammeln ---------- */
  // box: Container; start: Nummer der ersten Frage. Gibt { pruefen(): Fehlertext | '', werte(): {...} , reset() } zurück.
  function formular(box, fragen, start, opts = {}) {
    const A = {};
    const zeile = (q, nr) => `<div class="q fbq" data-q="${esc(q.id)}"><b>${nr ? nr + ' · ' : ''}${esc(q.text)}${q.pflicht ? '' : ' <span class="mute">(freiwillig)</span>'}</b>${feld(q)}
      ${q.art === 'jn' ? `<div class="fbj" data-zw="ja" hidden>${q.ja.map(c => zeile(c, '')).join('')}</div><div class="fbj" data-zw="nein" hidden>${q.nein.map(c => zeile(c, '')).join('')}</div>` : ''}</div>`;
    const feld = q => q.art === 'wahl' ? `<div class="yn" data-fwa="${esc(q.id)}" style="grid-template-columns:1fr">${(q.optionen || []).map(o => `<button type="button" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
      : q.art === 'jn' ? `<div class="yn" data-fyn="${esc(q.id)}"><button type="button" data-v="1">Ja</button><button type="button" data-v="0">Nein</button></div>`
      : q.art === 'zahl' ? `<div class="unit"><input data-fin="${esc(q.id)}" type="text" inputmode="decimal" maxlength="9" placeholder="${q.key === 'liter' ? 'z. B. 48,5' : ''}"><span>${esc(q.einheit || '')}</span></div>${q.key === 'liter' && opts.literRueck || ''}`
      : `<textarea data-fin="${esc(q.id)}" maxlength="300"></textarea>`;
    box.innerHTML = fragen.map((q, i) => zeile(q, start + i)).join('');
    box.querySelectorAll('.fbq .fbq').forEach(x => { x.style.margin = '10px 0 0'; x.style.borderStyle = 'dashed'; });
    box.addEventListener('click', e => {
      const w = e.target.closest('[data-fwa] button');
      if (w) { A[w.parentNode.dataset.fwa] = w.dataset.o; for (const x of w.parentNode.children) x.classList.toggle('on', x === w); return; }
      const b = e.target.closest('[data-fyn] button'); if (!b) return;
      const g = b.parentNode, id = g.dataset.fyn, ja = b.dataset.v === '1'; A[id] = ja;
      for (const x of g.children) x.classList.toggle('on', x === b);
      const q = g.closest('[data-q]');
      q.querySelector(':scope > [data-zw="ja"]').hidden = !ja; q.querySelector(':scope > [data-zw="nein"]').hidden = ja;
      const first = q.querySelector(`:scope > [data-zw="${ja ? 'ja' : 'nein'}"] input, :scope > [data-zw="${ja ? 'ja' : 'nein'}"] textarea`);
      if (first && !first.value) first.focus();
    });
    // nur die Fragen des gewählten Weges
    const weg = (l, out = []) => { for (const q of l) { out.push(q); if (q.art === 'jn' && A[q.id] !== undefined) weg(A[q.id] ? q.ja : q.nein, out); } return out; };
    const wert = q => { const el = box.querySelector(`[data-fin="${CSS.escape(q.id)}"]`); return el ? el.value.trim() : ''; };
    return {
      el: id => box.querySelector(`[data-fin="${CSS.escape(id)}"]`),
      pruefen() {
        for (const q of weg(fragen)) {
          if (q.art === 'jn') { if (A[q.id] === undefined && q.pflicht) return { q, t: `Bitte «${q.text}» mit Ja oder Nein beantworten.` }; continue; }
          if (q.art === 'wahl') { if (A[q.id] === undefined && q.pflicht) return { q, t: `Bitte bei «${q.text}» eine Auswahl antippen.` }; continue; }
          const v = wert(q);
          if (!v) { if (q.pflicht) return { q, t: `Bitte «${q.text}» ausfüllen.` }; continue; }
          if (q.art === 'zahl') { const n = parseFloat(v.replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 1e7) return { q, t: `Bitte bei «${q.text}» eine Zahl eintragen.` }; }
        }
        return null;
      },
      // { tank, liter, aussen, innen, antworten }
      werte() {
        const r = { tank: false, liter: 0, aussen: false, innen: false, antworten: {} };
        for (const q of weg(fragen)) {
          let a = q.art === 'jn' || q.art === 'wahl' ? A[q.id] : wert(q);
          if (a === undefined || a === '') continue;
          if (q.art === 'zahl') a = Math.round(parseFloat(String(a).replace(',', '.')) * 100) / 100;
          if (q.key === 'tank') r.tank = !!a; else if (q.key === 'liter') r.liter = a; else if (q.key === 'aussen') r.aussen = !!a; else if (q.key === 'innen') r.innen = !!a;
          else r.antworten[q.id] = { f: q.text.slice(0, 120), a: typeof a === 'string' ? a.slice(0, 300) : a, ...(q.einheit ? { e: q.einheit.slice(0, 20) } : {}) };
        }
        if (!r.tank) r.liter = 0;
        return r;
      },
      reset() { for (const k of Object.keys(A)) delete A[k]; box.querySelectorAll('.on').forEach(b => b.classList.remove('on')); box.querySelectorAll('[data-zw]').forEach(x => x.hidden = true); box.querySelectorAll('[data-fin]').forEach(x => x.value = ''); }
    };
  }
  // Antworten als kurzer Text (Liste, CSV, Ersatz falls die Regel «antworten» noch nicht kennt)
  const text = ant => Object.values(ant || {}).map(x => `${x.f} ${x.a === true ? 'Ja' : x.a === false ? 'Nein' : x.a}${x.e ? ' ' + x.e : ''}`).join(' · ');

  /* ---------- Bearbeiten (Flussdiagramm) ---------- */
  const CSS_ = `.fbf{--fl:var(--line,#d8d4ce)}.fbf .fl{display:grid;gap:0;justify-items:stretch}
.fbf .nd{border:2px solid var(--fl);border-radius:10px;padding:8px 10px;background:var(--card,#fff)}.fbf .nd.fix{background:var(--field,#f4f3f1);border-style:dashed}
.fbf .nd.key{border-color:#2e6b3e}.fbf .ar{text-align:center;color:var(--mute,#666);line-height:1;font-size:18px;margin:2px 0}
.fbf .nh{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.fbf .nh input[type=text]{flex:1 1 180px;min-height:40px;font-size:16px}
.fbf .nh select,.fbf .nh .eh{min-height:40px;font-size:15px;width:auto}.fbf .nh .eh{width:90px}.fbf .nh label{display:flex;gap:4px;align-items:center;font-size:14px;margin:0}
.fbf .ib{min-height:38px;min-width:38px;padding:0 8px;font-size:15px}.fbf .br{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}
.fbf .bc{border:2px solid var(--fl);border-radius:10px;padding:6px}.fbf .bc.ja{border-color:#1d7a46}.fbf .bc.nein{border-color:#b3541e}
.fbf .bl{font-weight:700;font-size:14px;margin:0 0 4px}.fbf .bc.ja .bl{color:#1d7a46}.fbf .bc.nein .bl{color:#b3541e}
.fbf .add{width:100%;min-height:38px;font-size:15px;border-style:dashed;margin-top:4px}.fbf .lk{font-size:12.5px;color:#2e6b3e;font-weight:600}
@media (max-width:640px){.fbf .br{grid-template-columns:1fr}}
.fbf .gr{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media (max-width:640px){.fbf .gr{grid-template-columns:1fr}}`;
  function editor(el, o) {
    // o: { F, fs, darf: bool, who: () => string, msg: t => void }
    const { F, fs } = o; let D = null, dirty = false, unsub = null;
    if (!document.getElementById('fbfCss')) { const s = document.createElement('style'); s.id = 'fbfCss'; s.textContent = CSS_; document.head.appendChild(s); }
    el.classList.add('fbf');
    const find = (l, id, par = null, zw = '') => { for (let i = 0; i < l.length; i++) { const q = l[i]; if (q.id === id) return { q, l, i, par, zw }; const r = find(q.ja, id, q, 'ja') || find(q.nein, id, q, 'nein'); if (r) return r; } return null; };
    const ro = !o.darf ? ' disabled' : '';
    const node = q => {
      const fest = q.key === 'tank' || q.key === 'liter' || q.key === 'fahrtart';
      return `<div class="nd${q.key ? ' key' : ''}" data-id="${esc(q.id)}"><div class="nh">
        <input type="text" data-k="text" value="${esc(q.text)}" maxlength="120" placeholder="Frage" aria-label="Frage"${ro}>
        <select data-k="art"${fest || q.key ? ' disabled' : ro}>${Object.entries(ARTEN).map(([k, v]) => `<option value="${k}"${q.art === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
        ${q.art === 'wahl' ? `<input type="text" data-k="optionen" value="${esc((q.optionen || []).join(', '))}" maxlength="400" placeholder="Auswahl, mit Komma getrennt" aria-label="Auswahl"${ro} style="flex:1 1 100%">` : ''}
        ${q.art === 'zahl' ? `<input class="eh" type="text" data-k="einheit" value="${esc(q.einheit || '')}" maxlength="20" placeholder="Einheit"${ro}>` : ''}
        <label><input type="checkbox" data-k="pflicht"${q.pflicht ? ' checked' : ''}${q.key === 'liter' ? ' disabled' : ro}> Pflicht</label>
        ${o.darf ? `<button type="button" class="ib" data-mv="-1" title="Nach oben">↑</button><button type="button" class="ib" data-mv="1" title="Nach unten">↓</button>${fest ? '' : '<button type="button" class="ib danger" data-del title="Frage löschen">✕</button>'}` : ''}</div>
        ${q.key === 'fahrtart' ? '<div class="lk">Für Auswertung und Export: nicht löschbar, Auswahl änderbar</div>' : q.key === 'tank' ? '<div class="lk">Für Statistik und Verbrauch: nicht löschbar</div>' : q.key === 'liter' ? '<div class="lk">Literzahl: Statistik, Verbrauch und Rückfrage ab der Liter-Grenze</div>' : ''}
        ${q.art === 'jn' ? `<div class="br">${['ja', 'nein'].map(z => `<div class="bc ${z}"><p class="bl">Bei «${z === 'ja' ? 'Ja' : 'Nein'}» ↓</p>${q[z].map(node).join('<div class="ar">↓</div>')}${o.darf ? `<button type="button" class="add" data-add="${z}">+ Frage bei «${z === 'ja' ? 'Ja' : 'Nein'}»</button>` : ''}${!q[z].length && !o.darf ? '<p class="mute" style="margin:0;font-size:14px">weiter</p>' : ''}</div>`).join('')}</div>` : ''}</div>`;
    };
    function draw() {
      if (!D) { el.innerHTML = '<p class="mute">Lädt …</p>'; return; }
      el.innerHTML = `<div class="gr">
          <label>Rückfrage ab so vielen Kilometern seit der letzten Fahrt<input name="fbKm" type="number" inputmode="numeric" min="1" max="100000" step="1" value="${D.maxKm}"${ro}></label>
          <label>Rückfrage ab so vielen Litern getankt<input name="fbL" type="number" inputmode="numeric" min="1" max="1000" step="1" value="${D.maxLiter}"${ro}></label></div>
        <p class="mute" style="font-size:14px;margin:0 0 12px">Liegt eine Eingabe darüber (oder der Km-Stand tiefer als der letzte), fragt das Handy «Ist dein Eintrag korrekt?». Der erlaubte Bereich wird nie angezeigt. Standard ${MAXKM0} km und ${MAXL0} Liter.</p>
        <p style="font-weight:700;margin:0 0 6px">Ablauf beim Erfassen einer Fahrt</p>
        <div class="fl">
          <div class="nd fix">Start: QR-Code scannen › Fahrt erfassen</div><div class="ar">↓</div>
          <div class="nd fix">Wer ist gefahren? (Namen aus den Grunddaten)</div><div class="ar">↓</div>
          <div class="nd fix">Kilometerstand am Ende der Fahrt</div><div class="ar">↓</div>
          ${D.fragen.map(node).join('<div class="ar">↓</div>')}
          ${o.darf ? '<button type="button" class="add" data-add="top">+ Neue Frage</button>' : ''}<div class="ar">↓</div>
          <div class="nd fix">Noch etwas zu melden? (freiwillig)</div><div class="ar">↓</div>
          <div class="nd fix">Fahrt speichern › Fertig</div>
        </div>
        <p class="err" data-err style="color:var(--red,#c8102e);font-weight:600"></p>
        ${o.darf ? `<div class="row" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button type="button" data-std>Standard wiederherstellen</button><button type="button" class="pri" data-save>Speichern</button></div>` : '<p class="mute">Deine Rolle darf die Fragen und Grenzen nicht ändern.</p>'}`;
    }
    const lesen = () => {
      if (!D) return;
      const k = el.querySelector('[name=fbKm]'), l = el.querySelector('[name=fbL]');
      if (k) D.maxKm = Math.round(+k.value); if (l) D.maxLiter = Math.round(+l.value);
    };
    el.addEventListener('input', e => {
      const t = e.target, nd = t.closest('[data-id]'); dirty = true;
      if (!nd || !t.dataset.k) return lesen();
      const f = find(D.fragen, nd.dataset.id); if (!f) return;
      if (t.dataset.k === 'pflicht') f.q.pflicht = t.checked; else if (t.dataset.k === 'art') { f.q.art = t.value; if (t.value === 'zahl') f.q.einheit = f.q.einheit || ''; if (t.value === 'wahl' && !f.q.optionen) f.q.optionen = []; draw(); }
      else if (t.dataset.k === 'optionen') f.q.optionen = t.value.split(',').map(x => x.trim()).filter(Boolean);
      else f.q[t.dataset.k] = t.value;
    });
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || !o.darf) return;
      const nd = b.closest('[data-id]'), f = nd && find(D.fragen, nd.dataset.id);
      if (b.dataset.add) {
        if (alle(D.fragen).length >= MAXN) return o.msg && o.msg(`Höchstens ${MAXN} Fragen.`);
        const q = { id: nid(), text: '', art: 'jn', pflicht: true, ja: [], nein: [] };
        (b.dataset.add === 'top' ? D.fragen : f.q[b.dataset.add]).push(q); dirty = true; draw();
        const inp = el.querySelector(`[data-id="${q.id}"] input[data-k=text]`); if (inp) inp.focus();
      } else if (b.dataset.mv && f) {
        const j = f.i + +b.dataset.mv; if (j < 0 || j >= f.l.length) return;
        [f.l[f.i], f.l[j]] = [f.l[j], f.l[f.i]]; dirty = true; draw();
      } else if (b.hasAttribute('data-del') && f) {
        const n = alle([f.q]).length - 1;
        if (!confirm(`Frage «${f.q.text || 'ohne Text'}» löschen?${n ? ` Auch ${n} Frage${n === 1 ? '' : 'n'} darunter werden gelöscht.` : ''} Bereits erfasste Antworten bleiben bei den Fahrten.`)) return;
        f.l.splice(f.i, 1); dirty = true; draw();
      } else if (b.hasAttribute('data-std')) {
        if (!confirm('Fragen auf den Standard zurücksetzen (Art der Fahrt, Getankt mit Liter, Aussen und Innen gereinigt)? Erst «Speichern» übernimmt es.')) return;
        D.fragen = DEFAULT(); dirty = true; draw();
      } else if (b.hasAttribute('data-save')) {
        lesen(); const err = el.querySelector('[data-err]'); err.textContent = '';
        if (!(D.maxKm >= 1 && D.maxKm <= 100000) || !(D.maxLiter >= 1 && D.maxLiter <= 1000)) return err.textContent = 'Bitte Kilometer (1–100 000) und Liter (1–1000) angeben.';
        const leer = alle(D.fragen).find(q => !q.text.trim()); if (leer) return err.textContent = 'Jede Frage braucht einen Text.';
        const ow = alle(D.fragen).find(q => q.art === 'wahl' && (q.optionen || []).length < 2); if (ow) return err.textContent = `«${ow.text}»: bitte mindestens zwei Auswahlen, mit Komma getrennt.`;
        const fr = norm(clone(D.fragen)), daten = { fragen: fr, maxKm: D.maxKm, maxLiter: D.maxLiter };
        b.disabled = true;
        try {
          await F.setDoc(F.doc(fs, 'config', 'fahrtenbuch'), { ...daten, upd: Date.now(), by: o.who ? o.who() : '' }, { merge: true });
          // Kopie in alle QR-Codes (Handy ohne Login)
          const q = await F.getDocs(F.collection(fs, 'fb_codes'));
          await Promise.all(q.docs.map(d => F.updateDoc(F.doc(fs, 'fb_codes', d.id), daten).catch(() => {})));
          dirty = false; o.msg && o.msg('Gespeichert – gilt ab sofort auf allen Handys.'); if (o.done) o.done();
        } catch (x) { err.textContent = x && x.code === 'permission-denied' ? 'Keine Berechtigung.' : 'Speichern fehlgeschlagen.'; }
        finally { b.disabled = false; }
      }
    });
    unsub = F.onSnapshot(F.doc(fs, 'config', 'fahrtenbuch'), d => { if (dirty) return; D = cfg(d.exists() ? d.data() : {}); draw(); }, () => { if (!D) { D = cfg({}); draw(); } });
    draw();
    return { stop() { if (unsub) unsub(); }, get dirty() { return dirty; } };
  }

  // Vergleich unabhängig von der Reihenfolge der Felder (Firestore liefert Felder sortiert)
  const stabil = x => Array.isArray(x) ? '[' + x.map(stabil).join(',') + ']' : x && typeof x === 'object' ? '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + stabil(x[k])).join(',') + '}' : JSON.stringify(x ?? null);
  const gleich = (a, b) => stabil(a) === stabil(b);
  window.FWFbFragen = { gleich, DEFAULT, norm, cfg, alle, formular, text, editor, MAXKM0, MAXL0 };
})();
