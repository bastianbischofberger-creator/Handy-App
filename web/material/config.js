/* ===== Konfiguration Materialverwaltung =====
   Gleiches Firebase-Projekt und gleiches Konto wie Einsatzjournal und Einsatzleiter (nur Konten haben Zugriff).
   Firestore-Regeln: Abschnitt «Materialverwaltung» (sm_codes, sm_meldungen; Fahrzeug-Codes = fb_codes vom Fahrtenbuch) in firebase/firestore.rules. */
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
