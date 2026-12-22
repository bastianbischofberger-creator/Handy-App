/* Zwei-Finger-Zoom und Doppeltipp für die Plan-Ansicht (Einsatzpläne, Einsatzleiter).
   Die Seite selbst zoomt nicht (nozoom.js). Während dem Zoomen wird nur der Inhalt (.pvin) per CSS skaliert,
   beim Loslassen zeichnet die App die Seiten in der neuen Grösse scharf neu: done(zoom, fx, fy, mx, my).
   fx/fy = Punkt im Inhalt (alte Grösse) unter den Fingern, mx/my = Lage dieses Punkts im Fenster. */
(function () {
'use strict';
function attach(box, o) {
  const min = o.min || 1, max = o.max || 5;
  let P = null, tap = 0, tx = 0, ty = 0;
  const pt = (t) => { const r = box.getBoundingClientRect(); return [t.clientX - r.left, t.clientY - r.top]; };
  const inner = () => box.querySelector('.pvin');
  box.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      const [a, b] = [pt(e.touches[0]), pt(e.touches[1])], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      P = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z0: o.zoom(), s: 1, mx, my, fx: box.scrollLeft + mx, fy: box.scrollTop + my };
      const el = inner(); if (el) { const r = el.getBoundingClientRect(), br = box.getBoundingClientRect(); el.style.transformOrigin = `${mx + br.left - r.left}px ${my + br.top - r.top}px`; }
      e.preventDefault();
    } else if (e.touches.length === 1) { const p = pt(e.touches[0]); tx = p[0]; ty = p[1]; }
  }, { passive: false });
  box.addEventListener('touchmove', e => {
    if (!P || e.touches.length < 2) return; e.preventDefault();
    const [a, b] = [pt(e.touches[0]), pt(e.touches[1])];
    P.s = Math.min(max, Math.max(min, P.z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / P.d0)) / P.z0;
    const el = inner(); if (el) el.style.transform = `scale(${P.s})`;
  }, { passive: false });
  const end = e => {
    if (P && e.touches.length < 2) {
      const z = Math.min(max, Math.max(min, P.z0 * P.s)), q = P; P = null;
      if (Math.abs(z - q.z0) > .02) o.done(z, q.fx, q.fy, q.mx, q.my); else { const el = inner(); if (el) el.style.transform = ''; }
      tap = 0; return;
    }
    if (e.touches.length || e.changedTouches.length !== 1) return;
    const p = pt(e.changedTouches[0]); if (Math.hypot(p[0] - tx, p[1] - ty) > 12) { tap = 0; return; }
    const now = Date.now();
    if (now - tap < 320) { tap = 0; e.preventDefault(); const z0 = o.zoom(); o.done(z0 > 1.05 ? 1 : 2.5, box.scrollLeft + p[0], box.scrollTop + p[1], p[0], p[1]); }
    else tap = now;
  };
  box.addEventListener('touchend', end, { passive: false });
  box.addEventListener('touchcancel', () => { P = null; const el = inner(); if (el) el.style.transform = ''; });
}
window.FWPinch = { attach };
})();
