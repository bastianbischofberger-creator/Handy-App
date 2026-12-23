#!/usr/bin/env python3
"""Erzeugt web/fu/index.html (Dashboard «Führungsunterstützung») aus web/einsatzleiter/index.html.

Beide sind dasselbe Programm (einsatzleiter/app.js + felder.js). Das FU-Dashboard hat eine eigene Kachel, ein eigenes
Recht (fwzugriff App «fu»), eigene Feld-Anordnung und eigene Notizen; der Modus kommt über <html data-modus="fu">.
So bekommt das FU-Dashboard jede Änderung am Einsatzleiter automatisch mit.

Läuft in .github/workflows/pages.yml vor csp.py. Nach Änderungen an einsatzleiter/index.html lokal: python3 tools/build-fu.py
"""
import os

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
src = open(os.path.join(WEB, 'einsatzleiter', 'index.html'), encoding='utf-8').read()

ERSATZ = [
    ('<html lang="de-CH">', '<html lang="de-CH" data-modus="fu">'),
    ('data-app="einsatzleiter"', 'data-app="fu"'),
    ('<title>Einsatzleiter</title>', '<title>Führungsunterstützung</title>'),
    ('<meta name="apple-mobile-web-app-title" content="Einsatzleiter">', '<meta name="apple-mobile-web-app-title" content="FU">'),
    ('<span id="hT">Einsatzleiter</span><small id="sub">Übersicht für den Einsatzleiter</small>',
     '<span id="hT">Führungsunterstützung</span><small id="sub">Dashboard Führungsunterstützer</small>'),
    ('<img src="logo.png"', '<img src="../einsatzleiter/logo.png"'),
    ('<script src="config.js', '<script src="../einsatzleiter/config.js'),
    ('<script src="felder.js', '<script src="../einsatzleiter/felder.js'),
    ('<script type="module" src="app.js', '<script type="module" src="../einsatzleiter/app.js'),
]
out = src
for alt, neu in ERSATZ:
    n = out.count(alt)
    if not n:
        raise SystemExit('build-fu: nicht gefunden in einsatzleiter/index.html: ' + alt)
    out = out.replace(alt, neu)
out = out.replace('<!DOCTYPE html>\n', '<!DOCTYPE html>\n<!-- ERZEUGT von tools/build-fu.py aus einsatzleiter/index.html – hier nichts von Hand ändern -->\n', 1)
os.makedirs(os.path.join(WEB, 'fu'), exist_ok=True)
open(os.path.join(WEB, 'fu', 'index.html'), 'w', encoding='utf-8').write(out)
print('web/fu/index.html erzeugt')
