/* Mayday (Atemschutz): gemeinsame Teile für Atemschutzüberwachung, Einsatzleiter/FU, ELW-Bildschirm und Einstellungen.
   Bastian 2026-12-23: Mayday-Knopf in der Atemschutzüberwachung, Checkliste in Einstellungen › Apps › Atemschutzüberwachung anpassbar.
   Daten: im ASÜ-Einsatz (Firestore einsaetze/<id>) Feld «mayday»:
     { id, t (ausgelöst), by (Rolle (Name)), tid (Trupp-ID oder ''), nr, stock, ck: { <Index>: Zeit }, end (Zeit, wenn beendet), ende (Ausgang) }
   Checkliste: config/settings Feld «mayday» = Liste von Texten. Ohne Eintrag gilt STD. */
(function () {
  const STD = [
    'Rettungstrupp einsetzen',
    'Funkdisziplin: Kanal frei für den Trupp in Not',
    'Standort, Namen und Lage erfragen',
    'Sanität / Rettungsdienst bereitstellen'
  ];
  const clean = l => (Array.isArray(l) ? l : []).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 120)).filter(Boolean).slice(0, 15);
  const z2 = n => String(n).padStart(2, '0');
  function uhr(ms) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + z2(m) : z2(m)) + ':' + z2(s % 60); }
  window.FWMayday = {
    STD,
    clean,
    // Checkliste aus den Einstellungen (config/settings.mayday), sonst die eingebaute
    liste(settings) { const l = clean(settings && settings.mayday); return l.length ? l : STD.slice(); },
    // laufender Mayday aus den Einsatzdaten (oder null)
    aktiv(meta) { const m = meta && meta.mayday; return m && m.t && !m.end ? m : null; },
    // Punkt der Checkliste mit Rettungstrupp-Knopf
    istRett: txt => /rettungstrupp|sicherheitstrupp/i.test(txt || ''),
    // Laufzeit mm:ss (ab 1 Std. h:mm:ss)
    uhr,
    // kurze Bezeichnung: «Trupp 4 · 2. OG» oder «Trupp noch unbekannt»
    wer(M) { return M && M.nr ? 'Trupp ' + M.nr + (M.stock ? ' · ' + M.stock : '') : 'Trupp noch unbekannt'; },
    // Mayday auf diesem Gerät schon gesehen (die Atemschutzüberwachung, die ihn auslöst, ruft das gleich auf)
    gesehen: id => okSet(id),
    wache
  };

  /* ---------- Mayday-Fenster in allen Apps des Einsatzes ----------
     Bastian 2026-12-25: «für alle Benutzer … einfach bestätigen, dass sie es gelesen haben»; Einsatzleiter und Stellvertretung
     bestätigen mit Eintrag ins Journal (Recht «mayday» der App Einsatzleiter in Einstellungen › Rollen, Standard: an).
     Start aus shared/fwschnell.js (in jeder App des Einsatzes und auf der Startseite): FWMayday.wache(app). Läuft nur, solange die App offen ist
     (kein Push auf gesperrte Geräte). Liest den ASÜ-Einsatz zum aktiven Einsatz (fw-einsatz), zeigt bei einem neuen Mayday ein Fenster
     über der ganzen Seite mit Trupp, Stockwerk, Laufzeit und Ton; «Gesehen» bestätigt pro Mayday und Gerät (localStorage fw-may-ok).
     Danach bleibt bis zum Ende ein schmaler Streifen unten (ausser im Einsatzleiter/FU, die haben ihren eigenen Streifen).
     Das Fenster ist ein eigenes Element über der Seite: Eingaben darunter bleiben, wie sie sind. */
  let W = null;
  // Öffentliche Web-Konfiguration (gleich wie in asue/config.js), nur für Seiten ohne eigene Firebase-App
  const FB_CFG = { apiKey: 'AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw', authDomain: 'asue-e0f21.firebaseapp.com', projectId: 'asue-e0f21', storageBucket: 'asue-e0f21.firebasestorage.app', messagingSenderId: '699558716705', appId: '1:699558716705:web:71049c0b29ef0d4b160a60' };
  const OKK = 'fw-may-ok';
  const okList = () => { try { const l = JSON.parse(localStorage.getItem(OKK) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const okSet = id => { try { localStorage.setItem(OKK, JSON.stringify([...okList().filter(x => x !== id), id].slice(-30))); } catch (e) {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hm = t => { const d = new Date(t); return z2(d.getHours()) + ':' + z2(d.getMinutes()); };
  const CSS = `
#fwMay{position:fixed;inset:0;z-index:2147483600;background:rgba(10,12,14,.72);display:grid;place-items:center;padding:16px;font:16px/1.4 Barlow,system-ui,sans-serif}
#fwMay[hidden]{display:none}
#fwMay .bx{width:min(560px,100%);color:#fff;border:10px solid transparent;border-radius:16px;background:linear-gradient(#16181a,#16181a) padding-box,repeating-linear-gradient(-45deg,#ffe600 0 18px,#16181a 18px 36px) border-box;padding:18px 22px 20px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#fwMay h2{margin:0;font:800 54px/1 "Barlow Condensed",Barlow,sans-serif;color:#ffe600;letter-spacing:.06em}
#fwMay .tm{font:800 64px/1.05 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums;margin:6px 0 4px}
#fwMay .wer{font:700 28px/1.15 "Barlow Condensed",Barlow,sans-serif}
#fwMay .inf{color:#c9ced3;font-size:15px;margin:8px 0 16px}
#fwMay button{min-height:56px;width:100%;border:0;border-radius:10px;background:#ffe600;color:#16181a;font:800 24px "Barlow Condensed",Barlow,sans-serif;letter-spacing:.04em;cursor:pointer}
#fwMay button:focus-visible{outline:4px solid #fff;outline-offset:3px}
#fwMayBar{position:fixed;left:0;right:0;bottom:0;z-index:2147483500;display:flex;align-items:center;justify-content:center;gap:14px;padding:6px 12px calc(6px + env(safe-area-inset-bottom));background:#16181a;color:#ffe600;border-top:6px solid transparent;border-image:repeating-linear-gradient(-45deg,#ffe600 0 12px,#16181a 12px 24px) 6;font:800 20px/1.1 "Barlow Condensed",Barlow,sans-serif;letter-spacing:.04em}
body.fwmaybar{padding-bottom:56px !important}#fwMayBar[hidden]{display:none}#fwMayBar b{color:#fff;font-variant-numeric:tabular-nums}
@media (max-width:480px){#fwMay h2{font-size:42px}#fwMay .tm{font-size:50px}}`;
  function ton() {
    try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400]); } catch (e) {}
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = W.ac || (W.ac = new AC()); if (ac.state === 'suspended') ac.resume().catch(() => {});
      for (let i = 0; i < 3; i++) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .45;
        o.type = 'square'; o.frequency.value = 880; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.25, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .32);
        o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .35); }
    } catch (e) {}
  }
  function zeigen() {
    const M = W.M, ok = M && okList().includes(M.id);
    let o = document.getElementById('fwMay'), b = document.getElementById('fwMayBar');
    if (!o) {
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      o = document.createElement('div'); o.id = 'fwMay'; o.hidden = true; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Mayday');
      o.innerHTML = '<div class="bx"><h2>⚠ MAYDAY</h2><div class="tm" data-fwmay></div><div class="wer"></div><div class="inf"></div><button type="button">Gesehen</button></div>';
      o.querySelector('button').onclick = () => { if (W.M) { okSet(W.M.id); quittung(W.M); } zeigen(); };
      b = document.createElement('div'); b.id = 'fwMayBar'; b.hidden = true;
      document.body.append(o, b);
    }
    clearInterval(W.ti); W.ti = null;
    if (!M) { o.hidden = true; b.hidden = true; document.body.classList.remove('fwmaybar'); clearInterval(W.tt); W.tt = null; return; }
    const set = () => { const u = uhr(Date.now() - M.t); o.querySelector('.tm').textContent = u; const x = b.querySelector('b'); if (x) x.textContent = u; };
    o.querySelector('.wer').textContent = M.nr ? 'Trupp ' + M.nr + (M.stock ? ' · ' + M.stock : '') : 'Trupp noch unbekannt';
    o.querySelector('.inf').textContent = 'Ausgelöst ' + hm(M.t) + ' in der Atemschutzüberwachung. Details stehen im Journal.';
    b.innerHTML = `<span>⚠ MAYDAY · ${esc(M.nr ? 'TRUPP ' + M.nr + (M.stock ? ' · ' + M.stock : '') : 'TRUPP NOCH UNBEKANNT')}</span><b></b>`;
    const neu = !ok && o.hidden; o.hidden = ok; b.hidden = !ok || W.eigen;
    document.body.classList.toggle('fwmaybar', !b.hidden);
    set(); W.ti = setInterval(set, 1000);
    if (neu) { ton(); try { o.querySelector('button').focus({ preventScroll: true }); } catch (e) {} }
    clearInterval(W.tt); W.tt = ok ? null : setInterval(ton, 12000);   // Ton wiederholen, bis «Gesehen»
  }
  // Einsatzleiter / Stellvertretung: Bestätigung ins Einsatzjournal (journale/fw<t>/eintraege), alle anderen ohne Eintrag
  function quittung(M) {
    const Z = window.FWZugriff, z = Z && Z.read && Z.read();
    if (!z || !W.fs || !W.key || !Z.allows(z, 'einsatzleiter') || !Z.darf('einsatzleiter', 'mayday', z)) return;
    const F = W.mods[2], now = Date.now(), r0 = z.rolle || (z.admin ? 'Administrator' : ''), wer = r0 && z.name && z.name !== r0 ? r0 + ' (' + z.name + ')' : r0 || z.name || '', id = 'may-ok-' + M.id + '-' + now.toString(36);
    F.setDoc(F.doc(W.fs, 'journale', W.key.replace('-', ''), 'eintraege', id), { id, t: now, text: `Mayday ${M.nr ? 'Trupp ' + M.nr + ' ' : ''}zur Kenntnis genommen`, src: 'mayday', who: wer || 'Einsatzleiter', created: now })
      .catch(e => console.warn('Mayday-Bestätigung', e && e.code));
  }
  function wache(app) {
    if (W || app === 'asue') return;
    W = { M: null, eigen: app === 'fu' || app === 'einsatzleiter', key: '', un: null, fs: null, mods: null };
    const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
    const FAM = ['[DEFAULT]', 'journal', 'mehrfach', 'schicht'];
    const fwKey = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz') || 'null'); return e && e.t ? 'fw-' + e.t : ''; } catch (x) { return ''; } };
    let mods = null, fs = null, tries = 0;
    const abo = () => {
      const k = fwKey(); if (k === W.key) return; W.key = k;
      if (W.un) { W.un(); W.un = null; } W.M = null; zeigen();
      if (!k) return;
      const F = mods[2];
      W.un = F.onSnapshot(F.query(F.collection(fs, 'einsaetze'), F.where('fw', '==', k), F.limit(1)), q => {
        const d = q.docs[0], M = d ? FWMayday.aktiv(d.data()) : null;
        W.M = M && M.id ? M : null; zeigen();
      }, e => console.warn('Mayday-Fenster', e && e.code));
    };
    // Die Seite startet ihre Datenbank selbst (FWFs.init = initializeFirestore). Würde das Fenster zuerst getFirestore aufrufen,
    // schlüge ihr Start fehl. Darum warten, bis eine Firebase-App dieser Seite ihre Datenbank hat, und diese mitbenutzen.
    // Seiten ohne eigene Datenbank (z. B. Strassenrettung): nach 30 Sek. selbst starten, mit denselben Einstellungen.
    const t0 = Date.now();
    const start = async () => {
      try {
        if (!mods) mods = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
        const [appM, Au, F] = mods, apps = appM.getApps().filter(x => FAM.includes(x.name));
        const bereit = x => { try { return !appM._getProvider || appM._getProvider(x, 'firestore').isInitialized(); } catch (e) { return false; } };
        let app = apps.find(x => x.name === '[DEFAULT]' && bereit(x)) || apps.find(bereit);
        if (!app && Date.now() - t0 > 30000) {
          // Seite ohne eigene Firebase-App: dieselbe wie die Atemschutzüberwachung ([DEFAULT], gleiche Anmeldung auf diesem Gerät)
          const cfg = apps.length ? apps[0].options : (window.ASUE_CONFIG && ASUE_CONFIG.firebase) || (window.FW_CFG && FW_CFG.firebase) || FB_CFG;
          app = apps.find(x => x.name === '[DEFAULT]') || appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(cfg);
          try { F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) }); } catch (e) {}
        }
        if (!app) { if (Date.now() - t0 < 10 * 60000) setTimeout(start, 2000); return; }
        fs = W.fs = F.getFirestore(app); W.mods = mods;
        Au.onAuthStateChanged(Au.getAuth(app), u => { if (u && !u.isAnonymous) { W.key = null; abo(); } });
        addEventListener('fw-einsatz', abo); addEventListener('storage', e => { if (e.key === 'fw-einsatz') abo(); else if (e.key === OKK) zeigen(); });
      } catch (e) { console.warn('Mayday-Fenster', e); }
    };
    setTimeout(start, 1500);
  }
})();
