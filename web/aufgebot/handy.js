/* Handy-Alarm – Seite für die AdF. Handy einmal mit Code anmelden (anonym), danach:
   Bereit-Anzeige, bei Alarm rote Vollanzeige mit Sirene + Vibration, Antwort «komme / komme nicht», wer kommt.
   Push bei geschlossener App nur, wenn in config.js ein vapidKey steht und die Cloud Function läuft. */
const VERSION = '1.0.0';
const CFG = window.AL_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const AL = window.FWAlarm;
const $ = s => document.querySelector(s);
if (window.FWPlattform) $('#who').textContent = FWPlattform.kurz();
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : `vor ${Math.round(m / 60)} Std.`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 4500); }
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
$('#ver').textContent = VERSION;
const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

let F, fs, A, auth, appRef, swReg = null;
const S = { uid: null, dev: null, alarm: null, antw: [], eta: null, view: 'load' };
let unAntw = null, unDev = null, antwId = null;

// Ton freigeben: iPhone spielt nur Ton, wenn auf der Seite einmal getippt wurde
const unlock = () => { AL.ton.freigeben(); renderSet(); };
document.addEventListener('pointerdown', unlock, { once: false, passive: true });

function view(v) { S.view = v; for (const id of ['vLoad', 'vIos', 'vReg', 'vReady', 'vAlarm']) $('#' + id).hidden = id !== v; document.body.classList.toggle('alarm', v === 'vAlarm'); }
const tick = () => { $('#clock').textContent = hm(Date.now()); if (S.view === 'vAlarm') renderAlarm(); }; tick(); setInterval(tick, 15000);

/* ---------- Start ---------- */
const hashCode = () => { const m = location.hash.match(/[#&]c=([A-Za-z0-9-]+)/); return m ? AL.cleanCode(m[1]) : ''; };
async function boot() {
  if ('serviceWorker' in navigator) swReg = await navigator.serviceWorker.register('sw.js').catch(() => null);
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    appRef = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(appRef); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, appRef) : F.initializeFirestore(appRef, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(appRef); }
  } catch (e) { $('#vLoad').innerHTML = '<p class="err">Keine Verbindung. Beim ersten Öffnen braucht es Internet.</p><button class="wide" id="vRetry">Nochmals versuchen</button>'; $('#vRetry').onclick = () => location.reload(); return; }
  A.onAuthStateChanged(auth, u => {
    if (!u) { A.signInAnonymously(auth).catch(() => { $('#vLoad').innerHTML = '<p class="err">Anmeldung nicht möglich – Internet prüfen.</p>'; }); return; }
    if (S.uid === u.uid) return; S.uid = u.uid; watchDev();
  });
}
function watchDev() {
  if (unDev) unDev();
  unDev = F.onSnapshot(F.doc(fs, 'al_geraete', S.uid), d => {
    const had = !!S.dev; S.dev = d.exists() ? d.data() : null;
    if (S.dev) { $('#who').textContent = S.dev.name; if (!had) { started(); F.updateDoc(F.doc(fs, 'al_geraete', S.uid), { seen: Date.now(), ua: AL.ua() }).catch(() => {}); } }
    else if (!d.metadata.fromCache || !had) { if (had) { stopAlarm(); msg('Dieses Handy wurde abgemeldet.'); } $('#who').textContent = CFG.feuerwehr || 'Feuerwehr'; showReg(); }
  }, () => showReg());
}
function showReg() {
  const c = hashCode();
  if (c) $('#code').value = AL.fmtCode(c);
  if (c && IOS && !STANDALONE && LS.get('al-ios-here') !== '1') { $('#iosCode').textContent = AL.fmtCode(c); view('vIos'); return; }
  view('vReg');
}
$('#iosHere').onclick = () => { LS.set('al-ios-here', '1'); view('vReg'); };
$('#code').addEventListener('input', e => { const c = AL.cleanCode(e.target.value); e.target.value = c.length > 4 ? c.slice(0, 4) + '-' + c.slice(4) : c; });
$('#fReg').addEventListener('submit', async e => {
  e.preventDefault(); $('#rErr').textContent = ''; const c = AL.cleanCode($('#code').value);
  if (c.length !== 8) { $('#rErr').textContent = 'Der Code hat 8 Zeichen.'; return; }
  try { await AL.anmelden(F, fs, S.uid, c); history.replaceState(null, '', location.pathname); msg('Angemeldet ✓'); }
  catch (err) { $('#rErr').textContent = !navigator.onLine ? 'Kein Internet.' : err.code === 'not-found' || err.code === 'permission-denied' ? 'Code unbekannt oder nicht mehr gültig.' : 'Fehler: ' + (err.code || err.message); }
});
$('#bOut').onclick = async () => { if (!confirm('Dieses Handy abmelden? Danach kommen keine Alarme mehr. Zum erneuten Anmelden braucht es wieder einen Code.')) return; try { await F.deleteDoc(F.doc(fs, 'al_geraete', S.uid)); } catch (e) { msg('Abmelden nicht möglich: ' + (e.code || e.message)); } };

let isStarted = false;
function started() {
  if (isStarted) { route(); return; } isStarted = true;
  AL.watchAlarm(F, fs, a => {
    const neu = a && a.id !== (S.alarm && S.alarm.id);
    S.alarm = a;
    if (a && a.id !== antwId) { if (unAntw) unAntw(); antwId = a.id; S.antw = []; unAntw = AL.watchAntw(F, fs, a.id, x => { S.antw = x; if (S.view === 'vAlarm') renderAlarm(); }); }
    if (neu && AL.laeuft(a)) onNewAlarm(a);
    route();
  }, e => msg('Kein Zugriff auf Alarme: ' + (e.code || e.message)));
  setInterval(() => { if (!document.hidden && S.dev) F.updateDoc(F.doc(fs, 'al_geraete', S.uid), { seen: Date.now() }).catch(() => {}); }, 10 * 60000);
  route();
}
function route() { if (!S.dev) return; if (AL.laeuft(S.alarm)) { view('vAlarm'); renderAlarm(); } else { stopAlarm(); view('vReady'); renderReady(); } }

/* ---------- Neuer Alarm: Ton, Vibration, Benachrichtigung ---------- */
const mine = () => S.dev && S.antw.find(a => a.pid === S.dev.pid);
function onNewAlarm(a) {
  if (LS.get('al-quiet') === a.id) return;           // auf diesem Handy schon quittiert
  if (Date.now() - a.t > 20 * 60000) return;         // alter Alarm beim Öffnen: still anzeigen
  AL.ton.start(90); $('#quiet').hidden = false;
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted' && swReg) {
    swReg.showNotification('🚨 ' + (a.test ? 'TEST · ' : '') + a.stw, { body: a.adr || '', tag: 'alarm-' + a.id, requireInteraction: true, renotify: true, vibrate: [600, 300, 600, 300, 600], data: { url: location.pathname } }).catch(() => {});
  }
}
function stopAlarm() { AL.ton.stop(); $('#quiet').hidden = true; }
$('#quiet').onclick = () => { stopAlarm(); if (S.alarm) LS.set('al-quiet', S.alarm.id); };

