#!/usr/bin/env python3
"""Setzt beim Veröffentlichen in jede Feuerwehr-Seite (web/**/*.html) eine Sicherheitsregel (Content-Security-Policy).

Wirkung: Der Browser führt nur noch Skripte aus, die von der eigenen Webseite oder von Firebase (www.gstatic.com, apis.google.com – braucht die Firebase-Anmeldung auf iPhone/iPad/Safari) kommen,
plus der Bot-Schutz reCAPTCHA (www.google.com/recaptcha/, shared/fwappcheck.js), plus die Inline-Skripte, die genau so in der Seite stehen (Prüfsumme sha256). Eingeschleuster Code – z. B. über einen
gebastelten Link, einen Namen oder ein Foto von einem QR-Handy – wird damit blockiert, selbst wenn irgendwo eine
Lücke beim Anzeigen wäre.

Läuft automatisch in .github/workflows/pages.yml (nach build-privat.sh). Lokal testen: python3 tools/csp.py
web/arbeitszeit gehört nicht zur Feuerwehr und wird nicht verändert.
"""
import base64
import hashlib
import os
import re
import sys

_ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
ROOT = _ARGS[0] if _ARGS else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
SKIP = {'arbeitszeit', 'vendor'}
SCRIPT = re.compile(r'<script\b([^>]*)>(.*?)</script>', re.S | re.I)
HEAD = re.compile(r'<head\b[^>]*>', re.I)
MARK = 'http-equiv="Content-Security-Policy"'
SRC = re.compile(r'\bsrc\s*=\s*["\']([^"\']+)["\']', re.I)
MODUL = re.compile(r'\btype\s*=\s*["\']module["\']', re.I)
CSS = re.compile(r'<link\b[^>]*\brel\s*=\s*["\']stylesheet["\'][^>]*>', re.I)
HREF = re.compile(r'\bhref\s*=\s*["\']([^"\']+)["\']', re.I)


def vorladen(html):
    """Vorlade-Hinweise für alle eigenen Skripte und Stile der Seite (Bastian 2026-12-26 «stottert beim Öffnen und Laden»).
    Chrome/Edge holen Dateien, die NACH einer <meta>-Sicherheitsregel stehen, nicht mehr im Voraus, sondern eine nach der
    anderen: ~30 Skripte × Netz-Antwortzeit = 3–6 Sek. bis die App steht. Stehen die Hinweise VOR der Regel, lädt der Browser
    alles gleichzeitig. Nur eigene Dateien (relativ), die Regel erlaubt sie ohnehin ('self')."""
    out, seen = [], set()
    for attrs, _ in SCRIPT.findall(html):
        m = SRC.search(attrs)
        if not m or re.match(r'(?i)[a-z]+:|//', m.group(1)) or m.group(1) in seen:
            continue
        seen.add(m.group(1))
        out.append(('<link rel="modulepreload" href="%s">' if MODUL.search(attrs) else '<link rel="preload" as="script" href="%s">') % m.group(1))
    for tag in CSS.findall(html):
        m = HREF.search(tag)
        if not m or re.match(r'(?i)[a-z]+:|//', m.group(1)) or m.group(1) in seen:
            continue
        seen.add(m.group(1))
        out.append('<link rel="preload" as="style" href="%s">' % m.group(1))
    return ''.join('\n  ' + x for x in out)


def policy(html):
    hashes = []
    for attrs, body in SCRIPT.findall(html):
        if re.search(r'\bsrc\s*=', attrs, re.I) or not body.strip():
            continue
        h = "'sha256-" + base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode() + "'"
        if h not in hashes:
            hashes.append(h)
    return ('script-src \'self\' https://www.gstatic.com https://apis.google.com https://www.google.com/recaptcha/ \'unsafe-eval\' ' + ' '.join(hashes)).strip() + '; ' \
        "worker-src 'self' blob:; object-src 'none'; base-uri 'self'"


def testcopies():
    """Probelauf: legt neben jeder App eine Kopie «<app>-csptest/» mit Sicherheitsregel an (die echten Seiten bleiben ohne).
    So lässt sich die Regel mit echter Anmeldung prüfen, bevor sie für alle gilt."""
    import shutil
    n = 0
    for d in sorted(os.listdir(ROOT)):
        src = os.path.join(ROOT, d)
        if d in SKIP or d.endswith('-csptest') or not os.path.isdir(src):
            continue
        if not any(f.endswith('.html') for f in os.listdir(src)):
            continue
        dst = src + '-csptest'
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns('sw.js'))
        n += 1
    # Lagekarte (web/index.html) als index-csptest.html
    shutil.copyfile(os.path.join(ROOT, 'index.html'), os.path.join(ROOT, 'index-csptest.html'))
    print('csp: Probe-Kopien:', n)
    main(only=lambda path: '-csptest' in path)


def main(only=None):
    n = 0
    for dirpath, dirs, files in os.walk(ROOT):
        rel = os.path.relpath(dirpath, ROOT)
        if rel.split(os.sep)[0] in SKIP:
            dirs[:] = []
            continue
        for f in files:
            if not f.endswith('.html'):
                continue
            path = os.path.join(dirpath, f)
            if only and not only(path):
                continue
            html = open(path, encoding='utf-8').read()
            if MARK in html:
                continue
            m = HEAD.search(html)
            if not m:
                sys.exit('csp: kein <head> in ' + path)
            meta = vorladen(html) + '\n  <meta http-equiv="Content-Security-Policy" content="' + policy(html) + '" />'
            html = html[:m.end()] + meta + html[m.end():]
            open(path, 'w', encoding='utf-8').write(html)
            n += 1
    print('csp: Sicherheitsregel in', n, 'Seiten gesetzt')


if __name__ == '__main__':
    if '--probe' in sys.argv:
        testcopies()
    else:
        main()
