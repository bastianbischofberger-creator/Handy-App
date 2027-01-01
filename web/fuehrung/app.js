/* Führungsstruktur – Feuerwehr RTL (Bastian 2026-12-22: «Führungswechsel / Aufbauorganisationsänderung, vorerst eine neue App»).
   Gesamteinsatzleiter > Bereichsleiter Feuerwehr (+ Stv, daneben BL Polizei / Sanität) > Abschnitte mit Abschnittsoffizier und Stv.
   Daten im Einsatzjournal-Dokument journale/{Journal-ID}.fuehrung (Baustein shared/fwfuehrung.js), damit Einsatzleiter,
   Journal und Rollen später daran anschliessen können. Journaleintrag beim Speichern mit «gilt ab» (Bastian 2026-12-23).
   Einsatz: der aktive Einsatz dieses Geräts (Startseite / Einsatzleiter, Journal «fw<Zeit>»), ohne aktiven Einsatz ein Hinweis (keine eigene Einsatzwahl, der Einsatzleiter gibt den Einsatz vor). */
const VERSION = '1.5.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Wer führt im Einsatz';

let F, fs, A, auth;
const S = { user: null, err: '', jid: null, meta: null, list: [], wahl: false };
const subs = {}; const unsub = k => { if (subs[k]) { subs[k](); delete subs[k]; } };
const KEY = 'fuehrung-cur';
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
  S.jid = id; S.meta = null; if (window.FWFuehrung) FWFuehrung.reset(); try { localStorage.setItem(KEY, id); } catch (e) {}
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
function render() {
  if (!S.jid || S.wahl) return;
  const j = S.meta;
  $('#eBar').hidden = false; $('#box').hidden = !j;
  $('#eT').textContent = j ? (j.title || 'Einsatz') + (j.closed ? ' (abgeschlossen)' : '') : 'Wird geladen …';
  if (!j) return;
  const f = FWFuehrung.clean(j.fuehrung);
  $('#eSum').textContent = f.aktiv ? FWFuehrung.kurz(f) : 'Führung mit Einsatzleiter · Einsatzleiter ' + (j.el || '–');
  fktStart();
  if (FWFuehrung.editing()) return;   // während «Ändern» nichts neu aufbauen (sonst springt die Eingabe)
  FWFuehrung.mount($('#box'), {
    get: () => (S.meta && S.meta.fuehrung) || {},
    put: p => F.setDoc(F.doc(fs, 'journale', S.jid), { fuehrung: p }, { merge: true }).catch(fail),
    entry: text => { const jid = S.jid, now = Date.now(), id = uid(); F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', id), { id, t: now, text, src: 'fuehrung', who: who(), dev: 'Führungsstruktur', created: now }).catch(fail); },
    pdf: x => pdfMachen(x), fkt: FK,
    nach: () => (S.meta && S.meta.nach) || {}, org: () => (window.FWPlattform && FWPlattform.kurz && FWPlattform.kurz()) || '',
    el: () => (S.meta && S.meta.el) || '', who, may: () => FWFuehrung.darf(), closed: () => !!(S.meta && S.meta.closed), msg });
}
addEventListener('fw-zugriff', render);

/* Kachel «Führung mit Einsatzleiter» (Bastian 2027-01-01): Namen zu den Funktionen genau gespiegelt mit dem Feld «Namen zu Funktionen»
   (Einsatzleiter/FU). Der Baustein shared/fwfkt.js läuft unsichtbar mit und speichert wie dort (journale/{id}.fktNamen, Name EL →
   Einsatzleiter des Einsatzes, Atemschutz-Namen → Atemschutz-App). */
let FK = null, FKkey = null, FWt = 0;
function fktStart() {
  if (!window.FWFkt || !S.jid || !F) return;
  if (!FK) {
    const hid = document.createElement('div'); hid.hidden = true; document.body.appendChild(hid);
    FK = FWFkt.mount(hid, { F, fs, onEl: elSetzen, onAtem: atemSetzen,
      onChange: () => { if (window.FWFuehrung && !FWFuehrung.editing() && S.meta && !FWFuehrung.clean(S.meta.fuehrung).aktiv) FWFuehrung.render(); } });
  }
  const zu = !!(S.meta && S.meta.closed);
  if (FKkey !== S.jid) {
    FKkey = S.jid; FWt = +String(S.jid).replace(/^fw/, '') || 0;
    unsub('asue'); FK.setAtem(null);
    subs.asue = F.onSnapshot(F.query(F.collection(fs, 'einsaetze'), F.where('fw', '==', 'fw-' + FWt), F.limit(1)), q => {
      const d = q.docs[0]; S.asue = d ? { id: d.id, ...d.data() } : null; if (FK) FK.setAtem(S.asue);
    }, soft);
  }
  FK.setKey(S.jid, (S.meta && S.meta.start) || FWt, zu);
}
function elSetzen(n, vorher) {
  const j = S.meta; if (!j || !n || n === j.el || (window.FWDemo && FWDemo.on)) return;
  const alt = vorher || j.el || '', FW = fwRead(), eid = FW && 'fw' + FW.t === S.jid && FW.el_id ? FW.el_id : S.jid;
  F.updateDoc(F.doc(fs, 'el_einsaetze', eid), { el: n, upd: Date.now() }).catch(soft);
  F.setDoc(F.doc(fs, 'journale', S.jid), { el: n }, { merge: true }).catch(fail);
  if (alt && alt !== n) { const now = Date.now(), id = uid(); F.setDoc(F.doc(fs, 'journale', S.jid, 'eintraege', id), { id, t: now, text: `Einsatzleitung: ${n} übernimmt von ${alt}`, src: 'text', who: who(), dev: 'Führungsstruktur', created: now }).catch(fail); }
}
function atemSetzen(feld, n) {
  if (!S.asue || !S.asue.id || (window.FWDemo && FWDemo.on) || S.asue[feld] === n) return;
  F.setDoc(F.doc(fs, 'einsaetze', S.asue.id), { [feld]: n }, { merge: true }).catch(soft);
}

/* Organigramm als PDF (A4 quer): herunterladen, teilen, drucken */
const JSPDF = '../journal/vendor/jspdf.umd.min.js';
const loadPdf = () => window.jspdf ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = JSPDF; sc.onload = ok; sc.onerror = () => no(new Error('PDF-Modul nicht geladen')); document.head.appendChild(sc); });
const slug = t => String(t || 'Einsatz').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'Einsatz';
/* Drucken (Bastian 2027-01-01 «Druckfunktion mit Formatwahl und welches Organigramm»): Organigramm wählen (Führung mit Einsatzleiter
   oder Bereichsleitung und Abschnitte, dort jede Fassung), Format A4 / A3 / A1 quer → PDF ansehen, teilen, drucken.
   Vorausgewählt: was gerade gilt, A4. Gleiches PDF wie im Einsatzarchiv. */
