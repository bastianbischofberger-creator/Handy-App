/* Zugriff pro Rolle – Feuerwehr RTL.
   In den Einstellungen legt der Administrator Rollen an (welche Apps) und Benutzer (E-Mail-Konto + Rolle).
   Firestore: rollen/{rid} {name, apps:[...]}, benutzer/{email} {name, email, rolle, aktiv}.
   Dieses Skript wird in jede App eingebunden: <script src="../shared/fwzugriff.js?v=4" data-app="asue"></script>
   Es meldet sich NICHT selbst an. Ist in der App ein Konto angemeldet, prüft es dessen Rolle (Firestore REST)
   und sperrt die App mit einem Hinweis, wenn die Rolle sie nicht freigibt. Ohne Anmeldung bleibt alles wie bisher.
   Der Administrator (OWNER) hat immer alle Apps – er kann sich nicht aussperren. */
(function () {
  'use strict';
  const OWNER = ['bastian.bischofberger@bluewin.ch'];
  const PROJECT = 'asue-e0f21';
  const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const KEY = 'fw-zugriff';
  // Jede App kann später eine Liste «rechte: [{ id, name }]» bekommen – dann erscheinen die Häkchen dafür in den Einstellungen › Rollen.
  const APPS = [
    { id: 'einsatzleiter', name: 'Einsatzleiter', path: 'einsatzleiter' },
    { id: 'checkliste', name: 'Checkliste', path: 'checkliste' },
    { id: 'asue', name: 'Atemschutzüberwachung', path: 'asue', rechte: [
      { id: 'trupps', name: 'Trupps und Überwachung (Bearbeiten: inkl. Stockwerke im Gebäude und Atemschutznotfall; Ansehen: inkl. Protokoll als PDF)', stufen: true, standard: 'bearbeiten' },
      { id: 'gebaeude', name: 'Gebäudeansicht ansehen (auch allein, z. B. für FU)', standard: true },
      { id: 'einsatz', name: 'Einsatz eröffnen und abschliessen', standard: true },
      { id: 'teilen', name: 'Lage per QR-Code teilen', standard: true },
      { id: 'einstellungen', name: 'Einstellungen der App ändern (Grunddaten, Personal)', standard: true } ] },
    // Rechte mit «stufen»: pro Bereich kein Zugriff / Ansehen / Bearbeiten (gespeichert als 'bereich:sehen' oder 'bereich:bearbeiten').
    // standard = was gilt, solange eine Rolle für diese App noch keine Häkchen gespeichert hat (und was bei neuen Häkchen vorgewählt ist).
    { id: 'mehrfach', name: 'Mehrfachereignisse', path: 'mehrfach', rechte: [
      { id: 'erfassung', name: 'Auftragserfassung', stufen: true, standard: 'bearbeiten' },
      { id: 'bewaeltigung', name: 'Ereignisbewältigung', stufen: true, standard: 'bearbeiten' },
      { id: 'personal', name: 'Personal & Mittel', stufen: true, standard: 'bearbeiten' },
      { id: 'journal', name: 'Journal & Infos für den Bildschirm', stufen: true, standard: 'bearbeiten' },
      { id: 'eroeffnen', name: 'Ereignis eröffnen und abschliessen', standard: true },
      { id: 'rapport', name: 'Rapport als PDF exportieren', standard: true },
      { id: 'loeschen', name: 'Aufträge oder ganzes Ereignis löschen', standard: false }
    ] },
    { id: 'lagekarte', name: 'Lagekarte & Kartendruck', path: '' },
    { id: 'journal', name: 'Einsatzjournal', path: 'journal', rechte: [
      { id: 'neu', name: 'Neues Journal eröffnen' },
      { id: 'schreiben', name: 'Einträge schreiben (inkl. Diktat)' },
      { id: 'aendern', name: 'Einträge ändern, Prio markieren, Journal-Angaben ändern' },
      { id: 'eintrag_loeschen', name: 'Einträge löschen' },
      { id: 'abschliessen', name: 'Journal abschliessen / wieder öffnen' },
      { id: 'journal_loeschen', name: 'Ganzes Journal löschen' },
      { id: 'pdf', name: 'PDF exportieren' }
    ] },
    { id: 'schicht', name: 'Schichtplanung', path: 'schicht' },
    { id: 'schaden', name: 'Schadenmeldung', path: 'schaden' },
    { id: 'wasser', name: 'Wassertransport', path: 'wasser' },
    { id: 'bilder', name: 'Einsatzbilder', path: 'bilder' },
    { id: 'strasse', name: 'Strassenrettung', path: 'strasse' },
    { id: 'gefahrgut', name: 'Gefahrgut', path: 'gefahrgut' },
    { id: 'alarm', name: 'Alarmdisplay', path: 'alarm' },
    { id: 'aufgebot', name: 'Handy-Alarm', path: 'aufgebot', rechte: [
      { id: 'ansehen', name: 'Alarme und Rückmeldungen ansehen' },
      { id: 'ausloesen', name: 'Alarm auslösen' },
      { id: 'beenden', name: 'Alarm beenden' },
      { id: 'handys', name: 'Handys anmelden und entfernen' }
    ] },
    { id: 'wiki', name: 'RTLWiki', path: 'wiki' },
    { id: 'teilen', name: 'Einsatzdaten teilen', path: 'teilen' },
    { id: 'route', name: 'Route & Sperren', path: 'route' },
    { id: 'plaene', name: 'Einsatzpläne', path: 'plaene' },
    { id: 'archiv', name: 'Einsatzarchiv', path: 'archiv', rechte: [
      { id: 'journal', name: 'Journale ansehen', standard: true },
      { id: 'asue', name: 'Atemschutz (ASÜ) ansehen', standard: true },
      { id: 'mf', name: 'Mehrfachereignisse ansehen', standard: true },
      { id: 'bilder', name: 'Bilder ansehen', standard: true },
      { id: 'lage', name: 'Lageskizze ansehen', standard: true },
      { id: 'el', name: 'Einsatzleiter-Angaben ansehen (Checkliste, Alarmstufe)', standard: true },
      { id: 'download', name: 'Herunterladen (Downloadcenter und ZIP)', standard: true },
      { id: 'abschliessen', name: 'Einsätze abschliessen (Journal und Mehrfachereignis nur mit deren Recht)', standard: true }
    ] },
    { id: 'einstellungen', name: 'Einstellungen (inkl. Rollen & Benutzer)', path: 'einstellungen' }
  ];
  const lc = s => String(s || '').trim().toLowerCase();
  const isOwner = email => OWNER.includes(lc(email));
  // Test einer Rolle (Einstellungen › Rollen › «Testen»): läuft nur im Demo-Modus, mit Beispieldaten, nichts geht an den Server.
  // Die Test-Rolle liegt in «fw-demo-rolle» und wird beim Beenden des Demos automatisch gelöscht.
  const TKEY = 'fw-demo-rolle';
  const demo = () => window.FWDemo && window.FWDemo.on;
  // Seite ohne Demo-Modus (kein shared/fwdemo.js), während ein Rollen-Test läuft: würde echte Daten zeigen
  const testOhneDemo = () => { if (window.FWDemo) return null; try { return localStorage.getItem('fw-demo') && JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) { return null; } };
  const testRolle = () => { try { return JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) { return null; } };
  const read = () => { if (demo()) return testRolle(); try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const write = v => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) {} };
  const allows = (z, app) => !z || z.admin || (z.aktiv !== false && Array.isArray(z.apps) && z.apps.includes(app));
  const me = document.currentScript;
  const APP = me && me.dataset ? me.dataset.app || '' : '';

  /* Firestore-REST: Felder in einfache Werte umwandeln */
  function val(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('nullValue' in v) return null;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
    if ('mapValue' in v) return obj(v.mapValue.fields || {});
    return null;
  }
  const obj = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
  async function getDoc(token, path) {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 404) return null;
    if (r.status === 403) { const e = new Error('Kein Zugriff'); e.code = 'permission-denied'; throw e; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); return obj(j.fields || {});
  }

  /* Rolle eines angemeldeten Kontos holen (und auf dem Gerät merken, für Startseite und offline) */
  async function lookup(user) {
    const email = lc(user.email);
    if (isOwner(email)) { const z = { email, name: 'Administrator', rolle: 'Administrator', admin: true, t: Date.now() }; write(z); return z; }
    const old = read();
    try {
      const token = await user.getIdToken();
      const b = await getDoc(token, 'benutzer/' + encodeURIComponent(email));
      let z;
      if (!b) z = { email, name: '', rolle: '', apps: [], aktiv: false, unbekannt: true };
      else {
        const r = b.rolle ? await getDoc(token, 'rollen/' + encodeURIComponent(b.rolle)).catch(() => null) : null;
        z = { email, name: b.name || '', rolle: r ? r.name || '' : '', apps: r && Array.isArray(r.apps) ? r.apps : [], rechte: r && r.rechte && typeof r.rechte === 'object' ? r.rechte : {}, aktiv: b.aktiv !== false };
      }
      z.t = Date.now(); write(z); return z;
    } catch (e) {
      // Regeln noch nicht veröffentlicht oder offline: bisherigen Stand behalten, sonst nicht sperren
      if (e.code === 'permission-denied') { const z = { email, name: '', rolle: '', apps: [], aktiv: false, unbekannt: true, t: Date.now() }; write(z); return z; }
      return old && old.email === email ? old : null;
    }
  }

  /* ---------- Sperre ---------- */
  const CSS = `#fwzBlock{position:fixed;inset:0;z-index:2147483645;background:rgba(17,19,21,.96);color:#fff;display:grid;place-items:center;padding:20px;font:17px/1.45 Barlow,system-ui,sans-serif}
#fwzBlock .b{max-width:440px;text-align:center}
#fwzBlock h2{font:700 28px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 10px}
#fwzBlock p{margin:0 0 8px;opacity:.9}
#fwzBlock .bt{display:flex;flex-direction:column;gap:10px;margin-top:18px}
#fwzBlock a,#fwzBlock button{font:600 17px Barlow,sans-serif;min-height:48px;border-radius:10px;border:1px solid #555;background:#24282c;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}
#fwzBlock a.pri{background:#c8102e;border-color:#c8102e}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function startUrl() { return new URL('../start/', me && me.src ? me.src.replace(/shared\/[^/]*$/, 'shared/') : location.href).href; }
  let authsRef = [];
  function block(z) {
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => block(z), { once: true });
    let d = document.getElementById('fwzBlock');
    if (!document.getElementById('fwzCss')) { const s = document.createElement('style'); s.id = 'fwzCss'; s.textContent = CSS; document.head.appendChild(s); }
    if (!d) { d = document.createElement('div'); d.id = 'fwzBlock'; document.body.appendChild(d); }
    const a = APPS.find(x => x.id === APP);
    const why = z.ohneDemo ? (allows(z, APP) ? `Die Rolle «${esc(z.rolle)}» darf diese App öffnen. Sie hat aber noch keine Beispieldaten, darum ist sie im Test gesperrt (sonst sähe man echte Daten).` : `Die Rolle «${esc(z.rolle || 'ohne Name')}» hat keinen Zugriff auf diese App.`)
      : z.unbekannt ? 'Dieses Konto ist noch keiner Rolle zugeteilt.'
      : z.aktiv === false ? 'Dieses Konto ist gesperrt.'
      : `Die Rolle «${esc(z.rolle || 'ohne Name')}» hat keinen Zugriff auf diese App.`;
    d.innerHTML = `<div class="b"><h2>Kein Zugriff</h2><p><b>${esc(a ? a.name : 'Diese App')}</b></p><p>${why}</p><p style="font-size:14px;opacity:.7">Angemeldet als ${esc(z.email)}. Bitte beim Administrator melden.</p>
      <div class="bt"><a class="pri" href="${esc(startUrl())}">Zur Startseite</a><button type="button" id="fwzOut">${z.test ? 'Test beenden' : 'Mit anderem Konto anmelden'}</button></div></div>`;
    if (z.test) d.querySelector('p[style]').textContent = 'Test der Rolle mit Beispieldaten – so sieht es diese Rolle.';
    d.querySelector('#fwzOut').onclick = z.test ? endTest : logout;
  }
  function unblock() { const d = document.getElementById('fwzBlock'); if (d) d.remove(); }
  async function logout() {
    write(null);
    try { const A = await import(FBV + 'firebase-auth.js'); await Promise.all(authsRef.map(a => A.signOut(a).catch(() => {}))); } catch (e) {}
    location.reload();
  }
  function apply(z) {
    if (!APP || APP === 'start') return;
    if (z && !allows(z, APP)) block(z); else unblock();
  }

  /* ---------- In der App: angemeldete Konten beobachten ---------- */
  async function watch() {
    let appM, A;
    try { [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]); } catch (e) { return; }
    const seen = new Set();
    const users = new Map();
    const check = () => {
      for (const app of appM.getApps()) {
        if (seen.has(app.name)) continue; seen.add(app.name);
        let auth; try { auth = A.getAuth(app); } catch (e) { continue; }
        authsRef.push(auth);
        A.onAuthStateChanged(auth, async u => {
          if (u && !u.isAnonymous && u.email) { users.set(app.name, u); apply(await lookup(u)); }
          else users.delete(app.name);
        });
      }
    };
    check(); const iv = setInterval(check, 700); setTimeout(() => clearInterval(iv), 60000);
  }

  // Rollen-Test: starten (aus den Einstellungen), Banner, beenden
  function startTest(r) {
    if (!window.FWDemo) return false;
    if (!demo()) window.FWDemo.start();
    localStorage.setItem(TKEY, JSON.stringify({ test: true, email: 'test', name: 'Test', rolle: r.name || '', apps: Array.isArray(r.apps) ? r.apps : [], rechte: r.rechte || {}, aktiv: true }));
    location.href = startUrl(); return true;
  }
  function endTest() {
    try { localStorage.removeItem(TKEY); } catch (e) {}
    if (window.FWDemo) window.FWDemo.stop();
    else { try { for (const k of Object.keys(localStorage)) if (k.startsWith('fw-demo') || k.startsWith('demo:')) localStorage.removeItem(k); } catch (e) {} }
    location.href = new URL('../einstellungen/', startUrl()).href;
  }
  function banner(z) {
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => banner(z), { once: true });
    if (document.getElementById('fwzTest')) return;
    const b = document.createElement('div'); b.id = 'fwzTest';
    b.style.cssText = 'position:fixed;z-index:2147483646;left:50%;transform:translateX(-50%);top:calc(1px + env(safe-area-inset-top));display:flex;align-items:center;gap:8px;background:#1d4ed8;color:#fff;font:700 12px/1 Barlow,system-ui,sans-serif;padding:3px 3px 3px 10px;border:2px solid #fff;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.35);max-width:94vw;white-space:nowrap';
    b.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis">Test: Rolle «${esc(z.rolle || 'ohne Name')}»</span><button type="button" style="font:700 12px Barlow,sans-serif;border:0;border-radius:999px;background:#fff;color:#1d4ed8;padding:5px 9px;cursor:pointer">Test beenden</button>`;
    b.querySelector('button').onclick = endTest; document.body.appendChild(b);
    // statt des gelben DEMO-Knopfs (gleicher Platz oben); «Test beenden» beendet auch das Demo
    const st = document.createElement('style'); st.textContent = '#fwDemoBtn,#demoBtn{display:none !important}'; document.head.appendChild(st);
  }
  // Einzelne Rechte innerhalb einer App (z. B. darf('journal', 'loeschen')). Eine App bekommt ihre Rechte-Liste in APPS[].rechte;
  // solange sie keine hat, gilt: wer die App öffnen darf, darf darin alles. Ohne Anmeldung / Administrator: alles.
  const darf = (app, recht, z = read()) => {
    if (!z || z.admin) return true; if (!allows(z, app)) return false;
    const a = APPS.find(x => x.id === app); if (!a || !a.rechte || !a.rechte.length) return true;
    // Bereiche mit Stufen: darf('mehrfach', 'personal:sehen') gilt auch bei «bearbeiten»
    const [id, stufe] = String(recht).split(':'), want = stufe === 'sehen' ? [id + ':sehen', id + ':bearbeiten'] : [recht];
    const r = z.rechte && z.rechte[app]; if (Array.isArray(r)) return want.some(w => r.includes(w));
    // Rolle hat die App, aber noch keine Häkchen dafür gespeichert: der Standard gilt
    const x = a.rechte.find(y => y.id === id); if (!x) return false;
    if (x.stufen) return x.standard === 'bearbeiten' || (stufe === 'sehen' && x.standard === 'sehen');
    return x.standard === true;
  };
  window.FWZugriff = { APPS, OWNER, isOwner, read, write, allows, darf, lookup, logout, startTest, endTest, app: APP };
  if (demo()) { const z = testRolle(); if (z) { banner(z); apply(z); } return; }
  { const z = testOhneDemo(); if (z && APP && APP !== 'start') { banner(z); block({ ...z, ohneDemo: true }); return; } }
  apply(read());
  if (APP && APP !== 'start') watch();
})();
