# Alarmeingang – Programm für den Server der Feuerwehr

Dieses kleine Programm liest das **Alarm-Postfach** und meldet jede neue Alarm-Mail an die Kachel **«Alarmeingang»** der Feuerwehr-Apps.

> **Stand 1. Januar 2027: Es eröffnet noch keinen Einsatz.** Der genaue Ablauf der Alarmmeldung wird noch abgeklärt.
> Im **Probebetrieb** zeigt die Kachel nur, was angekommen ist und was erkannt wurde. eAlarm, SMS und Telefon bleiben wie bisher.

## So funktioniert es

```
Alarmzentrale ──Mail──► Alarm-Postfach ◄──liest (IMAP, Port 993)── dieses Programm ──schreibt (Port 443)──► Firebase ──► Kachel «Alarmeingang»
```

- Das Programm baut **nur Verbindungen nach aussen** auf. Am Server und in der Firewall muss nichts geöffnet werden.
- Jede Minute schickt es ein **Lebenszeichen**. Kommt 3 Minuten keines, zeigt die Kachel rot «Meldet sich nicht mehr».
- Das Auslesen macht `web/shared/fwalarmmail.js`, **dieselbe Datei wie das Testfeld der Kachel**. Was im Testfeld richtig erkannt wird, erkennt auch der Server.
- Einstellungen (Betrieb ein/aus, erlaubte Absender, Stichwörter ohne Einsatz, Folgealarm) macht man in der Kachel über das Zahnrad. Das Programm übernimmt sie sofort.

## Was es braucht

1. **Ein Postfach nur für Alarme**, auf die Feuerwehr angemeldet (nicht privat). Die Alarmzentrale schickt die Alarm-Mail zusätzlich dorthin, oder das bisherige Postfach leitet die Alarm-Mails automatisch weiter. Das Postfach muss **IMAP** können (Bluewin, Hostpoint, Infomaniak, Gmail mit App-Passwort usw.). Bei Microsoft 365 / Outlook.com geht IMAP mit Passwort meist nicht mehr; dann zuerst abklären.
2. **Einen Rechner, der immer läuft** (Windows oder Linux, z. B. der geplante Server der Feuerwehr) mit **Node.js 20 oder neuer** (https://nodejs.org).
3. **Ein Firebase-Dienstkonto**: Firebase-Konsole › Zahnrad › Projekteinstellungen › Dienstkonten › «Neuen privaten Schlüssel generieren». Die Datei als `dienstkonto.json` in diesen Ordner legen. **Diese Datei ist ein Generalschlüssel: nie weitergeben, nie ins Repository, nie per Mail.**

## Einrichten

```
cd server/alarmeingang
npm install
copy beispiel.env .env        (Linux: cp beispiel.env .env)
```

In `.env` Postfach und Passwort eintragen. Dann ausprobieren:

```
npm test                      (liest nur die Beispieldatei, ohne Postfach und Firebase)
node index.js                 (echt: verbindet Postfach und Firebase)
```

In der Kachel «Alarmeingang» › Zahnrad › Betrieb **«Probebetrieb»** wählen. Nach spätestens einer Minute steht dort grün **«Verbunden»**.

Eigene Alarmtexte testen, ohne Mail: Text in eine Datei kopieren und `node index.js --test datei.txt`.

## Dauernd laufen lassen

**Linux (systemd):** `alarmeingang.service` anpassen (Ordner, Benutzer), nach `/etc/systemd/system/` kopieren, dann
`sudo systemctl enable --now alarmeingang`. Es startet mit dem Server und nach einem Absturz neu.

**Windows:** mit der Aufgabenplanung «Beim Start des Computers» `node.exe index.js` im Ordner starten (Option «Aufgabe neu starten, falls sie fehlschlägt»), oder als Dienst mit NSSM (https://nssm.cc).

Bei Stromausfall: Der Server sollte an einer USV hängen oder nach dem Strom selbst wieder starten (BIOS «Power on after power loss»).

## Daten in Firebase

| Dokument | schreibt | Inhalt |
|---|---|---|
| `config/alarmeingang` | Kachel (Zahnrad) | Betrieb, erlaubte Absender, Stichwörter ohne Einsatz, Folgealarm, weitere Feldnamen |
| `config/alarmeingang_status` | dieses Programm, jede Minute | Lebenszeichen, Postfach verbunden, Fehler, Version |
| `config/alarmeingang_log` | dieses Programm | die letzten 30 Mails mit Ergebnis |

Das Dienstkonto schreibt an den Firestore-Regeln vorbei. Neue Regeln braucht es dafür nicht.

## Später (noch offen)

- Wie die echte Alarm-Mail aussieht (bisher nur Texte aus der eAlarm-App bekannt) und an welche Adresse sie kommt.
- Einsatz automatisch eröffnen (`einsatzEroeffnen()` in `index.js`), erst wenn der Ablauf feststeht.
- Bei zwei Koordinatenpaaren im eAlarm-Text: welches das genauere ist (vorerst gilt das erste).
