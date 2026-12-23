/* Materialverwaltung: Schaden- oder Verlustmeldung per QR-Code – mit dem privaten Handy, ohne Login (anonyme Anmeldung).
   Zwei Arten von Codes:
   - ?c=…  Fahrzeug-Code (fb_codes, derselbe Code wie das Fahrtenbuch; fahrt.html zeigt zuerst die Auswahl)
   - ?m=…  Code beim Büro des Materialwarts (sm_codes): Feuerwehrmaterial oder persönliche Ausrüstung
   Die Meldung landet in sm_meldungen und erscheint in der App «Materialverwaltung» mit Status «offen».
   Namen nur aus der Namensliste des Codes (Kopie der Grunddaten), die Regeln prüfen das auch auf dem Server. */
const CFG = window.FW_CONFIG || {};
const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const msg = t => { $('#msg').textContent = t || ''; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const P = new URLSearchParams(location.search);
const QUELLE = P.get('m') ? 'buero' : 'fz';
const code = P.get('m') || P.get('c') || '';
const KEY = 'fb-lenker';   // gleicher Name wie im Fahrtenbuch: wer schon einmal gewählt hat, muss nicht nochmals suchen
const TEILE = ['Helm', 'Brandschutzjacke', 'Brandschutzhose', 'Stiefel', 'Handschuhe', 'Flammschutzhaube', 'Atemschutzmaske', 'Lampe', 'Funkgerät', 'Andere'];
const URG = ['Normal', 'Dringend', 'Sofort'];
const MAXF = 3, FMAX = 190000;   // Fotos: höchstens 3, je unter 190 000 Zeichen (die Regeln erlauben 200 000)
let F, fs, uid, C = null, wer = '', photos = [];
const sel = {};
try { wer = localStorage.getItem(KEY) || ''; } catch (e) {}
if (window.FWPlattform) $('#org').textContent = FWPlattform.kurz();

async function boot() {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(code)) return msg('Ungültiger Link – bitte den QR-Code nochmals scannen.');
  try {
    const [appM, Au, Fm] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
    F = Fm; const app = appM.initializeApp(CFG.firebase, 'sm-melden'); const auth = Au.getAuth(app);
    await Au.setPersistence(auth, Au.browserLocalPersistence).catch(() => {});
    await new Promise(r => { const u = Au.onAuthStateChanged(auth, () => { u(); r(); }); });
    const cred = auth.currentUser ? { user: auth.currentUser } : await withTimeout(Au.signInAnonymously(auth), 15000);
    uid = cred.user.uid; fs = F.getFirestore(app);
    const d = await withTimeout(F.getDoc(F.doc(fs, QUELLE === 'buero' ? 'sm_codes' : 'fb_codes', code)), 15000);
    if (!d.exists() || !d.data().aktiv) throw { code: 'permission-denied' };
    C = d.data();
  } catch (e) {
    return msg(!navigator.onLine ? 'Keine Internetverbindung. Bitte später nochmals scannen.'
      : e && e.code === 'permission-denied' ? 'Dieser QR-Code gilt nicht mehr. Bitte beim Materialwart melden.'
      : e && e.code === 'auth/operation-not-allowed' ? 'Anonyme Anmeldung ist in Firebase nicht eingeschaltet.' : 'Verbindung fehlgeschlagen. Bitte nochmals versuchen.');
  }
  msg('');
  if (C.org) $('#org').textContent = C.org;
  if (QUELLE === 'fz') {
    $('#objN').textContent = C.name || 'Fahrzeug'; $('#objT').textContent = 'Fahrzeug' + (C.typ ? ' · ' + C.typ : '');
    $('#aBack').hidden = false; $('#aBack').href = '../fahrtenbuch/fahrt.html?c=' + encodeURIComponent(code);
    sel.kat = 'fz';
  } else {
    $('#objN').textContent = C.name || 'Materialwart'; $('#objT').textContent = 'Feuerwehrmaterial oder persönliche Ausrüstung';
  }
  $('#qKat').hidden = QUELLE === 'fz'; $('#qFz').hidden = QUELLE !== 'fz';
  $('#teile').innerHTML = TEILE.map(t => `<button type="button" data-v="${esc(t)}">${esc(t)}</button>`).join('');
  if (wer && !(C.namen || []).includes(wer)) wer = '';
  zeigWer(); renderPhotos(); waehle('urg', '0'); $('#fForm').hidden = false;
}

