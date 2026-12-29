/* Einsatzbilder: AdF laden per QR-Code Fotos direkt in den Einsatz hoch (anonyme Anmeldung) */
const CFG = window.BI_CONFIG || {}, BI = window.BI;
const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const msg = t => { $('#msg').textContent = t || ''; };
const eid = new URLSearchParams(location.search).get('e');
let ME = {}; try { ME = JSON.parse(localStorage.getItem('bi-adf')) || {}; } catch (e) {}
const saveMe = () => { try { localStorage.setItem('bi-adf', JSON.stringify(ME)); } catch (e) {} };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
let F, fs, uid, EV = null;
/* Name der angemeldeten Person auf diesem Gerät (Login in den Apps, Namenswahl «Wer bist du?») – dann entfällt die Abfrage */
function kontoName() {
  try {
    const z = JSON.parse(localStorage.getItem('fw-zugriff') || 'null'); if (!z || !z.email || z.unbekannt) return '';
    const w = JSON.parse(localStorage.getItem('fw-rolle-wahl') || 'null');
    if (w && w.email === z.email && w.name) return String(w.name).slice(0, 60);
    return z.admin ? '' : String(z.name || '').slice(0, 60);
  } catch (e) { return ''; }
}
/* Vorschläge beim Tippen: Personen aus den Grunddaten (Einstellungen), sonst gilt der getippte Name */
function personen() {
  let d = null; try { d = JSON.parse(localStorage.getItem('fw-stammdaten') || 'null'); } catch (e) {}
  const l = d && d.init && Array.isArray(d.personen) ? d.personen.map(p => ({ n: [p.vorname, p.name].filter(Boolean).join(' ').trim(), g: '' })) : [];
  for (const n of (EV && Array.isArray(EV.namen) ? EV.namen : [])) if (typeof n === 'string' && n.trim()) l.push({ n: n.trim().slice(0, 60), g: '' });
  const seen = new Set(); return l.filter(p => p.n && !seen.has(p.n) && seen.add(p.n)).sort((a, b) => a.n.localeCompare(b.n, 'de'));
}
function vorschlag() {
  const q = $('#nm'), L = $('#nmL'), P = personen(), t = q.value.trim().toLowerCase();
  const hit = !t || P.some(p => p.n.toLowerCase() === t) ? [] : P.filter(p => (p.n + ' ' + p.g).toLowerCase().includes(t)).slice(0, 8);
  L.innerHTML = hit.map(p => `<button type="button" data-p="${BI.esc(p.n)}">${BI.esc(p.n)}${p.g ? `<small>${BI.esc(p.g)}</small>` : ''}</button>`).join(''); L.hidden = !hit.length;
}
$('#nm').addEventListener('input', vorschlag);
$('#nm').addEventListener('keydown', e => { if (e.key === 'Enter') $('#bName').click(); });
$('#nmL').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { $('#nm').value = b.dataset.p; vorschlag(); } });
// Angemeldet: Name aus der Anmeldung übernehmen – ausser die Person hat ihn hier für genau dieses Konto selbst geändert
const KN = kontoName();
if (KN && ME.eigenFuer !== KN) ME.name = KN;
$('#org').textContent = CFG.feuerwehr || 'Feuerwehr';

