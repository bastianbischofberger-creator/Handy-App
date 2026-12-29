/* App «Meldungen» (Bastian 2026-12-29): Rückmeldungen, die über den Knopf «Meldung» im Kopf jeder App kommen (shared/fwmeldung.js).
   Sehen: Administrator, alle mit Demozugang (sehen auch die Meldungen der anderen und den Stand) und Rollen mit der App «Meldungen».
   Bearbeiten (Stand, Antwort, löschen): Administrator und Rollen mit dem Häkchen «bearbeiten».
   Daten: meldungen/{id} { t, email, name, rolle, app, appName, url, art, text, feld, geraet, mini, status, antwort, bearbeitet, von }
          meldungen/{id}/bild/b { bild }
   Firebase-Module kommen immer direkt von gstatic (nicht über die Demozugang-Hülle): Tester sollen die echten Meldungen sehen. */
const VERSION = '1.0.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dat = t => { const d = new Date(t), h = new Date(); return d.toDateString() === h.toDateString() ? 'heute ' + hm(t) : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear() === h.getFullYear() ? '' : d.getFullYear()} ${hm(t)}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Rückmeldungen der Tester';

const ST = [['neu', 'Neu'], ['arbeit', 'In Arbeit'], ['erledigt', 'Erledigt'], ['nein', 'Wird nicht umgesetzt']];
const ART = { fehler: 'Fehler', wunsch: 'Wunsch', frage: 'Frage', lob: 'Lob' };
const stName = k => (ST.find(x => x[0] === k) || ST[0])[1];
const offen = m => m.status !== 'erledigt' && m.status !== 'nein';

let F, fs, A, auth;
const S = { user: null, err: '', srv: false, l: [], f: 'offen', app: '', edit: new Set() };
const z = () => { try { return window.FWZugriff ? FWZugriff.read() : null; } catch (e) { return null; } };
const tester = () => !!(window.FWDemo && FWDemo.tester);
const darfEdit = () => { const x = z(); if (tester()) return false; if (!x || x.admin) return !!S.user; return FWZugriff.darf('meldungen', 'bearbeiten', x); };
const who = () => { const x = z(); return x && (x.rolle || x.name) ? (x.admin ? (x.person ? `Administrator (${x.person})` : 'Administrator') : x.rolle && x.name ? `${x.rolle} (${x.name})` : x.rolle || x.name) : (S.user && S.user.email) || 'unbekannt'; };

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; } else if (!S.srv) { c = 'warn'; t = 'Lädt …'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); render(); };

async function boot() {
  try {
    const [appM, Au, Fm] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]);
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = F.initializeFirestore(app, { localCache: F.memoryLocalCache() }); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) {
    const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
    msg(navigator.onLine ? 'Firebase lädt nicht. Antippen lädt neu.' : 'Kein Internet.'); return;
  }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
addEventListener('online', () => { if (!F) location.reload(); });

let started = false;
function start() {
  if (started) return; started = true;
  const q = F.query(F.collection(fs, 'meldungen'), F.orderBy('t', 'desc'), F.limit(500));
  F.onSnapshot(q, snap => {
    S.l = snap.docs.map(d => ({ id: d.id, ...d.data() })); S.srv = true; S.err = ''; sync(); render();
  }, fail);
}

