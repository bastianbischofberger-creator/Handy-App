/* Feld «Gefahrgut» im Chemiewehr-Dashboard (Bastian 2026-12-26: «direkt eine UN-Nummer eingeben und den Stoff nachschlagen»;
   Absperrung, Meldung, Kontakte braucht er hier nicht). Orange Tafel wie in der App Gefahrgut: oben Gefahrnummer, unten UN-Nummer.
   Bedeutung der Gefahrnummer aus shared/fwadr.js, Stoff zur UN-Nummer aus shared/un-liste.js (fest gespeichert, auch offline;
   Bastian 2026-12-26). Eingabe bleibt auf dem Gerät (localStorage cw-tafel). */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const K = 'cw-tafel';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let laden = null;   // Stoffliste erst laden, wenn eine UN-Nummer kommt (112 KB)
const liste = () => window.FWUN_LISTE ? Promise.resolve(FWUN_LISTE) : laden || (laden = new Promise(ok => { const sc = document.createElement('script'); sc.src = '../shared/un-liste.js?v=2'; sc.onload = () => ok(window.FWUN_LISTE || null); sc.onerror = () => { laden = null; ok(null); }; document.head.appendChild(sc); }));
let T = (() => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } })();
const gn = $('#cgGn'), un = $('#cgUn'), bx = $('#cgX');
gn.value = T.gn || ''; un.value = T.un || '';
function zeig() {
  T = { gn: gn.value.replace(/\D/g, ''), un: un.value.replace(/\D/g, ''), x: !!T.x };
  try { localStorage.setItem(K, JSON.stringify(T)); } catch (e) {}
  bx.classList.toggle('on', T.x); bx.setAttribute('aria-pressed', String(T.x));
  const h = window.FWADR ? FWADR.html(T.gn, T.un, T.x) : '', u = T.un, LI = window.FWUN_LISTE, E = u.length === 4 && LI ? LI.d[u] : null;
  $('#cgRes').innerHTML = (u.length !== 4 ? '' : !LI ? '<p class="mute">Stoffliste wird geladen …</p>' : E ? FWADR.stoff(u, T.gn) : `<div class="cgst leer"><small>UN ${esc(u)}</small>Nicht in der Stoffliste (ADR).</div>`) + h
    || '<p class="mute">Zahlen der orangen Tafel eingeben: oben die Gefahrnummer, unten die UN-Nummer.</p>';
  $('#cgSuch').hidden = u.length !== 4 || !LI || !!E; $('#cgSuchN').textContent = u;
  $('#cgStand').textContent = LI ? `Stoffliste ${LI.stand} · ${LI.n} UN-Nummern` : '';
  if (u.length === 4 && !LI) liste().then(l => { if (l) zeig(); });
}
gn.addEventListener('input', zeig); un.addEventListener('input', zeig);
bx.addEventListener('click', () => { T.x = !T.x; zeig(); });
$('#cgSuch').addEventListener('click', () => { if (T.un.length === 4) window.open('https://www.google.com/search?q=' + encodeURIComponent('UN ' + T.un + ' Gefahrgut Stoff ERICard'), '_blank', 'noopener'); });
zeig();
})();
