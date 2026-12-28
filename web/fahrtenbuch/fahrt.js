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
const MAXKM = 500;   // mehr km seit der letzten Fahrt sind nicht erlaubt (Bastian 2026-12-28)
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
  kmHinweis();
  zeigWer();
  /* Ein Code pro Fahrzeug (Bastian 2026-12-23): zuerst die Auswahl Fahrtenbuch oder Schaden-/Verlustmeldung */
  $('#wFzN').textContent = C.name; $('#aMeld').href = '../material/melden.html?c=' + encodeURIComponent(code);
  $('#wahl').hidden = false;
}
$('#bFahrt').addEventListener('click', () => { $('#wahl').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0); });
$('#bWahl').addEventListener('click', () => { $('#fForm').hidden = true; $('#done').hidden = true; $('#wahl').hidden = false; scrollTo(0, 0); });

/* Hinweis unter dem Km-Feld: letzter Stand und erlaubter Bereich */
function kmHinweis() {
  const ok = Number.isFinite(C.km);
  $('#kmH').textContent = ok ? `Letzter erfasster Stand: ${nf(C.km)} km${C.kmT ? ' (' + dmy(C.kmT) + ')' : ''}. Möglich: ${nf(C.km)} bis ${nf(C.km + MAXKM)} km.` : '';
}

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
  /* Bastian 28.12.: nie tiefer als der letzte Stand und höchstens 500 km mehr – keine Ausnahme per «nochmals tippen».
     Ist der letzte Stand selbst falsch, korrigiert ihn das Kommando in der App (Fahrt ändern/löschen). */
  if (Number.isFinite(C.km)) {
    if (km < C.km) return fehler(`Der Stand darf nicht tiefer sein als der letzte erfasste Stand (${nf(C.km)} km). Bitte nochmals am Tacho ablesen.`);
    if (km - C.km > MAXKM) return fehler(`Das wären ${nf(km - C.km)} km seit der letzten Fahrt – mehr als ${nf(MAXKM)} km geht nicht. Bitte den Stand prüfen. Stimmt er trotzdem, beim Kommando melden.`);
  }
  if (yn.tank === undefined) return fehler('Bitte angeben, ob getankt wurde.');
  let liter = 0;
  if (yn.tank) { liter = Math.round(parseFloat(String($('#liter').value).replace(',', '.')) * 100) / 100; if (!(liter > 0 && liter <= 1000)) return fehler('Bitte die getankten Liter eintragen.'); }
  if (yn.aussen === undefined) return fehler('Bitte angeben, ob das Fahrzeug aussen gereinigt wurde.');
  if (yn.innen === undefined) return fehler('Bitte angeben, ob das Fahrzeug innen gereinigt wurde.');
  const text = $('#text').value.trim().slice(0, 500), t = Date.now();
  const btn = $('#bSave'); btn.disabled = true; btn.textContent = 'Wird gespeichert …';
  try {
    await withTimeout(F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), { code, fz: C.fz, name: String(C.name || '').slice(0, 60), fahrer: wer, km, liter, aussen: yn.aussen, innen: yn.innen, text, t, uid, src: 'qr' }), 20000);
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
  $('#km').value = ''; $('#liter').value = ''; $('#text').value = '';
  for (const k of Object.keys(yn)) delete yn[k];
  document.querySelectorAll('[data-yn] button').forEach(b => b.classList.remove('on')); $('#literBox').hidden = true;
  kmHinweis();
  $('#done').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0);
});
boot();
