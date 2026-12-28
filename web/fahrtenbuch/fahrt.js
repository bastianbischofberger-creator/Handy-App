/* Fahrtenbuch: Fahrt erfassen per QR-Code im Fahrzeug – mit dem privaten Handy, ohne Login (anonyme Anmeldung).
   Der Link enthält den Zufallsschlüssel des Fahrzeugs (fb_codes/{c}); dort stehen Fahrzeugname, Kraftstoff, letzter Km-Stand
   und die Namen aus den Grunddaten. Freie Namen gibt es nicht (Bastian 2026-12-23) – die Regeln prüfen das auch auf dem Server. */
const CFG = window.FW_CONFIG || {};
const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (Number(n) || 0).toLocaleString('de-CH', { minimumFractionDigits: d, maximumFractionDigits: d });
const pad = n => String(n).padStart(2, '0');
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const msg = t => { $('#msg').textContent = t || ''; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const code = new URLSearchParams(location.search).get('c') || '';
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
gruss(); setInterval(gruss, 60000);

async function boot() {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(code)) return msg('Ungültiger Link – bitte den QR-Code im Fahrzeug nochmals scannen.');
  try {
    const [appM, Au, Fm] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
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
  $('#literL').textContent = `Wie viel Liter ${C.kraftstoff || 'Kraftstoff'}?`;
  if (wer && !(C.namen || []).includes(wer)) wer = '';
  zeigWer();
  /* Ein Code pro Fahrzeug (Bastian 2026-12-23): zuerst die Auswahl Fahrtenbuch oder Schaden-/Verlustmeldung */
  $('#wFzN').textContent = C.name; $('#aMeld').href = '../material/melden.html?c=' + encodeURIComponent(code);
  $('#wahl').hidden = false;
}
$('#bFahrt').addEventListener('click', () => { $('#wahl').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0); });
$('#bWahl').addEventListener('click', () => { $('#fForm').hidden = true; $('#done').hidden = true; $('#wahl').hidden = false; scrollTo(0, 0); });

/* Km-Stand tiefer als der letzte oder über 500 km mehr (Bastian 28.12.): nur eine Rückfrage, ohne den erlaubten Bereich zu nennen.
   «Ja, Kilometerstand ist korrekt» speichert trotzdem (in der App dann «bitte prüfen»), «Nein, neue Angabe» zurück ins Feld. */
let kmOk = '';
const kmFalsch = km => !!C && Number.isFinite(C.km) && (km < C.km || km - C.km > maxKm());
const kmFrageWeg = () => { $('#kmOkBox').hidden = true; };
$('#bKmJa').addEventListener('click', () => { kmOk = String(Math.round(+$('#km').value)); kmFrageWeg(); $('#fForm').requestSubmit(); });
$('#bKmKorr').addEventListener('click', () => { kmOk = ''; kmFrageWeg(); fehler(''); $('#km').focus(); $('#km').select(); });
$('#km').addEventListener('input', () => { kmOk = ''; kmFrageWeg(); });
let lOk = '';
const lWeg = () => { $('#lOkBox').hidden = true; };
$('#bLJa').addEventListener('click', () => { lOk = $('#liter').value.trim(); lWeg(); $('#fForm').requestSubmit(); });
$('#bLKorr').addEventListener('click', () => { lOk = ''; lWeg(); fehler(''); $('#liter').focus(); $('#liter').select(); });
$('#liter').addEventListener('input', () => { lOk = ''; lWeg(); });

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

