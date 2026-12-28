/* Fahrzeugsymbole für die Karte der georteten Fahrzeuge (Bastian 2026-12-28: Variante B – Kreis in der Ampelfarbe mit Fahrzeugsymbol,
   darunter Kurzbezeichnung und Alter; «eine grössere Auswahl an Fahrzeugsymbolen» in den Einstellungen beim Fahrzeug).
   Weisse Strichzeichnung, viewBox 0 0 40 40, Hintergrund = Ampelfarbe (shared/fwortkarte.js).
     FWFzSym.LISTE            → [{ id, name }] Auswahl in Einstellungen › Grunddaten › Fahrzeug bearbeiten (fahrzeuge[].sym)
     FWFzSym.svg(id, farbe)   → <svg …> (farbe = Farbe für Ausschnitte, z. B. Ampelfarbe)
     FWFzSym.vorgabe(fz)      → passendes Symbol zu Name/Typ, wenn keines gewählt ist */
(function () {
  'use strict';
  const W = '#fff';
  // Grundformen (Seitenansicht nach rechts fahrend)
  const rad = (x, y = 29) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${W}" stroke="C" stroke-width="1.6"/>`;
  const lkw = (body = '') => `<path d="M5 12h20v15H5z" fill="${W}"/><path d="M26 16h5.5l4 5.5V27H26z" fill="${W}"/><path d="M28 17.5h3l2.6 3.7H28z" fill="C"/>${rad(11)}${rad(30)}${body}`;
  const L = [
    ['tlf', 'Tanklöschfahrzeug', lkw('<path d="M15 14.5c2.6 3.4 3.9 5.5 3.9 7.2a3.9 3.9 0 0 1-7.8 0c0-1.7 1.3-3.8 3.9-7.2z" fill="C"/>')],
    ['hlf', 'HLF', lkw('<path d="M10.5 15.5c1.9 2.5 2.9 4 2.9 5.3a2.9 2.9 0 0 1-5.8 0c0-1.3 1-2.8 2.9-5.3z" fill="C"/><path d="M16 20.5l5-5m-1.6-.6a2 2 0 1 0 2.8 2.8M16 20.5l1.2 1.2-1.6 1.6-1.2-1.2z" stroke="C" stroke-width="1.8" fill="none" stroke-linecap="round"/>')],
    ['adl', 'Autodrehleiter', lkw('<path d="M3 9.5l27-4.5M4 12l27-4.5" stroke="' + W + '" stroke-width="1.8"/><path d="M8 9l.6 2.4M13 8.2l.6 2.4M18 7.3l.6 2.4M23 6.5l.6 2.4" stroke="' + W + '" stroke-width="1.5"/>')],
    ['hub', 'Hubretter', lkw('<path d="M9 12L20 5l9 3" stroke="' + W + '" stroke-width="2.4" fill="none" stroke-linejoin="round"/><path d="M27.5 3.5h7v5h-7z" fill="' + W + '"/>')],
    ['rw', 'Rüstwagen', lkw('<path d="M10 23.5l7.5-7.5m-2-.8a2.6 2.6 0 1 0 3.6 3.6M10 23.5l1.6 1.6-2 2-1.6-1.6z" stroke="C" stroke-width="2" fill="none" stroke-linecap="round"/>')],
    ['sr', 'Strassenrettung', lkw('<path d="M9 15.5l6 6m0-6l-6 6" stroke="C" stroke-width="2.2" stroke-linecap="round"/><circle cx="20" cy="18.5" r="2.4" fill="none" stroke="C" stroke-width="1.8"/>')],
    ['mtf', 'Mannschaft (MTF)', `<path d="M4 11h27.5l4 6.5V27H4z" fill="${W}"/><path d="M7 14h5v4.5H7zM14 14h5v4.5h-5zM21 14h5v4.5h-5zM28 14h2.6l2.6 4.5H28z" fill="C"/>${rad(10)}${rad(29)}`],
    ['pw', 'Personenwagen', `<path d="M4 23.5v-4.8l4.5-1.2 4.5-5h12l5.5 5 5.5 1.2v4.8z" fill="${W}"/><path d="M14 13.8h5v4h-8zM21 13.8h3.4l4.2 4h-7.6z" fill="C"/>${rad(11, 25.5)}${rad(29, 25.5)}`],
    ['kdo', 'Kommando', `<path d="M4 23.5v-4.8l4.5-1.2 4.5-5h12l5.5 5 5.5 1.2v4.8z" fill="${W}"/><path d="M14 13.8h5v4h-8zM21 13.8h3.4l4.2 4h-7.6z" fill="C"/>${rad(11, 25.5)}${rad(29, 25.5)}<path d="M20 12.5V4" stroke="${W}" stroke-width="1.8"/><path d="M20 4h8l-2 2.2 2 2.2h-8z" fill="${W}"/>`],
    ['elw', 'Einsatzleitwagen', `<path d="M4 11h22l9.5 7V27H4z" fill="${W}"/><path d="M26.5 13l6.5 5h-6.5z" fill="C"/><path d="M8 16h14" stroke="C" stroke-width="2"/><path d="M8 20h10" stroke="C" stroke-width="2"/>${rad(10)}${rad(29)}<path d="M12 11V3.5" stroke="${W}" stroke-width="1.8"/><circle cx="12" cy="3.5" r="1.6" fill="${W}"/>`],
    ['pickup', 'Pick-up', `<path d="M4 18h15v-6.5h8.5l4.5 6.5h4V26H4z" fill="${W}"/><path d="M21 13.5h5.5l3.2 4.5H21z" fill="C"/>${rad(10, 27.5)}${rad(29, 27.5)}`],
    ['as', 'Atemschutz', lkw('<ellipse cx="15" cy="19" rx="5.2" ry="5.8" fill="C"/><circle cx="13" cy="18" r="1.4" fill="' + W + '"/><circle cx="17" cy="18" r="1.4" fill="' + W + '"/><path d="M13.3 21.8h3.4v2h-3.4z" fill="' + W + '"/>')],
    ['cw', 'Chemiewehr', lkw('<path d="M15 13.5l5.8 5.8-5.8 5.8-5.8-5.8z" fill="C"/><path d="M15 16.5v3.6" stroke="' + W + '" stroke-width="1.6" stroke-linecap="round"/><circle cx="15" cy="22" r=".9" fill="' + W + '"/>')],
    ['sv', 'Schlauchverleger', lkw('<circle cx="15" cy="19.5" r="5.2" fill="none" stroke="C" stroke-width="1.7"/><circle cx="15" cy="19.5" r="2.4" fill="none" stroke="C" stroke-width="1.7"/><path d="M20.2 19.5h4" stroke="C" stroke-width="1.7"/>')],
    ['ms', 'Motorspritze', `<path d="M10 13h21v12H10z" fill="${W}"/><path d="M3 23h7" stroke="${W}" stroke-width="2.2" stroke-linecap="round"/><circle cx="20.5" cy="19" r="4.2" fill="none" stroke="C" stroke-width="1.8"/><path d="M20.5 19l2.6-2.2" stroke="C" stroke-width="1.8" stroke-linecap="round"/>${rad(20.5, 29)}`],
    ['boot', 'Boot', `<path d="M3 23h34l-5 6H8z" fill="${W}"/><path d="M14 23v-8h9l4 8z" fill="${W}"/><path d="M16 17h5.5l2.4 4H16z" fill="C"/><path d="M5 33c3 0 3-1.6 6-1.6s3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6 3-1.6 6-1.6" stroke="${W}" stroke-width="1.7" fill="none"/>`]
  ];
  const MAP = Object.fromEntries(L.map(([id, name, d]) => [id, { id, name, d }]));
  const svg = (id, farbe, px) => { const x = MAP[id] || MAP.tlf; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"${px ? ` width="${px}" height="${px}"` : ''}>${x.d.replace(/="C"/g, `="${farbe || '#16181a'}"`)}</svg>`; };
  // Vorgabe aus Name / Typ der Grunddaten
  const REG = [[/drehleiter|\badl\b|\bdl\b/i, 'adl'], [/hubrett|hubret|teleskop|\bhrb\b/i, 'hub'], [/hlf/i, 'hlf'], [/tlf|tank/i, 'tlf'], [/strassenret|\bsr\b|\bvrf\b/i, 'sr'],
    [/r[üu]st|\brw\b|pionier/i, 'rw'], [/mtf|mannschaft|bus/i, 'mtf'], [/kdo|kommando/i, 'kdo'], [/elw|einsatzleit/i, 'elw'], [/pick/i, 'pickup'],
    [/atemschutz|\bas\b/i, 'as'], [/chemie|gefahrgut|\bcw\b/i, 'cw'], [/schlauch/i, 'sv'], [/motorspritze|\bms\b|anh[äa]nger/i, 'ms'], [/boot/i, 'boot'], [/pw|pikett|personenwagen|auto/i, 'pw']];
  const vorgabe = f => { if (!f) return 'tlf'; if (f.sym && MAP[f.sym]) return f.sym; const t = [f.name, f.typ, f.info].join(' '); for (const [r, id] of REG) if (r.test(t)) return id; return 'tlf'; };
  window.FWFzSym = { LISTE: L.map(([id, name]) => ({ id, name })), svg, vorgabe, gibt: id => !!MAP[id] };
})();
