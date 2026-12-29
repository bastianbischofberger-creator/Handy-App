/* Handy-Alarm – Zentrale (nur Konten). Alarm auslösen, Rückmeldungen «komme / komme nicht» live sehen,
   Handys der AdF per Code anmelden. Datenmodell und Logik: shared/fwalarm.js (auch für die spätere native App). */
const VERSION = '1.1.0';
const CFG = window.AL_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const AL = window.FWAlarm;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '. ' + hm(t); };
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : dt(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 4500); }
const tick = () => { $('#clock').textContent = hm(Date.now()); if (S.alarme.length) renderRun(); }; setInterval(tick, 15000);
const HANDY = new URL('handy.html', location.href).href;
$('#hUrl').textContent = HANDY.replace(/^https?:\/\//, ''); $('#ver').textContent = VERSION;

let F, fs, A, auth;
const S = { user: null, err: '', stamm: FWStamm.read(), geraete: [], inv: [], alarme: [], antw: [], antwId: null, q: '', pos: null };
let unAntw = null;

function sync() { const el = $('#sync'); let c = 'ok', t = 'Synchronisiert'; if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; } el.className = 'sync ' + c; el.textContent = t; }
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Regeln «Handy-Alarm» veröffentlichen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) { const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen'; return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

let started = false;
function start() {
  if (started) return; started = true;
  FWStamm.watch(F, fs, d => { if (d) S.stamm = d; renderM(); renderRun(); });
  F.onSnapshot(F.collection(fs, 'al_geraete'), s => { S.geraete = s.docs.map(d => ({ uid: d.id, ...d.data() })); S.err = ''; sync(); renderM(); renderRun(); }, fail);
  F.onSnapshot(F.collection(fs, 'al_einladungen'), s => { S.inv = s.docs.map(d => ({ code: d.id, ...d.data() })); renderM(); if ($('#dInv').open) renderInv(); }, fail);
  F.onSnapshot(F.query(F.collection(fs, 'al_alarme'), F.orderBy('t', 'desc'), F.limit(10)), s => {
    S.alarme = s.docs.map(d => ({ id: d.id, ...d.data() }));
    const a = S.alarme[0];
    if (a && a.id !== S.antwId) { if (unAntw) unAntw(); S.antwId = a.id; S.antw = []; unAntw = AL.watchAntw(F, fs, a.id, x => { S.antw = x; renderRun(); }, fail); }
    renderRun(); renderH();
  }, fail);
}
const personen = () => FWStamm.personen(S.stamm);

/* ---------- Rechte der Rolle (Einstellungen › Rollen, shared/fwzugriff.js). Ohne Rolle/Administrator: alles. ---------- */
const may = r => !window.FWZugriff || FWZugriff.darf('aufgebot', r);
const nope = () => { msg('Das darf deine Rolle nicht.'); return false; };
function applyRechte() { for (const r of ['ansehen', 'ausloesen', 'beenden', 'handys']) document.body.classList.toggle('no-' + r, !may(r)); }
applyRechte(); setInterval(applyRechte, 5000);

/* ---------- Laufender Alarm ---------- */
function renderRun() {
  const a = S.alarme[0], el = $('#run');
  if (!AL.laeuft(a)) { el.hidden = true; return; }
  const z = AL.zaehlen(personen(), S.antw, S.geraete);
  const li = (arr, f) => arr.length ? arr.map(f).join('') : '<li class="none">–</li>';
  el.hidden = false;
  el.innerHTML = `<div class="hd"><div><div class="stw">${esc(a.stw)}${a.test ? '<span class="tst">TEST</span>' : ''}</div>
      <div style="font-size:18px;font-weight:600;margin-top:6px">${esc(a.adr || '')}</div>
      ${a.bem ? `<div class="mute">${esc(a.bem)}</div>` : ''}
      <div class="mute" style="font-size:14px;margin-top:4px">ausgelöst ${hm(a.t)} (${ago(a.t)})${a.by ? ' · ' + esc(a.by) : ''}</div></div>
      <button type="button" class="danger" id="bEnd">Alarm beenden</button></div>
    <div class="cnt"><div class="k"><b>${z.komme.length}</b>komme</div><div class="n"><b>${z.nicht.length}</b>komme nicht</div><div class="o"><b>${z.offen.length}</b>keine Antwort</div></div>
    <div class="cols">
      <div><h3>Komme</h3><ul class="ppl">${li(z.komme, r => `<li><span>${esc(r.name)}</span>${+r.eta > 0 ? `<em>${Math.round(+r.eta)} Min.</em>` : ''}<small>${hm(r.t)}</small></li>`)}</ul></div>
      <div><h3>Komme nicht</h3><ul class="ppl">${li(z.nicht, r => `<li><span>${esc(r.name)}</span><small>${hm(r.t)}</small></li>`)}</ul></div>
      <div><h3>Keine Antwort</h3><ul class="ppl">${li(z.offen, p => `<li><span>${esc(AL.name(p))}</span></li>`)}</ul></div>
    </div>`;
  $('#bEnd').onclick = () => !may('beenden') ? nope() : ask('Alarm beenden?', 'Die Handys zeigen danach wieder «Bereit». Die Rückmeldungen bleiben im Verlauf.', 'Beenden', async () => {
    try { await AL.beenden(F, fs, a.id); msg('Alarm beendet'); } catch (e) { fail(e); }
  });
}

/* ---------- Alarm auslösen ---------- */
function renderStw() { const v = $('#stw').value; $('#cStw').innerHTML = AL.STW.map(s => `<button type="button" data-s="${esc(s)}" class="${v === s ? 'on' : ''}">${esc(s)}</button>`).join(''); }
$('#cStw').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { $('#stw').value = b.dataset.s; renderStw(); } });
$('#stw').addEventListener('input', renderStw);
// Aktiver Einsatz von der Startseite («Einsatz generieren»)
const einsatz = () => { try { return JSON.parse(localStorage.getItem('fw-einsatz')); } catch (e) { return null; } };
if (einsatz()) $('#bEins').hidden = false;
$('#bEins').onclick = () => { const e = einsatz(); if (!e) return; $('#stw').value = e.bez || ''; $('#adr').value = e.adr || ''; S.pos = e.lat != null ? { lat: e.lat, lng: e.lng } : null; renderStw(); msg('Einsatz übernommen – prüfen und «Alarm senden» drücken'); };
// Adresssuche (amtliches Verzeichnis swisstopo)
let sT, res = [];
const clean = l => l.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = l => { const t = clean(l); const m = t.match(/^(.*?)\s(\d{4}\s.+)$/); return m ? m[1] + ', ' + m[2] : t; };
function sug() { $('#sug').innerHTML = res.map((a, i) => `<button type="button" data-i="${i}">${esc(fmt(a.label))}</button>`).join(''); $('#sug').hidden = !res.length; }
$('#adr').addEventListener('input', () => {
  S.pos = null; clearTimeout(sT); const q = $('#adr').value.trim(); if (q.length < 3) { res = []; sug(); return; }
  sT = setTimeout(async () => {
    try { const r = await fetch('https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&origins=address&sr=4326&limit=6&searchText=' + encodeURIComponent(q)).then(r => r.json());
      res = (r.results || []).map(x => x.attrs).filter(a => a && a.lat); sug(); } catch (e) { res = []; sug(); }
  }, 250);
});
$('#sug').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const a = res[+b.dataset.i]; $('#adr').value = fmt(a.label); S.pos = { lat: a.lat, lng: a.lon }; res = []; sug(); });
document.addEventListener('click', e => { if (!e.target.closest('.addr')) { res = []; sug(); } });

