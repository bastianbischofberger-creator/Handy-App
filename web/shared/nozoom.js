/* Gemeinsam für alle FW-RTL-Seiten: Seite lässt sich auf dem Handy nicht zoomen
   (kein Zwei-Finger-Zoom, kein Doppeltipp-Zoom). Karten (Leaflet) zoomen weiterhin selbst.
   Ausnahme: Elemente mit [data-zoom-ok] (z. B. Foto-Ansicht) dürfen gezoomt werden. */
(function () {
'use strict';
const vp = document.querySelector('meta[name=viewport]');
if (vp && !/user-scalable/.test(vp.content)) vp.content += ',maximum-scale=1,user-scalable=no';
const st = document.createElement('style');
st.textContent = 'html,body{touch-action:pan-x pan-y}[data-zoom-ok],[data-zoom-ok] *{touch-action:auto}';
document.head.appendChild(st);
const ok = t => t && t.closest && t.closest('[data-zoom-ok],.leaflet-container,.maplibregl-map');
['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => {
  if (!ok(e.target)) e.preventDefault();
}, { passive: false }));
document.addEventListener('touchmove', e => {
  if (e.touches.length > 1 && !ok(e.target)) e.preventDefault();
}, { passive: false });
})();