/* ---------- Anzeige ---------- */
function renderReady() {
  const a = S.alarm;
  $('#last').textContent = a ? `Letzter Alarm: ${a.stw} · ${new Date(a.t).toLocaleDateString('de-CH')} ${hm(a.t)}` : 'Noch kein Alarm';
  renderSet();
}
function renderSet() {
  const perm = 'Notification' in window ? Notification.permission : 'nicht unterstützt';
  const pushOk = !!(S.dev && S.dev.push), canPush = !!CFG.vapidKey;
  $('#pushSt').className = pushOk ? 'on' : 'off';
  $('#pushSt').textContent = pushOk ? 'eingeschaltet' : !canPush ? 'noch nicht verfügbar' : perm === 'denied' ? 'blockiert' : 'aus';
  $('#bPush').hidden = pushOk || !canPush || (IOS && !STANDALONE);
  $('#tonSt').className = AL.ton.bereit() ? 'on' : 'off'; $('#tonSt').textContent = AL.ton.bereit() ? 'bereit' : 'einmal antippen';
  const h = [];
  if (!canPush) h.push('<b>Wichtig:</b> Im Moment kommt der Alarm nur, wenn diese App <b>offen</b> ist. Push bei geschlossener App folgt.');
  else if (IOS && !STANDALONE) h.push('<b>iPhone:</b> Benachrichtigungen gehen nur in der App vom Home-Bildschirm (Safari › Teilen › Zum Home-Bildschirm).');
  h.push('Ein <b>stummes</b> Handy klingelt mit dieser Web-App nicht. Das kommt mit der richtigen App.');
  $('#hint').innerHTML = h.join('<br><br>');
}
$('#bTon').onclick = () => { AL.ton.freigeben(); if (AL.ton.laeuft()) { stopAlarm(); return; } AL.ton.start(4); $('#bTon').textContent = '🔊 Ton läuft …'; setTimeout(() => { $('#bTon').textContent = '🔊 Ton testen'; renderSet(); }, 4200); };
$('#bPush').onclick = async () => {
  if (!('Notification' in window)) return msg('Dieses Gerät kann keine Benachrichtigungen.');
  const p = await Notification.requestPermission(); if (p !== 'granted') { renderSet(); return msg('Nicht erlaubt – in den Einstellungen des Handys freigeben.'); }
  try {
    const M = await import(FBV + 'firebase-messaging.js');
    if (!(await M.isSupported())) return msg('Push auf diesem Gerät nicht unterstützt.');
    const tok = await M.getToken(M.getMessaging(appRef), { vapidKey: CFG.vapidKey, serviceWorkerRegistration: swReg || await navigator.serviceWorker.ready });
    await F.updateDoc(F.doc(fs, 'al_geraete', S.uid), { push: { typ: 'fcm', tok, t: Date.now() } });
    msg('Benachrichtigungen eingeschaltet ✓');
  } catch (e) { msg('Push nicht möglich: ' + (e.code || e.message)); }
};

