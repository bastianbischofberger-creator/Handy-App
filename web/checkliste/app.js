/* Checklisten – Feuerwehr RTL. Vorlagen (Firestore «cl_vorlagen», nur Konten) für die Kachel «Einsatzleiter».
   Jede Vorlage hat Auslöser (Stichworte / Alarmstufen): passt die Alarmmeldung, erscheint die Checkliste beim Einsatzleiter. */
const VERSION = '1.5.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'cl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);

let F, fs, A, auth, C;
const S = { list: FWCL.readCache() || [], sel: null, user: null, err: '', auf: true, prio: 2, dirty: false };
function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln «Checklisten» veröffentlichen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

/* Firebase lädt nicht (kein Netz, Zwischenspeicher veraltet …): echten Grund zeigen, antippen = neu laden */
function bootFail(e) {
  console.error('Firebase-Start fehlgeschlagen', e);
  const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
  el.title = 'Antippen: neu laden';
  msg(navigator.onLine ? 'Firebase lädt nicht (' + ((e && (e.code || e.message)) || 'unbekannt') + '). Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.');
}
addEventListener('online', () => { if (!F) location.reload(); });
async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    C = F.collection(fs, 'cl_vorlagen');
  } catch (e) { bootFail(e); renderList(); return; }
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
  F.onSnapshot(C, { includeMetadataChanges: true }, q => {
    // Muster-Checklisten gibt es nur noch in Einstellungen › Muster / Demo (keine automatischen Standardvorlagen mehr)
    S.list = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.prio || 2) - (b.prio || 2) || a.name.localeCompare(b.name, 'de'));
    S.err = ''; sync(); FWCL.writeCache(S.list); renderList(); test();
    if (!q.metadata.fromCache && may()) FWCL.seed(F, fs, S.list, S.user.email);   // GAMS einmal als echte Checkliste anlegen
    if (!S.sel && S.list.length) select(S.list[0].id);
  }, fail);
}
/* ---------- Liste ---------- */
function renderList() {
  $('#list').innerHTML = S.list.map(c => { const it = FWCL.items(c.text), pf = it.filter(i => i.pflicht).length;
    return `<li><button type="button" data-id="${c.id}" class="${S.sel === c.id ? 'sel' : ''}"><span><b>${esc(c.name)}</b>${c.muster === true ? '<span class="mu">Muster</span>' : ''}<small>${it.length} Punkte${pf ? ' · ' + pf + ' Pflicht' : ''}${c.trig ? ' · bei: ' + esc(FWMatch.tokens(c.trig).slice(0, 4).join(', ')) : ' · ohne Auslöser'}</small></span>${FWCL.auf(c) ? '<span class="pr a1">Direkt</span>' : '<span class="pr a0">Auswahl</span>'}</button></li>`; }).join('')
    || '<li class="empty">Noch keine Checklisten. Mit «+ Neue Checkliste» eine eigene erstellen, oder Muster-Checklisten (Brand, BMA, Strassenrettung) einfügen unter <a href="../einstellungen/">Einstellungen › Muster / Demo</a>.</li>';
}
$('#list').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) select(b.dataset.id); });

/* ---------- Bearbeiten ---------- */
const f = $('#fEd');
// Recht «bearbeiten» (Einstellungen › Rollen): ohne Recht nur ansehen und Zuordnung testen
const may = () => { try { return !window.FWZugriff || FWZugriff.darf('checkliste', 'bearbeiten'); } catch (e) { return true; } };
function rechte() {
  const ok = may();
  for (const el of f.elements) if (el.tagName !== 'BUTTON' || el.closest('#cPr')) el.disabled = !ok;
  $('#bNew').hidden = !ok; $('#bSave').hidden = !ok; $('#bCancel').hidden = !ok; $('#ins').hidden = !ok; if (!ok) $('#bDel').hidden = true;
  $('#nurSehen').hidden = ok;
}
addEventListener('fw-zugriff', () => { rechte(); });
function select(id) {
  if (S.dirty && !confirm('Änderungen verwerfen?')) return;
  S.sel = id; const c = S.list.find(x => x.id === id) || { name: '', trig: '', text: '', prio: 2 };
  f.elements.name.value = c.name || ''; f.elements.trig.value = c.trig || ''; f.elements.text.value = c.text || ''; S.prio = c.prio || 2; S.auf = FWCL.auf(c);
  $('#bDel').hidden = !may() || !S.list.some(x => x.id === id); $('#fErr').textContent = ''; S.dirty = false;
  renderPr(); preview(); renderList();
}
function renderPr() { document.querySelectorAll('#cPr button').forEach(b => b.classList.toggle('on', (b.dataset.a === '1') === S.auf)); }
$('#cPr').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { S.auf = b.dataset.a === '1'; S.dirty = true; renderPr(); } });
function preview() {
  const secs = FWCL.parse(f.elements.text.value);
  $('#pv').innerHTML = secs.map(s => `${s.title ? `<h4>${esc(s.title)}</h4>` : ''}${FWCL.note(s, esc)}<ul>${s.items.map(i => `<li class="${i.pflicht ? 'pf' : ''}">${esc(i.text)}${FWCL.note(i, esc)}</li>`).join('')}</ul>`).join('') || '<p class="mute">Noch keine Punkte.</p>';
}
f.addEventListener('input', () => { S.dirty = true; preview(); });

