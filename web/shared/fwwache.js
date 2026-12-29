/* Feld «Brandwache» im Einsatzleiter und bei der FU (Bastian 2026-12-29: «geschlossenes Widget, wo aufleuchtet, wenn durch jemanden geöffnet wird»).
   Zeigt die Schichtpläne (App Schichtplanung, sp_plaene) des offenen Einsatzes: Stand, wer jetzt und nachher Wache hat, alle Schichten.
   Nur ansehen; antippen öffnet den Plan. Die Journaleinträge schreibt die Schichtplanung selbst.
   FWWache.mount(el, { F, fs, countEl, soft }) → { open(key), close(), kurz() }. Braucht schicht/plan.js (SP). */
(function () {
'use strict';
const css = `.bw .st{font-weight:700;margin:0 0 4px}.bw .st.ok{color:var(--ok,#1d7a46)}.bw .st.of{color:var(--red,#c8102e)}.bw .z{font-size:14.5px;margin:0 0 4px;overflow-wrap:anywhere}.bw .z a{color:inherit;font-weight:700}
.bw .tt{display:block;font-weight:700;font-size:16px;color:inherit;text-decoration:none;overflow-wrap:anywhere}.bw .pl+.pl{border-top:2px solid var(--line,#ddd);margin-top:10px;padding-top:10px}
.bw ul{list-style:none;margin:6px 0 0;padding:0}.bw li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 10px;padding:6px 0;border-top:1px solid var(--line,#ddd);font-size:14.5px}.bw li.d{display:block;font-weight:700;color:var(--mute,#5b6166);font-size:13px}
.bw li.now{box-shadow:inset 4px 0 0 var(--ok,#1d7a46);padding-left:9px}.bw li.past{opacity:.6}.bw li time{font-weight:700;font-variant-numeric:tabular-nums}.bw li em{font-style:normal;font-weight:700;color:var(--red,#c8102e)}.bw li small{color:var(--mute,#5b6166)}`;
function mount(el, o) {
  const { F, fs } = o, SP = window.SP, soft = o.soft || (() => {}), merk = { get: k => { try { return localStorage.getItem('bw-gesehen-' + k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { localStorage.setItem('bw-gesehen-' + k, v); } catch (e) {} } };
  if (!document.getElementById('bwCss')) { const s = document.createElement('style'); s.id = 'bwCss'; s.textContent = css; document.head.appendChild(s); }
  let key = null, off = null, L = [], E = {}, sub = {}, lad = false, kz = null; const { esc, hm, dm, dayKey, slots, fkts, dur } = SP; el.classList.add('bw');
  const ents = p => { const sl = new Set(slots(p).map(s => s.a)); return ((E[p.id] || {}).l || []).filter(e => sl.has(e.slot) && e.pos >= 1 && e.pos <= p.adf); };
  const zahl = p => { const t = slots(p).length * p.adf, n = ents(p).length; return { t, n, frei: t - n }; };
  const leute = (p, s) => ents(p).filter(e => e.slot === s.a).sort((a, b) => a.pos - b.pos);
  const da = p => !!(E[p.id] || {}).da;
  function eine(p) {
    const z = zahl(p), now = Date.now(), SL = slots(p), FK = fkts(p), jetzt = SL.find(s => s.a <= now && s.b > now), next = SL.find(s => s.a > now), N = s => leute(p, s).map(e => esc(e.name)).join(', ') || '<em>niemand</em>', tel = (E[p.id] || {}).tel || '';
    const st = !da(p) ? ['', 'Wird geladen …'] : p.fertig ? ['ok', `Abgeschlossen · ${z.n} von ${z.t} besetzt`] : !z.frei ? ['ok', 'Komplett besetzt'] : ['of', `${z.frei} von ${z.t} Plätzen frei`];
    let tag = null;
    return `<div class="pl"><a class="tt" href="../schicht/#p=${encodeURIComponent(p.id)}">${esc(p.title)} ›</a><p class="st ${st[0]}">${st[1]}${p.offen ? ' · QR offen' : ''}</p>
      ${jetzt ? `<p class="z">Jetzt bis ${hm(jetzt.b)}: <b>${N(jetzt)}</b></p>` : ''}${next ? `<p class="z">Nächste ${dayKey(next.a) === dayKey(now) ? '' : dm(next.a) + ' '}${hm(next.a)}: <b>${N(next)}</b></p>` : ''}
      ${p.ver ? `<p class="z">Verantwortlich: <b>${esc(p.ver)}</b>${tel ? ` · <a href="tel:${esc(tel.replace(/[^+\d]/g, ''))}">${esc(tel)}</a>` : ''}</p>` : ''}
      <ul>${SL.map(s => { const k = dayKey(s.a), h = k !== tag ? `<li class="d">${dm(s.a)}</li>` : ''; tag = k; const J = leute(p, s), fr = []; for (let i = 1; i <= p.adf; i++) if (!J.some(e => e.pos === i)) fr.push(FK[i - 1]);
        const mit = fr.filter(Boolean), ohne = fr.length - mit.length, ft = [...new Set(mit)].map(f => `${mit.filter(x => x === f).length} × ${f}`).concat(ohne ? [mit.length ? `${ohne} × beliebig` : ''] : []).filter(Boolean).join(', ');
        return h + `<li class="${s.b <= now ? 'past' : s.a <= now ? 'now' : ''}"><time>${hm(s.a)}–${hm(s.b)}</time><span>${J.map(e => esc(e.name) + (FK[e.pos - 1] ? ` <small>${esc(FK[e.pos - 1])}</small>` : '')).join(', ')}${fr.length ? `${J.length ? ' · ' : ''}<em>${fr.length} frei</em>${ft ? ` <small>${esc(ft)}</small>` : ''}` : ''}</span></li>`; }).join('')}</ul></div>`;
  }
  function render() {
    const html = !key ? '' : L.length ? L.map(eine).join('') : lad ? '<p class="empty">Wird geladen …</p>' : '<p class="empty">Noch kein Plan zu diesem Einsatz. Mit «Öffnen» planst du eine Brandwache.</p>';
    if (html !== el._h) { el._h = html; el.innerHTML = html; }
    // Neben dem Titel, auch zugeklappt: «0 von 10 besetzt», rot bis alle Plätze besetzt sind, dann grün (Bastian 2026-12-29)
    const c = o.countEl; if (c) { const ok = L.length && L.every(da), Z = L.map(zahl), n = Z.reduce((x, z) => x + z.n, 0), t = Z.reduce((x, z) => x + z.t, 0); c.hidden = !ok; c.textContent = ok ? `${n} von ${t} besetzt` : ''; c.style.cssText = `font-size:14px;font-weight:700;white-space:nowrap;color:${n >= t ? 'var(--ok,#1d7a46)' : 'var(--red,#c8102e)'}`; }
    // leuchtet auf: Plan eröffnet, abgeschlossen oder wieder geöffnet (nicht bei jedem einzelnen Eintrag)
    const W = window.FWFelder; if (W && key && !lad) { const sig = L.map(p => p.id + (p.fertig ? '-zu' : '-auf')).sort().join('|'); if (!L.length) { W.gesehen('wache', ''); merk.set(key, ''); } W.mark('wache', sig); sehen(sig); }
    kz = !L.length || !L.every(da) ? null : { p: L[0], z: zahl(L[0]) };
  }
  function sehen(sig) { const W = window.FWFelder, s = el.closest('[data-feld]'); if (W && key && s && !s.hidden && !W.zu('wache')) merk.set(key, sig); }
  addEventListener('el-felder', () => { if (key && !lad) sehen(L.map(p => p.id + (p.fertig ? '-zu' : '-auf')).sort().join('|')); });
  function close() { if (off) off(); off = null; Object.values(sub).forEach(f => f()); sub = {}; L = []; E = {}; key = null; lad = false; render(); }
  function open(k) {
    if (k === key) return; close(); if (!k) return; key = k; lad = true; if (window.FWFelder) FWFelder.gesehen('wache', merk.get(k)); render();
    off = F.onSnapshot(F.query(F.collection(fs, 'sp_plaene'), F.where('eid', '==', k)), { includeMetadataChanges: true }, q => {
      if (q.metadata.fromCache && !q.docs.length && navigator.onLine) return;   // noch keine Antwort vom Server
      lad = false; L = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.geloescht).sort((a, b) => a.start - b.start); const ids = new Set(L.map(p => p.id));
      for (const id of Object.keys(sub)) if (!ids.has(id)) { sub[id](); delete sub[id]; delete E[id]; }
      L.forEach(p => { if (sub[p.id]) return; const x = E[p.id] = { l: [], tel: '', da: false };
        const a = F.onSnapshot(F.collection(fs, 'sp_plaene', p.id, 'eintraege'), e => { x.l = e.docs.map(d => d.data()); x.da = true; render(); }, soft);
        const b = F.onSnapshot(F.doc(fs, 'sp_plaene', p.id, 'kontakte', '_ver'), d => { x.tel = d.exists() ? d.data().tel || '' : ''; render(); }, soft); sub[p.id] = () => { a(); b(); }; });
      render();
    }, e => { lad = false; render(); soft(e); });
  }
  setInterval(() => { if (key && L.length) render(); }, 30000);
  return { open, close, kurz: () => kz && { n: kz.p.fertig ? '✓' : kz.z.frei || '✓', t: kz.p.fertig ? 'abgeschlossen' : kz.z.frei ? 'Plätze frei' : 'komplett besetzt', rot: !kz.p.fertig && kz.z.frei > 0 } };
}
window.FWWache = { mount };
})();
