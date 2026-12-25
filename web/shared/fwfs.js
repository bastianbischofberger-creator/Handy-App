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
  const ST = { t0: Date.now(), server: 0, err: '', haenger: false };   // für die Anzeige im Fenster «Synchronisation»

  function note(t, tap) {
    const show = () => { let b = document.getElementById('fwFsNote'); if (!b) { b = document.createElement('div'); b.id = 'fwFsNote';
      b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:2147483000;max-width:min(520px,92vw);background:#16181a;color:#fff;font:600 15px/1.35 system-ui,sans-serif;padding:12px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.35);text-align:center';
      document.body.appendChild(b); } b.textContent = t; b.style.cursor = tap ? 'pointer' : ''; b.onclick = tap || null; };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  const zeit = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  let alt = null;   // Text/Farbe des Status vor «Keine Serverantwort»
  function rot(F, fs) {
    ST.haenger = true; pill();
    note('Es kommen keine Daten vom Server. Antippen für Details.', () => { if (window.FWSync) FWSync.open({ F, fs, user: '' }); else location.reload(); });
  }
  function gut(e) {
    ST.server = Date.now(); ST.err = e ? (e.code || e.message || '') : '';
    if (!ST.haenger) return; ST.haenger = false;
    const n = document.getElementById('fwFsNote'); if (n) n.remove();
    const el = document.getElementById('sync'); if (el && alt && el.textContent === 'Keine Serverantwort') { el.className = alt.c; el.textContent = alt.t; } alt = null;
  }

  /* Antwortet der Server? Zählt nur eine echte Antwort (nicht aus dem Gerätespeicher) oder ein Fehler vom Server.
     1. Beim Start: 12 Sek. ohne Antwort → einmal neu laden ohne Gerätespeicher; hängt es dann noch → rot + Hinweis.
     2. Danach: beim Zurückkommen in die App, wenn das Internet wiederkommt und alle 3 Min. kurz nachfragen.
        Keine Antwort → rot + Hinweis; kommt sie wieder → Hinweis weg, Status wie vorher. */
  function watch(F, fs) {
    if (watched || !F.onSnapshot || !F.doc) return; watched = true;
    const mem = ss.get() === '1';
    let done = false, tm = null, off = null, busy = false;
    const ok = e => { gut(e); if (done) return; done = true; clearTimeout(tm); if (off) try { off(); } catch (x) {} };
    const arm = () => { clearTimeout(tm); if (done || !navigator.onLine) return;
      tm = setTimeout(() => {
        if (done || !navigator.onLine || document.hidden) return arm();
        if (!mem) { ss.set('1'); try { console.warn('FWFs: Datenspeicher hängt – lade ohne Gerätespeicher neu'); } catch (e) {} location.reload(); }
        else rot(F, fs);
      }, WAIT); };
    const nach = async () => {
      if (!done || busy || !navigator.onLine || document.hidden || !F.getDocFromServer) return; busy = true;
      try { await zeit(F.getDocFromServer(F.doc(fs, 'config', 'settings')), WAIT); gut(); }
      catch (e) { if (e.message === 'timeout') { if (navigator.onLine && !document.hidden) rot(F, fs); } else gut(e); }
      busy = false;
    };
    try { off = F.onSnapshot(F.doc(fs, 'config', 'settings'), { includeMetadataChanges: true }, d => { if (!d.metadata.fromCache) ok(); }, e => ok(e)); } catch (e) { return; }
    addEventListener('online', () => { arm(); setTimeout(nach, 3000); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { arm(); setTimeout(nach, 1500); } });
    setInterval(nach, 180000);
    arm();
  }

  /* Grüner Punkt «Synchronisiert» wäre falsch: oben rechts ehrlich anzeigen */
  function pill() { const el = document.getElementById('sync'); if (!el || !ST.haenger) return; if (el.textContent !== 'Keine Serverantwort') { alt = { c: el.className, t: el.textContent }; el.className = 'sync err'; el.textContent = 'Keine Serverantwort'; } }
  setInterval(pill, 3000);

  /* Prüfungen für das Fenster «Synchronisation»: kommt das Gerät zu den Firebase-Servern durch? */
  const hms = t => { const d = new Date(t), z = n => String(n).padStart(2, '0'); return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); };
  async function host(u) { const t = Date.now(); try { await zeit(fetch(u, { mode: 'no-cors', cache: 'no-store' }), 8000); return '✓ erreichbar (' + (Date.now() - t) + ' ms)'; } catch (e) { return e.message === 'timeout' ? '✗ keine Antwort (8 Sek.)' : '✗ gesperrt / kein Zugang'; } }
  async function diagnose(F, fs) {
    const v = (document.querySelector('script[type=module][src*="app.js"]') || {}).src || '';
    const rows = [['Seite', location.pathname.replace(/^.*Handy-App/i, '') + (/[?&]v=([^&]+)/.exec(v) ? ' · ' + /[?&]v=([^&]+)/.exec(v)[1] : '')],
      ['Gerätespeicher', ss.get() === '1' ? 'aus (Ersatz nach Hänger)' : 'normal'],
      ['Letzte Serverantwort', ST.server ? hms(ST.server) + (ST.err ? ' (' + ST.err + ')' : '') : 'noch keine seit ' + hms(ST.t0)]];
    const [a, b, c] = await Promise.all([host('https://firestore.googleapis.com/'), host('https://securetoken.googleapis.com/'), host('https://www.googleapis.com/')]);
    rows.push(['Datenbank-Server', a], ['Anmelde-Server', b], ['Google-Server', c]);
    let r = '–';
    if (F && fs && F.getDocFromServer) { const t = Date.now(); try { await zeit(F.getDocFromServer(F.doc(fs, 'config', 'settings')), 10000); r = '✓ Daten erhalten (' + (Date.now() - t) + ' ms)'; gut(); }
      catch (e) { r = e.message === 'timeout' ? '✗ keine Antwort (10 Sek.)' : e.code === 'permission-denied' ? '✓ Server antwortet (kein Zugriff auf Testdaten)' : '✗ ' + (e.code || e.message); if (e.message !== 'timeout') gut(e); } }
    rows.push(['Test-Abfrage', r]);
    return rows;
  }

  function init(F, app) {
    const mem = ss.get() === '1' && F.memoryLocalCache;
    const fs = F.initializeFirestore(app, { localCache: mem ? F.memoryLocalCache() : F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    if (!(window.FWDemo && FWDemo.on)) watch(F, fs);
    return fs;
  }

  window.FWFs = { init, watch, diagnose, state: () => ({ ...ST }), memory: () => ss.get() === '1' };
})();
