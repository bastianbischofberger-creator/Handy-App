/* Ansicht in der App Atemschutzüberwachung wechseln (Bastian 2026-12-30: «die jetzige App … und darin gewechselt werden kann zwischen Überwacher und Atemschutzoffizier»).
   Eine Kachel, zwei Ansichten:
   - «Überwacher» = web/asue (grosse Knöpfe für Druck und Zeit, wie bisher)
   - «Offizier»   = web/aso (Dashboard mit Feldern wie FU: alle Trupps klein, Gebäude, Journal, Vermisste Personen, Funkkanäle …)
   Der Umschalter steht in beiden Ansichten oben im roten Kopf. Die App öffnet IMMER als «Überwacher» (Bastian 2026-12-30: «Standard ist immer Überwacher»),
   es wird nichts gemerkt. Recht: App «Atemschutzüberwachung» › «Atemschutzoffizier» (fwzugriff.js, Standard aus). Ohne dieses Recht kein Umschalter
   (Bastian: «Als Atemschutzoffizier sehe ich den Wechselbutton, als Atemschutzüberwacher sieht man den Button nicht»).
   Einbinden: <script src="../shared/fwasansicht.js?v=1" data-ansicht="ue|aso" defer></script> und im Kopf ein <span id="asw"></span>. */
(function () {
  'use strict';
  const me = document.currentScript, HIER = (me && me.dataset.ansicht) === 'aso' ? 'aso' : 'ue';
  const darf = () => { try { return !window.FWZugriff || FWZugriff.darf('asue', 'offizier'); } catch (e) { return true; } };
  const ZIEL = { ue: '../asue/', aso: '../aso/' };
  // Ohne Recht nie in der Offiziersansicht bleiben
  if (HIER === 'aso' && !darf()) { location.replace(ZIEL.ue); return; }
  function zeichnen() {
    const box = document.getElementById('asw'); if (!box) return;
    if (!darf()) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false; box.className = 'asw'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Ansicht');
    box.innerHTML = [['ue', 'Überwacher'], ['aso', 'Offizier']].map(([k, t]) => `<a href="${ZIEL[k]}" data-asw="${k}" class="${k === HIER ? 'on' : ''}"${k === HIER ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  }
  document.addEventListener('click', e => { const a = e.target.closest('[data-asw]'); if (a && a.dataset.asw === HIER) e.preventDefault(); });
  // Aussehen (Bastian 2026-12-30: «muss gut unterschieden werden können, was man jetzt angewählt hat … grünen Haken»):
  // gewählt = grün gefüllt mit ✓, die andere Ansicht blass. Gleich in beiden Ansichten.
  const st = document.createElement('style');
  st.textContent = '.asw{display:inline-flex;flex:none;gap:3px;padding:3px;border-radius:11px;background:rgba(0,0,0,.22);margin:0 4px}'
    + '.asw a{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:3px 12px;border-radius:8px;font:600 14px/1 Barlow,sans-serif;color:rgba(255,255,255,.72);text-decoration:none;background:transparent;-webkit-tap-highlight-color:transparent}'
    + '.asw a.on{background:#1d7a46;color:#fff;font-weight:700;box-shadow:0 0 0 2px #fff}.asw a.on::before{content:"✓";font-size:15px;font-weight:800}'
    + '@media(max-width:600px){.asw a{padding:3px 8px;font-size:13px}}';
  document.head.appendChild(st);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', zeichnen); else zeichnen();
  addEventListener('fw-zugriff', () => { if (HIER === 'aso' && !darf()) { location.replace(ZIEL.ue); return; } zeichnen(); });
})();
