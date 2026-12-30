/* Atemschutzüberwachung: Vorgaben und erlaubte Werte, gemeinsam für die ASÜ (Adminbereich) und Einstellungen › Atemschutzüberwachung
   (Bastian 2026-12-30: «sind die Einstellungen vom Atemschutz auch direkt in den Einstellungen gespiegelt?»). Gespeichert in config/settings.
   Von den Zahlen hängen die Alarme ab, darum lehnt pruef() unsinnige Werte ab. → '' oder Fehlertext. */
(function () {
'use strict';
const STD = { interval: 10, rzMode: 'half', rzFixed: 150, pfeife: 55, defRate: 8, defP0: 300, kanaele: '3, 4, 6, 8, 12', kanalStd: '6', auftraege: 'Absuchen, Brandbekämpfung, Rettung' };
const ZAHL = { defP0: ['Standard-Anfangsdruck', 100, 350, 'bar'], interval: ['Druckkontrolle', 1, 30, 'Minuten'], rzFixed: ['Fester Rückzugsdruck', 40, 250, 'bar'], pfeife: ['Warnsignal', 20, 120, 'bar'], defRate: ['Verbrauch ohne Messung', 1, 30, 'bar pro Minute'] };
function pruef(s) {
  for (const [k, [n, a, b, e]] of Object.entries(ZAHL)) { const v = Number(s[k]); if (!Number.isFinite(v) || v < a || v > b) return `${n}: ${a} bis ${b} ${e}.`; }
  if (s.rzMode === 'fixed' && s.rzFixed >= s.defP0) return 'Der feste Rückzugsdruck muss kleiner sein als der Anfangsdruck.';
  if (s.rzMode === 'fixed' && s.rzFixed < s.pfeife) return 'Der feste Rückzugsdruck darf nicht unter dem Warnsignal liegen.';
  if (s.pfeife >= s.defP0 / 2) return 'Das Warnsignal muss unter der Hälfte des Anfangsdrucks liegen.';
  return '';
}
window.FWAsue = { STD, ZAHL, pruef };
})();