/* ---------- Ja / Nein ---------- */
const yn = {};
document.querySelectorAll('[data-yn]').forEach(g => g.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  yn[g.dataset.yn] = b.dataset.v === '1';
  for (const x of g.children) x.classList.toggle('on', x === b);
  if (g.dataset.yn === 'tank') { $('#literBox').hidden = !yn.tank; if (yn.tank) $('#liter').focus(); }
}));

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
  if (yn.tank === undefined) return fehler('Bitte angeben, ob getankt wurde.');
  let liter = 0;
  if (yn.tank) { liter = Math.round(parseFloat(String($('#liter').value).replace(',', '.')) * 100) / 100; if (!(liter > 0 && liter <= 1000)) return fehler('Bitte die getankten Liter eintragen.');
    if (liter > maxLiter() && lOk !== $('#liter').value.trim()) { $('#lOkBox').hidden = false; $('#lOkBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } }
  if (yn.aussen === undefined) return fehler('Bitte angeben, ob das Fahrzeug aussen gereinigt wurde.');
  if (yn.innen === undefined) return fehler('Bitte angeben, ob das Fahrzeug innen gereinigt wurde.');
  const text = $('#text').value.trim().slice(0, 500), t = Date.now();
  const btn = $('#bSave'); btn.disabled = true; btn.textContent = 'Wird gespeichert …';
  try {
    const daten = { code, fz: C.fz, name: String(C.name || '').slice(0, 60), fahrer: wer, km, liter, aussen: yn.aussen, innen: yn.innen, text, t, uid, src: 'qr' };
    /* Rückfrage mit «Ja» bestätigt → Meldung «Zu prüfen» für die Fahrtenbuch-Verwaltung (Bastian 28.12.) */
    const pr = [kmFalsch(km) ? (km < C.km ? 'km-tief' : 'km-hoch') : '', liter > maxLiter() ? 'liter' : ''].filter(Boolean);
    if (pr.length) { daten.pruefen = pr.join(','); daten.pruefOffen = true; daten.kmVorher = Number.isFinite(C.km) ? C.km : -1; }
    try { await withTimeout(F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), daten), 20000); }
    catch (e1) {
      // Solange die neue Firestore-Regel nicht veröffentlicht ist: ohne Meldungsfelder speichern (die App findet die Fahrt trotzdem)
      if (!(pr.length && e1 && e1.code === 'permission-denied')) throw e1;
      delete daten.pruefen; delete daten.pruefOffen; delete daten.kmVorher;
      await withTimeout(F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), daten), 20000);
    }
    // Letzten Stand fürs nächste Mal merken (nur Hinweis, darf scheitern)
    F.updateDoc(F.doc(fs, 'fb_codes', code), { km, kmT: t }).catch(() => {});
    C.km = km; C.kmT = t;
    $('#sum').innerHTML = `<b>${esc(C.name)}</b> · ${esc(wer)}<br>Kilometerstand ${nf(km)} km<br>${liter ? `Getankt ${nf(liter, liter % 1 ? 1 : 0)} Liter ${esc(C.kraftstoff || '')}` : 'Nicht getankt'}<br>Aussen gereinigt: ${yn.aussen ? 'Ja' : 'Nein'} · Innen: ${yn.innen ? 'Ja' : 'Nein'}${text ? `<br>Bemerkung: ${esc(text)}` : ''}`;
    $('#fForm').hidden = true; $('#done').hidden = false; scrollTo(0, 0);
  } catch (err) {
    fehler(err && err.code === 'permission-denied' ? 'Speichern nicht erlaubt – gilt der QR-Code noch? Bitte beim Kommando melden.' : !navigator.onLine ? 'Keine Internetverbindung – bitte gleich nochmals tippen.' : 'Speichern fehlgeschlagen. Bitte nochmals tippen.');
  } finally { btn.disabled = false; btn.textContent = 'Fahrt speichern'; }
});
$('#bNochmal').addEventListener('click', () => {
  $('#km').value = ''; $('#liter').value = ''; $('#text').value = ''; kmOk = ''; kmFrageWeg(); lOk = ''; lWeg();
  for (const k of Object.keys(yn)) delete yn[k];
  document.querySelectorAll('[data-yn] button').forEach(b => b.classList.remove('on')); $('#literBox').hidden = true;
  $('#done').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0);
});
boot();
