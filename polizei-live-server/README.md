# Polizei Lagekarte · Zusatzmodul Live-Zusammenarbeit

Mit diesem Zusatzmodul arbeiten mehrere Geräte gleichzeitig an derselben Lage. Was jemand einzeichnet, verschiebt oder
löscht, erscheint sofort auf allen anderen Geräten in dieser Lage.

- **Mit Anmeldung:** Live-Lagen auf dem Server der Organisation, Änderungen in Echtzeit, Verlauf wer wann was geändert hat.
- **Ohne Anmeldung (oder ohne Server):** Die App arbeitet wie bisher nur auf dem Gerät. Teilen per Bild, Link oder QR-Code bleibt gleich.

Der Server läuft bei der Organisation selbst (eigener Server oder eigene Cloud). Die Lagedaten verlassen diese Infrastruktur nicht.

## Was der Server braucht

- Linux-Server (oder VM) mit Docker, 1 CPU, 512 MB RAM, wenige GB Speicher reichen für viele Lagen.
- Einen DNS-Namen und **HTTPS** (Pflicht, sonst blockieren Browser die Verbindung). Entweder über den mitgelieferten
  Caddy (automatisches Zertifikat) oder über den bestehenden Reverse-Proxy der Organisation.
- Jemanden, der den Server betreibt: Updates des Betriebssystems und von Docker, Überwachung, Sicherungen extern ablegen.

Keine weiteren Programme oder Pakete: Der Server nutzt nur Node.js (ab 22.13) mit eingebautem SQLite.

## Installation mit Docker

1. Diesen Ordner auf den Server kopieren.
2. In `docker-compose.yml` die App-Adresse (`ERLAUBTE_URSPRUENGE`) und in `Caddyfile` den DNS-Namen eintragen.
3. Starten: `docker compose up -d`
4. Einmal-Passwort des Administrators aus dem Protokoll holen: `docker compose logs lagekarte-live`
   (oder vorher `ADMIN_PASSWORT` setzen). Beim ersten Anmelden muss ein eigenes Passwort gesetzt werden.
5. Die App mit der Server-Adresse bauen: `LIVE_SERVER=https://lage.beispiel.ch sh tools/build-privat.sh`.
   Danach erscheint unter ☰ Optionen der Knopf «👥 Live-Zusammenarbeit». Ohne `LIVE_SERVER` ist vom Modul in der App
   nichts zu sehen (kein Knopf, kein Einstellungsfeld), die App arbeitet dann wie bisher nur auf dem Gerät.

**Variante App vom gleichen Server:** Liegt die gebaute Polizei Lagekarte (Inhalt von `web/` nach `tools/build-privat.sh`)
im Ordner `app/` neben dem Dockerfile, liefert der Server die App unter `https://<server>/privat/` gleich mit.
Die Server-Adresse ist dann schon eingetragen, die Benutzer müssen nichts einstellen.

Ohne Docker: `node server.js` (Node.js ab 22.13), Einstellungen als Umgebungsvariablen.

## Einstellungen (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | 8080 | Port des Servers |
| `DATEN_ORDNER` | `./daten` (Docker: `/daten`) | Datenbank und Sicherungen |
| `ADMIN_BENUTZER` / `ADMIN_PASSWORT` | `admin` / zufällig | Erster Administrator (nur beim allerersten Start) |
| `ERLAUBTE_URSPRUENGE` | `*` | Adressen, von denen die App kommen darf (Komma-getrennt) |
| `SITZUNG_STUNDEN` | 336 (14 Tage) | Wie lange eine Anmeldung ohne Nutzung gilt |
| `LAGE_AUFBEWAHRUNG_TAGE` | 30 | Lagen ohne Änderung werden danach automatisch gelöscht (0 = nie) |
| `PROTOKOLL_AUFBEWAHRUNG_TAGE` | 180 | Anmelde- und Verwaltungsprotokoll |
| `BACKUP_AUFBEWAHRUNG_TAGE` | 14 | Tägliche Sicherungen im Ordner `daten/backup/` (0 = keine) |
| `BACKUP_STUNDE` | 3 | Ab dieser Stunde wird die Tagessicherung erstellt |
| `HINTER_PROXY` | 0 | `1`, wenn ein Reverse-Proxy davor steht (für die echte IP bei der Anmelde-Bremse) |
| `APP_ORDNER` | `./app`, falls vorhanden | App-Dateien mitliefern |

