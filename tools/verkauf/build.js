// Verkaufs-Build der Polizei Lagekarte: stellt das Kundenpaket zusammen (ohne Feuerwehr-Teile).
// Aufruf über tools/build-verkauf.sh (erzeugt zuerst web/privat/index.html mit tools/build-privat.sh).
//   node tools/verkauf/build.js <Zielordner>
// Die Feuerwehr-Apps und die Polizei Lagekarte im Repository bleiben unverändert; geändert wird nur die Kopie im Zielordner.
'use strict';
const fs = require('fs');
const path = require('path');
const { clean } = require('./entferne.js');

const ROOT = path.resolve(__dirname, '../..');
const WEB = process.env.VERKAUF_WEB || path.join(ROOT, 'web'); // Kopie von web/ nach tools/build-privat.sh
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'verkauf-paket'));
const APP = path.join(OUT, 'app');

// Ersetzen mit Prüfung: fehlt die Stelle (Quelle geändert), bricht der Build ab, statt still etwas zu übersehen
function rep(src, a, b, what) {
  const n = src.split(a).length - 1;
  if (n !== 1) throw new Error('verkauf: ' + (what || 'Stelle') + (n ? ' mehrfach' : ' nicht gefunden') + ': ' + a.slice(0, 120));
  return src.replace(a, () => b);
}
// Text von a bis vor b (b bleibt) entfernen
function cut(src, a, b, what) {
  const i = src.indexOf(a), j = src.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error('verkauf: ' + what + ' nicht gefunden');
  return src.slice(0, i) + src.slice(j);
}
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
function write(rel, text) { const f = path.join(APP, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
function copy(rel, to) {
  const f = path.join(APP, to || rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(path.join(WEB, rel), f);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(APP, { recursive: true });

// ---------- privat/index.html ----------
let html = read('privat/index.html');
html = rep(html, '  <!-- automatisch erzeugt aus web/index.html durch tools/build-privat.sh, nicht von Hand ändern -->\n', '');
// Einstellungen gut sichtbar oben
html = html.replace(/  <script>window\.LAGE_CFG = \{ (prefix: 'privatkarte\.', privat: true, name: 'Polizei Lagekarte', version: '[^']*') \};<\/script>\n/, (m, inner) =>
  '  <!-- Einstellungen der App. Live-Zusammenarbeit (nur mit eigenem Server, siehe live-server/README.md) einschalten:\n'
  + '       im Objekt unten  live: \'https://lage.beispiel.ch\',  ergänzen. Ohne diesen Eintrag ist das Modul unsichtbar. -->\n'
  + '  <script>window.LAGE_CFG = { ' + inner + ' };</script>\n');
if (!html.includes('Einstellungen der App.')) throw new Error('verkauf: LAGE_CFG nicht gefunden');
html = rep(html, '  <script src="shared/fwdemo.js?v=3"></script>\n', '', 'Demo-Modus');
html = rep(html, '  <script src="shared/fwform.js?v=1"></script>\n', '', 'Fenster Neuer Einsatz');
// Skizzen-Übersicht (Dashboard): Stil und Inhalt
html = cut(html, '    /* ---------- Dashboard (Startansicht der Lagekarte) ---------- */\n', '    .tag {', 'Dashboard-Stil');
html = rep(html, '    .tag {', '    #logo { pointer-events: auto; }\n    .tag {');
html = cut(html, '  <div id="dash">\n', '  <div id="map"></div>', 'Dashboard');
// Schadenplatzorganisation (FKS-Grafik) wird nicht mitgeliefert
html = cut(html, '    /* Polizei Lagekarte: Schadenplatzorganisation (FKS) unter Optionen */\n', '  </style>', 'Stil Schadenplatzorganisation');

const s0 = html.indexOf('<script>\n', html.indexOf('<script src="privat/live.js')) + '<script>\n'.length;
const s1 = html.indexOf('</script>', s0);
let js = html.slice(s0, s1);

// --- vor dem Aufräumen: Stellen, die der Syntaxbaum nicht selbst erkennt ---
js = rep(js, `    // Die gleiche Datei läuft auch als «Polizei Lagekarte» (web/privat/, erzeugt von tools/build-privat.sh).
    // Dort setzt window.LAGE_CFG einen eigenen Speicher-Präfix (Zeichnungen nie gemischt) und privat: true
    // (nur eine Skizze, keine Übersicht/Skizzenliste, keine Verbindung zu den Feuerwehr-Apps).
`, `    // Einstellungen aus window.LAGE_CFG (oben im <head>): Speicher-Präfix, Name, Version, optional Live-Server
`, 'Kommentar CFG');
js = rep(js, `    // Polizei Lagekarte: bei den Fahrzeugen nur ELW und Vadiana, ohne Rauch, Lüfter und Motorspritze.
    // Ausgeblendete Typen bleiben bekannt (hidden), damit schon gezeichnete oder per Link erhaltene Lagen richtig angezeigt werden.
`, `    // Polizei Lagekarte: Fahrzeuge ELW und Vadiana, dazu das Symbol Absperrung (Liste in shared/lagetypen.js)
`, 'Kommentar Fahrzeuge');
js = js.replace(/    if \(CFG\.privat\) \{\n      const POL_HIDE = \['sig_rauch', 'sig_luefter', 'sig_ms'\];\n      SIGN_TYPES\.forEach\(\(t\) => \{ if \(\(t\.vehicle && t\.id !== 'sig_elw'\) \|\| POL_HIDE\.includes\(t\.id\)\) t\.hidden = true; \}\);\n/,
  () => '    if (CFG.privat) {\n');
if (js.includes('POL_HIDE')) throw new Error('verkauf: POL_HIDE nicht entfernt');
// Schadenplatzorganisation: Karte unter Optionen und Grossansicht
js = js.replace(/      \/\/ Polizei Lagekarte: Grafik «Schadenplatzorganisation» der FKS als Nachschlag-Hilfe\n      if \(CFG\.privat\) \{\n[\s\S]*?\n      \}\n/, () => '');
if (js.includes('spoCard')) throw new Error('verkauf: Schadenplatz-Karte nicht entfernt');
// Mehrere Skizzen gibt es nur in der Feuerwehr-Lagekarte: Polizei arbeitet immer mit der einen Skizze
js = rep(js, '    let sketches = lsGet(IDX_KEY, null);\n    let activeId = lsGet(ACT_KEY, null);\n', '    let activeId = null;\n', 'Skizzenliste');
js = rep(js, "    }).setView(CFG.privat ? [47.4245, 9.3767] : [47.4655, 9.5655], CFG.privat ? 14 : 13); // Start bis der Standort da ist: Polizei in der Stadt St. Gallen, Feuerwehr über Rheineck/Thal/Lutzenberg",
  "    }).setView([47.4245, 9.3767], 14); // Start, bis der Standort da ist (Kartenmitte und Zoom, heute Stadt St. Gallen)", 'Startposition');
js = rep(js, '    // Feuerwehr: wie bisher Bilder teilen und GPS-Punkt teilen\n', '', 'Kommentar Teilen');

const r = clean(js, ['showDash']);
js = r.js;

// --- nach dem Aufräumen ---
// Reste der Skizzenliste und des Kartendrucks
js = rep(js, '    // ---------- Mehrere Skizzen ----------\n    // Jede Skizze liegt unter einem eigenen Schlüssel; STORAGE_KEY ist die Arbeitskopie der aktiven Skizze.\n', '    // ---------- Hilfen ----------\n', 'Kopf Skizzen');
js = js.replace(/\n {4}const IDX_KEY = PFX \+ 'skizzen\.v1', ACT_KEY = PFX \+ 'aktiv';\n/, '\n');
js = js.replace(/    function saveIndex\(\) \{[^\n]*\n/, '');
js = js.replace(/    \/\/ Erste Verwendung: bisherige Zeichnung wird zur ersten gespeicherten Skizze\n    sketches = \[\]; activeId = null;\n    if \(activeId && !findSketch\(activeId\)\) \{ activeId = null; saveIndex\(\); \}\n/, '');
js = js.replace(/    \/\/ Kartenausschnitt der aktiven Skizze merken\n    map\.on\('moveend', \(\) => \{\n      if \(viewOnly \|\| !activeId\) return;\n      const sk = findSketch\(activeId\); if \(!sk\) return;\n[^\n]*\n    \}\);\n\n?/, '');
js = js.replace(/\n {6}updatePrintFrame\(\);\n/, '\n');
js = js.replace(/    const PRINT_KEY = PFX \+ 'druck';\n    let printFrame = null;\n    let printOpts = [^\n]*\n\n?    function updatePrintFrame\(\) \{\n[^\n]*\n    \}\n\n?/, '');
// Dashboard: übrig bleibt nur «Skizze zeigen»
js = js.replace(/    \/\/ ---------- Dashboard ----------\n[\s\S]*?(    function createSketch)/, (m, k) => '    // ---------- Skizze ----------\n' + k);
js = js.replace(/showDash\(\);/g, 'renderDrawing();');
js = rep(js, "    document.getElementById('logo').onclick = () => {  };\n", '', 'Logo-Klick');
js = js.replace(/    if \(!hadLink\) \{\n      \/\/ mit gespeichertem Ausschnitt der aktiven Skizze starten\n      const act = activeId && findSketch\(activeId\);\n[^\n]*\n      renderDrawing\(\);\n    \}\n/, () => '');
if (js.includes('const act = activeId')) throw new Error('verkauf: Start-Ausschnitt nicht entfernt');
js = js.replace(/    function createSketch\(name, ort, fw\) \{/, '    // Neue, leere Skizze (z. B. beim Übernehmen einer geteilten Lage)\n    function createSketch() {');
js = js.replace("createSketch('Übernommene Lage ' + fmtDT(Date.now()), '');", 'createSketch();');
js = js.replace(/\n {4}const findSketch = \(id\) => sketches\.find\(\(x\) => x\.id === id\);\n/, '\n');
js = js.replace('Schrift, Dashboard zu):', 'Schrift):');
js = clean(js).js; // was durch die Änderungen oben unbenutzt wurde
js = js.replace(/\n([ \t]*\n){2,}/g, '\n\n');

// Nachkontrolle: diese Begriffe dürfen im Kundenpaket nicht mehr vorkommen
const VERBOTEN = [/Feuerwehr/i, /\bFW\b/, /fwRead|FWForm|FWDemo|fw-einsatz|fwdemo|fwform/, /firebase/i, /asue/i, /Rheineck/, /schadenplatz/i, /Dashboard|showDash|renderDash|#dash|dTile/,
  /printOnly|makePrintPdf|PRINT_|updatePrintFrame|'druck'/, /sketches|findSketch|saveIndex|saveSketch|IDX_KEY/, /CFG\.privat/, /start\//, /leaflet-rotate/, /sig_(tlf|hlf|mt|rw|adl|rauch|luefter|ms)\b/];
html = html.slice(0, s0) + js + html.slice(s1);
const reste = [];
for (const re of VERBOTEN) { const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); let m; while ((m = g.exec(html))) reste.push(m[0] + ' … ' + html.slice(Math.max(0, m.index - 70), m.index + 70).replace(/\n/g, '⏎')); }
if (reste.length) throw new Error('verkauf: noch im Paket (privat/index.html):\n' + reste.join('\n'));
write('privat/index.html', html);

// ---------- shared/lagetypen.js: nur Polizei-Signaturen, ohne Nur-Ansicht für den Einsatzleiter ----------
let lt = read('shared/lagetypen.js');
lt = rep(lt, `/* Symbole, Signaturen, Fahrzeuge und Zonen der Lagekarte – gemeinsam für die Lagekarte (web/index.html)
   und die Anzeige der Lageskizze im Einsatzleiter. Nur Daten und Zeichen-Hilfen, keine App-Logik. */`,
`/* Symbole, Signaturen, Fahrzeuge und Zonen der Polizei Lagekarte. Nur Daten und Zeichen-Hilfen, keine App-Logik.
   Eigene Signaturen und Fahrzeuge hier ergänzen (Fahrzeuge mit vehicle('id', 'Name', 'Beschriftung')). */`, 'Kopf lagetypen');
{
  const { parse } = require('./entferne.js'), ast = parse(lt), drop = /^sig_(rauch|tlf|hlf|mt|rw|adl|luefter|ms)$/, edits = [];
  require('acorn-walk').full(ast, (n) => {
    if (n.type !== 'ArrayExpression') return;
    n.elements.forEach((el) => {
      const id = el && (el.type === 'ObjectExpression' ? (el.properties.find((p) => p.key && p.key.name === 'id') || {}).value
        : el.type === 'CallExpression' ? el.arguments[0] : null);
      if (id && id.type === 'Literal' && drop.test(id.value)) {
        let s = el.start; while (lt[s - 1] === ' ') s--;
        let e = el.end; if (lt[e] === ',') e++; if (lt[e] === '\n') e++;
        edits.push([s, e]);
      }
    });
  });
  if (edits.length !== 8) throw new Error('verkauf: Feuerwehr-Signaturen in lagetypen.js: ' + edits.length + ' statt 8');
  edits.sort((a, b) => b[0] - a[0]).forEach(([s, e]) => { lt = lt.slice(0, s) + lt.slice(e); });
}
lt = cut(lt, '/* Nur-Ansicht einer Lageskizze auf einer Leaflet-Karte (Einsatzleiter).', 'window.LAGE_TYPEN = {', 'Nur-Ansicht Einsatzleiter');
lt = rep(lt, 'window.LAGE_TYPEN = { drawReadOnly, bounds,  ', 'window.LAGE_TYPEN = { ', 'Export lagetypen');
if (/drawReadOnly|Einsatzleiter|sig_(tlf|hlf|mt|rw|adl|rauch|luefter|ms)\b/.test(lt)) throw new Error('verkauf: lagetypen.js nicht bereinigt');
require('./entferne.js').parse(lt);
write('shared/lagetypen.js', lt);

// ---------- übrige Dateien der Polizei Lagekarte ----------
for (const f of ['favicon.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'logo.png', 'logo.svg', 'manifest.webmanifest', 'offline.js', 'kartendrehung.js']) copy('privat/' + f);
write('privat/live.js', rep(read('privat/live.js'), '// Nur in der Polizei Lagekarte geladen (tools/build-privat.sh fügt das Skript ein), nie in der Feuerwehr-Lagekarte.\n', '', 'Kommentar live.js'));
let sw = read('privat/sw.js');
sw = rep(sw, "'./manifest.webmanifest', './schadenplatz.webp', '../shared/fwdemo.js', '../shared/fwform.js', '../shared/lagetypen.js',",
  "'./manifest.webmanifest', '../shared/lagetypen.js',", 'Service Worker');
write('privat/sw.js', sw);
let off = read('privat/offline.js');
off = off.replace('   Wird nur von der Polizei-Version geladen (web/index.html, CFG.privat). */', '   Wird von privat/index.html nachgeladen. */');
write('privat/offline.js', off);
for (const f of ['privat/offline.js', 'privat/live.js', 'privat/kartendrehung.js', 'privat/sw.js', 'privat/manifest.webmanifest']) {
  const t = fs.readFileSync(path.join(APP, f), 'utf8');
  for (const re of [/Feuerwehr/i, /firebase/i, /asue/i, /schadenplatz/i, /fwdemo|fwform/, /leaflet-rotate/]) { const m = re.exec(t); if (m) throw new Error('verkauf: noch im Paket (' + f + '): ' + t.slice(Math.max(0, m.index - 80), m.index + 80)); }
}

// ---------- Bibliotheken (freie Lizenzen, Lizenztexte liegen bei) ----------
for (const f of ['leaflet/leaflet.js', 'leaflet/leaflet.css', 'leaflet/LICENSE', 'maplibre-gl/maplibre-gl.js', 'maplibre-gl/maplibre-gl.css', 'maplibre-gl/LICENSE.txt', 'qrcode-generator/qrcode.js']) copy('vendor/' + f);
fs.copyFileSync(path.join(__dirname, 'LICENSE-qrcode-generator.txt'), path.join(APP, 'vendor/qrcode-generator/LICENSE'));
// Leaflet-Bilder (falls vorhanden) mitnehmen
const imgDir = path.join(WEB, 'vendor/leaflet/images');
if (fs.existsSync(imgDir)) for (const f of fs.readdirSync(imgDir)) copy('vendor/leaflet/images/' + f);

// Einstieg: app/ → app/privat/
write('index.html', '<!doctype html>\n<html lang="de-CH"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=privat/"><title>Polizei Lagekarte</title></head>\n<body><a href="privat/">Polizei Lagekarte öffnen</a></body></html>\n');

// ---------- Live-Server (optional) ----------
const LS = path.join(ROOT, 'polizei-live-server'), LSO = path.join(OUT, 'live-server');
for (const f of ['Caddyfile', 'Dockerfile', 'README.md', 'docker-compose.yml', 'package.json', 'server.js', '.dockerignore', '.gitignore', 'app/.leer', 'test/server.test.js']) {
  const src = path.join(LS, f); if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(path.join(LSO, f)), { recursive: true });
  fs.copyFileSync(src, path.join(LSO, f));
}
let rd = fs.readFileSync(path.join(LSO, 'README.md'), 'utf8');
rd = rep(rd, "5. Die App mit der Server-Adresse bauen: `LIVE_SERVER=https://lage.beispiel.ch sh tools/build-privat.sh`.\n   Danach erscheint",
  "5. In der App die Server-Adresse eintragen: in `app/privat/index.html` oben bei `window.LAGE_CFG` den Eintrag\n   `live: 'https://lage.beispiel.ch',` ergänzen. Danach erscheint", 'README Schritt 5');
rd = rep(rd, "**Variante App vom gleichen Server:** Liegt die gebaute Polizei Lagekarte (Inhalt von `web/` nach `tools/build-privat.sh`)\nim Ordner `app/` neben dem Dockerfile",
  "**Variante App vom gleichen Server:** Liegt die Polizei Lagekarte (Inhalt des Ordners `app/` aus dem Paket)\nim Ordner `app/` neben dem Dockerfile", 'README Variante');
rd = rep(rd, '- App-Teil: `web/privat/live.js`', '- App-Teil: `app/privat/live.js`', 'README App-Teil');
fs.writeFileSync(path.join(LSO, 'README.md'), rd);
for (const f of ['README.md', 'server.js', 'Dockerfile', 'docker-compose.yml', 'Caddyfile']) {
  const t = fs.readFileSync(path.join(LSO, f), 'utf8');
  for (const re of [/Feuerwehr/i, /firebase/i, /asue/i, /build-privat/, /web\//]) { const m = re.exec(t); if (m) throw new Error('verkauf: noch im Paket (live-server/' + f + '): ' + t.slice(Math.max(0, m.index - 80), m.index + 80)); }
}

// ---------- Anleitung und Lizenz ----------
const version = (/version: '([^']*)'/.exec(html) || [])[1] || '';
for (const f of ['LIESMICH.txt', 'LIZENZ.txt']) fs.writeFileSync(path.join(OUT, f), fs.readFileSync(path.join(__dirname, f), 'utf8').replace('{{VERSION}}', version));

console.log('Verkaufs-Paket erstellt: ' + OUT);
console.log('Entfernt (Feuerwehr-Teile im App-Code): ' + [...new Set(r.removed)].sort().join(', '));
