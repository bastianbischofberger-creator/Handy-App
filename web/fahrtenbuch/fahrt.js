/* Fahrtenbuch: Fahrt erfassen per QR-Code im Fahrzeug – mit dem privaten Handy, ohne Login (anonyme Anmeldung).
   Der Link enthält den Zufallsschlüssel des Fahrzeugs (fb_codes/{c}); dort stehen Fahrzeugname, Kraftstoff, letzter Km-Stand
   und die Namen aus den Grunddaten. Freie Namen gibt es nicht (Bastian 2026-12-23) – die Regeln prüfen das auch auf dem Server. */
const CFG = window.FW_CONFIG || {};
const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const msg = t => { $('#msg').textContent = t || ''; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
let code = new URLSearchParams(location.search).get('c') || '';
/* Sicherer Link (Bastian 28.12.): Schlüssel sofort aus Adresszeile und Verlauf nehmen. Wer die Seite später zu Hause nochmals
   öffnet (Verlauf, Tab, Zurück), sieht nur «Bitte QR-Code im Fahrzeug scannen». Ein neuer Scan im Fahrzeug geht immer. */
if (location.search) try { history.replaceState(null, '', location.pathname); } catch (e) {}
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // «Zurück» aus dem Zwischenspeicher: ohne Schlüssel neu laden
const KEY = 'fb-lenker';
let F, fs, uid, C = null, wer = '';
/* Grenzen für die Rückfrage (Bastian 2026-12-28): aus dem QR-Code, eingestellt in der App unter Einstellungen; sonst Standard */
const maxKm = () => C && C.maxKm > 0 ? C.maxKm : 500, maxLiter = () => C && C.maxLiter > 0 ? C.maxLiter : 300;
try { wer = localStorage.getItem(KEY) || ''; } catch (e) {}
if (window.FWPlattform) $('#org').textContent = FWPlattform.kurz();
/* Begrüssung wie auf der Startseite, aber ohne Namen (Bastian 28.12.): gleiche Zeiten 4–11 / 11–13 / 13–17 / 17–4 Uhr */
function gruss() {
  const h = new Date().getHours(), g = $('#gruss'); if (!g) return;
  g.textContent = h >= 4 && h < 11 ? 'Guten Morgen' : h >= 11 && h < 13 ? 'Mahlzeit' : h >= 13 && h < 17 ? 'Hallo' : 'Guten Abend'; g.hidden = false;
}
gruss(); const grussT = setInterval(gruss, 60000);
/* Schlussseite nach dem Speichern (Bastian 28.12.): nur Dank und Gruss je nach Uhrzeit, kein Weg zurück ins Formular */
function schluss() {
  clearInterval(grussT); code = ''; C = null;
  const h = new Date().getHours(), g = h >= 4 && h < 17 ? 'Einen schönen Tag!' : h >= 17 && h < 22 ? 'Einen schönen Abend!' : 'Gute Nacht!';
  $('main').innerHTML = `<div class="done ende"><div class="ok">✓</div><h2>Vielen Dank für deinen Eintrag.</h2><p class="gruss">${g}</p></div>`;
  scrollTo(0, 0);
}

async function boot() {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(code)) return msg('Bitte den QR-Code im Fahrzeug scannen.');
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
    F = Fm; const app = appM.initializeApp(CFG.firebase, 'fb-fahrt'); const auth = Au.getAuth(app);
    await Au.setPersistence(auth, Au.browserLocalPersistence).catch(() => {});
    await new Promise(r => { const u = Au.onAuthStateChanged(auth, () => { u(); r(); }); });
    const cred = auth.currentUser ? { user: auth.currentUser } : await withTimeout(Au.signInAnonymously(auth), 15000);
    uid = cred.user.uid; fs = F.getFirestore(app);
    const d = await withTimeout(F.getDoc(F.doc(fs, 'fb_codes', code)), 15000);
    if (!d.exists() || !d.data().aktiv) throw { code: 'permission-denied' };
    C = d.data();
  } catch (e) {
    return msg(!navigator.onLine ? 'Keine Internetverbindung. Bitte später nochmals scannen.'
      : e && e.code === 'permission-denied' ? 'Dieser QR-Code gilt nicht mehr. Bitte beim Kommando melden.'
      : e && e.code === 'auth/operation-not-allowed' ? 'Anonyme Anmeldung ist in Firebase nicht eingeschaltet.' : 'Verbindung fehlgeschlagen. Bitte nochmals versuchen.');
  }
  msg('');
  if (C.org) $('#org').textContent = C.org;
  document.title = 'Fahrtenbuch ' + C.name;
  $('#fzN').textContent = C.name; $('#fzT').textContent = [C.typ, C.kraftstoff].filter(Boolean).join(' · ');
  fragenZeigen();
  if (wer && !(C.namen || []).includes(wer)) wer = '';
  zeigWer();
  /* Ein Code pro Fahrzeug (Bastian 2026-12-23): zuerst die Auswahl Fahrtenbuch oder Schaden-/Verlustmeldung */
  $('#wFzN').textContent = C.name; $('#aMeld').href = '../material/melden.html?c=' + encodeURIComponent(code);
  $('#wahl').hidden = false;
}
$('#bFahrt').addEventListener('click', () => { $('#wahl').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0); });
$('#bWahl').addEventListener('click', () => { $('#fForm').hidden = true; $('#wahl').hidden = false; scrollTo(0, 0); });