$('#bPdf').onclick = () => {
  const j = S.meta; if (!j) return; loadPdf().catch(() => {});
  const f = FWFuehrung.clean(j.fuehrung), FL = FWFuehrung.fassungen(j.fuehrung).filter(x => x.aktiv), wahl = [{ v: 'k1', t: 'Führung mit Einsatzleiter', s: 'Einsatzleitung, Stab, Verantwortungsbereiche, Atemschutz' }];
  if (FL.length) FL.slice().reverse().forEach((x, i) => wahl.push({ v: 'f' + x.nr, t: 'Bereichsleitung und Abschnitte · Fassung ' + x.nr, s: 'gilt ab ' + hm(x.gilt || x.seit || x.upd) + (i === 0 && f.aktiv ? ' · gilt jetzt' : '') }));
  else if (f.aktiv) wahl.push({ v: 'k2', t: 'Bereichsleitung und Abschnitte', s: 'gilt jetzt' });
  const vor = f.aktiv ? wahl[1].v : 'k1';
  const d = document.createElement('dialog'); d.id = 'dDruck';
  d.innerHTML = `<form method="dialog"><h2>Drucken</h2><h3>WELCHES ORGANIGRAMM?</h3><div class="wl">${wahl.map(w => `<label><input type="radio" name="o" value="${w.v}"${w.v === vor ? ' checked' : ''}><span>${esc(w.t)}<small>${esc(w.s)}</small></span></label>`).join('')}</div>
    <h3>FORMAT (QUER)</h3><div class="fm">${['A4', 'A3', 'A1'].map((x, i) => `<label><input type="radio" name="f" value="${x.toLowerCase()}"${i ? '' : ' checked'}>${x}</label>`).join('')}</div>
    <div class="bt"><button type="button" data-x>Abbrechen</button><button type="submit" class="pri">PDF erstellen</button></div></form>`;
  const zu = () => { d.close(); d.remove(); };
  d.querySelector('[data-x]').onclick = zu; d.addEventListener('cancel', e => { e.preventDefault(); zu(); });
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const fd = new FormData(e.target), o = fd.get('o'), fm = fd.get('f') || 'a4'; zu();
    if (o === 'k1') pdfMachen(null, fm, true); else if (o === 'k2') pdfMachen(j.fuehrung, fm); else pdfMachen(FL.find(x => 'f' + x.nr === o) || j.fuehrung, fm); };
  document.body.appendChild(d); d.showModal();
};
async function pdfMachen(f, fmt, k1) {
  const j = S.meta; if (!j) return;
  try {
    await loadPdf();
    const meta = { title: j.title, ort: j.ort, org: window.FWPlattform ? FWPlattform.kurz() : '', format: fmt || 'a4' };
    const buf = k1 ? FWFuehrung.pdf1(j, meta, FWFuehrung.liste1()) : FWFuehrung.pdf(f, meta);
    const blob = new Blob([buf], { type: 'application/pdf' }), d = new Date(), name = `Fuehrungsstruktur${k1 ? '_Einsatzleiter' : f && f.nr ? '_Fassung' + f.nr : ''}_${String(fmt || 'a4').toUpperCase()}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}_${slug(j.title)}.pdf`;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) { msg('PDF ging nicht: ' + (e && e.message)); }
}

boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.FO_TEST = { S, render, VERSION };