## Benutzer und Rechte

- **Administratoren** legen Benutzer in der App an (Live-Zusammenarbeit › Benutzer verwalten), setzen Passwörter
  zurück, sperren oder löschen Benutzer. Neue Benutzer erhalten ein Einmal-Passwort und setzen beim ersten Anmelden ein eigenes.
- **Pro Lage** wählt, wer sie eröffnet: alle Benutzer bearbeiten, alle nur ansehen oder nur ausgewählte Personen
  (Ansehen, Bearbeiten, Verwalten). Wer die Lage eröffnet hat und Administratoren dürfen sie immer verwalten.
- Eine Lage kann **abgeschlossen** werden (danach nur noch ansehen) oder gelöscht werden.
- Admin-Passwort vergessen: `docker compose exec lagekarte-live node server.js passwort admin`

## Sicherung und Wiederherstellung

- Jeden Tag eine vollständige Sicherung nach `daten/backup/lagekarte-JJJJ-MM-TT.db`, alte werden nach 14 Tagen gelöscht.
- Sofort sichern: `docker compose exec lagekarte-live node server.js backup`
- **Wichtig:** Den Ordner `daten/backup/` zusätzlich auf ein anderes System kopieren (z. B. ins bestehende Backup der Organisation).
- Wiederherstellen: Server stoppen, gewünschte Sicherung als `daten/lagekarte.db` hinlegen (die Dateien `lagekarte.db-wal`
  und `lagekarte.db-shm` löschen), Server starten.

## Datenschutz (revDSG) und Sicherheit

- Daten liegen nur auf dem Server der Organisation. Keine Verbindung zu Bastian Bischofberger oder Dritten.
- Gespeichert werden: Benutzername, Anzeigename, Passwort-Hash (scrypt), Anmeldungen (Zeit, IP, Gerät), Lagen mit
  Änderungsverlauf (wer, wann). Keine Standortdaten der Geräte.
- Datensparsamkeit: Lagen, Sitzungen und Protokolle werden nach den eingestellten Fristen automatisch gelöscht.
  Gelöschte Benutzer erscheinen im Verlauf nur noch als «gelöschter Benutzer».
- Passwörter mindestens 10 Zeichen, nach 8 Fehlversuchen 15 Minuten Sperre. Anmelde-Schlüssel werden nur als Hash gespeichert.
- Transport nur über HTTPS (Caddy oder eigener Proxy). Die Datenbank selbst ist nicht verschlüsselt: verschlüsselten
  Datenträger verwenden, wenn die Richtlinien der Organisation das verlangen.
- Für die Bearbeitung durch die Organisation braucht es je nach Kanton eine Datenschutz-Folgenabschätzung bzw. einen
  Eintrag ins Verzeichnis der Bearbeitungstätigkeiten. Die Angaben oben können dafür verwendet werden.

## Technik in Kürze

- `server.js`: HTTP-Schnittstelle (JSON) und Live-Verbindung über Server-Sent Events. SQLite-Datenbank im WAL-Modus.
- App-Teil: `web/privat/live.js` in der Polizei Lagekarte. Änderungen werden pro Eintrag (Symbol, Zone, Kreis, Nadel)
  übertragen; arbeiten zwei Personen gleichzeitig am selben Eintrag, gilt die letzte Änderung. Ohne Netz merkt sich das
  Gerät die Änderungen und sendet sie nach, sobald die Verbindung wieder da ist.
- Test: `node --test test/*.test.js`

© 2026 Bastian Bischofberger. Alle Rechte vorbehalten.
