/* Feld «Gefahrgut» im Chemiewehr-Dashboard (Bastian 2026-12-26: «direkt eine UN-Nummer eingeben und den Stoff nachschlagen»;
   Absperrung, Meldung, Kontakte braucht er hier nicht). Orange Tafel wie in der App Gefahrgut: oben Gefahrnummer, unten UN-Nummer.
   Bedeutung der Gefahrnummer aus shared/fwadr.js. Eingabe bleibt auf dem Gerät (localStorage cw-tafel). */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const K = 'cw-tafel';
let T = (() => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } })();
const gn = $('#cgGn'), un = $('#cgUn'), bx = $('#cgX');
gn.value = T.gn || ''; un.value = T.un || '';
function zeig() {
  T = { gn: gn.value.replace(/\D/g, ''), un: un.value.replace(/\D/g, ''), x: !!T.x };
  try { localStorage.setItem(K, JSON.stringify(T)); } catch (e) {}
  bx.classList.toggle('on', T.x); bx.setAttribute('aria-pressed', String(T.x));
  const h = window.FWADR ? FWADR.html(T.gn, T.un, T.x) : '';
  $('#cgRes').innerHTML = h || '<p class="mute">Zahlen der orangen Tafel eingeben: oben die Gefahrnummer, unten die UN-Nummer.</p>';
  $('#cgSuch').hidden = T.un.length !== 4; $('#cgSuchN').textContent = T.un;
}
gn.addEventListener('input', zeig); un.addEventListener('input', zeig);
bx.addEventListener('click', () => { T.x = !T.x; zeig(); });
$('#cgSuch').addEventListener('click', () => { if (T.un.length === 4) window.open('https://www.google.com/search?q=' + encodeURIComponent('UN ' + T.un + ' Gefahrgut Stoff ERICard'), '_blank', 'noopener'); });
zeig();
})();
