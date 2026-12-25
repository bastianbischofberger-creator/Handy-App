/* Kleine Karten auf Seiten, die scrollen (Bastian 2026-12-25: «wenn ich auf dem iPad hoch und runter wische
   und dabei auf die Karte komme, verschiebt es mir die Lage»).
   FWKarte.wisch(map): auf Geräten mit Touch scrollt ein Finger die Seite, verschieben und zoomen geht mit
   zwei Fingern (Leaflet-Zwei-Finger-Zoom verschiebt mit), + und − bleiben. Maus am PC bleibt wie bisher.
   Lässt sich die Seite gar nicht scrollen (z. B. Karte füllt den Platz), verschiebt ein Finger die Karte wie früher.
   Nicht für die grosse Lagekarte und Vollbild-Karten. */
(function () {
'use strict';
const touch = () => navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
// Scrollt etwas um die Karte herum (Seite, Dialog, Feld mit eigenem Scrollbalken)?
function scrollt(el) {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 2) return true;
  }
  const s = document.scrollingElement || document.documentElement;
  return s.scrollHeight > s.clientHeight + 2;
}
let css = false;
function style() {
  if (css) return; css = true;
  const st = document.createElement('style');
  st.textContent = '.fwkHint{position:absolute;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;pointer-events:none;'
    + 'background:rgba(0,0,0,.42);color:#fff;font:600 16px/1.3 system-ui,-apple-system,sans-serif;text-align:center;padding:12px;opacity:0;transition:opacity .25s}'
    + '.fwkHint.on{opacity:1}';
  document.head.appendChild(st);
}
function wisch(map) {
  if (!map || map._fwWisch || !touch() || !map.dragging) return map;
  map._fwWisch = true; style();
  const box = map.getContainer();
  let maus = false, hint = null, ht = 0;
  // Ein Finger: Karte nur verschieben, wenn rundherum nichts scrollt
  const setzen = () => {
    if (maus) return;
    const ein = !scrollt(box);
    if (ein && !map.dragging.enabled()) map.dragging.enable();
    if (!ein && map.dragging.enabled()) map.dragging.disable();
  };
  setzen();
  // Maus (iPad mit Maus, PC mit Touchscreen): ziehen wie bisher, danach wieder Touch-Verhalten
  box.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') { maus = true; if (!map.dragging.enabled()) map.dragging.enable(); }
  }, true);
  window.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse' && maus) setTimeout(() => { maus = false; setzen(); }, 0);
  });
  ['resize', 'orientationchange'].forEach(ev => window.addEventListener(ev, setzen));
  if (window.ResizeObserver) new ResizeObserver(setzen).observe(document.body);
  box.addEventListener('touchend', setzen, { passive: true });
  // Kurzer Hinweis, wenn man mit einem Finger eher seitwärts zieht (also wohl die Karte bewegen will)
  let x0 = 0, y0 = 0, n = 0;
  box.addEventListener('touchstart', e => { n = e.touches.length; if (n === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (n !== 1 || e.touches.length !== 1 || map.dragging.enabled()) return;
    const dx = Math.abs(e.touches[0].clientX - x0), dy = Math.abs(e.touches[0].clientY - y0);
    if (dx < 30 || dx < dy * 1.5) return;
    if (!hint) { hint = document.createElement('div'); hint.className = 'fwkHint'; hint.textContent = 'Karte mit zwei Fingern verschieben'; box.appendChild(hint); }
    hint.classList.add('on'); clearTimeout(ht); ht = setTimeout(() => hint.classList.remove('on'), 1300); n = 0;
  }, { passive: true });
  return map;
}
window.FWKarte = { wisch };
})();