/* Km-Stand tiefer als der letzte oder über 500 km mehr (Bastian 28.12.): nur eine Rückfrage, ohne den erlaubten Bereich zu nennen.
   «Ja, Kilometerstand ist korrekt» speichert trotzdem (in der App dann «bitte prüfen»), «Nein, neue Angabe» zurück ins Feld. */
let kmOk = '';
const kmFalsch = km => !!C && Number.isFinite(C.km) && (km < C.km || km - C.km > maxKm());
const kmFrageWeg = () => { $('#kmOkBox').hidden = true; };
$('#bKmJa').addEventListener('click', () => { kmOk = String(Math.round(+$('#km').value)); kmFrageWeg(); $('#fForm').requestSubmit(); });
$('#bKmKorr').addEventListener('click', () => { kmOk = ''; kmFrageWeg(); fehler(''); $('#km').focus(); $('#km').select(); });
$('#km').addEventListener('input', () => { kmOk = ''; kmFrageWeg(); });
let lOk = '';
const lWeg = () => { const b = $('#lOkBox'); if (b) b.hidden = true; };
/* Fragen nach «Kilometerstand» kommen aus den Einstellungen (Ablauf mit Ja/Nein-Verzweigung, shared/fwfbfragen.js) */
let FB = null, literId = 'liter';
const LRUECK = `<div id="lOkBox" hidden style="margin-top:10px"><p class="hint w" style="margin:0 0 8px">Das ist eine sehr grosse Menge. Ist dein Eintrag korrekt?</p>
  <div class="yn" style="grid-template-columns:1fr"><button type="button" id="bLJa">Ja, Literzahl ist korrekt</button><button type="button" id="bLKorr">Nein, neue Angabe</button></div></div>`;
function fragenZeigen() {
  const fr = FWFbFragen.norm(C.fragen), lq = FWFbFragen.alle(fr).find(q => q.key === 'liter'); literId = lq ? lq.id : 'liter';
  if (lq && lq.text === 'Wie viel Liter?') lq.text = `Wie viel Liter ${C.kraftstoff || 'Kraftstoff'}?`;
  FB = FWFbFragen.formular($('#fbFragen'), fr, 3, { literRueck: LRUECK });
  $('#nrText').textContent = 3 + fr.length;
  const li = FB.el(literId); if (li) li.addEventListener('input', () => { lOk = ''; lWeg(); });
}
$('#fbFragen').addEventListener('click', e => {
  if (e.target.closest('#bLJa')) { lOk = (FB.el(literId) || {}).value.trim(); lWeg(); $('#fForm').requestSubmit(); }
  else if (e.target.closest('#bLKorr')) { lOk = ''; lWeg(); fehler(''); const li = FB.el(literId); if (li) { li.focus(); li.select(); } }
});

