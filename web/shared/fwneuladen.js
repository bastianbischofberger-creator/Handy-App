/* Kleiner Kreispfeil «Neu laden» direkt neben dem Online-/Sync-Status im roten Kopf – in jeder App (Bastian 2026-12-27).
   Wichtig vor allem auf iPad/iPhone vom Home-Bildschirm: dort gibt es keinen Neuladen-Knopf von Safari.
   - Holt die neuste Version: fragt den Service Worker nach einem Update und lädt die Seite dann neu
     (HTML und Programme kommen zuerst vom Netz, darum ist danach die neuste Version da).
   - Ohne Internet wird NICHT neu geladen (nur ein Hinweis), damit offline nichts kaputt geht.
   - Hat man in einem Feld etwas getippt, das noch nicht eingetragen ist, fragt es vorher nach.
   Wird von shared/fwzugriff.js in jede App geladen. Sucht #sync (Apps) bzw. #net (Startseite). */
(function () {
  'use strict';
  if (window.FWNeuladen) return;
  const CSS = `
.fwrlw{flex:none;display:inline-flex;align-items:center;gap:6px;margin-left:auto}.fwrlw[hidden]{display:none}
.fwrlw > .sync,.fwrlw > .net{margin-left:0 !important}.fwrlw > .fwrl{order:9999 !important}
.fwrl{flex:none;width:30px;height:30px;min-height:30px !important;min-width:30px;padding:0 !important;margin:0;border-radius:50%;border:0 !important;background:rgba(255,255,255,.18) !important;color:#fff !important;display:inline-grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;box-shadow:none !important}
.fwrl:hover{background:rgba(255,255,255,.3) !important}.fwrl:active{background:rgba(255,255,255,.4) !important}
.fwrl:focus-visible{outline:3px solid #f2b705;outline-offset:1px}
.fwrl svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.fwrl.dreht svg{animation:fwrlDreh .8s linear infinite}
@keyframes fwrlDreh{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.fwrl.dreht svg{animation:none}}
#fwrlNote{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:2147483000;max-width:min(520px,92vw);background:#16181a;color:#fff;font:600 15px/1.35 Barlow,system-ui,sans-serif;padding:12px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.35);text-align:center}`;
  const SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v5h-5"/></svg>';

  // Felder, in die man selbst getippt hat (nicht von der App gefüllte Werte) und die noch nicht leer sind
  const getippt = new Set();
  const textFeld = el => el && ((el.tagName === 'TEXTAREA') || (el.tagName === 'INPUT' && !/^(hidden|checkbox|radio|file|range|color|button|submit|reset|search|password)$/i.test(el.type || '')));
  document.addEventListener('input', e => { if (textFeld(e.target)) getippt.add(e.target); }, true);
  const offen = () => [...getippt].some(el => el.isConnected && !el.disabled && !el.readOnly && String(el.value || '').trim() !== '');

  function hinweis(t) {
    let n = document.getElementById('fwrlNote'); if (!n) { n = document.createElement('div'); n.id = 'fwrlNote'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
    n.textContent = t; clearTimeout(hinweis.t); hinweis.t = setTimeout(() => n.remove(), 4500);
  }
  const zeit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

  let busy = false;
  async function neu(btn) {
    if (busy) return;
    if (!navigator.onLine) return hinweis('Kein Internet: Neu laden geht erst wieder mit Verbindung. Die App läuft weiter wie bisher.');
    if (offen() && !confirm('Ein Text ist noch nicht eingetragen und geht beim Neuladen verloren.\n\nTrotzdem neu laden?')) return;
    busy = true; btn.classList.add('dreht'); btn.disabled = true;
    try {
      if ('serviceWorker' in navigator) {
        const reg = await zeit(navigator.serviceWorker.getRegistration(), 2000);
        if (reg) await zeit(reg.update().catch(() => {}), 4000);
      }
    } catch (e) {}
    location.reload();
  }

  function knopf(st) {
    if (!st || !st.parentElement || st.parentElement.classList.contains('fwrlw')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fwrl';
    b.title = 'Neu laden (neuste Version holen)'; b.setAttribute('aria-label', 'Neu laden, neuste Version holen'); b.innerHTML = SVG;
    b.addEventListener('click', () => neu(b));
    // Status und Pfeil in einer gemeinsamen Hülle, damit sie beim Umbrechen des Kopfs immer zusammen bleiben (ganz rechts)
    const w = document.createElement('span'); w.className = 'fwrlw'; reihe(st, w);
    st.before(w); w.appendChild(st); w.appendChild(b);
  }
  // gleiche Stelle wie der Status, auch wenn die App ihn je nach Breite mit «order» verschiebt (z. B. Einsatzleiter auf dem Handy)
  function reihe(st, w) { const o = getComputedStyle(st).order || '0', v = o === '0' ? '' : o; if (w.style.order !== v) w.style.order = v; }
  function such() {
    const st = document.querySelector('header #sync, .top #sync, .dTop #sync, header #net, .top #net') || document.getElementById('sync');
    if (!st) return; knopf(st);
    const w = st.parentElement; if (w && w.classList.contains('fwrlw')) { w.hidden = st.hidden; reihe(st, w); }   // Status ausgeblendet → Pfeil auch
  }
  function start() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    such();
    // Manche Apps legen den Status erst später an (z. B. shared/fwsynckopf.js) oder bauen den Kopf neu
    addEventListener('resize', () => requestAnimationFrame(such));
    let n = 0; const iv = setInterval(() => { such(); if (++n > 30) clearInterval(iv); }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.FWNeuladen = { neu: () => neu(document.querySelector('.fwrl') || document.createElement('button')) };
})();
