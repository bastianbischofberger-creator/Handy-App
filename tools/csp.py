#!/usr/bin/env python3
"""Setzt beim Veröffentlichen in jede Feuerwehr-Seite (web/**/*.html) eine Sicherheitsregel (Content-Security-Policy).

Wirkung: Der Browser führt nur noch Skripte aus, die von der eigenen Webseite oder von Firebase (www.gstatic.com, apis.google.com – braucht die Firebase-Anmeldung auf iPhone/iPad/Safari) kommen,
plus die Inline-Skripte, die genau so in der Seite stehen (Prüfsumme sha256). Eingeschleuster Code – z. B. über einen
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

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
SKIP = {'arbeitszeit', 'vendor'}
SCRIPT = re.compile(r'<script\b([^>]*)>(.*?)</script>', re.S | re.I)
HEAD = re.compile(r'<head\b[^>]*>', re.I)
MARK = 'http-equiv="Content-Security-Policy"'


def policy(html):
    hashes = []
    for attrs, body in SCRIPT.findall(html):
        if re.search(r'\bsrc\s*=', attrs, re.I) or not body.strip():
            continue
        h = "'sha256-" + base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode() + "'"
        if h not in hashes:
            hashes.append(h)
    return ('script-src \'self\' https://www.gstatic.com https://apis.google.com \'unsafe-eval\' ' + ' '.join(hashes)).strip() + '; ' \
        "worker-src 'self' blob:; object-src 'none'; base-uri 'self'"


def main():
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
            html = open(path, encoding='utf-8').read()
            if MARK in html:
                continue
            m = HEAD.search(html)
            if not m:
                sys.exit('csp: kein <head> in ' + path)
            meta = '\n  <meta http-equiv="Content-Security-Policy" content="' + policy(html) + '" />'
            html = html[:m.end()] + meta + html[m.end():]
            open(path, 'w', encoding='utf-8').write(html)
            n += 1
    print('csp: Sicherheitsregel in', n, 'Seiten gesetzt')


if __name__ == '__main__':
    main()