/* ---------- 1 · Name ---------- */
function zeigWer() {
  $('#meBox').hidden = !wer; $('#pickBox').hidden = !!wer; $('#meN').textContent = wer;
  if (!wer) liste();
}
function liste() {
  const q = $('#such').value.trim().toLowerCase(), all = C.namen || [];
  const l = q ? all.filter(n => n.toLowerCase().includes(q)) : all;
  $('#names').innerHTML = l.slice(0, 60).map(n => `<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join('') || '<p class="mute">Kein Name gefunden.</p>';
}
$('#such').addEventListener('input', liste);
$('#such').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
$('#names').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; wer = b.dataset.n; try { localStorage.setItem(KEY, wer); } catch (x) {} $('#such').value = ''; zeigWer(); });
$('#bMe').addEventListener('click', () => { wer = ''; zeigWer(); $('#such').focus(); });

/* ---------- Speichern ---------- */
const fehler = t => { const p = $('#fErr'); p.textContent = t; p.hidden = !t; if (t) p.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
$('#fForm').addEventListener('submit', async e => {
  e.preventDefault(); fehler('');
  if (!wer) return fehler('Bitte zuerst deinen Namen antippen.');
  const km = Math.round(+$('#km').value);
  if (!$('#km').value.trim() || !Number.isFinite(km) || km < 0 || km > 2000000) return fehler('Bitte den Kilometerstand eintragen.');
  if (kmFalsch(km) && kmOk !== String(km)) {
    $('#kmFrage').textContent = km < C.km ? 'Du unterschreitest den letzten Kilometerstand. Ist dein Eintrag korrekt?' : 'Der Kilometerstand liegt sehr weit über dem letzten. Ist dein Eintrag korrekt?';
    $('#kmOkBox').hidden = false; $('#kmOkBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); return;
  }
  const fe = FB.pruefen();
  if (fe) { const el = FB.el(fe.q.id) || $(`[data-q="${CSS.escape(fe.q.id)}"]`); if (el && el.focus) el.focus(); return fehler(fe.t); }
  const W = FB.werte(), liter = W.liter;
  if (W.tank && !(liter > 0 && liter <= 1000)) return fehler('Bitte die getankten Liter eintragen.');
  if (liter > maxLiter() && lOk !== (FB.el(literId) || {}).value.trim()) { $('#lOkBox').hidden = false; $('#lOkBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  const ant = W.antworten, hatAnt = Object.keys(ant).length > 0;
  const text = $('#text').value.trim().slice(0, 500), t = Date.now();
  const btn = $('#bSave'); btn.disabled = true; btn.textContent = 'Wird gespeichert …';
  try {
    const daten = { code, fz: C.fz, name: String(C.name || '').slice(0, 60), fahrer: wer, km, liter, aussen: W.aussen, innen: W.innen, text, t, uid, src: 'qr' };
    if (hatAnt) daten.antworten = ant;
    /* Rückfrage mit «Ja» bestätigt → Meldung «Zu prüfen» für die Fahrtenbuch-Verwaltung (Bastian 28.12.) */
    const pr = [kmFalsch(km) ? (km < C.km ? 'km-tief' : 'km-hoch') : '', liter > maxLiter() ? 'liter' : ''].filter(Boolean);
    if (pr.length) { daten.pruefen = pr.join(','); daten.pruefOffen = true; daten.kmVorher = Number.isFinite(C.km) ? C.km : -1; }
    try { await withTimeout(F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), daten), 20000); }
    catch (e1) {
      // Solange die neue Firestore-Regel nicht veröffentlicht ist: ohne neue Felder speichern, Antworten in die Bemerkung (nichts geht verloren)
      if (!((pr.length || hatAnt) && e1 && e1.code === 'permission-denied')) throw e1;
      delete daten.pruefen; delete daten.pruefOffen; delete daten.kmVorher; delete daten.antworten;
      if (hatAnt) daten.text = [FWFbFragen.text(ant), text].filter(Boolean).join(' · ').slice(0, 500);
      await withTimeout(F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), daten), 20000);
    }
    // Letzten Stand fürs nächste Mal merken (nur Hinweis, darf scheitern)
    F.updateDoc(F.doc(fs, 'fb_codes', code), { km, kmT: t }).catch(() => {});
    C.km = km; C.kmT = t;
    schluss();
  } catch (err) {
    fehler(err && err.code === 'permission-denied' ? 'Speichern nicht erlaubt – gilt der QR-Code noch? Bitte beim Kommando melden.' : !navigator.onLine ? 'Keine Internetverbindung – bitte gleich nochmals tippen.' : 'Speichern fehlgeschlagen. Bitte nochmals tippen.');
  } finally { btn.disabled = false; btn.textContent = 'Fahrt speichern'; }
});
boot();