async function senden(test) {
  $('#aErr').textContent = '';
  if (!S.user) return msg('Zuerst anmelden');
  if (!may('ausloesen')) return nope();
  const stw = test ? 'Test-Alarm' : $('#stw').value.trim(), adr = test ? 'Nur ein Test – bitte trotzdem antworten' : $('#adr').value.trim();
  if (!stw) { $('#aErr').textContent = 'Stichwort fehlt.'; return; }
  if (!test && !adr) { $('#aErr').textContent = 'Adresse fehlt.'; return; }
  const n = S.geraete.length;
  ask(test ? 'Test-Alarm senden?' : `Alarm «${stw}» senden?`, `Geht an ${n} angemeldete${n === 1 ? 's' : ''} Handy${n === 1 ? '' : 's'}.` + (!test && $('#adOn').checked ? ' Zusätzlich auf den TV-Bildschirmen.' : ''), 'Senden', async () => {
    $('#bAlarm').disabled = $('#bTest').disabled = true;
    try {
      const a = { test, stw, adr, bem: test ? '' : $('#bem').value.trim(), lat: test ? null : S.pos && S.pos.lat, lng: test ? null : S.pos && S.pos.lng, by: S.user.email };
      await AL.ausloesen(F, fs, a);
      if (!test && $('#adOn').checked) { const now = Date.now();
        await F.setDoc(F.doc(fs, 'ad_state', 'current'), { aktiv: true, test: false, t: now, bis: now + 30 * 60000, stw, stufe: '', adr, bem: a.bem, lat: a.lat ?? null, lng: a.lng ?? null, plaene: [], route: null, by: S.user.email }).catch(() => msg('Alarmdisplay: kein Zugriff')); }
      msg(test ? 'Test-Alarm gesendet' : 'Alarm gesendet'); scrollTo({ top: 0, behavior: 'smooth' });
      if (!test) { $('#stw').value = ''; $('#adr').value = ''; $('#bem').value = ''; S.pos = null; renderStw(); }
    } catch (e) { fail(e); }
    $('#bAlarm').disabled = $('#bTest').disabled = false;
  });
}
$('#bAlarm').onclick = () => senden(false);
$('#bTest').onclick = () => senden(true);

