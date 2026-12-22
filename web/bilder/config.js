/* ===== Konfiguration Einsatzbilder =====
   Fotos werden in Firestore gespeichert (in Stücke aufgeteilt, gratis im Spark-Tarif, total ca. 1 GB).
   Gleiche Konten wie Atemschutzüberwachung, Journal und Mehrfachereignisse. AdF laden per QR-Code anonym hoch.
   Firestore-Regeln: Abschnitt «Einsatzbilder» in firebase/firestore.rules. */
window.BI_CONFIG = {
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
