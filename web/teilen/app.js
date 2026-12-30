/* Einsatzdaten teilen – Feuerwehr RTL.
   Erstellt Freigaben (Firestore «sh_freigaben», ID = geheimer Schlüssel) mit ausgewählten Feldern.
   Live: Dieses Gerät liest laufend Einsatz (Startseite), Atemschutzüberwachung, Journal und Sperren und schreibt eine Kopie
   der gewählten Felder in die Freigabe. Momentaufnahme: einmalige Kopie. Empfänger: ansicht.html?k=… */
const VERSION = '1.5.3';
const CFG = window.SH_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dhm = t => { const d = new Date(t), n = new Date(); return (d.toDateString() === n.toDateString() ? '' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. `) + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const key = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 28); };
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
const fwRead = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const SAFE_MAX = 24 * 3600000;
// Geräte-Kennung: Live-Daten und «bis Einsatzende» verwaltet nur das Gerät, das die Freigabe erstellt hat
const DEV = (() => { try { let d = localStorage.getItem('sh-dev'); if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem('sh-dev', d); } return d; } catch (e) { return 'x'; } })(); // «bis Einsatzende» läuft spätestens nach 24 h ab

const FIELDS = FWTeilen.FIELDS; // Liste und Standard-Auswahl: shared/fwteilen.js, Standard änderbar in Einstellungen
const EMP = ['Kantonspolizei', 'Rettungsdienst', 'Nachbarfeuerwehr', 'Gemeinde', 'Chemiewehr'];
const BIS = [['ende', 'Einsatzende'], ['1', '1 Std.'], ['3', '3 Std.'], ['12', '12 Std.'], ['zeit', 'Uhrzeit …']];
let mode = 'live', bisSel = 'ende', fsel = new Set(FWTeilen.standard()), fselGeaendert = false;
// Empfänger aus Einstellungen › Grunddaten › Partner & Externe (mit Mailadresse); ohne Grunddaten die festen Vorschläge
const partner = () => { const d = window.FWStamm && FWStamm.read(); return FWStamm.active(d) ? FWStamm.partner(d).filter(x => x && x.name) : []; };
const partnerMail = name => { const x = partner().find(p => p.name === name); return x && x.mail ? x.mail : ''; };

/* ---------- Formular ---------- */
let qMail = () => {};
function renderForm() {
  qMail();
  const P = partner(), cur = $('#emp').value, chip = (n, m) => `<button type="button" data-e="${esc(n)}" class="${cur === n ? 'on' : ''}">${esc(n)}${m ? ' <small>✉</small>' : ''}</button>`;
  if (P.length) {
    const G = new Map(); for (const x of P) { const g = x.typ || 'Partner'; if (!G.has(g)) G.set(g, []); G.get(g).push(x); }
    $('#cEmp').innerHTML = [...G].map(([g, l]) => `<div class="grp">${esc(FWStamm.gruppeLabel(g))}</div><div class="chips">${l.map(x => chip(x.name, x.mail)).join('')}</div>`).join('');
  } else $('#cEmp').innerHTML = `<div class="chips">${EMP.map(e => chip(e)).join('')}</div>`;
  document.querySelectorAll('#cMode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
  $('#cF').innerHTML = FIELDS.map(([k, l]) => `<label><input type="checkbox" data-f="${k}"${fsel.has(k) ? ' checked' : ''}>${esc(l)}</label>`).join('');
  $('#cBis').innerHTML = BIS.map(([k, l]) => `<button type="button" data-b="${k}" class="${bisSel === k ? 'on' : ''}">${esc(l)}</button>`).join('');
  $('#bisZeit').hidden = bisSel !== 'zeit';
  $('#lLage').hidden = !fsel.has('lage'); $('#lTreff').hidden = !fsel.has('treff'); $('#lTel').hidden = !fsel.has('tel');
}
$('#cEmp').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) { $('#emp').value = b.dataset.e; $('#mail').value = partnerMail(b.dataset.e); renderForm(); } });
$('#emp').addEventListener('input', () => { const m = partnerMail($('#emp').value.trim()); if (m) $('#mail').value = m; renderForm(); });
$('#cMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { mode = b.dataset.m; renderForm(); } });
$('#cF').addEventListener('change', e => { const k = e.target.dataset.f; if (!k) return; fselGeaendert = true; e.target.checked ? fsel.add(k) : fsel.delete(k); if (k === 'jalle' && e.target.checked) fsel.delete('jprio'); if (k === 'jprio' && e.target.checked) fsel.delete('jalle'); renderForm(); });
$('#cBis').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) { bisSel = b.dataset.b; renderForm(); } });

/* ---------- Firebase ---------- */
let F, fs, A, auth, SH, appM, Au;
const S = { user: null, err: '', list: [], src: { asue: null, journal: [], sperren: [] } };
function sync() { const el = $('#sync'); let c = 'ok', t = 'Synchronisiert'; if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; } el.className = 'sync ' + c; el.textContent = t; }
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Regeln «Einsatzdaten teilen» veröffentlichen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };
async function boot() {
  try {
    [appM, Au, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    SH = F.collection(fs, 'sh_freigaben');
  } catch (e) { $('#sync').textContent = 'Keine Verbindung'; msg('Zum Teilen braucht es Internet.'); return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

/* ---------- Quellen (nur für Live und für die Momentaufnahme) ---------- */
let srcFw = null, unsub = [];
async function watchSources() {
  const FW = fwRead(); const k = FW ? 'fw-' + FW.t : null;
  if (k === srcFw) return; srcFw = k; unsub.forEach(u => u()); unsub = []; S.src = { asue: null, journal: [], sperren: S.src.sperren, lk: null, ap: null, mittel: null };
  rueckStart();
  if (!FW) return;
  // Lageskizze (Lagekarte), Absprachepunkte (Einsatzleiter) und Mittelübersicht (Journal-Dokument) – gleiche Dokumente wie im Einsatzleiter
  const jk = 'fw' + FW.t, soft = () => {};
  unsub.push(F.onSnapshot(F.doc(fs, 'lk_skizzen', jk), d => { let dr = null; try { dr = d.exists() ? JSON.parse(d.data().d) : null; } catch (e) {} S.src.lk = dr ? { dr, apT: d.data().apT || {} } : null; pushLive(); }, soft));
  unsub.push(F.onSnapshot(F.doc(fs, 'journale', jk, 'lage', 'ap'), d => { S.src.ap = d.exists() ? (d.data().p || null) : null; pushLive(); }, soft));
  unsub.push(F.onSnapshot(F.doc(fs, 'journale', jk), d => { S.src.mittel = d.exists() ? (d.data().mittel || {}) : {}; pushLive(); }, soft));
  // ASÜ: Einsatz mit gleichem Startseiten-Schlüssel
  try {
    const q = await F.getDocs(F.query(F.collection(fs, 'einsaetze'), F.where('fw', '==', k), F.limit(1)));
    if (!q.empty) { const eid = q.docs[0].id;
      unsub.push(F.onSnapshot(F.collection(fs, 'einsaetze', eid, 'teams'), s => { S.src.asue = s.docs.map(d => d.data()).filter(t => !t.hidden); pushLive(); }, () => {})); }
  } catch (e) {}
  // Journal (eigene Firebase-Instanz «journal», gleiche Anmeldung auf diesem Gerät)
  try {
    const japp = appM.getApps().find(x => x.name === 'journal') || appM.initializeApp(CFG.firebase, 'journal');
    const jauth = Au.getAuth(japp); await Au.setPersistence(jauth, Au.indexedDBLocalPersistence).catch(() => {});
    if (window.FWZugriff && FWZugriff.verbinden) await FWZugriff.verbinden(appM, Au).catch(() => {});
    const ju = await new Promise(r => { const u = Au.onAuthStateChanged(jauth, x => { u(); r(x); }); });
    if (ju && !ju.isAnonymous) {
      let jfs; try { jfs = (window.FWFs ? FWFs.init(F, japp) : F.initializeFirestore(japp, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { jfs = F.getFirestore(japp); }
      unsub.push(F.onSnapshot(F.collection(jfs, 'journale', 'fw' + FW.t, 'eintraege'), s => { S.src.journal = s.docs.map(d => d.data()).sort((a, b) => a.t - b.t); pushLive(); }, () => {}));
    } else S.src.journalHinweis = 'Journal auf diesem Gerät nicht angemeldet';
  } catch (e) {}
}
/* Rückmeldungen der Empfänger (shared/fwrueck.js): «Auftrag erhalten» und gemeldete Fahrzeuge – hier anzeigen und ins Journal */
function rueckStart() {
  if (!window.FWRueck) return;
  const FW = fwRead(), jk = FW ? 'fw' + FW.t : null;
  FWRueck.start({ F, fs, fw: FW ? 'fw-' + FW.t : null,
    entry: jk ? (id, t, text, wer) => F.setDoc(F.doc(fs, 'journale', jk, 'eintraege', id), { id, t, text, src: 'teilen', who: wer || 'Einsatzdaten teilen', dev: 'Einsatzdaten teilen', created: t }) : null });
}
if (window.FWRueck) FWRueck.onChange(() => renderList());
const rueckHtml = sh => {
  if (!window.FWRueck) return '';
  const D = FWRueck.data(), ok = D.ok.filter(x => x.k === sh.id).sort((a, b) => a.t - b.t), r = D.r.find(x => x.id === sh.id), f = sh.felder || [];
  const a = f.includes('ok') ? (ok.length ? `<span class="small rq ok">✓ ${esc(FWRueck.okTxt(ok.map(x => ({ name: x.name, t: x.t }))))}</span>` : '<span class="small rq">Auftrag noch nicht bestätigt</span>') : '';
  const b = f.includes('rueck') ? (r ? `<span class="small rq ok">Gemeldet ${hm(r.t)}: ${esc(FWRueck.meldTxt(r))}</span>` : '<span class="small mute">Noch keine Fahrzeugmeldung</span>') : '';
  return a + b;
};
let sperrUnsub = null;
function watchSperren() {
  if (sperrUnsub) return;
  sperrUnsub = (F.onSnapshot(F.doc(fs, 'config', 'routing'), d => {
    const v = d.exists() ? d.data() : {}, now = Date.now();
    S.src.sperren = (v.sperren || []).filter(s => { const a = s.von ? +new Date(s.von) : 0, b = s.bis ? +new Date(s.bis) : Infinity; return now >= a && now <= b; })
      .map(s => ({ name: s.name, grund: s.grund || '', bis: s.bis || '', pts: (s.pts || []).map(p => Array.isArray(p) ? { la: p[0], lo: p[1] } : p), uml: s.uml ? s.uml.map(p => Array.isArray(p) ? { la: p[0], lo: p[1] } : p) : null }));
    pushLive();
  }, () => {}));
}

/* ---------- Daten für eine Freigabe zusammenstellen (nur gewählte Felder) ---------- */
function build(sh) {
  const FW = fwRead(), f = new Set(sh.felder), d = {};
  if (FW && (!sh.fw || sh.fw === 'fw-' + FW.t)) {
    if (f.has('einsatz')) { d.einsatz = FW.bez; d.alarm = FW.t; }
    if (f.has('adresse')) d.adresse = FW.adr || '';
    if (f.has('karte') && FW.lat != null) { d.lat = FW.lat; d.lng = FW.lng; }
    if (f.has('el')) d.el = FW.el || '';
  }
  if (f.has('tel')) d.tel = sh.tel || '';
  if (f.has('lage')) d.lage = sh.lage || '';
  if (f.has('treff')) d.treff = sh.treff || '';
  if (f.has('jprio') || f.has('jalle')) d.journal = (S.src.journal || []).filter(e => f.has('jalle') || e.prio).slice(-40).map(e => ({ t: e.t, text: e.text, prio: !!e.prio, ...(e.prio && (e.pa === 'verm' || e.pa === 'gef') ? { pa: e.pa } : {}) }));
  if (f.has('asue') && S.src.asue) {
    const T = S.src.asue, inn = T.filter(t => t.status === 'innen' || t.status === 'rueckzug');
    d.asue = { innen: inn.length, total: T.length, notfall: inn.some(t => t.inNot), trupps: inn.map(t => ({ nr: t.nr, status: t.status === 'rueckzug' ? 'Rückzug' : 'im Einsatz', auftrag: [t.auftrag, t.zusatz].filter(Boolean).join(' – '), not: !!t.inNot })) };
  }
  if (f.has('sperren')) d.sperren = S.src.sperren || [];
  // Lageskizze und Absprachepunkte: Skizze + Angaben des Einsatzleiters zusammen (wie im Einsatzleiter)
  if ((f.has('skizze') || f.has('ap')) && window.LAGE_TYPEN && (S.src.lk || S.src.ap)) {
    const LT = LAGE_TYPEN, lk = S.src.lk, dr = JSON.parse(JSON.stringify(lk ? { symbols: lk.dr.symbols || [], lines: lk.dr.lines || [], circles: lk.dr.circles || [], measures: lk.dr.measures || [], pin: lk.dr.pin || null } : { symbols: [], lines: [] }));
    const apT = Object.assign({}, lk && lk.apT); if (S.src.ap) LT.applyAP(dr, S.src.ap, apT);
    if (f.has('skizze')) d.skizze = JSON.stringify(dr);
    if (f.has('ap')) d.ap = LT.SYMBOL_TYPES.map(t => {
      const e = S.src.ap && S.src.ap[t.id] && !S.src.ap[t.id].del ? S.src.ap[t.id] : null;
      if (t.id === 'rettungsachse') { const l = dr.lines.find(x => x.typeId === 'rettungsachse'); return l && l.points.length > 1 ? { id: t.id, pts: l.points.map(q => [q.latitude, q.longitude]), von: e && e.von || '', bis: e && e.bis || '' } : { id: t.id }; }
      const y = dr.symbols.find(x => x.typeId === t.id); if (!y || !y.coordinate) return { id: t.id };
      const ll = [y.coordinate.latitude, y.coordinate.longitude];
      return { id: t.id, ll, adr: e && e.lat === ll[0] && e.lng === ll[1] ? e.adr || '' : '' };
    });
  }
  // Mittel: nur was jetzt im Einsatz ist (Fahrzeugnamen, Anzahl AdF, Partner & Externe) – keine Personen, keine Zeiten
  if (f.has('mittel') && S.src.mittel) {
    const m = S.src.mittel, o = v => v && typeof v === 'object' ? v : {};
    d.mittel = { fz: Object.values(o(m.fz)).filter(x => x && x.ein && x.name).map(x => x.name).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })),
      adf: typeof m.adf === 'number' && m.adf >= 0 ? m.adf : null,
      ex: Object.values(o(m.ex)).filter(x => x && x.ein && !x.weg && x.name).map(x => ({ name: x.name, gruppe: x.gruppe || 'Partner', bem: x.bem || '' })) };
  }
  return d;
}
let liveT = null;
function pushLive() {
  clearTimeout(liveT);
  liveT = setTimeout(() => {
    const FW = fwRead();
    for (const sh of S.list.filter(x => x.aktiv && x.dev === DEV)) {
      // Einsatz auf der Startseite beendet oder gewechselt → Freigaben «bis Einsatzende» beenden
      if (sh.bisArt === 'ende' && sh.fw && (!FW || sh.fw !== 'fw-' + FW.t)) { F.updateDoc(F.doc(SH, sh.id), { aktiv: false, endGrund: 'Einsatz beendet', upd: Date.now() }).catch(fail); continue; }
      if (Date.now() > sh.bis || sh.mode !== 'live') continue;
      F.updateDoc(F.doc(SH, sh.id), { data: build(sh), upd: Date.now() }).catch(fail);
    }
  }, 2500);
}

/* ---------- Liste ---------- */
let started = false;
function start() {
  if (started) return; started = true;
  watchSources(); watchSperren();
  // Standard-Auswahl (Einstellungen) und Partner-Liste live mitlesen; schon von Hand geänderte Häkchen bleiben
  FWTeilen.watch(F, fs, felder => { if (!fselGeaendert) { fsel = new Set(felder); renderForm(); } });
  if (window.FWStamm) FWStamm.watch(F, fs, () => renderForm());
  F.onSnapshot(F.query(SH, F.where('aktiv', '==', true)), q => {
    S.list = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.art !== 'elw').sort((a, b) => b.created - a.created); S.err = ''; sync(); renderList(); renderEin();
  }, fail);
  setInterval(() => { watchSources(); pushLive(); renderList(); }, 30000); // Einsatzwechsel erkennen, Live auffrischen
  addEventListener('storage', e => { if (e.key === 'fw-einsatz') { renderEin(); watchSources(); pushLive(); } });
}
const url = id => new URL('ansicht.html?k=' + id, location.href).href;
function renderEin() {
  const FW = fwRead();
  $('#ein').innerHTML = FW ? `<span class="mute small">LAUFENDER EINSATZ (Startseite)</span><b>${esc(FW.bez)}</b><span class="mute">${esc(FW.adr || '')} · EL ${esc(FW.el || '–')} · seit ${hm(FW.t)}</span>`
    : '<b>Kein Einsatz eröffnet</b><span class="mute">Ohne Einsatz auf der Startseite können nur Freitext-Felder (Lagemeldung, Treffpunkt, Telefon) geteilt werden.</span>';
  const live = S.list.filter(x => x.mode === 'live' && x.dev === DEV && Date.now() < x.bis);
  $('#live').hidden = !live.length;
  $('#live').textContent = `Live-Übertragung läuft für ${live.length} Freigabe${live.length > 1 ? 'n' : ''}. Aktualisiert wird, solange diese Seite auf diesem Gerät geöffnet ist.`;
}
function renderList() {
  const now = Date.now();
  $('#list').innerHTML = S.list.length ? S.list.map(sh => { const abg = now > sh.bis;
    return `<li><div><span class="st${abg ? ' off' : ''}">${abg ? 'ABGELAUFEN' : sh.mode === 'live' ? 'LIVE' : 'MOMENTAUFNAHME'}</span><b>${esc(sh.emp)}</b></div>
      <span class="mute small">${sh.felder.map(k => (FIELDS.find(f => f[0] === k) || [, k])[1]).join(' · ')}</span>
      <span class="small">Gültig bis ${sh.bisArt === 'ende' ? 'Einsatzende (spätestens ' + dhm(sh.bis) + ')' : dhm(sh.bis)} · Stand ${sh.upd ? hm(sh.upd) : '–'}</span>
      ${rueckHtml(sh)}${sh.dev !== DEV ? '<span class="small mute">Erstellt auf einem anderen Gerät – Live-Daten kommen von dort.</span>' : ''}${fsLage(sh)}
      <div class="btns"><button type="button" data-q="${sh.id}">QR / Link</button>${sh.mode === 'live' && sh.dev === DEV ? `<button type="button" data-l="${sh.id}">Lagemeldung ändern</button>` : ''}<button type="button" class="danger" data-x="${sh.id}">Beenden</button></div></li>`; }).join('')
    : '<li class="mute">Keine aktiven Freigaben.</li>';
}
const fsLage = sh => sh.felder.includes('lage') && sh.lage ? `<span class="small">Lage: ${esc(sh.lage)}</span>` : '';
$('#list').addEventListener('click', async e => {
  const q = e.target.closest('[data-q]'), l = e.target.closest('[data-l]'), x = e.target.closest('[data-x]');
  if (q) { const sh = S.list.find(s => s.id === q.dataset.q); if (sh) showQr(sh); }
  if (l) { const sh = S.list.find(s => s.id === l.dataset.l); if (!sh) return; const t = prompt('Lagemeldung', sh.lage || ''); if (t == null) return; sh.lage = t.trim();
    F.updateDoc(F.doc(SH, sh.id), { lage: sh.lage, data: build(sh), upd: Date.now() }).then(() => msg('Lagemeldung geteilt')).catch(fail); }
  if (x) { const sh = S.list.find(s => s.id === x.dataset.x); if (sh && confirm(`Freigabe für «${sh.emp}» beenden? Der Link funktioniert danach nicht mehr.`)) F.updateDoc(F.doc(SH, sh.id), { aktiv: false, endGrund: 'Manuell beendet', upd: Date.now() }).catch(fail); }
});

/* ---------- Neue Freigabe ---------- */
$('#bNew').onclick = async () => {
  $('#fErr').textContent = '';
  if (!S.user) return msg('Zuerst anmelden');
  const emp = $('#emp').value.trim(); if (!emp) { $('#fErr').textContent = 'Empfänger fehlt.'; return; }
  if (!fsel.size) { $('#fErr').textContent = 'Mindestens ein Feld auswählen.'; return; }
  const FW = fwRead(), now = Date.now();
  if (bisSel === 'ende' && !FW) { $('#fErr').textContent = '«Einsatzende» geht nur mit einem eröffneten Einsatz auf der Startseite.'; return; }
  let bis;
  if (bisSel === 'ende') bis = now + SAFE_MAX;
  else if (bisSel === 'zeit') { const v = $('#bisZeit').value; if (!v) { $('#fErr').textContent = 'Uhrzeit wählen.'; return; } const [h, m] = v.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (+d <= now) d.setDate(d.getDate() + 1); bis = +d; }
  else bis = now + (+bisSel) * 3600000;
  const sh = { emp, mode, felder: [...fsel], bisArt: bisSel, bis, aktiv: true, created: now, upd: now, by: S.user.email, fw: FW ? 'fw-' + FW.t : null,
    lage: $('#lage').value.trim(), treff: $('#treff').value.trim(), tel: $('#tel').value.trim(), dev: DEV,
    rechte: { ...(fsel.has('ok') ? { ok: true } : {}), ...(fsel.has('rueck') ? { rueck: true } : {}) } }; // Empfänger sehen nur an; einzig «Auftrag erhalten» und Fahrzeugmeldung (eigene Sammlungen)
  const mail = $('#mail').value.trim(); if (mail && !FWTeilen.mailOk(mail)) { $('#fErr').textContent = 'Die Mailadresse stimmt nicht (z. B. name@feuerwehr.ch).'; return; }
  if (mail) sh.mail = mail;
  sh.data = build(sh);
  const id = key();
  try { $('#bNew').disabled = true; await F.setDoc(F.doc(SH, id), sh); showQr({ id, ...sh });
    // Journal (Bastian 2026-12-25): mit wem geteilt wurde
    if (FW) F.setDoc(F.doc(fs, 'journale', 'fw' + FW.t, 'eintraege', 'sh-' + id), { id: 'sh-' + id, t: now, text: `Einsatzdaten geteilt mit ${emp}${sh.felder.includes('ok') ? ' (Empfang bestätigen lassen)' : ''}`, src: 'teilen', who: who(), dev: 'Einsatzdaten teilen', created: now }).catch(() => {}); $('#lage').value = ''; fselGeaendert = false; fsel = new Set(FWTeilen.standard()); renderForm(); }
  catch (e2) { fail(e2); $('#fErr').textContent = S.err; }
  $('#bNew').disabled = false;
};

/* ---------- QR ---------- */
let qrSh = null;
function showQr(sh) {
  qrSh = sh; const u = url(sh.id);
  $('#qT').textContent = 'Freigabe: ' + sh.emp;
  const q = window.qrcode(0, 'M'); q.addData(u); q.make(); $('#qr').innerHTML = q.createSvgTag(6, 2);
  $('#qL').textContent = u; $('#qShare').hidden = !navigator.share; $('#dQr').showModal();
}
$('#qClose').onclick = () => $('#dQr').close();
$('#qCopy').onclick = async () => { try { await navigator.clipboard.writeText(url(qrSh.id)); msg('Link kopiert'); } catch (e) { msg('Kopieren nicht möglich'); } };
$('#qMail').onclick = () => {
  const sh = qrSh, kurz = window.FWPlattform ? FWPlattform.kurz() : 'FW RTL', FW = fwRead();
  const bis = sh.bisArt === 'ende' ? 'bis Einsatzende (spätestens ' + dhm(sh.bis) + ')' : 'bis ' + dhm(sh.bis);
  const subj = `Einsatzdaten ${kurz}${FW && FW.bez ? ': ' + FW.bez : ''}`;
  const body = [`Hallo ${sh.emp}`, '', `Hier sind unsere aktuellen Einsatzdaten${FW && FW.adr ? ' (' + FW.adr + ')' : ''}:`, url(sh.id), '',
    ...(sh.felder.includes('ok') || sh.felder.includes('rueck') ? [[sh.felder.includes('ok') ? 'Bitte im Link zuoberst «Auftrag erhalten» bestätigen' : '', sh.felder.includes('rueck') ? 'melden, mit welchen Fahrzeugen ihr anrückt' : ''].filter(Boolean).join(' und ') + '.', ''] : []),
    `Der Link gilt ${bis}.`, sh.mode === 'live' ? 'Die Daten werden laufend aktualisiert, die Seite einfach offen lassen oder neu laden.' : 'Es ist eine Momentaufnahme.', '',
    'Freundliche Grüsse', kurz].join('\n');
  const an = sh.mail || partnerMail(sh.emp);
  location.href = 'mailto:' + (FWTeilen.mailOk(an) ? encodeURIComponent(an.trim()).replace(/%40/g, '@') : '') + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
};
$('#qShare').onclick = () => navigator.share({ title: 'Einsatzdaten ' + (window.FWPlattform ? FWPlattform.kurz() : 'FW RTL'), text: `Einsatzdaten für ${qrSh.emp}`, url: url(qrSh.id) }).catch(() => {});

/* Aus «Alarmstufe / Nachaufgebot»: ?emp=<Name> setzt den Empfänger (und seine Mailadresse aus Partner & Externe).
   Die Standard-Auswahl aus den Einstellungen bleibt angehakt; Empfänger sehen immer nur an. */
const Q = new URLSearchParams(location.search), qEmp = (Q.get('emp') || '').trim().slice(0, 80);
if (qEmp) {
  $('#emp').value = qEmp;
  qMail = () => { if (!$('#mail').value && $('#emp').value.trim() === qEmp) { const m = partnerMail(qEmp); if (m) $('#mail').value = m; } };   // auch wenn die Grunddaten erst später kommen (renderForm)
  const h = $('#nachH'); h.hidden = false;
  h.textContent = Q.get('von') === 'alarmstufe' ? `Nachaufgebot: Empfänger «${qEmp}» ist eingesetzt. Auswahl prüfen, dann «Freigabe erstellen». ${qEmp} kann die Daten nur ansehen.` : `Empfänger «${qEmp}» ist eingesetzt.`;
}
renderForm(); renderEin(); renderList(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.SH_VERSION = VERSION;
