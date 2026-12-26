/* Bot-Schutz «App Check» für alle Feuerwehr-Apps (Sicherheitsprüfung 2026-12-26, Bastian: «ja okay bau es»).
   Jede Anfrage an Firebase bekommt einen «Ausweis» (App-Check-Token), dass sie aus einer echten App-Seite kommt und nicht
   von einem Programm/Bot. Den Ausweis stellt Google reCAPTCHA Enterprise («Fraud Defense») aus, unsichtbar, ohne Rätsel.

   PHASE 1 = NUR BEOBACHTEN: In der Firebase-Konsole (App Check › APIs) ist «Nicht erzwungen» eingestellt. Firebase zählt nur,
   wie viele Anfragen einen Ausweis haben. Scharf schalten erst nach Auswertung und mit Bastians Okay.

   Wichtig: Die Apps starten IMMER normal, auch wenn reCAPTCHA nicht lädt (offline, langsames Netz, Virenscanner, alter TV):
   - nie länger als WARTEN ms auf einen Ausweis warten, danach geht die Anfrage einfach ohne Ausweis weiter;
   - nach einem Fehler 10 Minuten Pause, damit nicht jede Anfrage neu wartet.
   Ein Ausweis gilt 24 Std. (Konsole) und wird für alle Apps auf diesem Gerät gemeinsam gespeichert (localStorage),
   damit die Gratis-Menge von reCAPTCHA (10 000 pro Monat) reicht: etwa 1 Abfrage pro Gerät und Tag.
   Neue Adresse (z. B. eigener Server): in Google Cloud › Fraud Defense › Schlüssel «Feuerwehr-Apps App Check» die Domain
   ergänzen, hier in ORTE eintragen und in tools/csp.py nichts ändern. */
(() => {
  if (window.FWAppCheck) return;
  const SITE = '6Lc171AuAAAAAE8gFkq027VHF6iBSvRSm7V87Yzm';            // reCAPTCHA-Websiteschlüssel (öffentlich)
  const PROJ = 'asue-e0f21', APPID = '1:699558716705:web:71049c0b29ef0d4b160a60';
  const KEY = 'AIzaSyAUV3mBtsPkXjf4by7VXVARBoCIZffsjHw';                 // Firebase-Webschlüssel (öffentlich, auf unsere Adresse beschränkt)
  const ORTE = ['bastianbischofberger-creator.github.io'];
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';               // gleiche Version wie die Apps (sonst andere Firebase-Instanz)
  const LS = 'fw-appcheck', WARTEN = 3000, PAUSE = 10 * 60000;
  const st = { aktiv: ORTE.includes(location.hostname), apps: 0, fehler: '', pauseBis: 0 };
  window.FWAppCheck = { status: () => ({ ...st, ausweis: !!gespeichert() }) };
  if (!st.aktiv) return;

  const zeit = (p, ms, was) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(was + ': Zeit abgelaufen')), ms))]);
  function gespeichert() {
    try { const c = JSON.parse(localStorage.getItem(LS) || 'null'); if (c && typeof c.token === 'string' && c.exp > Date.now() + 5 * 60000) return c; } catch (e) {}
    return null;
  }

  // reCAPTCHA einmal laden (mit Fehler- und Zeitgrenze; das Firebase-Paket selbst wartet sonst endlos)
  let rc = null;
  function recaptcha() {
    if (!rc) rc = zeit(new Promise((ok, nein) => {
      const s = document.createElement('script');
      s.src = 'https://www.google.com/recaptcha/enterprise.js?render=' + SITE; s.async = true;
      s.onload = () => { const g = window.grecaptcha && window.grecaptcha.enterprise; g ? g.ready(() => ok(g)) : nein(new Error('reCAPTCHA fehlt')); };
      s.onerror = () => nein(new Error('reCAPTCHA nicht geladen'));
      document.head.appendChild(s);
      // Das kleine reCAPTCHA-Schild unten rechts würde Knöpfe verdecken; Hinweis auf reCAPTCHA steht in Einstellungen › Infos
      const css = document.createElement('style'); css.textContent = '.grecaptcha-badge{visibility:hidden!important}'; document.head.appendChild(css);
    }), 15000, 'reCAPTCHA').catch(e => { rc = null; throw e; });
    return rc;
  }

  let laeuft = null;
  function holen() {
    const c = gespeichert(); if (c) return Promise.resolve(c);
    if (Date.now() < st.pauseBis) return Promise.reject(new Error('Pause nach Fehler: ' + st.fehler));
    if (!laeuft) laeuft = (async () => {
      const g = await recaptcha();
      const t = await zeit(g.execute(SITE, { action: 'fire_app_check' }), 15000, 'reCAPTCHA');
      const r = await zeit(fetch(`https://content-firebaseappcheck.googleapis.com/v1/projects/${PROJ}/apps/${APPID}:exchangeRecaptchaEnterpriseToken?key=${KEY}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recaptcha_enterprise_token: t }) }), 15000, 'App Check');
      if (!r.ok) throw new Error('App Check ' + r.status);
      const j = await r.json(), ttl = (parseFloat(j.ttl) || 3600) * 1000;
      if (typeof j.token !== 'string') throw new Error('App Check ohne Ausweis');
      const o = { token: j.token, exp: Date.now() + ttl };
      try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {}
      st.fehler = ''; return o;
    })().catch(e => { st.fehler = String(e && e.message || e); st.pauseBis = Date.now() + PAUSE; throw e; }).finally(() => { laeuft = null; });
    return laeuft;
  }

  // Alle Firebase-Apps dieser Seite (auch später erstellte, z. B. Anmeldung, QR-Handy) mit App Check versehen
  (async () => {
    let appM, ac;
    try { [appM, ac] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-app-check.js')]); }
    catch (e) { st.fehler = 'App Check nicht geladen'; return; }
    const provider = () => new ac.CustomProvider({
      // Firebase fragt vor Anfragen nach dem Ausweis. Gibt es keinen innert WARTEN ms, geht die Anfrage ohne weiter.
      getToken: async () => { const o = await zeit(holen(), WARTEN, 'Ausweis'); return { token: o.token, expireTimeMillis: o.exp }; }
    });
    const fertig = new WeakSet();
    let n = 0, frueh = false;
    const pruefen = () => {
      for (const app of appM.getApps()) {
        if (fertig.has(app) || app.options.projectId !== PROJ) continue;
        fertig.add(app);
        try { ac.initializeAppCheck(app, { provider: provider(), isTokenAutoRefreshEnabled: false }); st.apps++; } catch (e) { st.fehler = String(e && e.message || e); }
        if (!frueh) { frueh = true; holen().catch(() => {}); }   // Ausweis gleich im Hintergrund holen
      }
    };
    pruefen();
    const t = setInterval(() => { pruefen(); if (++n === 60) { clearInterval(t); setInterval(pruefen, 10000); } }, 1000);
  })();
})();