function renderAlarm() {
  const a = S.alarm; if (!a) return;
  const ll = a.lat != null ? `${a.lat},${a.lng}` : '';
  const q = encodeURIComponent(a.adr || '');
  $('#al').innerHTML = `<div class="k">${a.test ? 'Test-Alarm' : 'Alarm'} · ${hm(a.t)} · ${ago(a.t)}</div><div class="stw">${esc(a.stw)}</div>
    ${a.adr ? `<div class="adr">${esc(a.adr)}</div>` : ''}${a.bem ? `<div class="bem">${esc(a.bem)}</div>` : ''}
    ${a.adr && !a.test ? `<div class="maps"><a class="btn" href="https://maps.apple.com/?${ll ? 'daddr=' + ll : 'daddr=' + q}" target="_blank" rel="noopener">Apple Karten</a><a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${ll || q}" target="_blank" rel="noopener">Google Maps</a></div>` : ''}`;
  const m = mine();
  $('.ans .ja').classList.toggle('sel', !!m && m.st === 'komme'); $('.ans .nein').classList.toggle('sel', !!m && m.st === 'nicht');
  $('#jaS').textContent = m && m.st === 'komme' ? '✓ gemeldet ' + hm(m.t) : ''; $('#neinS').textContent = m && m.st === 'nicht' ? '✓ gemeldet ' + hm(m.t) : '';
  $('#eta').hidden = !(m && m.st === 'komme');
  $('#etaB').innerHTML = AL.ETA.map(n => `<button type="button" data-eta="${n}" class="${m && m.eta === n ? 'on' : ''}">${n}${n === 20 ? '+' : ''} Min.</button>`).join(' ');
  const z = AL.zaehlen([], S.antw, []);
  $('#whoBox').innerHTML = `<h3>Es kommen ${z.komme.length}${z.nicht.length ? ` · ${z.nicht.length} nicht` : ''}</h3><ul>${z.komme.map(r => `<li><span>${esc(r.name)}</span>${+r.eta > 0 ? `<em>${Math.round(+r.eta)} Min.</em>` : ''}</li>`).join('') || '<li class="mute">Noch niemand</li>'}</ul>`;
}
async function antworten(st, eta) {
  if (!S.alarm || !S.dev) return; stopAlarm(); LS.set('al-quiet', S.alarm.id);
  try { await AL.antworten(F, fs, S.alarm.id, S.dev, st, eta); if (navigator.vibrate) navigator.vibrate(80); }
  catch (e) { msg(!navigator.onLine ? 'Kein Internet – Antwort wird gesendet, sobald wieder Netz da ist.' : 'Antwort nicht gesendet: ' + (e.code || e.message)); }
}
$('.ans').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) antworten(b.dataset.st, null); });
$('#etaB').addEventListener('click', e => { const b = e.target.closest('[data-eta]'); if (b) antworten('komme', +b.dataset.eta); });

// Zurück in die App: Anzeige auffrischen (Firestore hält die Verbindung im Hintergrund nicht immer)
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.dev) { route(); F.updateDoc(F.doc(fs, 'al_geraete', S.uid), { seen: Date.now() }).catch(() => {}); } });
view('vLoad'); boot();
