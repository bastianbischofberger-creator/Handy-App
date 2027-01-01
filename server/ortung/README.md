# Ortung – Empfangsstelle für Fahrzeug-Handys

Ein Handy im Fahrzeug mit der Gratis-App **Traccar Client** (iPhone und Android) sendet seinen Standort, auch im Hintergrund.
Dieses Programm nimmt die Positionen an und zeigt das Fahrzeug **wie die App Maschinist** auf der Lagekarte,
dem Depot-Bildschirm (Alarmdisplay) und dem ELW-Bildschirm.

```
Handy (Traccar Client) ──HTTP──▶ dieses Programm ──▶ Firebase ad_state/ma-pos ──▶ Lagekarte / Depot / ELW
```

- Welches Handy zu welchem Fahrzeug gehört: **Einstellungen › Apps › Maschinist › «Ortung und Karte»**, Spalte «Handy-Kennung».
- Wann ein Fahrzeug gezeigt wird, gilt wie bei der App Maschinist (Häkchen Immer / Einsatz / Übung).
- Während eines offenen Einsatzes wird auch der Verlauf gespeichert (`journale/{Einsatz}/ma_spur`).
- Noch **nicht**: automatisch «TLF am Einsatzort» ins Journal (das macht weiterhin nur die App Maschinist).
- Jede Minute ein Lebenszeichen nach `ad_state/ortung_status`. Einstellungen zeigt damit «Empfangsstelle meldet sich»,
  die letzte Position pro Handy und unbekannte Kennungen.
- Keine neuen Firestore-Regeln: das Programm schreibt mit dem Dienstkonto.

## Was es braucht

1. **Node.js 20 oder neuer** (https://nodejs.org, «LTS»).
2. **Firebase-Dienstkonto**: Firebase-Konsole › Zahnrad › Projekteinstellungen › Dienstkonten › «Neuen privaten Schlüssel generieren».
   Datei als `dienstkonto.json` in diesen Ordner. **Generalschlüssel: nie weitergeben, nie ins Repository, nie per Mail.**
   (Dieselbe Datei wie beim Alarmeingang geht auch.)
3. Eine Adresse, die **vom Internet her erreichbar** ist (das Handy muss das Programm erreichen). Siehe unten.

## Einrichten

```
cd server/ortung
npm install
copy beispiel.env .env        (Linux: cp beispiel.env .env)
node index.js
```

Ausprobieren ohne Firebase: `node index.js --trocken` – zeigt nur an, was ankommt.
Test des Lesens: `npm test`.

## Erreichbar machen

**Auf dem Feuerwehr-Server (Dauerbetrieb):** Port 5055 (TCP) von aussen öffnen, oder besser hinter dem Webserver mit HTTPS,
z. B. `https://ortung.fwrtl.ch` → `http://localhost:5055`. Als Dienst starten: `ortung.service` (Linux, systemd).

**Nur zum Testen auf dem eigenen Windows-PC (gratis, ohne Konto):** Cloudflare Quick Tunnel.
1. `cloudflared` für Windows herunterladen (Cloudflare-Seite «Quick Tunnels» / TryCloudflare).
2. Erstes Fenster: `node index.js`
3. Zweites Fenster: `cloudflared tunnel --url http://localhost:5055`
4. Es erscheint eine Adresse wie `https://abc-def-ghi.trycloudflare.com` – diese im Handy als Server-URL eintragen.
   Die Adresse gilt nur, solange das Fenster offen ist; beim nächsten Start gibt es eine neue.

## Handy einrichten (Traccar Client)

1. App «Traccar Client» aus dem App Store / Play Store laden (gratis).
2. In der App: **Server-URL** = die Adresse von oben (z. B. `https://ortung.fwrtl.ch` oder die trycloudflare-Adresse).
3. **Gerätekennung** ablesen (Zahl in der App) und in Einstellungen › Apps › Maschinist › «Ortung und Karte» beim Fahrzeug eintragen.
4. Positionsgenauigkeit **Hoch**, Intervall z. B. **30** Sekunden.
5. iPhone: Einstellungen › Datenschutz › Ortungsdienste › Traccar Client › **Immer** und «Genauer Standort» ein.
6. Handy im Fahrzeug **am Strom** lassen. Ohne Strom, ohne Netz oder ausgeschaltet kommt keine Position.

## Kosten Firebase

Das Programm schreibt höchstens alle 10 Sekunden pro Fahrzeug, bei Stillstand höchstens jede Minute.
Ein Handy mit 30 s Intervall ≈ 3000 Schreibvorgänge pro Tag (Gratis-Grenze: 20 000 pro Tag). Für viele Fahrzeuge
rund um die Uhr Intervall erhöhen oder «Immer» nur wo nötig.
