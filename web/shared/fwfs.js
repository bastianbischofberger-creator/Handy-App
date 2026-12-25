/* Firestore starten – mit Hänger-Schutz (Bastian 2026-12-25: auf dem iPad waren Einsatzleiter und Archiv leer, am iPhone alles da).
   Alle Apps teilen auf einem Gerät denselben Datenspeicher (IndexedDB, mehrere Tabs). In Safari auf iPad/iPhone kann dieser
   hängen bleiben, z. B. wenn ein anderer Tab im Hintergrund eingefroren ist: Anmeldung klappt, aber es kommen nie Daten.
   FWFs.init(F, app) startet Firestore wie bisher mit Gerätespeicher und prüft dann, ob der Server antwortet.
   Kommt online 12 Sek. lang keine Antwort, lädt die Seite einmal neu, und dieser Tab arbeitet danach ohne Gerätespeicher
   (nur im Arbeitsspeicher, direkt vom Server). Nichts wird gelöscht. Neuer Tab = wieder normal.
   Einbinden: <script src="../shared/fwfs.js?v=1"></script> vor app.js, dann
   fs = window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: … }); */
(function () {
  'use strict';
  const KEY = 'fw-fs-mem', WAIT = 12000;
  const ss = { get: () => { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } }, set: v => { try { sessionStorage.setItem(KEY, v); } catch (e) {} } };
  let watched = false;

  function note(t) {
    const show = () => { let b = document.getElementById('fwFsNote'); if (!b) { b = document.createElement('div'); b.id = 'fwFsNote';
      b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:2147483000;max-width:min(520px,92vw);background:#16181a;color:#fff;font:600 15px/1.35 system-ui,sans-serif;padding:12px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.35);text-align:center';
      document.body.appendChild(b); } b.textContent = t; };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  /* Antwortet der Server? Zählt nur eine echte Antwort (nicht aus dem Gerätespeicher) oder ein Fehler vom Server. */
  function watch(F, fs) {
    if (watched || !F.onSnapshot || !F.doc) return; watched = true;
    const mem = ss.get() === '1';
    let done = false, tm = null, off = null;
    const ok = () => { if (done) return; done = true; clearTimeout(tm); if (off) try { off(); } catch (e) {} const n = document.getElementById('fwFsNote'); if (n) n.remove(); };
    const arm = () => { clearTimeout(tm); if (done || !navigator.onLine) return;
      tm = setTimeout(() => {
        if (done || !navigator.onLine || document.hidden) return arm();
        if (!mem) { ss.set('1'); try { console.warn('FWFs: Datenspeicher hängt – lade ohne Gerätespeicher neu'); } catch (e) {} location.reload(); }
        else note('Es kommen keine Daten vom Server. Bitte Internet prüfen. Hilft das nicht: alle Tabs der Feuerwehr-Apps schliessen und neu öffnen.');
      }, WAIT); };
    try { off = F.onSnapshot(F.doc(fs, 'config', 'settings'), { includeMetadataChanges: true }, d => { if (!d.metadata.fromCache) ok(); }, () => ok()); } catch (e) { return; }
    addEventListener('online', arm); document.addEventListener('visibilitychange', () => { if (!document.hidden) arm(); });
    arm();
  }

  function init(F, app) {
    const mem = ss.get() === '1' && F.memoryLocalCache;
    const fs = F.initializeFirestore(app, { localCache: mem ? F.memoryLocalCache() : F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    if (!(window.FWDemo && FWDemo.on)) watch(F, fs);
    return fs;
  }

  window.FWFs = { init, watch, memory: () => ss.get() === '1' };
})();
