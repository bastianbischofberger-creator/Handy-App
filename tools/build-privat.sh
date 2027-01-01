#!/bin/sh
# Erzeugt web/privat/index.html aus web/index.html (und setzt beim Veröffentlichen die Version in beide ein) («Polizei Lagekarte»: Zweit-App mit Polizei-Symbol).
# Gleicher Code wie die Lagekarte, aber eigenes Symbol, nur eine Skizze und eigener Speicher (Präfix «privatkarte.»),
# damit die privaten Skizzen nie mit den Feuerwehr-Skizzen gemischt werden.
# Läuft automatisch beim Veröffentlichen (.github/workflows/pages.yml). Zum lokalen Testen von Hand starten.
set -e
cd "$(dirname "$0")/../web"
python3 - <<'PY'
src = open('index.html', encoding='utf-8').read()
# Versions-Stand (Zeit und Kennung des letzten Commits, Schweizer Zeit) für die Anzeige unter Optionen
import subprocess, os
try:
    VERSION = subprocess.check_output(['git', 'log', '-1', '--date=format-local:%d.%m.%Y %H:%M', '--format=%cd · %h'],
                                      env=dict(os.environ, TZ='Europe/Zurich'), text=True).strip()
except Exception:
    VERSION = ''
def rep(a, b):
    global src
    if a not in src:
        raise SystemExit('build-privat: nicht gefunden: ' + a)
    src = src.replace(a, b)
# Zusatzmodul Live-Zusammenarbeit: nur eingeschaltet, wenn der Kunde LIVE_SERVER=https://… setzt (sonst in der App unsichtbar)
import re
LIVE_URL = os.environ.get('LIVE_SERVER', '').strip().rstrip('/')
if LIVE_URL and not re.match(r'^https?://[A-Za-z0-9.:\[\]_-]+(/[A-Za-z0-9._~/-]*)?$', LIVE_URL):
    raise SystemExit('build-privat: LIVE_SERVER ungültig: ' + LIVE_URL)
