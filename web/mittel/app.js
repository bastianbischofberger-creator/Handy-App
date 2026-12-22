/* Mittel – Feuerwehr RTL (Bastian 2026-12-22: «eigene App für direkten Zugriff, spiegelt sich in den anderen Apps»).
   Kein eigener Datenbestand: die Mittel stehen im Einsatzjournal (journale/{Journal-ID}.mittel) und sind dieselben wie
   im Fenster «Mittelübersicht» im Einsatzjournal und im Feld «Mittel» des Einsatzleiters (shared/fwmittel.js).
   Einsatz: der aktive Einsatz dieses Geräts (Startseite / Einsatzleiter, Journal «fw<Zeit>»), sonst Auswahl der offenen Journale.
   Läuft ein Mehrfachereignis, zeigt die App dessen Fahrzeuge und AdF (dort geführt); Partner & Externe bleiben hier erfassbar.
   Keine Journaleinträge (Bastian: die Zeit des Abhakens ist nicht die echte Zeit). */
const VERSION = '1.1.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Fahrzeuge, AdF, Partner & Externe';

let F, fs, A, auth;
const S = { user: null, err: '', jid: null, meta: null, list: [], wahl: false, mf: { list: [], cur: null, res: [], set: {} } };
const subs = {}; const unsub = k => { if (subs[k]) { subs[k](); delete subs[k]; } };
const KEY = 'mittel-cur';
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln prüfen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); };
const soft = e => console.warn(e);

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.on ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) {
    const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
    msg(navigator.onLine ? 'Firebase lädt nicht. Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.'); return;
  }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
addEventListener('online', () => { if (!F) location.reload(); });

/* ---------- Einsatz ---------- */
function fwRead() { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } }
let started = false;
function start() {
  if (started) return; started = true;
  if (window.FWStamm) FWStamm.watch(F, fs, () => render());
  subs.list = F.onSnapshot(F.query(F.collection(fs, 'journale'), F.orderBy('start', 'desc'), F.limit(30)), q => { S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); if (!S.jid) waehle(); else if (S.wahl) renderWahl(); }, fail);
  // Mehrfachereignis: gleiche Regel wie Einsatzjournal und Einsatzleiter (FWMittel.mfPick)
  F.onSnapshot(F.query(F.collection(fs, 'mf_ereignisse'), F.orderBy('created', 'desc'), F.limit(5)), q => { S.mf.list = q.docs.map(d => ({ id: d.id, ...d.data() })); mfPick(); }, soft);
  F.onSnapshot(F.doc(fs, 'config', 'mf_settings'), d => { S.mf.set = d.exists() ? d.data() : {}; render(); }, soft);
  addEventListener('fw-einsatz', () => { S.jid = null; waehle(); });
}
/* Aktiver Einsatz dieses Geräts → dessen Journal; sonst zuletzt gewählt; sonst einziges offenes; sonst Auswahl */
function waehle() {
  const FW = fwRead();
  if (FW && FW.t) return openJ('fw' + FW.t, FW);
  let cur = null; try { cur = localStorage.getItem(KEY); } catch (e) {}
  if (cur && S.list.some(j => j.id === cur && !j.closed)) return openJ(cur);
  const offen = S.list.filter(j => !j.closed);
  if (offen.length === 1) return openJ(offen[0].id);
  S.wahl = true; renderWahl();
}
function openJ(id, FW) {
  S.wahl = false; $('#vWahl').hidden = true;
  if (S.jid === id) return render();
  S.jid = id; S.meta = null; try { localStorage.setItem(KEY, id); } catch (e) {}
  unsub('j');
  let made = false;
  subs.j = F.onSnapshot(F.doc(fs, 'journale', id), d => {
    if (!d.exists()) {
      // Journal zum aktiven Einsatz noch nicht angelegt → wie Einsatzjournal/Einsatzleiter anlegen (gleiche ID)
      if (FW && !made && !d.metadata.fromCache) { made = true; F.setDoc(F.doc(fs, 'journale', id), { title: FW.bez, ort: FW.adr || '', el: FW.el || '', fu: '', start: FW.t, end: null, closed: false, createdBy: who(), fw: 'fw-' + FW.t }, { merge: true }).catch(fail); }
      return;
    }
    S.meta = d.data(); S.err = ''; sync(); mfPick();
  }, fail);
  render();
}
function renderWahl() {
  $('#vWahl').hidden = false; $('#box').hidden = true; $('#eBar').hidden = !S.jid;
  const l = S.list.filter(j => !j.closed);
  $('#jList').innerHTML = l.length ? l.map(j => `<li><button type="button" data-j="${esc(j.id)}"><span><b>${esc(j.title || 'Ohne Bezeichnung')}</b><small>${dmy(j.start)} ${hm(j.start)}${j.ort ? ' · ' + esc(j.ort) : ''}</small></span><span>Öffnen →</span></button></li>`).join('')
    : '<li class="empty">Kein offener Einsatz. Einen Einsatz auf der Startseite eröffnen oder im Einsatzjournal ein Journal eröffnen.</li>';
}
$('#jList').addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (b) openJ(b.dataset.j); });
$('#bWahl').onclick = () => { S.wahl = true; renderWahl(); };

