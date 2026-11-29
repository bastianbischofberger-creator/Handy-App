/* Einstellungen – Feuerwehr RTL. Grunddaten (Personen, Fahrzeuge, Geräte, Feuerwehr-Name) für alle Apps.
   Firestore: config/stammdaten (nur Konten). Siehe shared/fwstamm.js. */
const VERSION = '1.1.1';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
$('#grade').innerHTML = FWStamm.GRADE.map(g => `<option value="${g}">`).join('');

let F, fs, A, auth, D;
const EMPTY = () => ({ init: true, org: CFG.feuerwehr || '', personen: [], fahrzeuge: [], geraete: [] });
const S = { d: FWStamm.read() || EMPTY(), user: null, err: '', tab: 'personen', q: '', edit: null };
try { S.tab = localStorage.getItem('es-tab') || 'personen'; } catch (e) {}

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – mit dem richtigen Konto anmelden' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

function bootFail(e) {
  console.error('Firebase-Start fehlgeschlagen', e);
  const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
  msg(navigator.onLine ? 'Firebase lädt nicht (' + ((e && (e.code || e.message)) || 'unbekannt') + '). Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.');
}
addEventListener('online', () => { if (!F) location.reload(); });
async function boot() {
  render();
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.on ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (e) { fs = F.getFirestore(app); }
    D = F.doc(fs, 'config', 'stammdaten');
  } catch (e) { bootFail(e); return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

let started = false, migrating = false;
function start() {
  if (started) return; started = true;
  F.onSnapshot(D, { includeMetadataChanges: true }, d => {
    const v = d.exists() ? d.data() : null;
    // Erstes Öffnen: bestehende Listen aus ASÜ und Mehrfachereignissen einmalig übernehmen
    if ((!v || !v.init) && !d.metadata.fromCache && !migrating) { migrating = true; migrate(v); return; }
    if (!v || !v.init) return;
    S.d = { ...EMPTY(), ...v }; S.err = ''; FWStamm.write(S.d); sync(); render();
  }, fail);
}

/* ---------- Übernahme aus den Apps ---------- */
const FZ_RE = /\b(tlf|hlf|mtf?|kdo|elw|rw|adl|pio|pionier|fz|bus|unimog|anh|anhänger|fahrzeug|auto|wagen|lkw|pw)\b|fahrzeug/i;
async function collect(base) {
  const d = { ...EMPTY(), org: '', ...(base || {}), init: true };
  d.personen = [...(d.personen || [])]; d.fahrzeuge = [...(d.fahrzeuge || [])]; d.geraete = [...(d.geraete || [])];
  let asue = {}, mf = {};
  try { const x = await F.getDoc(F.doc(fs, 'config', 'settings')); if (x.exists()) asue = x.data(); } catch (e) {}
  try { const x = await F.getDoc(F.doc(fs, 'config', 'mf_settings')); if (x.exists()) mf = x.data(); } catch (e) {}
  const key = p => norm(p.vorname) + '|' + norm(p.name);
  const byKey = new Map(d.personen.map(p => [key(p), p])); let nP = 0, nM = 0;
  // Mehrfach zuerst (IDs bleiben gleich, damit laufende Ereignisse ihre Zuteilungen behalten)
  for (const p of (Array.isArray(mf.personal) ? mf.personal : [])) {
    if (p.muster || p.gast || !p.name) continue; const k = key(p), have = byKey.get(k);
    if (have) { if (!have.fkt && p.fkt) have.fkt = p.fkt; if (!have.grad && p.rang) have.grad = p.rang; continue; }
    const n = { id: p.id || uid('p'), vorname: p.vorname || '', name: p.name, grad: p.rang || '', fkt: p.fkt || '', nr: '' };
    d.personen.push(n); byKey.set(k, n); nP++;
  }
  for (const p of (Array.isArray(asue.personal) ? asue.personal : [])) {
    if (p.muster || !p.name) continue; const k = key(p), have = byKey.get(k);
    if (have) { if (!have.nr && p.nr) have.nr = p.nr; if (p.rang && (!have.grad || /^(soldat|uof|of)$/i.test(have.grad))) have.grad = p.rang; continue; }
    const n = { id: p.id || uid('p'), vorname: p.vorname || '', name: p.name, grad: p.rang || '', fkt: '', nr: p.nr || '' };
    d.personen.push(n); byKey.set(k, n); nP++;
  }
  const haveM = new Set([...d.fahrzeuge, ...d.geraete].map(m => norm(m.name)));
  for (const m of (Array.isArray(mf.mittel) ? mf.mittel : [])) {
    if (m.muster || !m.name || haveM.has(norm(m.name))) continue; haveM.add(norm(m.name));
    const n = { id: m.id || uid('m'), name: m.name, typ: m.gattung || '', info: m.info || '' };
    (FZ_RE.test(m.name + ' ' + (m.gattung || '') + ' ' + (m.info || '')) ? d.fahrzeuge : d.geraete).push(n); nM++;
  }
  for (const n of (Array.isArray(CFG.fahrzeuge) ? CFG.fahrzeuge : [])) if (!haveM.has(norm(n))) { haveM.add(norm(n)); d.fahrzeuge.push({ id: uid('m'), name: n, typ: '', info: '' }); nM++; }
  if (!d.org) d.org = mf.org || asue.org || CFG.feuerwehr || '';
  sortAll(d);
  return { d, nP, nM };
}
async function migrate(v) {
  const { d, nP, nM } = await collect(v);
  save(d, nP || nM ? `Übernommen: ${nP} Personen, ${nM} Fahrzeuge/Geräte aus den Apps` : '');
}
$('#bImp').onclick = async () => {
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  const { d, nP, nM } = await collect(S.d);
  if (!nP && !nM) return msg('Nichts Neues gefunden – alles ist schon hier.');
  save(d, `Übernommen: ${nP} Personen, ${nM} Fahrzeuge/Geräte`);
};

/* ---------- Speichern ---------- */
const cmp = (a, b) => a.localeCompare(b, 'de', { numeric: true });
function sortAll(d) {
  d.personen.sort((a, b) => cmp(a.name + ' ' + a.vorname, b.name + ' ' + b.vorname));
  d.fahrzeuge.sort((a, b) => cmp(a.name, b.name)); d.geraete.sort((a, b) => cmp(a.name, b.name));
}
function save(d, ok) {
  sortAll(d); d.init = true; d.upd = Date.now(); d.by = S.user ? S.user.email : '';
  S.d = d; FWStamm.write(d); render();
  F.setDoc(D, JSON.parse(JSON.stringify(d))).then(() => { if (S.err) { S.err = ''; sync(); } }, fail);
  if (ok) msg(ok);
}

/* ---------- Anzeige ---------- */
const TAB = {
  personen: { t: 'Personen', one: 'Person', info: 'Name, Grad und Funktion. Bitte keine Telefonnummern oder Adressen. Die Atemschutz-Nr. braucht die ASÜ für den QR-Code.' },
  fahrzeuge: { t: 'Fahrzeuge', one: 'Fahrzeug', info: 'Erscheinen bei den Mehrfachereignissen als Mittel, beim Einsatzleiter und als Vorschlag in der Schadenmeldung.' },
  geraete: { t: 'Geräte', one: 'Gerät', info: 'Z. B. Wassersauger, Tauchpumpe, Motorsäge, Notstromaggregat. Erscheinen bei den Mehrfachereignissen als Mittel.' }
};
function render() {
  const d = S.d;
  $('#cP').textContent = d.personen.length; $('#cF').textContent = d.fahrzeuge.length; $('#cG').textContent = d.geraete.length;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.t === S.tab);
  $('#pAllg').hidden = S.tab !== 'allg'; $('#pList').hidden = S.tab === 'allg';
  if (S.tab === 'allg') {
    const f = $('#fOrg'); if (document.activeElement !== f.elements.org) f.elements.org.value = d.org || '';
    const nM = ['personen', 'fahrzeuge', 'geraete'].reduce((n, k) => n + d[k].filter(x => x.muster).length, 0);
    $('#cM').textContent = nM ? `(${nM})` : ''; $('#bMusterDel').disabled = !nM;
    $('#meta').textContent = `Version ${VERSION}` + (d.upd ? ` · zuletzt geändert ${dt(d.upd)}${d.by ? ' von ' + d.by : ''}` : '') + (S.user ? ` · angemeldet als ${S.user.email}` : '');
    return;
  }
  const T = TAB[S.tab], l = d[S.tab] || [];
  $('#lTitle').textContent = T.t; $('#lInfo').textContent = T.info; $('#qBar').hidden = l.length < 8;
  const q = norm(S.q);
  const hit = x => !q || norm(Object.values(x).join(' ')).includes(q);
  const rows = l.filter(hit).map(x => S.tab === 'personen'
    ? `<li><span class="gr">${esc(x.grad || '')}</span><span class="tx"><b>${esc(x.name)} ${esc(x.vorname)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}${x.fkt || x.nr ? `<small>${esc([x.fkt, x.nr ? 'Atemschutz-Nr. ' + x.nr : ''].filter(Boolean).join(' · '))}</small>` : ''}</span><button type="button" data-e="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-d="${esc(x.id)}" aria-label="Löschen">✕</button></li>`
    : `<li><span class="tx"><b>${esc(x.name)}</b>${x.muster ? '<span class="mu">Muster</span>' : ''}${x.typ || x.info ? `<small>${esc([x.typ, x.info].filter(Boolean).join(' · '))}</small>` : ''}</span><button type="button" data-e="${esc(x.id)}">Bearbeiten</button><button type="button" class="danger" data-d="${esc(x.id)}" aria-label="Löschen">✕</button></li>`);
  $('#list').innerHTML = rows.join('') || `<li class="empty" style="justify-content:center">${l.length ? 'Nichts gefunden.' : `Noch keine ${T.t}. Mit «+ Hinzufügen» erfassen.`}</li>`;
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; S.tab = b.dataset.t; S.q = ''; $('#q').value = ''; try { localStorage.setItem('es-tab', S.tab); } catch (x) {} render(); });
$('#q').addEventListener('input', e => { S.q = e.target.value; render(); });
$('#fOrg').addEventListener('submit', e => { e.preventDefault(); const v = e.target.elements.org.value.trim(); if (!v) return; save({ ...S.d, org: v }, 'Gespeichert'); });

