/* Symbole, Signaturen, Fahrzeuge und Zonen der Lagekarte – gemeinsam für die Lagekarte (web/index.html)
   und die Anzeige der Lageskizze im Einsatzleiter. Nur Daten und Zeichen-Hilfen, keine App-Logik. */
(function () {
'use strict';
// Die 6 Absprachepunkte nach FKS (Feuerwehr Koordination Schweiz)
const FKS_BLUE = '#2F6DB5';
const RA_GREEN = '#00A651'; // Rettungsachse: grün, damit sie sich von Wasser und blauen Symbolen abhebt
const FKS_RECT = '<rect x="6" y="6" width="28" height="28"/>';
const SYMBOL_TYPES = [
  { id: 'patientensammelstelle', nr: 1, name: 'Patientensammelstelle', svg: FKS_RECT + '<path d="M20 6V34M6 20H34"/>' },
  { id: 'sanhist', nr: 2, name: 'San Hist', svg: FKS_RECT + '<path d="M20 6V34M6 18H34M6 22.5H34"/>' },
  { id: 'rettungsachse', nr: 3, name: 'Rettungsachse', zone: 'rettungsachse', stroke: RA_GREEN,
    svg: '<path d="M20 2V9M20 24V29"/><text x="20" y="21" text-anchor="middle" font-size="13" font-weight="800" font-family="Arial, Helvetica, sans-serif" fill="' + RA_GREEN + '" stroke="none">R</text><path d="M14 29H26L20 38Z" fill="' + RA_GREEN + '" stroke="none"/>' },
  { id: 'einsatzleitung', nr: 4, name: 'Einsatzleitung', svg: '<path d="M15 3V25M13.3 4.7H31M15 13H29"/><circle cx="15" cy="31" r="6"/>' },
  { id: 'sammelstelle', nr: 5, name: 'Sammelstelle Unverletzte', svg: FKS_RECT + '<path d="M6 18H34M6 22.5H34"/>' },
  { id: 'warteraum', nr: 6, name: 'Warteraum', svg: FKS_RECT + '<text x="20" y="28" text-anchor="middle" font-size="21" font-weight="800" font-family="Arial, Helvetica, sans-serif" fill="' + FKS_BLUE + '" stroke="none">W</text>' },
];
const PLACEABLE = SYMBOL_TYPES.filter((t) => !t.zone);
// Signaturen (drehbar). w/h = Grösse in Bildschirmpunkten bei 100 %
const SIGN_BLUE = '#2E9BE0';
const SIGN_TEXT = '#1B75BB';
const FONT = 'font-family="Arial, Helvetica, sans-serif" font-weight="800" text-anchor="middle"';
const circleSign = (id, letter, name, color) => ({ id, name, sign: true, w: 40, h: 40,
  svg: '<circle cx="20" cy="20" r="17" fill="' + color + '" stroke="#000" stroke-width="2.5"/><text x="20" y="27.5" font-size="21" ' + FONT + ' fill="#000">' + letter + '</text>' });
const VEHICLE_FRAME = '<rect x="1.5" y="1.5" width="69" height="29" rx="2" fill="#fff" stroke="' + SIGN_BLUE + '" stroke-width="3"/>'
  + '<path d="M54 1.5V30.5" stroke="' + SIGN_BLUE + '" stroke-width="3"/><path d="M58 8L67 16L58 24Z" fill="' + SIGN_BLUE + '"/>';
// lange Namen (z. B. «Vadiana») werden schmaler gesetzt, damit sie in das Feld vor dem Pfeil passen
const vehicle = (id, name, label) => ({ id, name, sign: true, vehicle: true, w: 72, h: 32,
  svg: VEHICLE_FRAME + '<text x="27.5" y="' + (label.length > 4 ? 20.5 : 21.5) + '" font-size="' + (label.length > 4 ? 13 : 15) + '" ' + FONT
    + (label.length > 4 ? ' textLength="46" lengthAdjust="spacingAndGlyphs"' : '') + ' fill="' + SIGN_TEXT + '">' + label + '</text>' });
const SIGN_TYPES = [
  circleSign('sig_r', 'R', 'Rettung Mensch/Tier', '#FFD600'),
  circleSign('sig_f', 'F', 'Feuer / Brandherd', '#E53935'),
  circleSign('sig_u', 'U', 'Unfall', '#43A047'),
  circleSign('sig_c', 'C', 'Gefährliche Stoffe', '#FB8C00'),
  circleSign('sig_w', 'W', 'Wasser', '#1E88E5'),
  { id: 'sig_rauch', name: 'Rauch', sign: true, w: 44, h: 32,
    svg: '<path d="M11 29C3 29 2 19 9 17C8 9 17 5 22 11C25 3 37 5 36 13C44 13 44 26 36 29Z" fill="#fff" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>'
      + '<path d="M13 22C16 19 20 24 23 21C26 18 30 23 33 20" fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="round"/>' },
  { id: 'sig_wind', name: 'Windrichtung', sign: true, w: 40, h: 40,
    svg: '<path d="M20 2L33 17H24.5V38H15.5V17H7Z" fill="#000" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>' },
  // Hydrant (Bastian 2027-01-02): steht in der Rubrik «Wasserleitungen», Leitungen rasten dort ein
  { id: 'sig_hydrant', name: 'Hydrant', sign: true, wasser: true, w: 32, h: 40,
    svg: '<g fill="#1565C0" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M9 36V14C9 8 12 5 16 5S23 8 23 14V36Z"/><rect x="2" y="17" width="7" height="9" rx="1"/><rect x="23" y="17" width="7" height="9" rx="1"/><rect x="5" y="34" width="22" height="5" rx="1"/><rect x="13" y="1.5" width="6" height="5" rx="1"/></g><circle cx="16" cy="21.5" r="4" fill="#fff"/>' },
  vehicle('sig_tlf', 'TLF', 'TLF'),
  vehicle('sig_hlf', 'HLF', 'HLF'),
  vehicle('sig_mt', 'MT', 'MT'),
  vehicle('sig_rw', 'RW', 'RW'),
  vehicle('sig_elw', 'ELW', 'ELW'),
  { id: 'sig_adl', name: 'Autodrehleiter', sign: true, vehicle: true, w: 72, h: 32,
    svg: VEHICLE_FRAME + '<path d="M7 10H49M7 22H49M11 10V22M17 10V22M23 10V22M29 10V22M35 10V22M41 10V22M47 10V22" stroke="' + SIGN_BLUE + '" stroke-width="2.5"/>' },
  { id: 'sig_luefter', name: 'Lüfter', sign: true, w: 72, h: 32,
    svg: '<path d="M3 11H12L23 3V29L12 21H3Z" fill="' + SIGN_BLUE + '"/><path d="M29 4V28M34 4V28" stroke="' + SIGN_BLUE + '" stroke-width="3"/>'
      + '<path d="M39 11H52V4L69 16L52 28V21H39Z" fill="' + SIGN_BLUE + '"/>' },
  { id: 'sig_ms', name: 'Motorspritze', sign: true, w: 36, h: 36,
    svg: '<rect x="1.5" y="1.5" width="33" height="33" fill="#fff" stroke="' + SIGN_BLUE + '" stroke-width="3"/><text x="18" y="23.5" font-size="15" ' + FONT + ' fill="' + SIGN_TEXT + '">MS</text>' },
];
/* Weitere FKS-Signaturen (Bastian 2027-01-02: «in den Einstellungen speichern … später zuordnen und freigeben»), selbst nachgezeichnet
   nach «Reglement Einsatzführung, Beilage Signaturen». In der Auswahl erst, wenn in Einstellungen › Lagekarte freigegeben
   (config/lagekarte.fks); darum hidden. Bekannt sind sie in jeder App, damit Gesetztes überall erscheint. */
const FKS_GRUPPEN = ['Entwicklung', 'Gebäude', 'Gelände', 'Wasserversorgung', 'Einsatz', 'Gefahren', 'Schäden'];
(() => {
  const K = '#111111', B = SIGN_BLUE, O = '#F08C00', R = '#E30613';
  const p = (d, c, w, fill) => '<path d="' + d + '" fill="' + (fill || 'none') + '" stroke="' + c + '" stroke-width="' + (w || 2) + '" stroke-linejoin="round" stroke-linecap="round"/>';
  const f = (d, c) => '<path d="' + d + '" fill="' + c + '"/>';
  const kr = (x, y, r, c, fill, w) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + (fill || 'none') + '" stroke="' + c + '" stroke-width="' + (w || 2) + '"/>';
  const re = (x, y, w, h, c, fill) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + (fill || 'none') + '" stroke="' + c + '" stroke-width="2"/>';
  const t = (x, y, s, c, g) => '<text x="' + x + '" y="' + y + '" font-size="' + (g || 13) + '" ' + FONT + ' fill="' + c + '">' + s + '</text>';
  // heller Grund, damit dünne Striche auf dem Luftbild lesbar bleiben
  const grund = (w, h) => '<rect width="' + w + '" height="' + h + '" rx="4" fill="#fff" fill-opacity=".88"/>';
  const add = (gruppe, id, name, inhalt, w, h, ohneGrund) => SIGN_TYPES.push({ id: 'sig_fks_' + id, name, sign: true, fks: gruppe, hidden: true, w: w || 40, h: h || 40, svg: (ohneGrund ? '' : grund(w || 40, h || 40)) + inhalt });

  const pfeil = (c, grenze) => p(grenze ? 'M3 16H30V10L46 20L30 30V24H3Z' : 'M3 16H40V10L57 20L40 30V24H3Z', K, 1.5, c) + (grenze ? p('M49 7H56V33H49Z', K, 1.5, c) : '');
  [['feuer', 'Feuer', R], ['wasser', 'Wasser', '#0072B5'], ['stoff', 'Gefahrstoff', O]].forEach(([id, n, c]) => {
    add('Entwicklung', 'entw_' + id, 'Entwicklung ' + n, pfeil(c), 60, 40, true);
    add('Entwicklung', 'grenze_' + id, 'Entwicklungsgrenze ' + n, pfeil(c, true), 60, 40, true);
  });

  const G = 'Gebäude', wand = (n) => p('M3 20H57', K) + Array.from({ length: n }, (_, i) => p('M' + (30 - (n - 1) * 3 + i * 6) + ' 11V29', K)).join('');
  add(G, 'umfassung', 'Umfassungswände', p('M5 7H36V17H55V33H5Z', K), 60, 40);
  add(G, 'geschosse', 'Anzahl Geschosse', re(3, 7, 40, 17, K) + t(23, 20.5, '-1/+3', K, 12) + p('M43 7H57M3 24V36', K), 60, 40);
  add(G, 'ei30', 'Brandwand EI 30', wand(1), 60, 40);
  add(G, 'ei60', 'Brandwand EI 60', wand(2), 60, 40);
  add(G, 'ei180', 'Brandwand EI 180', wand(3), 60, 40);
  add(G, 'tuer', 'Brandschutztüre', p('M3 24H17M43 24H57M17 16V32M43 16V32', K) + t(30, 21, 'EI 30', K, 11), 60, 40);
  add(G, 'eingang', 'Eingang mit Hausnummer', re(11, 5, 18, 18, K) + t(20, 19, '5', K, 14) + f('M20 27L27 37H13Z', K));
  add(G, 'durchgang', 'Durchgang', p('M8 6V15M8 25V34M32 6V15M32 25V34M3 20H37M31 15L37 20L31 25', K));
  add(G, 'treppe', 'Treppe', re(5, 10, 50, 20, K) + p('M13 10V30M21 10V30M29 10V30M37 10V30M45 10V30', K, 1.5), 60, 40);
  add(G, 'schieber', 'Schieber (z. B. Gas)', f('M12 3H28L20 15ZM12 27H28L20 15Z', K) + t(20, 37, 'Gas', K, 10));
  add(G, 'elektro', 'Elektrotableau', re(3, 9, 54, 22, K) + p('M10 27L28 15L26 24L48 14', K) + f('M52 12L42 13L47 20Z', K), 60, 40);
  const halb = re(6, 6, 28, 28, K, '#fff') + f('M6 6L34 34H6Z', K);
  add(G, 'kamin', 'Kamin', halb);
  add(G, 'rwa', 'Rauch- und Wärmeabzug', re(11, 6, 28, 28, K, '#fff') + f('M11 6L39 34H11Z', K) + '<text transform="rotate(-90 6 20)" x="6" y="23" font-size="9" ' + FONT + ' fill="' + K + '">RWA</text>');
  add(G, 'lift', 'Aufzug / Lift', re(6, 6, 28, 28, K) + p('M6 6L34 34M34 6L6 34', K));
  add(G, 'sprinkler', 'Sprinklerzentrale', f('M7 10L20 20L7 30ZM33 10L20 20L33 30Z', K) + kr(5, 6, 2.5, K) + kr(35, 34, 2.5, K));
  add(G, 'bmz', 'Brandmeldezentrale', re(3, 6, 54, 28, K) + p('M12 12V23', K, 4) + f('M12 26a3 3 0 1 0 .1 0Z', K), 60, 40);
  add(G, 'fst', 'Fernsignaltableau', re(3, 6, 54, 28, K) + kr(17, 20, 9, K) + p('M11 14L23 26M23 14L11 26', K), 60, 40);
  add(G, 'schluessel', 'Schlüsseldepot', re(5, 4, 30, 32, K) + kr(20, 13, 5, K) + p('M20 18V31M20 26H26M20 31H26', K));

  const L = 'Gelände';
  add(L, 'nord', 'Nordrichtung', p('M20 10V37', K, 2.5) + f('M20 2L25 13H15Z', K) + t(20, 29, 'N', K, 19));
  add(L, 'strasse', 'Strasse', p('M3 13H57M3 27H57', K), 60, 40);
  add(L, 'anmarsch', 'Anmarsch der Feuerwehr', p('M3 9H57M3 31H57M5 20H16M34 20H45', K) + t(25, 24, 'FEU', K, 11) + f('M56 20L43 15V25Z', K), 60, 40);
  add(L, 'bruecke', 'Brücke', p('M3 6L13 14H47L57 6M3 34L13 26H47L57 34', K), 60, 40);
  const gleis = (x1, x2) => p('M' + x1 + ' 20H' + x2, K) + Array.from({ length: Math.floor((x2 - x1) / 5) + 1 }, (_, i) => p('M' + (x1 + i * 5) + ' 14V26', K, 1.5)).join('');
  add(L, 'bahn_niveau', 'Bahnlinie mit Niveauübergang', gleis(3, 57) + p('M26 5V35M34 5V35', K), 60, 40);
  add(L, 'bahn_ueber', 'Bahnlinie mit Strassenüberführung', gleis(3, 18) + gleis(42, 57) + p('M17 5L24 11V29L17 35M43 5L36 11V29L43 35M24 16H36M24 24H36', K), 60, 40);
  add(L, 'bahn_unter', 'Bahnlinie mit Strassenunterführung', gleis(3, 57) + p('M24 3V12M36 3V12M24 28V37M36 28V37', K), 60, 40);
  add(L, 'strom', 'Leitung mit Spannungsangabe', p('M3 16H10M22 16H38M50 16H57', K) + kr(16, 16, 6, K) + kr(44, 16, 6, K) + t(30, 33, '16 kV', K, 12), 60, 40);

  const W = 'Wasserversorgung', mond = (x, y, r) => kr(x, y, r, K, '#fff') + f('M' + x + ' ' + (y - r) + 'A' + r + ' ' + r + ' 0 0 0 ' + x + ' ' + (y + r) + 'Z', K);
  add(W, 'reservoir', 'Reservoir', kr(20, 20, 12, K, K));
  add(W, 'ofh', 'Überflurhydrant', kr(20, 20, 13, K, '#fff') + kr(20, 20, 5, K, K));
  add(W, 'ufh', 'Unterflurhydrant', kr(20, 20, 13, K, '#fff'));
  add(W, 'innenhydrant', 'Innenhydrant mit Storzanschluss', mond(17, 20, 11) + t(43, 24, '55/75', K, 10), 60, 40);
  add(W, 'loeschposten', 'Wasserlöschposten', re(4, 9, 52, 22, K) + mond(30, 20, 9), 60, 40);
  add(W, 'bach', 'Offener Wasserverlauf', p('M3 8C16 10 18 24 31 22S46 30 57 32M3 16C14 18 18 31 30 30S46 36 55 38', B) + f('M40 30L28 22L31 31Z', B), 60, 40);
  add(W, 'see', 'Stehendes Gewässer', p('M6 12C16 3 30 12 44 9S57 20 54 28S36 34 22 33S2 24 6 12Z', B) + p('M9 15H50M8 21H53M12 27H48', B, 1.5), 60, 40);
  add(W, 'bezug', 'Möglicher Wasserbezugsort', p('M4 10L15 30H45L56 10', K) + f('M11 23L15 30H45L49 23Z', K), 60, 40);
  add(W, 'leitung150', 'Wasserleitung Ø 150', p('M4 18H46V27', K) + kr(9, 9, 4, K) + p('M9 13V18', K) + kr(46, 31, 6, K) + kr(46, 31, 2, K, K) + t(25, 32, '∅150', K, 10), 60, 40);
  add(W, 'versorgung', 'Wasserversorgung (Druck, Menge)', kr(20, 20, 18, K, '#fff') + p('M2 20H38M20 20V38', K, 1.5) + t(20, 15, '7,5', K, 10) + t(11.5, 30, '900', K, 8) + t(29, 30, '6,0', K, 9));

  const E = 'Einsatz', fz = (x, y) => p('M' + x + ' ' + y + 'V' + (y - 20) + 'H' + (x + 12) + 'M' + x + ' ' + (y - 12) + 'H' + (x + 10), B, 2.5);
  const posten = (x) => kr(x, 30, 6, B, '#fff', 2.5) + fz(x, 24);
  add(E, 'einsatzleiter', 'Einsatzleiter', posten(17) + p('M17 14H27', B, 2.5));
  add(E, 'abschnittsof', 'Abschnittsoffizier', kr(12, 30, 6, B, '#fff', 2.5) + p('M12 24V5H24M12 13H21', B, 2.5) + t(40, 33, 'Abschnitt', B, 9), 60, 40);
  add(E, 'offizier', 'Offizier', posten(17));
  add(E, 'absperrung', 'Absperrung mit Überwachung', p('M3 16H57M3 24H57M22 6V34M22 6H29M22 34H29', B) + f('M24 3H34L29 10ZM24 30H34L29 37Z', B), 60, 40);
  const leiter = (unten) => p('M15 4L' + (15 - unten) + ' 36M25 4L' + (25 + unten) + ' 36M15 10H25M14 16H26M14 22H26M13 28H27M13 34H27', B);
  add(E, 'anstellleiter', 'Anstell- / Schiebeleiter', leiter(0));
  add(E, 'strebenleiter', 'Strebenleiter mit Stützen', leiter(3) + p('M11 18L6 36M29 18L34 36', B));
  add(E, 'anhaengeleiter', 'Anhängeleiter', leiter(0) + p('M8 24V36M32 24V36M8 30H15M25 30H32', B));
  add(E, 'sprungretter', 'Sprungretter / Sprungpolster', re(5, 5, 30, 30, B) + p('M5 5L13 13M35 5L27 13M5 35L13 27M35 35L27 27M10 13H13V10M27 10V13H30M10 27H13V30M27 30V27H30', B));
  add(E, 'hrf', 'Hubrettungsfahrzeug (HRF)', re(2, 3, 68, 26, B, '#fff') + p('M54 3V29M58 9L66 16L58 23M8 9L44 21H18', B), 72, 32, true);
  add(E, 'sammelplatz', 'Sammelplatz', re(4, 8, 52, 24, B) + t(30, 26, 'S', B, 17), 60, 40);
  const ring = (s, g) => kr(20, 20, 17, B, '#fff', 2.5) + t(20, 20 + (g || 14) * .36, s, B, g || 14);
  add(E, 'material', 'Materialdepot', ring('M', 17));
  add(E, 'teilstueck', 'Transportleitung mit Teilstück', p('M3 20H45M55 10H45V30H55M45 20H53', B, 2.5), 60, 40);
  add(E, 'druck_hydrant', 'Druckleitung ab Hydrant', kr(10, 20, 6, K, '#fff') + kr(10, 20, 2, K, K) + p('M12 13V7H52M12 27V33H38', B) + f('M58 7L48 3V11ZM44 33L34 29V37Z', B), 60, 40);
  const rohr = (oben, unten) => p('M3 20H46', B, 2.5) + f('M57 20L44 14V26Z', B) + (oben ? t(26, 15, oben, B, 11) : '') + (unten ? t(14, 34, unten, B, 11) : '');
  add(E, 'rohr_sa', 'Rohr 1, Schnellangriff, 2. Stock', rohr('SA 1', '+2'), 60, 40);
  add(E, 'rohr_2', 'Rohr 2, im 3. Stock', rohr('2', '+3'), 60, 40);
  [['s', 'Schaumrohr', 'S'], ['w', 'Wasserwerfer', 'W'], ['h', 'Hydroschild', 'H'], ['p', 'Pulverpistole', 'P']].forEach(([id, n, b]) => add(E, 'rohr_' + id, n, rohr(b), 60, 40));
  add(E, 'kleinloesch', 'Kleinlöschgerät', p('M20 4L29 36H11Z', B));
  add(E, 'entrauchung', 'Entrauchung', p('M17 17V10H14L20 2L26 10H23V17', B, 2) + re(9, 19, 22, 19, K, '#fff') + f('M9 19L31 38H9Z', K));
  const dreieck = p('M20 4L37 34H3Z', B, 2.5, '#fff');
  add(E, 'beobachtung', 'Beobachtungsposten Feuerwehr', dreieck + t(20, 29, 'FW', B, 11));
  add(E, 'funk', 'Funk (z. B. Kanal 1)', p('M4 36L17 23L11 22L30 10', B, 2.5) + f('M37 5L26 7L31 15Z', B) + t(29, 30, 'K1', B, 12));
  add(E, 'abschnitt', 'Abschnitt', p('M4 14L18 6L50 12L57 24L44 33L12 30Z', B), 60, 40);
  add(E, 'info', 'Informationszentrum', p('M20 3L37 20L20 37L3 20Z', B, 2, '#fff') + t(20, 26, 'i', B, 17));
  add(E, 'medien', 'Medienkontaktstelle', re(8, 3, 24, 34, B, '#fff') + t(20, 26, 'i', B, 17));
  const kasten = re(8, 3, 24, 34, B, '#fff');
  add(E, 'kontrollstelle', 'Kontrollstelle', kasten + p('M8 20C14 12 26 12 32 20C26 28 14 28 8 20Z', B) + kr(20, 20, 1.5, B, B));
  add(E, 'patienten', 'Patientensammelstelle', kasten + p('M8 20H32M20 3V37', B));
  add(E, 'sanhist', 'Sanitätshilfsstelle', kasten + p('M8 16H32M8 24H32M20 3V37', B));
  add(E, 'sammelstelle', 'Sammelstelle', kasten + p('M8 18H32M8 24H32', B));
  add(E, 'tote', 'Totensammelstelle', kasten + p('M20 9V31M14 16H26', B));
  add(E, 'heli', 'Helikopterlandeplatz', re(3, 7, 54, 26, B, '#fff') + p('M3 24H57M30 15C24 8 16 9 16 15S24 22 30 15S44 8 44 15S36 22 30 15', B), 60, 40);
  add(E, 'polizei', 'Polizei', ring('P'), 40, 40, true);
  add(E, 'sanitaet', 'Sanität', ring('SAN', 12), 40, 40, true);
  add(E, 'feuerwehr', 'Feuerwehr', ring('FW'), 40, 40, true);
  add(E, 'chemiewehr', 'Chemiewehr', ring('CW'), 40, 40, true);
  add(E, 'armee', 'Armee', re(3, 8, 54, 24, B, '#fff') + t(30, 25, 'A', B, 14), 60, 40);
  add(E, 'zivilschutz', 'Zivilschutz', ring('ZS'), 40, 40, true);
  const kp = (s) => p('M13 16V37M8 31L18 40M18 31L8 40', B) + kr(24, 14, 12, B, '#fff') + t(24, 19, s, B, 14);
  add(E, 'kp_front', 'KP Front (mobil)', kp('F'), 40, 42);
  add(E, 'kp_rueck', 'KP Rückwärtiges (mobil)', kp('R'), 40, 42);

  const warn = (inhalt) => p('M20 4L38 35H2Z', O, 2.5, '#fff') + inhalt;
  const D = 'Gefahren', w = (id, n, inhalt) => add(D, id, n, warn(inhalt), 40, 40, true);
  w('achtung', 'Achtung, besondere Gefahr', p('M20 14V25', O, 4) + kr(20, 31, 1.5, O, O));
  w('explosion', 'Explosion', t(20, 31, 'Ex', O, 13));
  w('gas', 'Gas', t(20, 31, 'G', O, 14));
  w('chemie', 'Chemikalien', t(20, 31, 'C', O, 14));
  w('radio', 'Radioaktive Stoffe', kr(20, 25, 2.5, O, O) + f('M18 21L14.500 15.500A11 11 0 0 1 25.500 15.500L22 21ZM24.500 25H31A11 11 0 0 1 25.500 34.500L22 29ZM18 29L14.500 34.500A11 11 0 0 1 9 25H15.500Z', O));
  w('strom', 'Elektrizität', p('M22 13L15 25H21L18 32', O, 2.5) + f('M16 35L16 28L22 31Z', O));
  w('wassergefahr', 'Gefahr durch Löschen mit Wasser', t(20, 30, 'W', O, 14) + p('M10 26H30', O, 2));

  const S = 'Schäden', kreuz = (n) => Array.from({ length: n }, (_, i) => { const o = (i - (n - 1) / 2) * 8; return p('M' + (9 + o) + ' 9L' + (31 + o) + ' 31M' + (31 + o) + ' 9L' + (9 + o) + ' 31', R, 2.5); }).join('');
  add(S, 'keine_leiter', 'Retten mit Leitern unmöglich', p('M5 5H30V14H55V27H5Z', K) + p('M5 33H40', O, 3) + t(22, 39, 'x', O, 12), 60, 40);
  add(S, 'ueberschwemmung', 'Überschwemmung', '<ellipse cx="23" cy="20" rx="19" ry="11" fill="none" stroke="' + R + '" stroke-width="2.5"/>' + p('M42 20H52', R) + f('M58 20L50 16V24Z', R), 60, 40);
  add(S, 'rutsch', 'Rutschgebiet', p('M4 12C14 40 46 40 56 12', R, 2.5) + p('M8 14L13 12M13 24L18 20M22 31L25 26M30 33V28M38 31L35 26M47 24L42 20M52 14L47 12', R, 1.5) + p('M30 3V16', R) + f('M30 22L26 14H34Z', R), 60, 40);
  add(S, 'beschaedigung', 'Beschädigung', kreuz(1));
  add(S, 'teilzerstoert', 'Teilzerstörung', kreuz(2));
  add(S, 'totalzerstoert', 'Totalzerstörung', kreuz(3));
})();
// Zonen wie im FKS-Schema: Gefahrenzone rot, Sperrzone gelb (beide mit rot-weisser Absperrung),
// Verkehrsumleitzone nur als Umriss. «order» bestimmt, was oben liegt.
const WL_BLUE = '#1565C0';
const okFarbe = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const LINE_TYPES = [
  { id: 'rettungsachse', name: 'Rettungsachse', color: RA_GREEN, width: 6, closed: false, dashed: true, axis: true, casing: true, order: 3 },
  { id: 'gefahrenzone', name: 'Gefahrenzone', color: '#D32F2F', width: 4, closed: true, dashed: true, barrier: true, fill: '#E8603C', fillOpacity: 0.45, order: 2 },
  { id: 'sperrzone', name: 'Sperrzone', color: '#D32F2F', width: 4, closed: true, dashed: true, barrier: true, fill: '#FFE45C', fillOpacity: 0.32, order: 1 },
  { id: 'verkehrsumleitung', name: 'Verkehrsumleitzone', color: '#F57C00', width: 4, closed: true, dashed: true, order: 0 },
  // Fassade: 4 Punkte, jede Seite in eigener Farbe (1 weiss, 2 grün, 3 schwarz, 4 rot)
  { id: 'fassade', name: 'Fassade', color: '#2E7D32', width: 7, closed: true, facade: true, order: 4 },
  // Wasserleitungen (Bastian 2027-01-01): Farbe für alle gleich (Einstellungen › Lagekarte, Standard Blau), gespeichert pro Leitung
  // (line.color), darum unterscheiden sie sich durch Dicke und Strich. Transportleitung mit 3er-Abgang: Verteiler am letzten Punkt.
  { id: 'wl_zub', name: 'Zubringerleitung', color: WL_BLUE, width: 6, closed: false, wasser: true, casing: true, dash: [14, 8], order: 3.5 },
  { id: 'wl_trans', name: 'Transportleitung', color: WL_BLUE, width: 7, closed: false, wasser: true, casing: true, order: 3.5 },
  { id: 'wl_trans3', name: 'Transportleitung mit 3er-Abgang', color: WL_BLUE, width: 7, closed: false, wasser: true, casing: true, verteiler: true, order: 3.5 },
  { id: 'wl_druck', name: 'Druckleitung', color: WL_BLUE, width: 4, closed: false, wasser: true, casing: true, order: 3.6 },
  { id: 'wl_schnell', name: 'Schnellangriff', color: WL_BLUE, width: 3, closed: false, wasser: true, casing: true, dash: [1, 7], order: 3.7 },
  // Freihand mit dem Stift; Farbe pro Strich gespeichert
  { id: 'stift', name: 'Freihand', color: '#D32F2F', width: 4, closed: false, freehand: true, order: 5 },
];
const FACADE_COLORS = ['#FFFFFF', '#2E7D32', '#000000', '#D32F2F'];
/* Wasserleitung: Typ mit der Farbe der Leitung (line.color), sonst Standard */
const wasserTyp = (t, line) => (t && t.wasser && line && okFarbe(line.color) ? Object.assign({}, t, { color: line.color }) : t);
/* 3er-Abgang (Verteiler) am Ende einer Transportleitung: Kreis mit drei Abgängen nach rechts. Der Aufrufer dreht das umgebende
   Element um angle (rad) in Richtung der Leitung; die «3» wird hier zurückgedreht, damit sie aufrecht bleibt. */
function verteilerSvg(color, size, angle) {
  const p = 'M20 20L33 8M20 20H36M20 20L33 32';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 40 40">'
    + '<path d="' + p + '" stroke="#fff" stroke-width="8" stroke-linecap="round" fill="none"/><path d="' + p + '" stroke="' + color + '" stroke-width="4.5" stroke-linecap="round" fill="none"/>'
    + '<circle cx="20" cy="20" r="8.5" fill="' + color + '" stroke="#fff" stroke-width="2.5"/>'
    + '<text x="20" y="24.5" text-anchor="middle" font-size="12" font-weight="800" font-family="Arial, Helvetica, sans-serif" fill="#fff" transform="rotate(' + (-(angle || 0) * 180 / Math.PI) + ' 20 20)">3</text></svg>';
}
/* Richtung am letzten Punkt (Bildschirm), pts = [{x,y}, …] */
const endWinkel = pts => { const a = pts[pts.length - 2], b = pts[pts.length - 1]; return Math.atan2(b.y - a.y, b.x - a.x); };
/* Leitungen am 3er-Abgang (Bastian 2027-01-02): line.von / line.bis = { line: id, ab: 1|2|3 }. Gespeichert ist der Punkt in der
   Mitte des Verteilers; gezeichnet wird ab der Spitze des gewählten Abgangs (in Bildschirmpunkten, darum bei jedem Zoom passend).
   pt(point) liefert die Bildschirm-/Bildkoordinaten eines gespeicherten Punkts { latitude, longitude }. */
const ABGAENGE = [[13, -12], [16, 0], [13, 12]];
function abgangSpitzen(v, pt) {
  const n = v.points.length, a = pt(v.points[n - 2]), b = pt(v.points[n - 1]), w = Math.atan2(b.y - a.y, b.x - a.x), f = 0.95 * (v.scale || 1);
  return ABGAENGE.map(([x, y]) => ({ x: b.x + (Math.cos(w) * x - Math.sin(w) * y) * f, y: b.y + (Math.sin(w) * x + Math.cos(w) * y) * f }));
}
/* px = Bildschirmpunkte der Leitung; Anfang/Ende am Abgang wird ersetzt. Gibt true zurück, wenn etwas geändert wurde */
function abgangPx(lines, line, px, pt) {
  let ch = false;
  [['von', 0], ['bis', px.length - 1]].forEach(([k, i]) => {
    const r = line && line[k]; if (!r || !r.line || !(r.ab >= 1 && r.ab <= 3) || !px[i]) return;
    const v = (lines || []).find(l => l.id === r.line); if (!v || v.typeId !== 'wl_trans3' || !v.points || v.points.length < 2) return;
    px[i] = abgangSpitzen(v, pt)[r.ab - 1]; ch = true;
  });
  return ch;
}
/* Dasselbe für Leaflet: pts = [[lat, lng], …] */
function abgangLL(map, lines, line, pts) {
  if (!line || !((line.von && line.von.line) || (line.bis && line.bis.line))) return pts;
  const px = pts.map(p => map.latLngToContainerPoint(p));
  if (!abgangPx(lines, line, px, p => map.latLngToContainerPoint([p.latitude, p.longitude]))) return pts;
  return px.map(q => { const ll = map.containerPointToLatLng([q.x, q.y]); return Array.isArray(ll) ? ll : [ll.lat, ll.lng]; });
}
function svgDoc(t, size, height) {
  if (t.sign) return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + (height || size) + '" viewBox="0 0 ' + t.w + ' ' + t.h + '">' + t.svg + '</svg>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 40 40" fill="none" stroke="' + (t.stroke || FKS_BLUE) + '" stroke-width="4">' + t.svg + '</svg>';
}

/* Rettungsachse: «R» mit kleinem Richtungspfeil alle 90 Bildschirmpunkte und ein Pfeil am Ende (wie in der Lagekarte, PR #32).
   latlngs = [[lat,lng], …]. Positionen in Bildschirmpunkten berechnet, darum nach dem Zoomen neu zeichnen. */
function axisDecor(L, map, layer, latlngs, color, k) {
  if (!latlngs || latlngs.length < 2) return;
  k = k || 1; color = color || RA_GREEN;
  const pts = latlngs.map(ll => map.latLngToContainerPoint(ll)), step = 90 * k, at = p => map.containerPointToLatLng([p.x, p.y]);
  const arrow = (sz, ang) => `<div style="transform:rotate(${ang}rad);width:${sz}px;height:${sz}px"><svg width="${sz}" height="${sz}" viewBox="0 0 22 22"><path d="M3 4L19 11L3 18Z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg></div>`;
  const add = (p, html, w, h) => L.marker(at(p), { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html, iconSize: [w, h], iconAnchor: [w / 2, h / 2] }) }).addTo(layer);
  const rw = Math.round(18 * k), rh = Math.round(20 * k), ss = Math.round(20 * k), as = Math.round(24 * k);
  let next = 45 * k, walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    while (len && next <= walked + len - 30 * k) {
      const f = (next - walked) / len, g = f + (22 * k) / len;
      add({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, `<div style="width:${rw}px;height:${rh}px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:4px;font:800 ${Math.round(15 * k)}px Arial,Helvetica,sans-serif;color:${color};box-shadow:0 0 0 1.5px ${color}">R</div>`, rw, rh);
      add({ x: a.x + (b.x - a.x) * g, y: a.y + (b.y - a.y) * g }, arrow(ss, ang), ss, ss);
      next += step;
    }
    walked += len;
  }
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  add(b, arrow(as, Math.atan2(b.y - a.y, b.x - a.x)), as, as);
}