LIVE = ("live: '" + LIVE_URL + "', ") if LIVE_URL else ''
# Name im Seitentitel und auf dem Home-Bildschirm
rep('<title>Lagekarte</title>', '<title>Polizei Lagekarte</title>')
rep('name="apple-mobile-web-app-title" content="Lagekarte"', 'name="apple-mobile-web-app-title" content="Polizei Lagekarte"')
# Alle relativen Pfade (vendor/, shared/, ...) zeigen weiter auf den Hauptordner
rep('<head>\n', '<head>\n  <!-- automatisch erzeugt aus web/index.html durch tools/build-privat.sh, nicht von Hand ändern -->\n  <base href="../" />\n  <script>window.LAGE_CFG = { ' + LIVE + 'prefix: \'privatkarte.\', privat: true, name: \'Polizei Lagekarte\', version: \'' + VERSION + '\' };</script>\n')
# ?v=<Prüfsumme>: neues Bild = neue Adresse, damit Handys kein altes Logo aus dem Zwischenspeicher zeigen
import hashlib
v = lambda f: f + '?v=' + hashlib.md5(open(f, 'rb').read()).hexdigest()[:8]
rep('href="icon-180.png"', 'href="' + v('privat/icon-180.png') + '"')
rep('href="favicon.png"', 'href="' + v('privat/favicon.png') + '"')
rep('href="manifest.webmanifest"', 'href="' + v('privat/manifest.webmanifest') + '"')
src = src.replace('src="logo.png"', 'src="' + v('privat/logo.png') + '"')
rep("s.src = 'privat/offline.js';", "s.src = '" + v('privat/offline.js') + "';")
# Zusatzmodul Live-Zusammenarbeit: nur in der Polizei Lagekarte (ohne Server-Adresse unsichtbar)
# Versionsnummer von lagetypen.js ändert sich (?v=…): Zeile per Muster suchen
_m = re.search(r'<script src="shared/lagetypen\.js\?v=[0-9]+"></script>\n', src)
if not _m: raise SystemExit('build-privat: nicht gefunden: shared/lagetypen.js')
rep(_m.group(0), _m.group(0) + '  <script src="' + v('privat/live.js') + '"></script>\n')
# Kartendrehung: eigene Umsetzung (privat/kartendrehung.js) statt der GPL-Erweiterung leaflet-rotate,
# damit die Polizei Lagekarte ohne GPL-Code weitergegeben werden kann. Die Feuerwehr-Lagekarte bleibt unverändert.
rep('<script src="vendor/leaflet-rotate/leaflet-rotate.js"></script>', '<script src="' + v('privat/kartendrehung.js') + '"></script>')
rep('// Karte drehen (Erweiterung leaflet-rotate)', '// Karte drehen (eigene Kartendrehung, privat/kartendrehung.js)')
# Rollen/App-Zugriff der Feuerwehr (shared/fwzugriff.js) gilt nicht für die Polizei Lagekarte
# (Versionsnummer ?v=… egal, sonst bricht das Veröffentlichen bei jeder neuen fwzugriff-Version ab)
_n = len(src); src = re.sub(r'<script src="shared/fwzugriff\.js(\?v=[^"]*)?" data-app="lagekarte"></script>\n', '', src)
if len(src) == _n: raise SystemExit('build-privat: fwzugriff-Zeile nicht gefunden')
# Bot-Schutz App Check der Feuerwehr (shared/fwappcheck.js) gilt nicht für die Polizei Lagekarte
_n = len(src); src = re.sub(r'<script src="shared/fwappcheck\.js(\?v=[^"]*)?"></script>\n', '', src)
if len(src) == _n: raise SystemExit('build-privat: fwappcheck-Zeile nicht gefunden')
# Offlinemodus der Feuerwehr (shared/fwoffline.js); die Polizei hat ihre eigenen Offline-Karten (privat/offline.js)
_n = len(src); src = re.sub(r'<script src="shared/fwoffline\.js(\?v=[^"]*)?" defer></script>\n', '', src)
if len(src) == _n: raise SystemExit('build-privat: fwoffline-Zeile nicht gefunden')
# Sync-Status im Kopf (fwsync/fwsynckopf) nur Feuerwehr: die Polizei Lagekarte synchronisiert nicht
src = re.sub(r'<script src="shared/fwsync(kopf)?\.js(\?v=[^"]*)?"></script>\n', '', src)
# Schnellwahl-Leiste des Einsatzleiters gehört ebenfalls nur zur Feuerwehr
src = re.sub(r'<script src="shared/fwschnell\.js(\?v=[^"]*)?" data-app="lagekarte" defer></script>\n', '', src)
# Plattform der Feuerwehr (Name, Logo, Startort aus den Einstellungen) gilt nicht für die Polizei Lagekarte
_n = len(src); src = re.sub(r'<script src="shared/fwplattform\.js(\?v=[^"]*)?"></script>\n', '', src)
if len(src) == _n: raise SystemExit('build-privat: fwplattform-Zeile nicht gefunden')
# Einstellungen der Feuerwehr-Lagekarte (config/lagekarte, shared/fwlagecfg.js) gelten nicht für die Polizei Lagekarte
src = re.sub(r'<script src="shared/fwlagecfg\.js(\?v=[^"]*)?"></script>\n', '', src)
if 'leaflet-rotate' in src:
    raise SystemExit('build-privat: leaflet-rotate noch eingebunden')
open('privat/index.html', 'w', encoding='utf-8').write(src)
# auch im Manifest (Home-Bildschirm-Symbol) die Prüfsumme anhängen
import json
m = json.load(open('privat/manifest.webmanifest', encoding='utf-8'))
for ic in m['icons']:
    ic['src'] = v('privat/' + ic['src'].split('?')[0])[len('privat/'):]
json.dump(m, open('privat/manifest.webmanifest', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('web/privat/index.html erzeugt')
# Feuerwehr-Lagekarte (web/index.html) bekommt den gleichen Versions-Stand für «Version vom …» unter Optionen.
# Nur im Build-Ordner des Veröffentlichens geändert, nicht im Repository.
if VERSION and os.environ.get('CI'):
    fw = open('index.html', encoding='utf-8').read()
    alt = "{ prefix: 'einsatzkarte.', privat: false }"
    if alt not in fw:
        raise SystemExit('build-privat: CFG-Zeile nicht gefunden')
    fw = fw.replace(alt, "{ prefix: 'einsatzkarte.', privat: false, version: '" + VERSION + "' }", 1)
    open('index.html', 'w', encoding='utf-8').write(fw)
    print('Version in web/index.html eingesetzt: ' + VERSION)
PY
