# Cloud Function «Handy-Alarm» (Push bei geschlossener App)

Ohne diese Funktion erscheint der Alarm nur auf Handys, auf denen die Seite gerade offen ist.

## Einmalig einrichten
1. Firebase-Konsole › Projekt **asue-e0f21** › unten links **Tarif ändern** › **Blaze** (Kreditkarte nötig; bei ein paar Alarmen pro Monat bleibt es gratis, Budget-Warnung z. B. 5 CHF setzen).
2. Projekteinstellungen › **Cloud Messaging** › Web-Push-Zertifikate › **Schlüsselpaar generieren**. Den Schlüssel in `web/aufgebot/config.js` bei `vapidKey` eintragen.
3. Funktion hochladen (auf einem PC mit Node.js):
   ```
   cd firebase
   npx firebase-tools login
   npx firebase-tools deploy --only functions --project asue-e0f21
   ```
4. Auf jedem Handy in der Alarm-App «Benachrichtigungen einschalten» tippen.

`push: null` wird gesetzt, wenn ein Handy die App gelöscht oder Benachrichtigungen verboten hat.