/* ---------- Ansicht ---------- */
function render() {
  const edit = darfEdit();
  // App-Filter: alle Apps, die in Meldungen vorkommen
  const apps = [...new Map(S.l.map(m => [m.app || m.appName || '', m.appName || m.app || 'Unbekannt'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'de'));
  const sel = $('#fApp'); const alt = sel.value;
  sel.innerHTML = '<option value="">Alle Apps</option>' + apps.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
  sel.value = apps.some(a => a[0] === alt) ? alt : ''; S.app = sel.value;
  const L = S.l.filter(m => (S.f === 'alle' || (S.f === 'offen' ? offen(m) : !offen(m))) && (!S.app || (m.app || m.appName || '') === S.app));
  const nOff = S.l.filter(offen).length;
  $('#anz').textContent = S.srv ? `${nOff} offen · ${S.l.length} gesamt` : '';
  const leer = $('#leer');
  leer.hidden = !!L.length || !S.user;
  leer.textContent = S.err === 'Kein Zugriff' ? 'Kein Zugriff auf die Meldungen. Die Firestore-Regeln sind vielleicht noch nicht veröffentlicht, oder dein Konto hat die App «Meldungen» nicht.'
    : !S.srv ? 'Meldungen werden geladen …' : S.l.length ? 'Keine Meldungen in dieser Auswahl.' : 'Noch keine Meldungen. Sie kommen über den Knopf «Meldung» oben in den Apps.';
  // offene Bearbeitungsfelder nicht überschreiben, solange jemand darin tippt
  const fokus = document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.closest('.me');
  if (fokus && fokus.dataset.id && render.l === L.map(m => m.id).join()) return;
  render.l = L.map(m => m.id).join();
  $('#list').innerHTML = L.map(m => karte(m, edit)).join('');
}
function karte(m, edit) {
  const st = m.status || 'neu';
  const wer = [m.name, m.rolle && m.rolle !== m.name ? m.rolle : ''].filter(Boolean).join(' · ') || m.email || '';
  const ziel = m.url && /^\/[^/]/.test(m.url) ? m.url : '';
  const bild = m.mini ? `<img class="bi" src="${esc(m.mini)}" alt="Bild der Seite" data-gross="${esc(m.id)}">` : `<div class="ob">Kein Bild${m.feld ? '' : ' · ohne Feld'}</div>`;
  const antw = m.antwort ? `<div class="antw"><b>Antwort${m.von ? ' · ' + esc(m.von) : ''}${m.bearbeitet ? ' · ' + esc(dat(m.bearbeitet)) : ''}</b><p>${esc(m.antwort)}</p></div>` : '';
  const ed = edit ? `<div class="ed">
      <div class="sts">${ST.map(([k, n]) => `<button type="button" data-st="${k}"${k === st ? ' class="on"' : ''}>${n}</button>`).join('')}</div>
      <textarea placeholder="Antwort an die Tester (sehen alle mit Demozugang)" maxlength="2000">${esc(m.antwort || '')}</textarea>
      <div class="row"><button type="button" class="danger" data-del>Löschen</button><span style="flex:1"></span><button type="button" class="pri" data-save>Antwort speichern</button></div></div>` : '';
  return `<section class="card me" data-id="${esc(m.id)}">${bild}<div>
    <div class="kopf"><span class="tag st-${esc(st)}">${esc(stName(st))}</span><span class="tag">${esc(ART[m.art] || 'Meldung')}</span><b>${esc(m.appName || m.app || 'Unbekannte Seite')}</b></div>
    <div class="txt">${esc(m.text)}</div>
    <div class="wer">${esc(dat(m.t))} · ${esc(wer)}${m.geraet ? ' · ' + esc(m.geraet) : ''}${ziel ? ` · <a href="${esc(ziel)}" target="_blank" rel="noopener">Seite öffnen</a>` : ''}</div>
    ${antw}${ed}</div></section>`;
}
$('#seg').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; S.f = b.dataset.f; $('#seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); render.l = ''; render(); });
$('#fApp').addEventListener('change', e => { S.app = e.target.value; render.l = ''; render(); });

/* ---------- Bearbeiten ---------- */
$('#list').addEventListener('click', async e => {
  const g = e.target.closest('[data-gross]'); if (g) return gross(g.dataset.gross);
  const c = e.target.closest('.me'); if (!c) return; const id = c.dataset.id, m = S.l.find(x => x.id === id); if (!m) return;
  const b = e.target.closest('button'); if (!b || !darfEdit()) return;
  try {
    if (b.dataset.st) { await F.updateDoc(F.doc(fs, 'meldungen', id), { status: b.dataset.st, bearbeitet: Date.now(), von: who() }); msg('Stand: ' + stName(b.dataset.st)); }
    else if ('save' in b.dataset) { const t = c.querySelector('textarea').value.trim(); await F.updateDoc(F.doc(fs, 'meldungen', id), { antwort: t, bearbeitet: Date.now(), von: who(), ...(m.status === 'neu' || !m.status ? { status: 'arbeit' } : {}) }); c.querySelector('textarea').blur(); msg('Antwort gespeichert'); }
    else if ('del' in b.dataset) {
      if (!confirmDel(b)) return;
      await F.deleteDoc(F.doc(fs, 'meldungen', id, 'bild', 'b')).catch(() => {});
      await F.deleteDoc(F.doc(fs, 'meldungen', id)); msg('Meldung gelöscht');
    }
  } catch (x) { msg(x && x.code === 'permission-denied' ? 'Kein Recht zum Bearbeiten' : 'Fehler: ' + (x.code || x.message)); }
});
// Löschen: zweimal tippen (kein Browser-Fenster)
function confirmDel(b) {
  if (b.dataset.sicher) return true;
  b.dataset.sicher = '1'; b.textContent = 'Wirklich löschen?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sicher; b.textContent = 'Löschen'; } }, 4000);
  return false;
}
async function gross(id) {
  const m = S.l.find(x => x.id === id); if (!m) return;
  const d = document.createElement('div'); d.id = 'gross';
  d.innerHTML = `<div class="gk"><button type="button" data-zu>Zurück</button><span>${esc(m.appName || '')} · ${esc(dat(m.t))}</span></div><div class="gi"><img alt="Bild der Seite" src="${esc(m.mini || '')}"></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', e => { if (e.target.closest('[data-zu]') || e.target === d.querySelector('.gi')) d.remove(); });
  const esc2 = e => { if (e.key === 'Escape') { d.remove(); removeEventListener('keydown', esc2); } }; addEventListener('keydown', esc2);
  try { const s = await F.getDoc(F.doc(fs, 'meldungen', id, 'bild', 'b')); if (s.exists() && s.data().bild && d.isConnected) d.querySelector('img').src = s.data().bild; } catch (e) {}
}

/* ---------- Einstellungen (dieses Gerät) ---------- */
const KNOPF = 'fw-meldung-knopf';
$('#bSet').addEventListener('click', () => {
  let an = true; try { an = localStorage.getItem(KNOPF) !== '0'; } catch (e) {}
  $('#cKnopf').checked = an; $('#cKnopf').disabled = tester(); $('#dSet').showModal();
});
$('#cKnopf').addEventListener('change', e => {
  try { localStorage.setItem(KNOPF, e.target.checked ? '1' : '0'); } catch (x) {}
  if (window.FWMeldung) FWMeldung.knopf();
});
addEventListener('fw-zugriff', () => { render.l = ''; render(); });

render(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
