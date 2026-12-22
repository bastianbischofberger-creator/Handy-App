/* ===== Konfiguration Handy-Alarm =====
   Gleiches Firebase-Projekt wie Atemschutzüberwachung, Einstellungen und Alarmdisplay.
   Firestore: al_einladungen, al_geraete, al_alarme (Regeln «Handy-Alarm» in firebase/firestore.rules).
   vapidKey: für Push bei geschlossener App. Firebase-Konsole › Projekteinstellungen › Cloud Messaging ›
   «Web-Push-Zertifikate» › Schlüsselpaar generieren › den langen Schlüssel hier einfügen.
   Zusätzlich braucht es die Cloud Function in firebase/functions (siehe README dort). Leer = ohne Push. */
window.AL_CONFIG = {
  feuerwehr: 'Feuerwehr Rheineck-Thal-Lutzenberg',
  vapidKey: '',
  firebase: {
    apiKey: "AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw",
    authDomain: "asue-e0f21.firebaseapp.com",
    projectId: "asue-e0f21",
    storageBucket: "asue-e0f21.firebasestorage.app",
    messagingSenderId: "699558716705",
    appId: "1:699558716705:web:71049c0b29ef0d4b160a60"
  }
};
