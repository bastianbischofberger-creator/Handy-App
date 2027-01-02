/* Eingaben auf allen Geräten gleich, für Apps ohne eigene Verbindung (Gefahrgut, Wassertransport, Feld «Gefahrgut»)
   (Bastian 2027-01-02: «Im Einsatz darf nichts nur auf einem Gerät gespeichert sein»).
     FWGeteilt.start(cfg, (F, fs, user) => { … })   // ruft cb einmal auf, sobald angemeldet (Anmeldung von der Startseite) */
(function () {
  'use strict';
  const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
  let laden = null;
  function verbinden(cfg) {
    return laden || (laden = (async () => {
      const [appM, Au, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
      const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(cfg);
      const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
      let fs; try { fs = window.FWFs ? FWFs.init(F, app) : F.getFirestore(app); } catch (e) { fs = F.getFirestore(app); }
      return { F, fs, Au, auth };
    })().catch(e => { laden = null; throw e; }));
  }
  function start(cfg, cb) {
    if (!cfg) return;
    verbinden(cfg).then(({ F, fs, Au, auth }) => {
      if (window.FWSyncKopf) FWSyncKopf.verbinde({ F, fs, Au, auth });
      let fertig = false;
      Au.onAuthStateChanged(auth, u => { if (fertig || !u || u.isAnonymous) return; fertig = true; cb(F, fs, u); });
    }).catch(() => { if (window.FWSyncKopf) FWSyncKopf.kaputt(); addEventListener('online', () => start(cfg, cb), { once: true }); });
  }
  /* Merkt, was OHNE Einsatz (oder vor der Anmeldung) eingegeben wurde. Nur das geht später in einen Einsatz mit,
     und nur 3 Stunden lang – nie Altes aus einem früheren Einsatz. */
  function entwurf(key) {
    const alle = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };
    const speichern = o => { try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) {} };
    return {
      merke(werte) { const o = alle(); for (const [n, v] of Object.entries(werte)) o[n] = { v, t: Date.now() }; speichern(o); },   // mit Wert: der Gerätespeicher darf ihn nicht verdrängen
      vergiss(namen) { const o = alle(); for (const n of namen) delete o[n]; speichern(o); },
      frisch() { const o = alle(); for (const [n, e] of Object.entries(o)) if (!e || !e.t || Date.now() - e.t > 3 * 3600e3) delete o[n]; return o; },
      leeren() { speichern({}); }
    };
  }
  window.FWGeteilt = { start, entwurf };
})();