/* ---------- Auswahl-Knöpfe ---------- */
function waehle(k, v) {
  sel[k] = v;
  const g = document.querySelector(`[data-ch="${k}"]`); if (g) for (const x of g.children) x.classList.toggle('on', x.dataset.v === v);
  if (k === 'kat') { $('#gMat').hidden = v !== 'material'; $('#gPers').hidden = v !== 'pers'; }
  if (k === 'teil') { $('#teilAnder').hidden = v !== 'Andere'; if (v === 'Andere') $('#teilAnder').focus(); }
  if (k === 'art') $('#gBereit').hidden = false;
}
document.querySelectorAll('[data-ch]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) waehle(g.dataset.ch, b.dataset.v); }));

/* ---------- Name ---------- */
function zeigWer() { $('#meBox').hidden = !wer; $('#pickBox').hidden = !!wer; $('#meN').textContent = wer; if (!wer) liste(); }
function liste() {
  const q = $('#such').value.trim().toLowerCase(), all = C.namen || [];
  const l = q ? all.filter(n => n.toLowerCase().includes(q)) : all;
  $('#names').innerHTML = l.slice(0, 60).map(n => `<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join('') || '<p class="mute">Kein Name gefunden.</p>';
}
$('#such').addEventListener('input', liste);
$('#such').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
$('#names').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; wer = b.dataset.n; try { localStorage.setItem(KEY, wer); } catch (x) {} $('#such').value = ''; zeigWer(); });
$('#bMe').addEventListener('click', () => { wer = ''; zeigWer(); $('#such').focus(); });

/* ---------- Fotos (verkleinert, damit sie direkt in der Meldung Platz haben) ---------- */
function renderPhotos() {
  $('#photos').innerHTML = photos.map((p, i) => `<div class="ph"><img src="${p}" alt="Foto ${i + 1}"><button type="button" data-rm="${i}" aria-label="Foto entfernen">×</button></div>`).join('') +
    (photos.length < MAXF ? `<button type="button" class="addph" id="bPh"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>Foto</button>` : '');
}
$('#photos').addEventListener('click', e => {
  if (e.target.closest('#bPh')) return $('#file').click();
  const r = e.target.closest('[data-rm]'); if (r) { photos.splice(+r.dataset.rm, 1); renderPhotos(); }
});
$('#file').addEventListener('change', async e => {
  const files = [...e.target.files].slice(0, MAXF - photos.length); e.target.value = '';
  for (const f of files) { try { photos.push(await shrink(f)); } catch (err) { fehler('Foto konnte nicht gelesen werden.'); } }
  renderPhotos();
});
async function shrink(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  let max = 1100, q = 0.72, out = '';
  for (let k = 0; k < 6; k++) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    out = c.toDataURL('image/jpeg', q);
    if (out.length < FMAX) break;
    max = Math.round(max * 0.8); q = Math.max(0.45, q - 0.07);
  }
  URL.revokeObjectURL(url);
  if (!out.startsWith('data:image/jpeg;base64,') || out.length >= FMAX) throw new Error('zu gross');
  return out;
}

/* ---------- Senden ---------- */
const fehler = t => { const p = $('#fErr'); p.textContent = t; p.hidden = !t; if (t) p.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
const v = id => $('#' + id).value.trim();
$('#fForm').addEventListener('submit', async e => {
  e.preventDefault(); fehler('');
  if (!sel.art) return fehler('Bitte wählen: Schaden / Mangel oder Verlust.');
  let was = '', wo = '', gr = '';
  if (QUELLE === 'fz') was = v('fzWas');
  else {
    if (!sel.kat) return fehler('Bitte wählen, was betroffen ist.');
    if (sel.kat === 'material') { was = v('was'); wo = v('wo'); if (!was) return fehler('Bitte den Gegenstand eintragen.'); }
    else { was = sel.teil === 'Andere' ? v('teilAnder') : (sel.teil || ''); gr = v('gr'); if (!was) return fehler('Bitte das Ausrüstungsteil wählen.'); }
  }
  const besch = v('besch').slice(0, 1000);
  if (!besch) return fehler('Bitte beschreiben, was passiert ist.');
  if (!wer) return fehler('Bitte deinen Namen antippen.');
  const t = Date.now(), urg = +sel.urg || 0;
  const doc = { code, quelle: QUELLE, kat: sel.kat, art: sel.art, was: was.slice(0, 80), wo: wo.slice(0, 80), gr: gr.slice(0, 20), besch, urg, melder: wer, t, uid, status: 'offen', nf: photos.length };
  if (QUELLE === 'fz') { doc.fz = C.fz; doc.fzName = String(C.name || '').slice(0, 60); if (sel.bereit) doc.bereit = sel.bereit; }
  const btn = $('#bSave'); btn.disabled = true; btn.textContent = 'Wird gesendet …';
  try {
    const ref = F.doc(F.collection(fs, 'sm_meldungen'));
    await withTimeout(F.setDoc(ref, doc), 20000);
    /* Fotos als eigene Dokumente (die Liste beim Materialwart bleibt so schnell) */
    let ok = 0;
    for (let i = 0; i < photos.length; i++) { try { await withTimeout(F.setDoc(F.doc(fs, 'sm_meldungen', ref.id, 'fotos', String(i)), { d: photos[i] }), 30000); ok++; } catch (x) { console.warn(x); } }
    if (ok < photos.length) fehler(''), msg(`Meldung gesendet, aber ${photos.length - ok} Foto(s) nicht.`);
    const artT = sel.art === 'verlust' ? 'Verlust' : 'Schaden / Mangel';
    $('#sum').innerHTML = `<b>${esc(artT)}</b> · ${esc(QUELLE === 'fz' ? C.name : sel.kat === 'pers' ? 'Persönliche Ausrüstung' : 'Feuerwehrmaterial')}${was ? '<br>' + esc(was) : ''}<br>${esc(besch)}<br>Dringlichkeit: ${esc(URG[urg])}${photos.length ? ` · ${photos.length} Foto${photos.length > 1 ? 's' : ''}` : ''}<br>Gemeldet von ${esc(wer)}`;
    $('#fForm').hidden = true; $('#done').hidden = false; scrollTo(0, 0);
  } catch (err) {
    fehler(err && err.code === 'permission-denied' ? 'Senden nicht erlaubt – gilt der QR-Code noch? Bitte beim Materialwart melden.' : !navigator.onLine ? 'Keine Internetverbindung – bitte gleich nochmals tippen.' : 'Senden fehlgeschlagen. Bitte nochmals tippen.');
  } finally { btn.disabled = false; btn.textContent = 'Meldung senden'; }
});
$('#bNochmal').addEventListener('click', () => {
  for (const id of ['fzWas', 'was', 'wo', 'gr', 'teilAnder', 'besch']) $('#' + id).value = '';
  for (const k of Object.keys(sel)) if (k !== 'kat' || QUELLE !== 'fz') delete sel[k];
  document.querySelectorAll('[data-ch] button').forEach(b => b.classList.remove('on'));
  $('#gMat').hidden = $('#gPers').hidden = $('#teilAnder').hidden = true;
  photos = []; renderPhotos(); waehle('urg', '0');
  $('#done').hidden = true; $('#fForm').hidden = false; scrollTo(0, 0);
});
boot();