/* ---------- Handys der AdF ---------- */
$('#q').addEventListener('input', e => { S.q = norm(e.target.value); renderM(); });
function renderM() {
  const P = personen(), G = S.geraete;
  $('#mCnt').textContent = P.length ? `${new Set(G.map(g => g.pid)).size} von ${P.length} mit Handy` : '';
  if (!P.length) { $('#mList').innerHTML = '<li class="mute">Noch keine Personen. Zuerst in der Kachel <a href="../einstellungen/">Einstellungen</a> erfassen.</li>'; return; }
  const list = P.filter(p => !S.q || norm(AL.name(p) + ' ' + (p.fkt || '')).includes(S.q));
  $('#mList').innerHTML = list.map(p => {
    const g = G.filter(x => x.pid === p.id), inv = S.inv.find(i => i.pid === p.id && i.aktiv);
    const st = g.length ? `<span class="st ok">✓ ${g.length > 1 ? g.length + ' Handys' : 'Handy'}${g.some(x => x.push) ? ' · Push' : ''}</span>` : inv ? '<span class="st inv">Code offen</span>' : '';
    const det = g.length ? g.map(x => `${esc(x.ua || 'Gerät')} · zuletzt ${ago(x.seen || x.t)} <button type="button" class="danger" data-del="${esc(x.uid)}" style="min-height:30px;padding:0 8px;font-size:13px">entfernen</button>`).join('<br>') : esc(p.fkt || '');
    return `<li><div class="tx"><b>${esc(AL.name(p))}</b><small>${det}</small></div>${st}<button type="button" data-inv="${esc(p.id)}">${inv || g.length ? 'Code' : 'Einladen'}</button></li>`;
  }).join('') || '<li class="mute">Niemand gefunden.</li>';
}
$('#mList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (!may('handys')) return nope();
  if (b.dataset.inv) openInv(b.dataset.inv);
  if (b.dataset.del) { const g = S.geraete.find(x => x.uid === b.dataset.del); if (g) ask('Handy entfernen?', `${g.name} (${g.ua || 'Gerät'}) bekommt keine Alarme mehr. Zum erneuten Anmelden braucht es einen Code.`, 'Entfernen', () => F.deleteDoc(F.doc(fs, 'al_geraete', g.uid)).catch(fail)); }
});

