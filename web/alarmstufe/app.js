/* Alarmstufe – Feuerwehr RTL (Bastian 2026-12-22): Alarmstufenerhöhung und Nachaufgebot als eigene App.
   Kein eigener Datenbestand: steht im Einsatzjournal (journale/{Journal-ID}.nach, Einträge in …/eintraege) und ist dasselbe
   wie im Feld «Alarmstufe» des Einsatzleiters und im Fenster im Einsatzjournal (shared/fwnach.js).
   Die App alarmiert nicht selbst: das Aufgebot macht die Notrufzentrale. Stufen und Telefonnummer: Einstellungen › Apps › Alarmstufe.
   Einsatz: der aktive Einsatz dieses Geräts (Startseite / Einsatzleiter, Journal «fw<Zeit>»), ohne aktiven Einsatz ein Hinweis (keine eigene Einsatzwahl, der Einsatzleiter gibt den Einsatz vor). */
const VERSION = '1.2.1';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Alarmstufenerhöhung · Nachaufgebot';

let F, fs, A, auth;
const S = { user: null, err: '', jid: null, meta: null, list: [], wahl: false };
const subs = {}; const unsub = k => { if (subs[k]) { subs[k](); delete subs[k]; } };
const KEY = 'alarmstufe-cur';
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
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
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
  FWNach.watch(F, fs, () => render());   // Alarmstufen + Notrufzentrale aus Einstellungen
  addEventListener('fw-einsatz', () => { S.jid = null; waehle(); });
}
/* Aktiver Einsatz dieses Geräts (Startseite / Einsatzleiter); ohne aktiven Einsatz: Hinweis «Zum Einsatzleiter» */
function waehle() {
  // Der Einsatzleiter gibt den Einsatz vor (Bastian 2026-12-23): nur der aktive Einsatz dieses Geräts, keine eigene Auswahl
  const FW = fwRead();
  if (FW && FW.t) return openJ('fw' + FW.t, FW);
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
    S.meta = d.data(); S.err = ''; sync(); render();
  }, fail);
  render();
}
function renderWahl() {
  $('#vWahl').hidden = false; $('#box').hidden = true; $('#eBar').hidden = true;
}
$('#bZumEl').onclick = () => { location.href = '../einsatzleiter/'; };

/* ---------- Anzeige ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function render() {
  if (!S.jid || S.wahl) return;
  const j = S.meta;
  $('#eBar').hidden = false; $('#box').hidden = !j;
  $('#eT').textContent = j ? (j.title || 'Einsatz') + (j.closed ? ' (abgeschlossen)' : '') : 'Wird geladen …';
  if (!j) return;
  const s = FWNach.sum(j.nach);
  $('#eSum').textContent = (s.alle ? 'Alarmstufe: ' + s.alle : 'Keine Erhöhung') + (s.n ? ' · ' + s.n + ' nachalarmiert' : '');
  const jid = S.jid;
  FWNach.mount($('#box'), {
    nach: () => (S.jid === jid && S.meta && S.meta.nach) || {},
    mittel: () => (S.jid === jid && S.meta && S.meta.mittel) || {},
    put: p => F.setDoc(F.doc(fs, 'journale', jid), p, { merge: true }).catch(fail),
    entry: (text, prio) => { const now = Date.now(), id = uid(); F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', id), { id, t: now, text, src: 'alarmstufe', who: who(), dev: 'Alarmstufe', created: now, ...(prio ? { prio: true } : {}) }).catch(fail); },
    info: () => { const m = S.meta || {}, FW = fwRead(); return { bez: m.title || (FW && FW.bez) || '', adr: m.ort || (FW && FW.adr) || '', el: m.el || (FW && FW.el) || '' }; },
    who, may: () => FWNach.darf(), closed: () => !!(S.meta && S.meta.closed), msg,
    teilen: name => { location.href = FWNach.teilenHref(name); }
  });
  // Rückmeldungen auf «Einsatzdaten teilen»: aufgeboten → Auftrag erhalten → unterwegs (shared/fwrueck.js)
  if (window.FWRueck) FWRueck.start({ F, fs, fw: j.fw || 'fw-' + jid.slice(2), mittel: () => (S.jid === jid && S.meta && S.meta.mittel) || {},
    putMittel: p => F.setDoc(F.doc(fs, 'journale', jid), { mittel: p }, { merge: true }).catch(fail), may: () => FWNach.darf() && !j.closed,
    entry: (id, t, text, wer) => F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', id), { id, t, text, src: 'teilen', who: wer || 'Einsatzdaten teilen', dev: 'Alarmstufe', created: t }) });
}
addEventListener('fw-zugriff', render);
boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.NA_TEST = { S, render, VERSION };
