/* Namen zu den Funktionen – Bastian 2026-12-26.
   Mit dem Standardlogin steht im Journal nur die Funktion (z. B. «FU 1»). Die Führungsunterstützung ordnet im Lauf des Einsatzes
   jeder benutzten Funktion den Namen aus den Grunddaten zu: ein kompaktes Feld, eine Frage nach der anderen.
   Gespeichert im Journal des Einsatzes (journale/{id}):
     fktAktiv: { fid: { kurz, name, seit } }   – Funktionen, die im Einsatz auf einem Gerät gewählt sind (seit = seit wann dieses Gerät sie hat)
     fktNamen: { fid: [{ n, ab, t }] }          – Namen; ab = «seit» der Belegung. Wird eine Funktion übernommen (neues «seit»), fragt das Feld neu.
   Der Kopf des Journals (und das PDF) zeigt die Zuordnung: FWFkt.liste(doc) / FWFkt.zeile(x).
   Die App «Führungsstruktur» (Kachel «Führung mit Einsatzleiter») zeigt und ändert dieselben Namen über api.alle() / api.setze(id, name). */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const FRISCH = 12 * 60000;
  const def = () => { try { return window.FWZugriff && FWZugriff.fktListe ? FWZugriff.fktListe() : []; } catch (e) { return []; } };
  /* Atemschutz (Bastian 2026-12-30): zwei feste Zeilen, auch ohne Gerät mit dieser Funktion. Der Name gilt auch in der
     Atemschutz-App (einsaetze/{id}.asue / .aso). Ohne Atemschutz-Einsatz freiwillig (blinkt nicht, keine Pflicht vor dem Beenden). */
  const FEST = [{ id: 'x_asue', kurz: 'Atemschutzüberwacher', feld: 'asue' }, { id: 'x_aso', kurz: 'Atemschutzoffizier', feld: 'aso' }];
  const norm = s => String(s || '').toLowerCase().replace(/[\s.]/g, '');
  // Funktion eines Gemeinschaftslogins, die schon für Atemschutzoffizier bzw. -überwacher steht
  const atemArt = x => { const k = norm(x.kurz), n = norm(x.name);
    return k === 'asof' || n.includes('atemschutzoffizier') ? 'aso' : k.startsWith('asü') || k.startsWith('asue') || n.includes('atemschutzüberwach') ? 'asue' : ''; };

  // Alle Funktionen eines Einsatzes, sortiert wie im Organigramm
  function liste(doc) {
    const a = (doc && doc.fktAktiv) || {}, nm = (doc && doc.fktNamen) || {}, D = def();
    const ids = [...new Set([...Object.keys(a), ...Object.keys(nm)])];
    const pos = id => { const i = D.findIndex(f => f.id === id), k = FEST.findIndex(f => f.id === id); return i >= 0 ? i : k >= 0 ? 200 + k : 99; };
    return ids.sort((x, y) => pos(x) - pos(y)).map(id => {
      const d = D.find(f => f.id === id) || FEST.find(f => f.id === id) || {}, x = a[id] || {};
      return { id, kurz: x.kurz || d.kurz || id, name: x.name || d.name || '', seit: Number(x.seit) || 0,
        namen: (Array.isArray(nm[id]) ? nm[id] : []).filter(e => e && e.n).map(e => ({ n: String(e.n).slice(0, 60), ab: Number(e.ab) || 0, t: Number(e.t) || 0 })) };
    });
  }
  const istEl = x => x.id === 'el' || String(x.kurz || '').replace(/[\s.]/g, '').toUpperCase() === 'EL';
  const offen = x => { if (x.opt) return false; const l = x.namen[x.namen.length - 1]; return !l || (x.seit > 0 && l.ab < x.seit); };
  // «FU 1: Hans Muster» – bei Wechsel beide Namen mit Uhrzeit
  const zeile = x => x.kurz + ': ' + (x.namen.length ? x.namen.map(e => e.n + (x.namen.length > 1 && (e.ab || e.t) ? ' (ab ' + hm(e.ab || e.t) + ')' : '')).join(', ') : '–');

  function personen() {
    let d = null; try { d = JSON.parse(localStorage.getItem('fw-stammdaten') || 'null'); } catch (e) {}
    return (d && Array.isArray(d.personen) ? d.personen : []).map(p => ({ n: [p.vorname, p.name].filter(Boolean).join(' ').trim(), g: [p.grad, p.fkt].filter(Boolean).join(' · ') })).filter(p => p.n)
      .sort((a, b) => a.n.localeCompare(b.n, 'de'));
  }

  const CSS = `.fkb{display:flex;flex-direction:column;gap:8px;font-size:15px}.fkb .mute{color:var(--mute,#6b7178);font-size:13.5px;margin:0}
.fkq{border:2px solid #f2b705;border-radius:10px;padding:8px 10px;background:rgba(242,183,5,.08)}
.fkq .fkt{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.fkq .fkt b{font-size:16px}.fkq .fkt small{color:var(--mute,#6b7178);font-size:12.5px}
.fkq .fkr{display:flex;gap:6px;margin-top:6px}.fkq input{flex:1;min-width:0;min-height:40px;margin:0;font-size:15px}
.fkq button{min-height:40px;padding:4px 10px;white-space:nowrap}
.fks{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.fks button{min-height:34px;font-size:13.5px;padding:2px 9px;border-radius:999px}
.fks small{opacity:.65;margin-left:4px}
.fkl{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13.5px}
.fkN{font:700 12px/1 Barlow,sans-serif;background:#f2b705;color:#1a1a1a;border-radius:999px;padding:3px 8px;margin-left:6px;vertical-align:middle}
.fkl button{all:unset;cursor:pointer;color:inherit}.fkl b{font-weight:700}.fkl .of{color:#9a6a00;font-weight:700}
[data-feld].fktOffen>h2{animation:fktBl 2.4s ease-in-out infinite;border-radius:8px}
@keyframes fktBl{0%,100%{background:transparent}50%{background:rgba(242,183,5,.28)}}
@media (prefers-reduced-motion:reduce){[data-feld].fktOffen>h2{animation:none;background:rgba(242,183,5,.22)}}`;

  /* Feld im Einsatzleiter / FU. o: { F, fs, ensure() (Journal anlegen), onChange({ offen, alle, text }) }
     api.setKey(key, start) beim Wechsel des Einsatzes, api.zu = Einsatz beendet (nur lesen). */
  function mount(box, o) {
    if (!document.getElementById('fwFktCss')) { const s = document.createElement('style'); s.id = 'fwFktCss'; s.textContent = CSS; document.head.appendChild(s); }
    const S = { key: null, start: 0, doc: null, unsub: null, skip: new Set(), edit: null, q: '', zu: false, belegt: null, atem: null };
    const ref = () => o.F.doc(o.fs, 'journale', S.key);
    // Liste mit den festen Atemschutz-Zeilen (fehlen nur, wenn eine Funktion eines Gemeinschaftslogins schon dafür steht)
    const L = () => {
      const l = liste(S.doc).filter(x => !FEST.some(f => f.id === x.id)), A = S.atem, roh = liste(S.doc);
      if (!S.key) return l;
      for (const f of FEST) {
        const j = roh.find(x => x.id === f.id) || { id: f.id, kurz: f.kurz, name: '', seit: 0, namen: [] };
        if (!j.namen.length && l.some(x => atemArt(x) === f.feld)) continue;
        const m = A && String(A[f.feld] || '').trim();
        const namen = m && !j.namen.length ? [{ n: m.slice(0, 60), ab: 0, t: 0 }] : j.namen;
        // Pflicht nur für den Überwacher, sobald zum Einsatz eine Atemschutzüberwachung läuft
        l.push({ ...j, kurz: f.kurz, namen, opt: !(A && f.feld === 'asue'), fest: f.feld });
      }
      return l;
    };
    const frage = () => {
      const l = L();
      if (S.edit) { const x = l.find(y => y.id === S.edit); if (x) return x; S.edit = null; }
      return l.find(x => offen(x) && !S.skip.has(x.id + '|' + x.seit)) || null;
    };
    function render() {
      if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return renderVorschlag();
      const l = L(), f = S.zu ? null : frage(), nOff = l.filter(offen).length;
      if (!S.key) { box.innerHTML = '<p class="mute">Kein Einsatz offen.</p>'; return melde(); }
      if (!l.length) { box.innerHTML = '<p class="mute">Noch keine Funktion im Einsatz. Hier erscheinen die Funktionen der Gemeinschaftslogins (z. B. «FU 1»), damit du ihnen die Namen geben kannst.</p>'; return melde(); }
      let h = '';
      if (f) {
        const neu = f.namen.length && offen(f);
        h += `<div class="fkq"><div class="fkt"><b>Wer ist ${esc(f.kurz)}?</b><small>${esc(f.name)}${neu ? ' · neue Person seit ' + hm(f.seit) : ''}${nOff > 1 ? ' · ' + nOff + ' offen' : ''}</small></div>
          <div class="fkr"><input data-q placeholder="Vorname Name" value="${esc(S.edit && !offen(f) ? (f.namen[f.namen.length - 1] || {}).n || '' : S.q)}" autocomplete="off" maxlength="60" aria-label="Name für ${esc(f.kurz)}">
          <button type="button" class="pri" data-ok>OK</button><button type="button" data-skip title="Später fragen">${S.edit ? 'Abbrechen' : 'Später ›'}</button></div>
          <div class="fks" data-vs hidden></div></div>`;
      }
      h += `<ul class="fkl">${l.map(x => `<li><button type="button" data-ed="${esc(x.id)}" title="Name ändern"${S.zu ? ' disabled' : ''}><b>${esc(x.kurz)}:</b> ${x.opt && !x.namen.length ? '<span class="mute">–</span>' : offen(x) && !x.namen.length ? '<span class="of">noch offen</span>' : esc(zeile(x).slice(x.kurz.length + 2)) + (offen(x) ? ' <span class="of">· neu?</span>' : '')}</button></li>`).join('')}</ul>`;
      if (!f && !nOff) h = h.replace('<ul class="fkl">', '<ul class="fkl" style="opacity:.85">');
      box.innerHTML = `<div class="fkb">${h}</div>`;
      renderVorschlag(); melde();
    }
    function renderVorschlag() {
      const vs = box.querySelector('[data-vs]'), q = box.querySelector('[data-q]'); if (!vs || !q) return;
      const t = q.value.trim().toLowerCase(), P = personen();
      const hit = !t || P.some(p => p.n.toLowerCase() === t) ? [] : P.filter(p => (p.n + ' ' + p.g).toLowerCase().includes(t)).slice(0, 6);
      vs.innerHTML = hit.map(p => `<button type="button" data-p="${esc(p.n)}">${esc(p.n)}${p.g ? `<small>${esc(p.g)}</small>` : ''}</button>`).join(''); vs.hidden = !hit.length;
    }
    function melde() {
      const l = L().filter(x => !x.opt || x.namen.length), off = l.filter(offen);
      if (o.onChange) o.onChange({ offen: off.length, alle: l.length, text: off.length ? off.map(x => x.kurz).join(', ') + ' ohne Namen' : l.length ? 'Alle ' + l.length + ' mit Namen' : '' });
    }
    async function speichern(n) { const f = frage(); if (!f || S.zu) return; return speichernFuer(f, n); }
    async function speichernFuer(f, n) {
      if (!f || !n) return;
      const arr = f.namen.slice(), neu = { n: n.slice(0, 60), ab: f.seit || Date.now(), t: Date.now() };
      // gleiche Belegung: Name korrigieren statt anhängen
      if (arr.length && arr[arr.length - 1].ab === neu.ab) arr[arr.length - 1] = neu; else arr.push(neu);
      S.edit = null; S.q = ''; if (box.contains(document.activeElement)) document.activeElement.blur();
      if (o.ensure) try { await o.ensure(); } catch (e) {}
      S.doc = { ...(S.doc || {}), fktNamen: { ...((S.doc && S.doc.fktNamen) || {}), [f.id]: arr } }; render();
      o.F.setDoc(ref(), { fktNamen: { [f.id]: arr } }, { merge: true }).catch(e => console.warn('fktNamen', e));
      // Funktion «EL»: Name wird der Einsatzleiter des Einsatzes (Kopfzeile, Journal, Archiv, ELW, Teilen)
      if (istEl(f) && o.onEl) o.onEl(neu.n, arr.length > 1 ? arr[arr.length - 2].n : '');
      // Atemschutz: Name auch in der Atemschutz-App (feste Zeile immer, Funktion eines Gemeinschaftslogins nur, wenn dort noch keiner steht
      // oder noch der frühere Name dieser Funktion)
      const art = f.fest || atemArt(f);
      if (art && o.onAtem && S.atem) {
        const jetzt = String(S.atem[art] || '').trim(), vorher = arr.length > 1 ? arr[arr.length - 2].n : '';
        if (f.fest || !jetzt || jetzt === vorher) o.onAtem(art, neu.n);
      }
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const q = box.querySelector('[data-q]');
      if (b.dataset.p && q) { q.value = b.dataset.p; S.q = q.value; renderVorschlag(); return speichern(q.value.trim()); }
      if ('ok' in b.dataset && q) { if (!q.value.trim()) { q.focus(); q.placeholder = 'Bitte Namen eingeben'; return; } return speichern(q.value.trim()); }
      if ('skip' in b.dataset) { const f = frage(); if (S.edit) S.edit = null; else if (f) S.skip.add(f.id + '|' + f.seit); S.q = ''; if (document.activeElement) document.activeElement.blur(); return render(); }
      if (b.dataset.ed) { S.edit = b.dataset.ed; S.q = ''; if (document.activeElement) document.activeElement.blur(); render(); const i = box.querySelector('[data-q]'); if (i) i.focus(); }
    });
    box.addEventListener('input', e => { if (e.target.matches('[data-q]')) { S.q = e.target.value; renderVorschlag(); } });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-q]')) { e.preventDefault(); const v = e.target.value.trim(); if (v) speichern(v); } });
    box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement)) render(); }, 200));

    // Welche Funktionen sind gerade im Einsatz gewählt? (Lebenszeichen der Geräte, jede Minute)
    async function pruefen() {
      if (!S.key || S.zu || !window.FWZugriff || !FWZugriff.belegt || document.hidden) return;
      const m = await FWZugriff.belegt(); if (!m) return;
      const D = def(), a = (S.doc && S.doc.fktAktiv) || {}, upd = {};
      for (const [id, b] of Object.entries(m)) {
        const t = Number(b.t) || 0, seit = Number(b.seit) || t; if (Date.now() - t > FRISCH || t < S.start) continue;
        // Funktion eines anderen Gemeinschaftslogins: Kürzel aus der Belegung
        const d = D.find(f => f.id === id) || (b.kurz ? { kurz: String(b.kurz).slice(0, 20), name: '' } : null); if (!d) continue;
        if (!a[id] || (Number(a[id].seit) || 0) < seit) upd[id] = { kurz: d.kurz || b.kurz || id, name: d.name || '', seit };
      }
      if (!Object.keys(upd).length) return;
      if (o.ensure) try { await o.ensure(); } catch (e) {}
      S.doc = { ...(S.doc || {}), fktAktiv: { ...a, ...upd } }; render();
      o.F.setDoc(ref(), { fktAktiv: upd }, { merge: true }).catch(e => console.warn('fktAktiv', e));
    }
    const iv = setInterval(pruefen, 60000);
    // Vor «Einsatz beenden» (Bastian 2026-12-26): jede Funktion im Einsatz braucht einen Namen. Fehlt einer, fragt ein Fenster
    // «Wer war FU 1?» – eine Frage nach der anderen, mit «Unbekannt» als Ausweg. Abbrechen = nicht beenden (→ false).
    async function vorAbschluss() {
      if (!S.key) return true;
      await Promise.race([pruefen(), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
      const l = L().filter(offen); if (!l.length) return true;
      return new Promise(res => {
        const d = document.createElement('dialog'); d.className = 'fkd';
        d.style.cssText = 'max-width:440px;width:calc(100% - 32px);border:0;border-radius:14px;padding:18px 18px 14px;font:16px Barlow,system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.35)';
        let i = 0;
        const zeig = () => {
          const f = l[i];
          d.innerHTML = `<form method="dialog" autocomplete="off"><div style="font-size:13px;color:#6b7178;margin-bottom:4px">Vor dem Beenden: Namen zu den Funktionen · ${i + 1} von ${l.length}</div>
            <h2 style="margin:0 0 4px;font-size:22px">Wer war ${esc(f.kurz)}?</h2><p style="margin:0 0 10px;color:#6b7178;font-size:14px">${esc(f.name)}${f.namen.length ? ' · neue Person seit ' + hm(f.seit) : ''}</p>
            <input data-q placeholder="Vorname Name" maxlength="60" style="width:100%;box-sizing:border-box;min-height:46px;font-size:16px;border:1px solid #bbb;border-radius:10px;padding:0 12px">
            <div class="fks" data-vs hidden></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;justify-content:flex-end">
              <button type="button" data-x style="min-height:44px;padding:0 14px">Abbrechen</button>
              <button type="button" data-u style="min-height:44px;padding:0 14px">Unbekannt</button>
              <button type="button" data-ok class="pri" style="min-height:44px;padding:0 18px">OK</button></div></form>`;
          const q = d.querySelector('[data-q]'), vs = d.querySelector('[data-vs]');
          q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(), P = personen();
            const hit = !t || P.some(p => p.n.toLowerCase() === t) ? [] : P.filter(p => (p.n + ' ' + p.g).toLowerCase().includes(t)).slice(0, 6);
            vs.innerHTML = hit.map(p => `<button type="button" data-p="${esc(p.n)}">${esc(p.n)}${p.g ? `<small>${esc(p.g)}</small>` : ''}</button>`).join(''); vs.hidden = !hit.length; });
          q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('[data-ok]').click(); } });
          setTimeout(() => q.focus(), 30);
        };
        const weiter = async n => { S.edit = null; S.skip.clear(); await speichernFuer(l[i], n); i++; if (i < l.length) zeig(); else { d.close(); d.remove(); res(true); } };
        d.addEventListener('click', e => {
          const b = e.target.closest('button'); if (!b) return; const q = d.querySelector('[data-q]');
          if (b.dataset.p) return weiter(b.dataset.p);
          if ('ok' in b.dataset) { const v = q.value.trim(); if (!v) { q.focus(); q.placeholder = 'Name eingeben oder «Unbekannt»'; return; } return weiter(v); }
          if ('u' in b.dataset) return weiter('Unbekannt');
          if ('x' in b.dataset) { d.close(); d.remove(); res(false); }
        });
        d.addEventListener('cancel', e => { e.preventDefault(); d.close(); d.remove(); res(false); });
        document.body.appendChild(d); zeig(); d.showModal();
      });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pruefen(); });
    const api = {
      setKey(key, start, zu) {
        S.zu = !!zu;
        if (key === S.key) { render(); return; }
        if (S.unsub) S.unsub(); S.key = key || null; S.start = Number(start) || 0; S.doc = null; S.atem = null; S.skip.clear(); S.edit = null; S.q = '';
        if (S.key) S.unsub = o.F.onSnapshot(ref(), d => { S.doc = d.exists() ? d.data() : {}; render(); }, e => console.warn('fkt', e));
        render(); setTimeout(pruefen, 1500);
      },
      // Atemschutz-Einsatz zum gleichen Einsatz ({ id, asue, aso } aus einsaetze/{id}) oder null
      setAtem(a) { const n = a ? { id: a.id, asue: String(a.asue || '').trim(), aso: String(a.aso || '').trim() } : null;
        if (JSON.stringify(n) === JSON.stringify(S.atem)) return; const vor = S.atem; S.atem = n; render();
        // In der Atemschutz-App eingetragen oder geändert: auch ins Journal (Ablösung mit Uhrzeit wie bei den Funktionen)
        if (!n || !S.key || S.zu || !S.doc) return;
        for (const f of FEST) {
          const m = n[f.feld], arr = (liste(S.doc).find(x => x.id === f.id) || { namen: [] }).namen, last = arr.length ? arr[arr.length - 1].n : '';
          if (!m || m === last) continue;
          if (arr.length && !(vor && vor.id === n.id && vor[f.feld] !== m)) continue;   // nur echte Änderungen, nicht beim Öffnen
          const neu = [...arr, { n: m.slice(0, 60), ab: Date.now(), t: Date.now() }];
          S.doc = { ...S.doc, fktNamen: { ...(S.doc.fktNamen || {}), [f.id]: neu } };
          o.F.setDoc(ref(), { fktNamen: { [f.id]: neu } }, { merge: true }).catch(e => console.warn('fktNamen', e));
        }
        render(); },
      stop() { clearInterval(iv); if (S.unsub) S.unsub(); },
      // Für das Organigramm in der App «Führungsstruktur» (Bastian 2027-01-01: «genau gespiegelt»): gleiche Liste, gleiches Speichern
      alle: () => L(),
      setze(id, n) {
        if (!S.key || S.zu || !n) return;
        const d = def().find(f => f.id === id) || FEST.find(f => f.id === id) || { id, kurz: id, name: '' };
        return speichernFuer(L().find(x => x.id === id) || { id, kurz: d.kurz || id, name: d.name || '', seit: 0, namen: [], ...(d.feld ? { fest: d.feld } : {}) }, String(n).trim());
      },
      vorAbschluss
    };
    render();
    return api;
  }

  window.FWFkt = { liste, zeile, offen, mount, istEl };
})();