let invPid = null;
async function openInv(pid) {
  invPid = pid; const p = personen().find(x => x.id === pid); if (!p) return;
  if (!S.inv.find(i => i.pid === pid && i.aktiv)) { try { await AL.einladen(F, fs, p, S.user.email); } catch (e) { return fail(e); } }
  renderInv(); if (!$('#dInv').open) $('#dInv').showModal();
}
const invLink = c => HANDY + '#c=' + c;
function renderInv() {
  const p = personen().find(x => x.id === invPid), i = S.inv.find(x => x.pid === invPid && x.aktiv);
  $('#iName').textContent = p ? AL.name(p) : 'Einladung';
  if (!i) { $('#iCode').textContent = '…'; $('#iQr').innerHTML = ''; return; }
  $('#iCode').textContent = AL.fmtCode(i.code);
  if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(invLink(i.code)); q.make(); $('#iQr').innerHTML = q.createSvgTag(6, 2); }
}
const curInv = () => S.inv.find(x => x.pid === invPid && x.aktiv);
$('#iCopy').onclick = async () => { const i = curInv(); if (!i) return; try { await navigator.clipboard.writeText(invLink(i.code)); msg('Link kopiert'); } catch (e) { prompt('Link kopieren:', invLink(i.code)); } };
$('#iShare').onclick = async () => {
  const i = curInv(); if (!i) return; const p = personen().find(x => x.id === invPid);
  const text = `Handy-Alarm ${CFG.feuerwehr || 'Feuerwehr'}: Link öffnen, zum Home-Bildschirm hinzufügen und Code ${AL.fmtCode(i.code)} eingeben.`;
  if (navigator.share) { try { await navigator.share({ title: 'Handy-Alarm', text, url: invLink(i.code) }); } catch (e) {} }
  else location.href = 'mailto:?subject=' + encodeURIComponent('Handy-Alarm für ' + (p ? AL.name(p) : '')) + '&body=' + encodeURIComponent(text + '\n\n' + invLink(i.code));
};
$('#iNew').onclick = () => !may('handys') ? nope() : ask('Neuen Code machen?', 'Der alte Code gilt dann nicht mehr. Bereits angemeldete Handys bleiben angemeldet.', 'Neuer Code', async () => {
  const p = personen().find(x => x.id === invPid); if (!p) return;
  try { for (const i of S.inv.filter(x => x.pid === invPid)) await F.deleteDoc(F.doc(fs, 'al_einladungen', i.code)); await AL.einladen(F, fs, p, S.user.email); } catch (e) { fail(e); }
});

/* ---------- Verlauf ---------- */
function renderH() {
  $('#hList').innerHTML = S.alarme.map(a => `<li><div class="tx"><b>${esc(a.stw)}${a.test ? ' <span class="st">Test</span>' : ''}</b><small>${dt(a.t)} · ${esc(a.adr || '')}</small></div>${AL.laeuft(a) ? '<span class="st inv">läuft</span>' : ''}</li>`).join('') || '<li class="mute">Noch kein Alarm.</li>';
}

/* ---------- Bestätigen ---------- */
let cOk = null;
function ask(t, x, ok, fn) { $('#cTitle').textContent = t; $('#cText').textContent = x; $('#cOk').textContent = ok; cOk = fn; $('#dC').returnValue = ''; $('#dC').showModal(); }
$('#dC').addEventListener('close', () => { const f = cOk; cOk = null; if ($('#dC').returnValue === 'ok' && f) f(); });

renderStw(); renderM(); renderH(); tick(); sync(); boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
