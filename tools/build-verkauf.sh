#!/bin/sh
# Verkaufs-Build der Polizei Lagekarte: ZIP-Paket für Kunden, ohne Feuerwehr-Teile.
#   sh tools/build-verkauf.sh [Zielordner]     (Standard: verkauf-paket/, nicht im Repository)
# Ergebnis: <Zielordner>/Polizei-Lagekarte/ und <Zielordner>/Polizei-Lagekarte.zip
# Was entfernt wird und warum: tools/verkauf/build.js und tools/verkauf/entferne.js.
# Arbeitet auf einer Kopie von web/; das Repository (auch die Feuerwehr-Apps) bleibt unverändert.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/verkauf-paket}"
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
[ -d "$ROOT/tools/verkauf/node_modules" ] || npm ci --prefix "$ROOT/tools/verkauf" --no-audit --no-fund
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -r "$ROOT/web" "$TMP/web"
mkdir -p "$TMP/tools" && cp "$ROOT/tools/build-privat.sh" "$TMP/tools/"
# Polizei Lagekarte erzeugen (ohne Live-Server-Adresse; der Kunde trägt sie selbst ein)
GIT_DIR="$ROOT/.git" LIVE_SERVER= sh "$TMP/tools/build-privat.sh"
VERKAUF_WEB="$TMP/web" node "$ROOT/tools/verkauf/build.js" "$OUT/Polizei-Lagekarte"
rm -f "$OUT/Polizei-Lagekarte.zip"
(cd "$OUT" && zip -qr -X Polizei-Lagekarte.zip Polizei-Lagekarte)
echo "ZIP: $OUT/Polizei-Lagekarte.zip"
