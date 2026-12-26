/* Gefahrnummer nach ADR (obere Zahl der orangen Tafel) – gemeinsam für App Gefahrgut und Chemiewehr-Feld «Gefahrgut».
   FWADR.html(gn, un, x) = Bedeutung als HTML. FWADR.stoff(un, gn) = Eintragungen der Stoffliste (shared/un-liste.js, ADR 2025 Tabelle A),
   leer wenn die Liste nicht geladen ist oder die Nummer fehlt. */
(function () {
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIG = {
  '2': 'Entweichen von Gas durch Druck oder chemische Reaktion',
  '3': 'Entzündbarkeit von Flüssigkeiten (Dämpfen) und Gasen oder selbsterhitzungsfähiger flüssiger Stoff',
  '4': 'Entzündbarkeit fester Stoffe oder selbsterhitzungsfähiger fester Stoff',
  '5': 'Oxidierende (brandfördernde) Wirkung',
  '6': 'Giftigkeit oder Ansteckungsgefahr',
  '7': 'Radioaktivität',
  '8': 'Ätzwirkung',
  '9': 'Gefahr einer spontanen heftigen Reaktion'
};
const SPEC = {
  '20': 'Erstickendes Gas oder Gas ohne Zusatzgefahr',
  '22': 'Tiefgekühlt verflüssigtes Gas, erstickend',
  '23': 'Entzündbares Gas',
  '30': 'Entzündbarer flüssiger Stoff (Flammpunkt 23–60 °C)',
  '33': 'Leicht entzündbarer flüssiger Stoff (Flammpunkt unter 23 °C)',
  '333': 'Selbstentzündlicher (pyrophorer) flüssiger Stoff',
  '40': 'Entzündbarer fester Stoff oder selbsterhitzungsfähiger Stoff',
  '50': 'Oxidierender (brandfördernder) Stoff',
  '60': 'Giftiger oder schwach giftiger Stoff',
  '66': 'Sehr giftiger Stoff',
  '80': 'Ätzender oder schwach ätzender Stoff',
  '88': 'Stark ätzender Stoff',
  '90': 'Umweltgefährdender Stoff; verschiedene gefährliche Stoffe',
  '99': 'Verschiedene gefährliche Stoffe in erwärmtem Zustand'
};
function html(gn, un, X) {
  gn = String(gn || '').replace(/\D/g, ''); un = String(un || '').replace(/\D/g, '');
  if (!gn) return '';
  const parts = [];
  if (X) parts.push('<div class="xwarn">X – reagiert gefährlich mit Wasser. Wasser nur nach Rücksprache mit Fachleuten einsetzen.</div>');
  const title = SPEC[gn] ? esc(SPEC[gn]) : 'Gefahrnummer ' + esc(gn);
  const seen = [], items = [];
  for (const d of gn) {
    if (d === '0' || !DIG[d] || seen.includes(d)) continue; seen.push(d);
    const n = gn.split(d).length - 1;
    items.push(`<li>${esc(DIG[d])}${n > 1 ? ' – <b>verstärkt</b> (Ziffer ' + d + ' mehrfach)' : ''}</li>`);
  }
  parts.push(`<h3>${X ? 'X' : ''}${esc(gn)}${un ? ' / UN ' + esc(un) : ''}: ${title}</h3>`);
  if (items.length) parts.push('<b>Gefahren:</b><ul>' + items.join('') + '</ul>');
  if (gn.length >= 2 && gn[1] === '0') parts.push('<p class="note">Eine 0 an zweiter Stelle bedeutet: keine Zusatzgefahr.</p>');
  return parts.join('');
}
/* Eintragungen der Tabelle A zu einer UN-Nummer: [Klasse, Verpackungsgruppe, Gefahrnummer, Benennung].
   Passt die eingegebene Gefahrnummer zu keiner Eintragung, steht ein Hinweis (Tafel nochmals ablesen). */
function stoff(u, gn) {
  const L = window.FWUN_LISTE, E = L && L.d[u]; if (!E) return '';
  const pass = gn && E.some(e => e[2] === 'X' + gn || e[2] === gn), alle = [...new Set(E.map(e => e[2]).filter(Boolean))];
  const rows = E.map(e => `<li class="${gn && (e[2] === gn || e[2] === 'X' + gn) ? 'on' : ''}"><b>${esc(e[3])}</b><span>Klasse ${esc(e[0])}${e[1] ? ' · VG ' + esc(e[1]) : ''} · Gefahrnummer ${e[2] ? esc(e[2]) : 'keine'}</span></li>`).join('');
  const warn = gn && !pass ? `<p class="cgw">Gefahrnummer ${esc(gn)} gehört laut ADR nicht zu UN ${esc(u)}${alle.length ? ' (dort: ' + alle.map(esc).join(', ') + ')' : ''}. Tafel nochmals ablesen.</p>` : '';
  return `<div class="cgst"><small>UN ${esc(u)} · ${E.length > 1 ? E.length + ' Eintragungen' : 'Stoff'}</small><ul>${rows}</ul>${warn}</div>`;
}
window.FWADR = { DIG, SPEC, html, stoff };
})();