/* Nur-Ansicht einer Lageskizze auf einer Leaflet-Karte (Einsatzleiter). d = Zeichnung aus der Lagekarte
   {symbols, lines, pin}. Symbole wachsen mit dem Zoom wie in der Lagekarte (16–240 Punkte). */
const REF_ZOOM = 17;
const needsCasing = c => c === '#FFFFFF' || c === '#FFD600';
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtM = m => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',') + ' km');
// Punkt im Abstand r (Meter) nordöstlich der Mitte: dort steht die Meter-Angabe (wie in der Lagekarte)
const ringPoint = (c, r) => [c.latitude + (r * Math.SQRT1_2) / 111320, c.longitude + (r * Math.SQRT1_2) / (111320 * Math.cos((c.latitude * Math.PI) / 180))];
/* Eigene Signaturen (Einstellungen › Lagekarte, Bastian 2027-01-01): ein kleines Bild (PNG/JPEG/WebP als data:-URL).
   Jede gesetzte eigene Signatur trägt ihr Bild selbst mit (img, ew, eh, nm, fz), damit Einsatzleiter, FU, ELW, Archiv und PDF
   sie auch dann richtig zeigen, wenn sie in den Einstellungen später umbenannt, ausgeblendet oder gelöscht wird.
   eigen(def) nimmt den Eintrag aus den Einstellungen { id, name, img, w, h, fz } oder ein gesetztes Symbol { typeId, nm, img, ew, eh, fz }. */