async function boot() {
  if (!eid) return msg('Ungültiger Link – bitte den QR-Code nochmals scannen.');
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
    F = Fm; const app = appM.initializeApp(CFG.firebase, 'bi-upload'); const auth = Au.getAuth(app);
    await Au.setPersistence(auth, Au.browserLocalPersistence).catch(() => {});
    await new Promise(r => { const u = Au.onAuthStateChanged(auth, () => { u(); r(); }); });
    const cred = auth.currentUser ? { user: auth.currentUser } : await withTimeout(Au.signInAnonymously(auth), 15000);
    uid = cred.user.uid; fs = F.getFirestore(app);
  } catch (e) {
    return msg(!navigator.onLine ? 'Keine Internetverbindung.' : e && e.code === 'auth/operation-not-allowed' ? 'Anonyme Anmeldung ist in Firebase nicht eingeschaltet.' : 'Verbindung fehlgeschlagen. Bitte nochmals versuchen.');
  }
  F.onSnapshot(F.doc(fs, 'bi_einsaetze', eid), d => {
    EV = d.exists() ? d.data() : null;
    if (!EV || !EV.offen || EV.closed) { $('#sMain').hidden = true; $('#sName').hidden = true; return msg('Das Hochladen für diesen Einsatz ist nicht (mehr) offen. Bitte beim KP melden.'); }
    msg(''); (ME.name ? showMain : showName)();
  }, () => { $('#sMain').hidden = true; msg('Das Hochladen für diesen Einsatz ist nicht (mehr) offen.'); });
  F.onSnapshot(F.query(F.collection(fs, 'bi_einsaetze', eid, 'fotos'), F.where('uid', '==', uid)), q => {
    const l = q.docs.map(d => d.data()).sort((a, b) => b.t - a.t);
    $('#cnt').textContent = l.length ? `(${l.length})` : '';
    $('#mine').innerHTML = l.map(p => `<img src="${String(p.thumb || "").startsWith("data:image/") ? BI.esc(p.thumb) : ""}" alt="">`).join('') || '<span class="mute" style="grid-column:1/-1">Noch keine.</span>';
  }, () => {});
}
function showName() { $('#sMain').hidden = true; $('#sName').hidden = false; $('#nm').value = ME.name || ''; vorschlag(); }
function showMain() {
  $('#sName').hidden = true; $('#sMain').hidden = false;
  $('#evT').textContent = EV.title; $('#evD').textContent = [EV.ort, EV.el && 'EL ' + EV.el].filter(Boolean).join(' · ');
  $('#meN').textContent = ME.name;
}
$('#bName').onclick = () => { const n = $('#nm').value.trim(); if (n.length < 2) return $('#nm').focus(); ME.name = n.slice(0, 60); if (KN) ME.eigenFuer = KN; else delete ME.eigenFuer; saveMe(); showMain(); };
$('#bEdit').onclick = showName;
$('#bCam').onclick = () => $('#fCam').click();
$('#bPick').onclick = () => $('#fPick').click();
for (const id of ['#fCam', '#fPick']) $(id).addEventListener('change', e => { const fl = [...e.target.files]; e.target.value = ''; upload(fl); });

async function upload(files) {
  if (!files.length) return;
  const pr = $('#prog'); pr.hidden = false; $('#mErr').textContent = ''; let ok = 0;
  for (let i = 0; i < files.length; i++) {
    pr.textContent = `Bild ${i + 1} von ${files.length} wird hochgeladen …`;
    try {
      const im = await BI.prepare(files[i]), parts = BI.parts(im.full), fid = BI.uid(), t = Date.now();
      // zuerst die Bildangaben, dann die Bildteile (die Regeln prüfen, dass das Bild dir gehört)
      await withTimeout(F.setDoc(F.doc(fs, 'bi_einsaetze', eid, 'fotos', fid), { name: 'Bild ' + BI.stamp(t).replace('_', ' '), t, by: ME.name, w: im.w, h: im.h, n: parts.length, size: im.full.length, thumb: im.thumb, src: 'qr', uid }), 60000);
      for (let k = 0; k < parts.length; k++) await withTimeout(F.setDoc(F.doc(fs, 'bi_einsaetze', eid, 'fotos', fid, 'chunks', String(k).padStart(3, '0')), { d: parts[k] }), 90000);
      ok++;
    } catch (e) { $('#mErr').textContent = e && e.code === 'permission-denied' ? 'Hochladen nicht erlaubt – ist das Hochladen noch offen?' : !navigator.onLine ? 'Keine Internetverbindung – bitte später nochmals.' : 'Ein Bild konnte nicht hochgeladen werden.'; }
  }
  pr.textContent = ok ? `✓ ${ok} Bild${ok === 1 ? '' : 'er'} hochgeladen.` : 'Nichts hochgeladen.';
  // ins Journal des Einsatzes: ein Eintrag für alle Bilder dieses Hochladens, Autor = Name (Regeln: nur solange das Hochladen offen ist)
  const jid = ok && EV && BI.jId(EV.fw);
  if (jid) { const xid = 'bild-' + BI.uid(), t = Date.now();
    F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', xid), { id: xid, t, text: BI.jText(Math.min(ok, 99), 'per QR-Code hochgeladen'), src: 'bilder', who: String(ME.name || '').slice(0, 60), created: t, bi: eid }).catch(() => {}); }
  setTimeout(() => pr.hidden = true, 5000);
}
boot();
