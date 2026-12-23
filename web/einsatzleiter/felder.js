/* Felder (Widgets) im Einsatzleiter – Bastian 2026-12-22: «wie Widgets auf dem iPad».
   Jedes Feld ist ein <section class="card" data-feld="id"> in #wg. Im Modus «Felder anordnen» (Menü «Einsatz»):
   ziehen = verschieben, Breite und Höhe in Stufen, ausblenden / wieder einblenden, «Standard wiederherstellen», «Fertig».
   Ausserhalb des Modus bewegt sich nichts.
   Ein Feld erscheint nur, wenn die Rolle die App dahinter öffnen darf (wie die Schnellwahl).
   Gespeichert: auf dem Gerät (localStorage «el-felder») und pro Konto in Firestore config/el_felder_<E-Mail>,
   damit die Anordnung auf ein anderes iPad mitkommt.
   Neues Feld: <section class="card" data-feld="neu"> ins HTML und eine Zeile in FELDER (Standardgrösse, App). */
(function () {
  'use strict';
  // w = Breite in Sechsteln der Seite (2 = schmal, 3 = halb, 4 = breit, 6 = ganze Breite), h = Höhe in Zeilen (1–4)
  const FELDER = [
    { id: 'checklisten', name: 'Checklisten', app: 'checkliste', w: 2, h: 3 },
    { id: 'vermisst', name: 'Vermisste Personen', app: null, w: 2, h: 3 },
    { id: 'bau', name: 'Gebäude · Atemschutz', app: 'asue', w: 2, h: 2 },
    { id: 'bilder', name: 'Bilder', app: 'bilder', w: 2, h: 2 },
    { id: 'docs', name: 'Einsatzdokumente', app: 'plaene', w: 2, h: 2 },
    { id: 'mittel', name: 'Mittel', app: null, w: 2, h: 2 },
    { id: 'alarm', name: 'Alarmstufe', app: 'alarmstufe', w: 2, h: 2 },
    { id: 'lage', name: 'Lage', app: 'lagekarte', w: 2, h: 2 },
    { id: 'ap', name: 'Absprachepunkte', app: 'lagekarte', w: 2, h: 3 },
    { id: 'pendenzen', name: 'Pendenzen', app: null, w: 2, h: 2 },
    { id: 'notizen', name: 'Notizen', app: null, w: 2, h: 2 },
    { id: 'journal', name: 'Journal', app: 'journal', w: 2, h: 2 },
    { id: 'cllog', name: 'Journal Checklisten', app: 'checkliste', w: 2, h: 1 }
  ];
  /* Dashboard «Führungsunterstützung» (web/fu, gleiches Programm): eigene Anordnung. Standard (Bastian 2026-12-23):
     Journal, Lage, Pendenzen, Mittel, Alarmstufe sichtbar; die anderen Felder sind ausgeblendet und lassen sich unter «Felder anordnen» einblenden. */
  const FU = document.documentElement.dataset.modus === 'fu';
  const FU_STD = { journal: [3, 3], lage: [3, 3], vermisst: [2, 3], pendenzen: [2, 2], mittel: [2, 2], alarm: [2, 2] };
  if (FU) FELDER.forEach(f => { const d = FU_STD[f.id]; if (d) { f.w = d[0]; f.h = d[1]; } });
  const STD_ORDER = FU ? [...Object.keys(FU_STD), ...FELDER.map(f => f.id).filter(x => !FU_STD[x])] : FELDER.map(f => f.id);
  const STD_HIDE = FU ? FELDER.map(f => f.id).filter(x => !FU_STD[x]) : [];
  const WS = [2, 3, 4, 6], WN = { 2: 'Schmal', 3: 'Halb', 4: 'Breit', 6: 'Ganz' }, HMAX = 4;
  const KEY = FU ? 'fu-felder' : 'el-felder';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const std = () => ({ order: [...STD_ORDER], w: {}, h: {}, hide: [...STD_HIDE], zu: [], t: 0 });
  function clean(L) {
    const d = std(); if (!L || typeof L !== 'object') return d;
    const ids = STD_ORDER, order = (Array.isArray(L.order) ? L.order : []).filter(x => ids.includes(x));
    ids.forEach(x => { if (!order.includes(x)) order.splice(Math.min(ids.indexOf(x), order.length), 0, x); });   // neue Felder an ihrem Standardplatz
    const w = {}, h = {};
    for (const x of ids) { if (L.w && WS.includes(L.w[x])) w[x] = L.w[x]; if (L.h && L.h[x] >= 1 && L.h[x] <= HMAX) h[x] = Math.round(L.h[x]); }
    return { order, w, h, hide: (Array.isArray(L.hide) ? L.hide : []).filter(x => ids.includes(x)), zu: (Array.isArray(L.zu) ? L.zu : []).filter(x => ids.includes(x)), t: +L.t || 0 };
  }
  let LAY = (() => { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return std(); } })();
  let edit = false, cloud = null;   // cloud = { save(L) } vom app.js
  const fd = id => FELDER.find(f => f.id === id);
  const W = id => LAY.w[id] || fd(id).w, H = id => LAY.h[id] || fd(id).h;
  function darf(app) { const Z = window.FWZugriff; if (!Z || !app) return true; try { return Z.allows(Z.read(), app); } catch (e) { return true; } }
  const el = id => document.querySelector(`#wg [data-feld="${id}"]`);

  function apply() {
    const wg = $('#wg'); if (!wg) return;
    LAY.order.forEach((id, i) => {
      const s = el(id); if (!s) return;
      s.style.order = i; s.dataset.w = W(id); s.dataset.h = H(id);
      s.hidden = !darf(fd(id).app) || (!edit && LAY.hide.includes(id));
      s.classList.toggle('aus', LAY.hide.includes(id));
      // Zuklappen (Titel antippen): nur die Titelzeile bleibt, die anderen Felder rücken nach
      const zu = !edit && LAY.zu.includes(id), h2 = s.querySelector(':scope > h2');
      s.classList.toggle('zu', zu);
      if (h2 && !h2.querySelector('.zuI')) { const i = document.createElement('span'); i.className = 'zuI'; i.setAttribute('aria-hidden', 'true'); h2.prepend(i); h2.classList.add('zuH'); h2.title = 'Antippen: Feld zu- oder aufklappen'; }
      if (h2) h2.setAttribute('aria-expanded', String(!zu));
      paint(id);
      let o = s.querySelector(':scope > .wgo');
      if (edit && !o) { o = document.createElement('div'); o.className = 'wgo'; s.appendChild(o); }
      if (!edit && o) o.remove();
      if (o) {
        const aus = LAY.hide.includes(id), wi = WS.indexOf(W(id));
        o.innerHTML = `<div class="wgt"><span class="grip" aria-hidden="true">⠿</span><b>${esc(fd(id).name)}</b></div>
          ${aus ? `<p class="wgaus">Ausgeblendet</p><div class="wgr"><button type="button" data-a="show" class="pri">Einblenden</button></div>` : `
          <div class="wgr"><span>Breite</span><button type="button" data-a="w-" ${wi <= 0 ? 'disabled' : ''} aria-label="schmaler">−</button><em>${WN[W(id)]}</em><button type="button" data-a="w+" ${wi >= WS.length - 1 ? 'disabled' : ''} aria-label="breiter">+</button></div>
          <div class="wgr"><span>Höhe</span><button type="button" data-a="h-" ${H(id) <= 1 ? 'disabled' : ''} aria-label="niedriger">−</button><em>${H(id)}</em><button type="button" data-a="h+" ${H(id) >= HMAX ? 'disabled' : ''} aria-label="höher">+</button></div>
          <div class="wgr"><button type="button" data-a="hide">Ausblenden</button></div>`}`;
      }
    });
    wg.classList.toggle('edit', edit); document.body.classList.toggle('wg-edit', edit);
    const bar = $('#wgBar'); if (bar) bar.hidden = !edit;
    window.dispatchEvent(new Event('el-felder'));   // z. B. Karte neu einpassen
  }
  /* Neues in einem zugeklappten Feld: Titel blinkt leicht (alarm = rot, z. B. Rückzug im Atemschutz) bis man es öffnet */
  const SEEN = {}, CUR = {}, ALARM = {};
  function paint(id) {
    const s = el(id); if (!s) return; const zu = !edit && LAY.zu.includes(id);
    s.classList.toggle('neu', zu && CUR[id] !== undefined && SEEN[id] !== CUR[id]);
    s.classList.toggle('alarm', !!ALARM[id]);
    const h2 = s.querySelector(':scope > h2'); if (!h2) return;
    let a = h2.querySelector('.zuA'); if (ALARM[id] && zu) { if (!a) { a = document.createElement('span'); a.className = 'zuA'; const nx = [...h2.children].find(c => c !== h2.querySelector('.zuI')); if (nx) h2.insertBefore(a, nx); else h2.appendChild(a); } a.textContent = ALARM[id]; } else if (a) a.remove();
  }
  function mark(id, sig, alarm) {
    sig = String(sig ?? ''); CUR[id] = sig; ALARM[id] = alarm || '';
    if (SEEN[id] === undefined || !LAY.zu.includes(id)) SEEN[id] = sig;   // beim Laden und offen: nichts Neues
    paint(id);
  }
  function toggle(id) {
    if (LAY.zu.includes(id)) LAY.zu = LAY.zu.filter(x => x !== id); else LAY.zu = [...LAY.zu, id];
    SEEN[id] = CUR[id]; save(); apply();
  }
  function save() {
    LAY.t = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(LAY)); } catch (e) {}
    if (cloud) try { cloud.save(LAY); } catch (e) {}
  }
  function set(id, a) {
    const wi = WS.indexOf(W(id));
    if (a === 'w-' && wi > 0) LAY.w[id] = WS[wi - 1];
    else if (a === 'w+' && wi < WS.length - 1) LAY.w[id] = WS[wi + 1];
    else if (a === 'h-' && H(id) > 1) LAY.h[id] = H(id) - 1;
    else if (a === 'h+' && H(id) < HMAX) LAY.h[id] = H(id) + 1;
    else if (a === 'hide') LAY.hide = [...new Set([...LAY.hide, id])];
    else if (a === 'show') LAY.hide = LAY.hide.filter(x => x !== id);
    else return;
    save(); apply();
  }

  /* Ziehen mit dem Finger (oder der Maus): das Feld wandert an den Platz des Felds unter dem Finger */
  let drag = null;
  function down(e) {
    if (!edit || e.button > 0) return; const o = e.target.closest('.wgo'); if (!o || e.target.closest('button')) return;
    const s = o.parentElement; drag = { id: s.dataset.feld, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
    try { o.setPointerCapture(e.pointerId); } catch (x) {}
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.on) { drag.on = true; el(drag.id).classList.add('zieh'); }
    e.preventDefault();
    const s = el(drag.id); s.style.pointerEvents = 'none';
    const t = document.elementFromPoint(e.clientX, e.clientY); s.style.pointerEvents = '';
    const tg = t && t.closest('#wg [data-feld]'); if (!tg || tg.dataset.feld === drag.id) return;
    const o = LAY.order, from = o.indexOf(drag.id), to = o.indexOf(tg.dataset.feld);
    o.splice(from, 1); o.splice(to, 0, drag.id); apply();
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (x) {}
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const s = el(drag.id); if (s) s.classList.remove('zieh');
    if (drag.on) save(); drag = null;
  }

  function init() {
    const wg = $('#wg'); if (!wg) return;
    wg.addEventListener('click', e => {
      if (edit) return; const h = e.target.closest('#wg > .card > h2'); if (!h || e.target.closest('a,button,select,input,textarea,label')) return;
      toggle(h.parentElement.dataset.feld); });
    wg.addEventListener('click', e => { const b = e.target.closest('.wgo button[data-a]'); if (b) set(b.closest('[data-feld]').dataset.feld, b.dataset.a); });
    wg.addEventListener('pointerdown', down); addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    // Inhalt im Anordnen-Modus nicht antippbar (keine Links / Häkchen aus Versehen)
    wg.addEventListener('click', e => { if (edit && !e.target.closest('.wgo')) { e.preventDefault(); e.stopPropagation(); } }, true);
    const bar = $('#wgBar');
    if (bar) bar.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'fertig') FWFelder.edit(false);
      if (b.dataset.a === 'std' && confirm('Alle Felder wieder in die Standard-Anordnung bringen?')) { LAY = std(); save(); apply(); }
    });
    addEventListener('fw-zugriff', apply);
    apply();
  }

  window.FWFelder = {
    FELDER,
    edit(on) { edit = !!on; apply(); if (edit) { const b = $('#wgBar'); if (b) b.scrollIntoView({ block: 'nearest' }); } },
    get editing() { return edit; },
    layout: () => LAY,
    // Anordnung aus Firestore (anderes Gerät): übernehmen, wenn neuer als die auf diesem Gerät
    remote(L) { const c = clean(L); if (c.t > LAY.t && !drag) { LAY = c; try { localStorage.setItem(KEY, JSON.stringify(LAY)); } catch (e) {} apply(); } },
    cloud(c) { cloud = c; },
    mark, toggle,
    apply, init
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