const IMG_OK = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const okImg = s => typeof s === 'string' && s.length < 60000 && IMG_OK.test(s);
function eigen(def) {
  if (!def || !okImg(def.img)) return null;
  const id = String(def.id || def.typeId || ''); if (!/^eig_[a-z0-9]{3,30}$/.test(id)) return null;
  const n = (v, d) => (typeof v === 'number' && isFinite(v) ? Math.max(8, Math.min(120, v)) : d);
  const w = n(def.w != null ? def.w : def.ew, 40), h = n(def.h != null ? def.h : def.eh, 40);
  return { id, name: String(def.name || def.nm || 'Eigene Signatur').slice(0, 40), sign: true, vehicle: !!def.fz, eigen: true, w, h, img: def.img,
    svg: '<image href="' + def.img + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet"/>' };
}
/* Ausbreitung / Stockwerk an einer Signatur (Bastian 2027-01-02: «+1 oder +3 oder -1 sowie links/rechts/hoch/runter»):
   symbol.aus = { st: Stockwerk (-9…20), l, r, o, u: Ausbreitung je Richtung (0…20) }, 0 = nichts.
   Masse wie eine Signatur 40 × 40 mit der Mitte bei 0/0; die Pfeile drehen mit der Signatur. */
function ausTeile(t, s) {
  const a = s && s.aus; if (!a) return null;
  const n = (v, min) => Math.max(min, Math.min(20, Math.round(+v) || 0)), st = n(a.st, -9), l = n(a.l, 0), r = n(a.r, 0), o = n(a.o, 0), u = n(a.u, 0);
  if (!(st || l || r || o || u)) return null;
  const m = /<circle[^>]*fill="(#[0-9a-f]{6})"/i.exec((t && t.svg) || ''), farbe = m ? m[1] : '#16181A', halo = farbe.toUpperCase() === '#FFD600' ? '#000' : '#fff';
  // Pfeile drehen mit der Signatur (schräg stehende Häuser, Bastian 2027-01-02); die Zahlen wandern mit, bleiben aber aufrecht
  const dreh = +s.rotation || 0, si = Math.sin(dreh * Math.PI / 180), co = Math.cos(dreh * Math.PI / 180);
  const pfeile = [], texte = [];   // Pfeil: [Strich, Spitze] (ungedreht) · Text: [Inhalt, Mitte x, y] (schon gedreht)
  // x, y = Platz ungedreht · qx, qy = Richtung vom Pfeil zur Zahl: liegt die nach dem Drehen quer, braucht die Zahl mehr Abstand
  const zahl = (txt, x, y, qx, qy) => { const d = 6 * Math.abs(qx * co - qy * si); texte.push([txt, x * co - y * si + d * (qx * co - qy * si), x * si + y * co + d * (qx * si + qy * co)]); };
  if (st) zahl((st > 0 ? '+' : '−') + Math.abs(st), 33, -11, 0, 0);
  if (r) { pfeile.push(['M24 27H48', 'M46 20L59 27L46 34Z']); zahl('+' + r, 37, 14, 0, -1); }
  if (l) { pfeile.push(['M-24 27H-48', 'M-46 20L-59 27L-46 34Z']); zahl('+' + l, -37, 14, 0, -1); }
  if (o) { pfeile.push(['M10 -23V-47', 'M3 -45L10 -58L17 -45Z']); zahl('+' + o, -7, -38, -1, 0); }
  if (u) { pfeile.push(['M10 23V47', 'M3 45L10 58L17 45Z']); zahl('+' + u, -7, 38, -1, 0); }
  return { farbe, halo, dreh, pfeile, texte };
}
const AUS_FONT = 'Arial,Helvetica,sans-serif';
// SVG um die Signatur herum; box = Kantenlänge der Signatur in Bildschirmpunkten, das Bild ist 3,5-mal so gross
function ausSvg(t, s, box) {
  const A = ausTeile(t, s); if (!A) return '';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + box * 3.5 + '" height="' + box * 3.5 + '" viewBox="-70 -70 140 140">'
    + '<g transform="rotate(' + A.dreh + ')">' + A.pfeile.map(([d, k]) => '<path d="' + d + k + '" fill="none" stroke="' + A.halo + '" stroke-width="6.5" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="' + A.farbe + '" stroke-width="4.5"/><path d="' + k + '" fill="' + A.farbe + '"/>').join('') + '</g>'
    + A.texte.map(([txt, x, y]) => '<text x="' + x.toFixed(1) + '" y="' + (y + 5).toFixed(1) + '" font-family="' + AUS_FONT + '" font-size="15" font-weight="800" text-anchor="middle" fill="' + A.farbe + '" stroke="' + A.halo + '" stroke-width="3" stroke-linejoin="round" paint-order="stroke">' + txt + '</text>').join('') + '</svg>';
}
// dasselbe auf eine Bildfläche (Drucken): Mitte der Signatur bei 0/0, k = Punkte pro Einheit
function ausCanvas(c, t, s, k) {
  const A = ausTeile(t, s); if (!A) return;
  c.save(); c.scale(k, k); c.lineJoin = 'round'; c.lineCap = 'butt';
  c.save(); c.rotate(A.dreh * Math.PI / 180);
  A.pfeile.forEach(([d, sp]) => { c.strokeStyle = A.halo; c.lineWidth = 6.5; c.stroke(new Path2D(d + sp)); c.strokeStyle = c.fillStyle = A.farbe; c.lineWidth = 4.5; c.stroke(new Path2D(d)); c.fill(new Path2D(sp)); });
  c.restore();
  c.font = '800 15px ' + AUS_FONT; c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  A.texte.forEach(([txt, x, y]) => { c.strokeStyle = A.halo; c.lineWidth = 3; c.strokeText(txt, x, y + 5); c.fillStyle = A.farbe; c.fillText(txt, x, y + 5); });
  c.restore();
}
function drawReadOnly(L, map, layer, d, opt) {
  if (!d) return;
  const z = map.getZoom(), lt = id => LINE_TYPES.find(t => t.id === id) || LINE_TYPES[0];
  const items = PLACEABLE.concat(SIGN_TYPES);
  (d.lines || []).slice().sort((a, b) => lt(a.typeId).order - lt(b.typeId).order).forEach(line => {
    const t = wasserTyp(lt(line.typeId), line), pts = abgangLL(map, d.lines, line, (line.points || []).map(p => [p.latitude, p.longitude])), k = line.scale || 1;
    if (pts.length < 2) return;
    const poly = (o) => (t.closed && pts.length >= 3 ? L.polygon(pts, o) : L.polyline(pts, o)).addTo(layer);
    const base = { interactive: false, lineJoin: 'round', lineCap: 'round' };
    if (t.facade) {
      const sides = []; for (let i = 1; i < pts.length; i++) sides.push([pts[i - 1], pts[i]]); if (pts.length === 4) sides.push([pts[3], pts[0]]);
      sides.forEach((sg, i) => L.polyline(sg, { ...base, color: i === 0 ? '#000' : '#fff', weight: 7 * k + 4 }).addTo(layer));
      sides.forEach((sg, i) => L.polyline(sg, { ...base, color: FACADE_COLORS[i], weight: 7 * k }).addTo(layer));
    } else if (t.freehand) {
      const c = line.color || t.color;
      if (needsCasing(c)) L.polyline(pts, { ...base, color: '#333', weight: t.width * k + 2 }).addTo(layer);
      L.polyline(pts, { ...base, color: c, weight: t.width * k }).addTo(layer);
    } else {
      if (t.barrier) poly({ ...base, color: '#fff', weight: (t.width + 2) * k, fill: false });
      if (t.casing) L.polyline(pts, { ...base, color: '#fff', weight: t.width * k + 5 }).addTo(layer);
      const dash = t.dash ? t.dash.map(x => x * k).join(' ') : t.dashed ? (t.axis ? [14, 10] : [12, 8]).map(x => x * k).join(' ') : null;
      poly({ ...base, color: t.color, weight: t.width * k, dashArray: dash, lineCap: t.barrier ? 'butt' : 'round', fill: !!t.fill, fillColor: t.fill || t.color, fillOpacity: t.fill ? t.fillOpacity : 0 });
      if (t.axis) axisDecor(L, map, layer, pts, t.color, k);   // Richtung der Rettungsachse
      if (t.verteiler) {   // 3er-Abgang am Ende der Transportleitung
        const sz = Math.round(38 * k), ang = endWinkel(pts.map(ll => map.latLngToContainerPoint(ll)));
        L.marker(pts[pts.length - 1], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: '<div style="width:' + sz + 'px;height:' + sz + 'px;transform:rotate(' + ang + 'rad)">' + verteilerSvg(t.color, sz, ang) + '</div>', iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] }) }).addTo(layer);
      }
    }
  });
  (d.symbols || []).forEach(s => {
    const c = s.coordinate; if (!c) return;
    const ll = [c.latitude, c.longitude], f = Math.pow(2, z - (s.z != null ? s.z : REF_ZOOM)) * (s.scale || 1);
    let html, box;
    if (s.typeId === 'text') {
      const px = Math.round(Math.max(8, Math.min(120, 20 * f))), col = s.color || '#000', halo = needsCasing(col) ? '#000' : '#fff';
      box = px * 2;
      html = `<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(${s.rotation || 0}deg);white-space:nowrap;font:800 ${px}px Arial,Helvetica,sans-serif;color:${col};text-shadow:-1px -1px 0 ${halo},1px -1px 0 ${halo},-1px 1px 0 ${halo},1px 1px 0 ${halo},0 0 3px ${halo}">${escH(s.text || '')}</div>`;
    } else {
      const t = items.find(x => x.id === s.typeId) || eigen(s); if (!t) return;
      const b = t.sign ? Math.max(t.w, t.h) : 46, k = Math.max(16 / b, Math.min(240 / b, f)); box = Math.round(b * k);
      html = t.sign
        ? `<div style="width:${box}px;height:${box}px;display:flex;align-items:center;justify-content:center;transform:rotate(${s.rotation || 0}deg)">${svgDoc(t, Math.round(t.w * k), Math.round(t.h * k))}</div>`
        : `<div style="width:${box}px;height:${box}px;background:#fff;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center">${svgDoc(t, box - 4)}</div>`;
    }
    L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html, iconSize: [box, box], iconAnchor: [box / 2, box / 2] }) }).addTo(layer);
    const at = s.aus && (items.find(x => x.id === s.typeId) || eigen(s)), av = at ? ausSvg(at, s, box) : '';   // eigene Marke: wird nicht mitgedreht
    if (av) L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: `<div style="width:${box * 3.5}px;height:${box * 3.5}px;line-height:0;pointer-events:none">${av}</div>`, iconSize: [box * 3.5, box * 3.5], iconAnchor: [box * 1.75, box * 1.75] }) }).addTo(layer);
  });
  // Messungen (Feuerwehr, Lagekarte › Werkzeug › Distanz messen): gestrichelte Linie, Meter pro Strecke, bei mehreren Strecken Total
  const tag = (ll, txt) => L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [0, 0], iconAnchor: [0, 0],
    html: `<div style="position:absolute;transform:translate(-50%,-50%);white-space:nowrap;font:800 12px Arial,Helvetica,sans-serif;padding:1px 6px;border-radius:10px;background:#fff;color:#1f2a44;border:2px solid #1f2a44">${escH(txt)}</div>` }) }).addTo(layer);
  (d.measures || []).forEach(ms => {
    const pts = (ms && ms.points || []).filter(q => q && typeof q.latitude === 'number').map(q => [q.latitude, q.longitude]); if (pts.length < 2) return;
    L.polyline(pts, { interactive: false, color: '#fff', weight: 7, opacity: .9 }).addTo(layer);
    L.polyline(pts, { interactive: false, color: '#1f2a44', weight: 3.5, dashArray: '9 7' }).addTo(layer);
    let tot = 0;
    pts.forEach((p, i) => { L.circleMarker(p, { radius: 5, interactive: false, color: '#1f2a44', weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(layer);
      if (i) { const dd = map.distance(pts[i - 1], p); tot += dd; tag([(p[0] + pts[i - 1][0]) / 2, (p[1] + pts[i - 1][1]) / 2], fmtM(dd)); } });
    if (pts.length > 2) tag(pts[pts.length - 1], 'Total ' + fmtM(tot));
  });
  // Gefahrenradius (Feuerwehr) bzw. Radius-Kreise (Polizei): Mitte + ein oder mehrere Radien in Metern, gleich wie in der Lagekarte
  (d.circles || []).forEach(c => {
    if (!c || !c.coordinate || !Array.isArray(c.radii)) return;
    const ctr = [c.coordinate.latitude, c.coordinate.longitude], rs = c.radii.filter(r => typeof r === 'number' && r > 0).sort((a, b) => a - b);
    rs.forEach((r, i) => {
      L.circle(ctr, { radius: r, interactive: false, color: '#D32F2F', weight: 2.5, dashArray: '8 6', fillColor: '#D32F2F', fillOpacity: i === 0 ? 0.12 : 0.06 }).addTo(layer);
      L.marker(ringPoint(c.coordinate, r), { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [0, 0], iconAnchor: [0, 0],
        html: `<div style="position:absolute;transform:translate(-50%,-50%);white-space:nowrap;font:800 12px Arial,Helvetica,sans-serif;padding:2px 7px;border-radius:10px;background:#D32F2F;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35)">${fmtM(r)}</div>` }) }).addTo(layer);
    });
    L.circleMarker(ctr, { radius: 6, interactive: false, color: '#fff', weight: 3, fillColor: '#D32F2F', fillOpacity: 1 }).addTo(layer);
  });
  if (d.pin && d.pin.latitude != null && !(opt && opt.noPin)) {
    L.marker([d.pin.latitude, d.pin.longitude], { interactive: false, icon: L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#d32f2f;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>', iconSize: [18, 18], iconAnchor: [9, 18] }) }).addTo(layer);
  }
}
/* Umgrenzung aller Einträge einer Skizze: [[s,w],[n,o]] oder null */
function bounds(d) {
  const p = []; if (!d) return null;
  (d.symbols || []).forEach(s => s.coordinate && p.push([s.coordinate.latitude, s.coordinate.longitude]));
  (d.lines || []).forEach(l => (l.points || []).forEach(q => p.push([q.latitude, q.longitude])));
  (d.measures || []).forEach(m => (m && m.points || []).forEach(q => q && p.push([q.latitude, q.longitude])));
  (d.circles || []).forEach(c => { if (!c || !c.coordinate || !Array.isArray(c.radii) || !c.radii.length) return; const r = Math.max(...c.radii);
    p.push(ringPoint(c.coordinate, r), ringPoint(c.coordinate, -r)); });
  if (d.pin && d.pin.latitude != null) p.push([d.pin.latitude, d.pin.longitude]);
  if (!p.length) return null;
  return [[Math.min(...p.map(x => x[0])), Math.min(...p.map(x => x[1]))], [Math.max(...p.map(x => x[0])), Math.max(...p.map(x => x[1]))]];
}

/* Absprachepunkte aus dem Einsatzleiter (Bastian 2026-12-22): Der Einsatzleiter setzt, verschiebt oder entfernt die 6 FKS-Punkte
   direkt. Er schreibt sie nach Firestore «journale/{fw<Zeit>}/lage/ap» als { p: { typeId: { lat, lng, adr, t, by } | { del: true, t },
   rettungsachse: { pts: [{ la, lo }, …], von, bis, t } } }. Die Lagekarte übernimmt jeden Eintrag, der neuer ist als ihr Stand
   (apT[typeId] = Zeit des zuletzt übernommenen Eintrags), in ihre Skizze und sendet sie wieder an den Einsatzleiter.
   Pro Art gilt immer das erste Symbol der Skizze (bzw. die erste Rettungsachse). applyAP ändert d direkt und gibt true zurück,
   wenn sich etwas geändert hat; apT wird nachgeführt. Gleiche Funktion in Lagekarte und Einsatzleiter = gleiche Anzeige. */
const AP_IDS = SYMBOL_TYPES.map(t => t.id);
const apNew = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function applyAP(d, p, apT) {
  if (!d || !p) return false; d.symbols = d.symbols || []; d.lines = d.lines || [];
  let ch = false;
  AP_IDS.forEach(id => {
    const e = p[id]; if (!e || !(e.t > (apT[id] || 0))) return;
    apT[id] = e.t; ch = true;
    if (id === 'rettungsachse') {
      const i = d.lines.findIndex(l => l.typeId === 'rettungsachse');
      // Punkte als { la, lo } (Firestore kann keine Listen in Listen speichern); alte Form [lat, lng] geht auch
      const pts = Array.isArray(e.pts) ? e.pts.map(q => Array.isArray(q) ? (q.length === 2 ? { latitude: +q[0], longitude: +q[1] } : null) : (q && typeof q.la === 'number' ? { latitude: q.la, longitude: q.lo } : null)).filter(Boolean) : [];
      if (e.del || pts.length < 2) { if (i >= 0) d.lines.splice(i, 1); return; }
      if (i >= 0) d.lines[i].points = pts; else d.lines.push({ id: apNew(), typeId: 'rettungsachse', points: pts });
      return;
    }
    const i = d.symbols.findIndex(s => s.typeId === id);
    if (e.del || typeof e.lat !== 'number' || typeof e.lng !== 'number') { if (i >= 0) d.symbols.splice(i, 1); return; }
    const c = { latitude: e.lat, longitude: e.lng };
    if (i >= 0) d.symbols[i].coordinate = c; else d.symbols.push({ id: apNew(), typeId: id, coordinate: c, z: e.z || 18 });
  });
  return ch;
}
/* Nächste Adresse bei swisstopo (Gebäude- und Wohnungsregister), «bei …» wenn weiter als 25 m; null wenn nichts gefunden.
   Gleiche Regeln wie in der Lagekarte (dort eigene Kopie). */
const ADR_URL = 'https://api3.geo.admin.ch/rest/services/api/MapServer/identify?geometryType=esriGeometryPoint&sr=4326&imageDisplay=100,100,96&tolerance=50&layers=all:ch.bfs.gebaeude_wohnungs_register&returnGeometry=true&lang=de';
const adrCache = {};
function addressAt(lat, lng) {
  const k = lat.toFixed(5) + ',' + lng.toFixed(5); if (adrCache[k]) return adrCache[k];
  const dd = 0.0012;
  const ask = fetch(ADR_URL + '&geometry=' + lng + ',' + lat + '&mapExtent=' + (lng - dd) + ',' + (lat - dd) + ',' + (lng + dd) + ',' + (lat + dd)).then(r => r.json()).then(data => {
    let best = null;
    (data.results || []).forEach(r => {
      const a = r.attributes || r.properties || {}, g = r.geometry || {};
      const x = g.x != null ? g.x : g.coordinates ? g.coordinates[0] : null, y = g.y != null ? g.y : g.coordinates ? g.coordinates[1] : null;
      const street = a.strname_deinr || [Array.isArray(a.strname) ? a.strname[0] : a.strname, a.deinr].filter(Boolean).join(' ');
      if (!street) return;
      const place = [a.dplz4, a.dplzname || a.ggdename].filter(Boolean).join(' ');
      const m = x == null ? 0 : Math.hypot((x - lng) * 111320 * Math.cos((lat * Math.PI) / 180), (y - lat) * 110540);
      const rank = m + (/\d\.\d+\s*$/.test(street) ? 20 : 0);
      if (!best || rank < best.rank) best = { m, rank, text: street + (place ? ', ' + place : '') };
    });
    return best ? (best.m > 25 ? 'bei ' : '') + best.text : null;
  }).catch(() => null);
  const p = Promise.race([ask, new Promise(res => setTimeout(() => res(null), 5000))]);
  adrCache[k] = p; p.then(v => { if (v == null) delete adrCache[k]; });   // nichts gefunden / kein Netz: später nochmals fragen
  return p;
}
window.LAGE_TYPEN = { FKS_GRUPPEN, drawReadOnly, ausSvg, ausCanvas, eigen, okImg, WL_BLUE, okFarbe, wasserTyp, verteilerSvg, endWinkel, abgangSpitzen, abgangPx, abgangLL, fmtM, ringPoint, axisDecor, bounds, applyAP, addressAt, AP_IDS,  FKS_BLUE, RA_GREEN, FKS_RECT, SYMBOL_TYPES, PLACEABLE, SIGN_BLUE, SIGN_TEXT, FONT, circleSign, VEHICLE_FRAME, vehicle, SIGN_TYPES, LINE_TYPES, FACADE_COLORS, svgDoc };
})();
