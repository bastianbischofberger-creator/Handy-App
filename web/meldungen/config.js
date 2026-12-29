/* ===== Konfiguration Meldungen =====
   Gleiches Firebase-Projekt und gleiches Konto wie Einsatzjournal und Einsatzleiter (nur Konten haben Zugriff).
   Daten: meldungen/{id} (+ bild/b), geschrieben vom Knopf «Meldung» (shared/fwmeldung.js). Regel: match /meldungen/{mid} in firebase/firestore.rules. */
window.FW_CONFIG = {
  feuerwehr: 'Feuerwehr Rheineck-Thal-Lutzenberg',
  firebase: {
    apiKey: "AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw",
    authDomain: "asue-e0f21.firebaseapp.com",
    projectId: "asue-e0f21",
    storageBucket: "asue-e0f21.firebasestorage.app",
    messagingSenderId: "699558716705",
    appId: "1:699558716705:web:71049c0b29ef0d4b160a60"
  }
};