/* ---------- Bearbeiten ---------- */
function openEd(id) {
  const P = S.tab === 'personen', l = S.d[S.tab], x = l.find(y => y.id === id) || null, f = $('#fEd'); f.reset();
  S.edit = { tab: S.tab, id: x ? x.id : null };
  $('#edTitle').textContent = (x ? '' : 'Neu: ') + TAB[S.tab].one; $('#edP').hidden = !P; $('#edM').hidden = P; $('#edErr').textContent = '';
  if (x && P) for (const k of ['vorname', 'name', 'grad', 'nr', 'fkt']) f.elements[k].value = x[k] || '';
  if (x && !P) { f.elements.mname.value = x.name || ''; f.elements.typ.value = x.typ || ''; f.elements.info.value = x.info || ''; }
  $('#dEd').showModal(); setTimeout(() => (P ? f.elements.vorname : f.elements.mname).focus(), 50);
}
$('#bAdd').onclick = () => openEd(null);
$('#list').addEventListener('click', e => {
  const ed = e.target.closest('[data-e]'), dl = e.target.closest('[data-d]');
  if (ed) openEd(ed.dataset.e);
  if (dl) { const x = S.d[S.tab].find(y => y.id === dl.dataset.d); if (!x) return; const tab = S.tab;
    confirmBox(TAB[tab].one + ' löschen?', `«${S.tab === 'personen' ? x.name + ' ' + x.vorname : x.name}» wird in allen Apps entfernt.`, () => save({ ...S.d, [tab]: S.d[tab].filter(y => y.id !== x.id) }, 'Gelöscht')); }
});
$('#fEd').addEventListener('submit', e => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const f = e.target.elements, E = S.edit, P = E.tab === 'personen', l = S.d[E.tab].map(y => ({ ...y }));
  let o;
  if (P) {
    o = { vorname: f.vorname.value.trim(), name: f.name.value.trim(), grad: f.grad.value.trim(), nr: f.nr.value.trim(), fkt: f.fkt.value.trim() };
    if (!o.vorname || !o.name) { e.preventDefault(); $('#edErr').textContent = 'Vorname und Name sind nötig.'; return; }
    if (o.nr && l.some(y => y.nr === o.nr && y.id !== E.id)) { e.preventDefault(); $('#edErr').textContent = `Die Atemschutz-Nr. ${o.nr} ist schon vergeben.`; return; }
  } else {
    o = { name: f.mname.value.trim(), typ: f.typ.value.trim(), info: f.info.value.trim() };
    if (!o.name) { e.preventDefault(); $('#edErr').textContent = 'Bitte einen Namen eingeben.'; return; }
  }
  if (E.id) Object.assign(l.find(y => y.id === E.id) || {}, o, { muster: false }); else l.push({ id: uid(P ? 'p' : 'm'), ...o });
  if (!fs || !S.user) { e.preventDefault(); $('#edErr').textContent = 'Bitte zuerst anmelden.'; return; }
  save({ ...S.d, [E.tab]: l }, 'Gespeichert');
});
/* ---------- Musterdaten ---------- */
$('#bMuster').onclick = () => {
  if (!fs || !S.user) return msg('Bitte zuerst anmelden.');
  // Alte Muster-AdF ersetzen (bearbeitete sind keine Muster mehr und bleiben)
  const own = S.d.personen.filter(p => !p.muster);
  const key = p => norm(p.vorname) + '|' + norm(p.name), have = new Set(own.map(key)), ids = new Set(own.map(p => p.id)), nrs = new Set(own.map(p => p.nr).filter(Boolean));
  const add = FWStamm.musterPersonen().filter(p => !have.has(key(p))).map(p => ({ ...p, id: ids.has(p.id) ? uid('p') : p.id, nr: p.nr && nrs.has(p.nr) ? '' : p.nr }));
  if (!add.length) return msg('Nichts einzufügen.');
  save({ ...S.d, personen: [...own, ...add] }, `${add.length} Muster-AdF eingefügt`); S.tab = 'personen'; render();
};
$('#bMusterDel').onclick = () => confirmBox('Musterdaten löschen?', 'Alle mit «Muster» markierten Einträge werden in allen Apps entfernt. Eigene Einträge bleiben.', () => {
  const k = l => l.filter(x => !x.muster);
  save({ ...S.d, personen: k(S.d.personen), fahrzeuge: k(S.d.fahrzeuge), geraete: k(S.d.geraete) }, 'Musterdaten gelöscht');
});
function confirmBox(title, text, ok) { $('#cTitle').textContent = title; $('#cText').textContent = text; const d = $('#dC'); d.returnValue = ''; d.onclose = () => { if (d.returnValue === 'ok') ok(); }; d.showModal(); }

boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