/* Knöpfe «+ Titel / + Punkt / + Pflichtpunkt»: neue Zeile nach der aktuellen (leere Zeile wird übernommen) */
$('#ins').addEventListener('pointerdown', e => { if (e.target.closest('[data-ins]')) e.preventDefault(); });  // Textfeld behält Fokus
$('#ins').addEventListener('click', e => {
  const b = e.target.closest('[data-ins]'); if (!b || !may()) return;
  const ta = f.elements.text, v = ta.value, pre = b.dataset.ins;
  const pos = document.activeElement === ta ? ta.selectionEnd : v.length;
  const ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos) < 0 ? v.length : v.indexOf('\n', pos);
  let nv, cur;
  if (!v.slice(ls, le).trim()) { nv = v.slice(0, ls) + pre + v.slice(le); cur = ls + pre.length; }
  else { const add = (pre === '# ' ? '\n\n' : '\n') + pre; nv = v.slice(0, le) + add + v.slice(le); cur = le + add.length; }
  ta.value = nv; ta.focus(); ta.setSelectionRange(cur, cur);
  S.dirty = true; preview();
});
/* Abbrechen: Änderungen verwerfen, gespeicherten Stand wieder zeigen (neue, ungespeicherte Liste → erste Liste) */
$('#bCancel').onclick = () => {
  if (S.dirty && !confirm('Änderungen verwerfen?')) return;
  S.dirty = false;
  const da = S.list.some(x => x.id === S.sel);
  select(da ? S.sel : (S.list[0] ? S.list[0].id : uid()));
  msg('Abgebrochen');
};
$('#bNew').onclick = () => { if (!may()) return; if (S.dirty && !confirm('Änderungen verwerfen?')) return; S.dirty = false; select(uid()); f.elements.name.focus(); };
f.addEventListener('submit', e => {
  e.preventDefault(); if (!S.user) return msg('Bitte anmelden.'); if (!may()) return msg('Keine Berechtigung zum Bearbeiten.');
  const name = f.elements.name.value.trim(), text = f.elements.text.value.trim();
  if (!name) { $('#fErr').textContent = 'Name fehlt.'; return; }
  if (!FWCL.items(text).length) { $('#fErr').textContent = 'Mindestens ein Punkt nötig.'; return; }
  // Ohne «muster»: eine bearbeitete Muster-Checkliste gilt als eigene und bleibt beim Löschen der Muster
  const data = { name, trig: f.elements.trig.value.trim(), text, auf: S.auf, prio: S.prio, upd: Date.now(), by: S.user.email };
  F.setDoc(F.doc(C, S.sel), data).then(() => msg('Gespeichert ✓'), fail);
  S.dirty = false; $('#fErr').textContent = ''; $('#bDel').hidden = false;
});
$('#bDel').onclick = () => {
  if (!may()) return;
  const c = S.list.find(x => x.id === S.sel); if (!c || !confirm(`Checkliste «${c.name}» löschen?`)) return;
  F.deleteDoc(F.doc(C, c.id)).then(() => msg('Gelöscht'), fail); S.dirty = false; S.sel = null;
};

/* ---------- Zuordnung testen ---------- */
function test() {
  const t = $('#tTxt').value.trim(), el = $('#tHits');
  if (!t) { el.innerHTML = '<span class="mute" style="background:none;color:var(--mute);padding:0;font-weight:500">Erscheint in der Kachel «Einsatzleiter» …</span>'; return; }
  const h = FWCL.match(S.list, { bez: t });
  el.innerHTML = h.length ? h.map(x => FWCL.auf(x.c) ? `<span title="Treffer: ${esc(x.kw.join(', '))}">${esc(x.c.name)} · öffnet direkt</span>` : `<span class="aw" title="Treffer: ${esc(x.kw.join(', '))}">${esc(x.c.name)} · nur in der Auswahl</span>`).join('') : '<span style="background:var(--warn);color:#1a1a1a">Keine Checkliste passt</span>';
}
$('#tTxt').addEventListener('input', test);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
renderList(); if (S.list.length) select(S.list[0].id); else select(uid());
rechte();
boot();
window.CL_VERSION = VERSION;