/* ---------- Mehrfachereignis ---------- */
function mfPick() {
  const M = S.mf, d = S.meta && !S.meta.closed ? FWMittel.mfPick(M.list, S.meta.start) : null;
  if ((d && d.id) !== (M.cur && M.cur.id)) {
    unsub('res'); M.res = [];
    if (d) subs.res = F.onSnapshot(F.collection(fs, 'mf_ereignisse', d.id, 'res'), q => { M.res = q.docs.map(x => ({ id: x.id, ...x.data() })); render(); }, soft);
  }
  M.cur = d; render();
}
const stamm = () => window.FWStamm && FWStamm.active(FWStamm.read()) ? FWStamm.read() : null;
const mfStand = () => S.mf.cur ? FWMittel.mfStand(S.mf.cur, S.mf.res, stamm(), S.mf.set) : null;

/* ---------- Anzeige ---------- */
let mounted = false;
function render() {
  if (!S.jid || S.wahl) return;
  const j = S.meta;
  $('#eBar').hidden = false; $('#box').hidden = !j;
  $('#eT').textContent = j ? (j.title || 'Einsatz') + (j.closed ? ' (abgeschlossen)' : '') : 'Wird geladen …';
  if (!j) return;
  const m = j.mittel || {}, mf = mfStand(), s = FWMittel.sum(m);
  $('#eSum').textContent = FWMittel.kurz(m, mf) + (mf ? ' · Fahrzeuge aus Mehrfachereignisse' : '');
  const jid = S.jid, o = { mittel: () => (S.jid === jid && S.meta && S.meta.mittel) || {}, put: p => F.setDoc(F.doc(fs, 'journale', S.jid), { mittel: p }, { merge: true }).catch(fail),
    who, mf: mfStand, mfHref: '../mehrfach/', may: () => FWMittel.darf(), closed: () => !!(S.meta && S.meta.closed), msg };
  if (!mounted) { mounted = true; FWMittel.mount($('#box'), o); } else { FWMittel.mount($('#box'), o); }
  void s;
}
addEventListener('fw-zugriff', render);

/* Zusammenfassung «was war im Einsatz» als PDF (gleich wie im Einsatzarchiv) */
const JSPDF = '../journal/vendor/jspdf.umd.min.js';
const loadPdf = () => window.jspdf ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = JSPDF; sc.onload = ok; sc.onerror = () => no(new Error('PDF-Modul nicht geladen')); document.head.appendChild(sc); });
const slug = t => String(t || 'Einsatz').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'Einsatz';
$('#bPdf').onclick = async () => {
  const j = S.meta; if (!j) return;
  if (FWMittel.bericht(j.mittel).leer) return msg('Noch keine Mittel eingetragen.');
  try {
    await loadPdf();
    const buf = FWMittel.pdf(j.mittel, { title: j.title, ort: j.ort, el: j.el, start: j.start, org: window.FWPlattform ? FWPlattform.kurz() : '' });
    const blob = new Blob([buf], { type: 'application/pdf' }), d = new Date(j.start || Date.now()), name = `Mittel_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${slug(j.title)}.pdf`;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) { msg('PDF ging nicht: ' + (e && e.message)); }
};
boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.MI_TEST = { S, render, VERSION };
