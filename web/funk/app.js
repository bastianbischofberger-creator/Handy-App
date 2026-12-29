/* Funkkanäle – Feuerwehr RTL (Bastian 2026-12-25: «eine weitere Kachel mit Funkkanälen. Dort will ich eintragen können,
   was für Funkkanäle wir zur Verfügung haben. Von Polycom und Florian-Funk. Weiteres kommt.»)
   Daten: config/funk über shared/fwfunk.js (gleiche Liste für spätere Nutzung in anderen Apps).
   Recht «bearbeiten» (Einstellungen › Rollen): eintragen, ändern, sortieren, löschen. Ohne Recht: nur ansehen. */
const VERSION = '1.0.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const FK = window.FWFunk;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Polycom und Florian-Funk';

let F, fs, A, auth;
const S = { user: null, err: '', d: FK.clean(FK.read()), srv: false, busy: false, edit: null };
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const darf = () => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('funk', 'bearbeiten'); } catch (e) { return true; } };

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; } else if (!S.srv) { c = 'warn'; t = 'Lädt …'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln prüfen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) {
    const el = $('#sync'); el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
    msg(navigator.onLine ? 'Firebase lädt nicht. Antippen lädt neu.' : 'Kein Internet. Beim ersten Öffnen braucht es Internet.'); render(); return;
  }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
addEventListener('online', () => { if (!F) location.reload(); });

let started = false, seeded = false;
function start() {
  if (started) return; started = true;
  FK.watch(F, fs, (d, srv) => { S.d = d; if (srv) { S.srv = true; S.err = ''; } sync(); demoSeed(); render(); }, fail);
}
// Demo-Modus (nur auf diesem Gerät): Musterkanäle, damit man die App ausprobieren kann
function demoSeed() {
  if (seeded || !(window.FWDemo && FWDemo.on) || !S.srv || FK.alle(S.d).length) return;
  seeded = true;
  FK.aendern(F, fs, d => { const m = FK.muster(); for (const n of FK.NETZE) d[n.k] = m[n.k]; }, 'Demo').catch(() => {});
}

/* ---------- Ansicht ---------- */
function render() {
  const edit = darf();
  document.body.classList.toggle('no-edit', !edit);
  $('#cols').innerHTML = FK.NETZE.map(n => {
    const l = FK.liste(S.d, n.k);
    const rows = l.map((c, i) => `<li data-n="${n.k}" data-id="${esc(c.id)}">
      <span class="kt"><b>${esc(c.name)}</b>${c.nr ? `<span class="nr">${esc(c.nr)}</span>` : ''}${c.muster ? '<span class="mu">Muster</span>' : ''}${c.zweck ? `<span class="z">${esc(c.zweck)}</span>` : ''}${c.bem ? `<small>${esc(c.bem)}</small>` : ''}</span>
      <span class="ka"><button type="button" data-a="up" aria-label="Nach oben"${i ? '' : ' disabled'}>▲</button><button type="button" data-a="dn" aria-label="Nach unten"${i < l.length - 1 ? '' : ' disabled'}>▼</button><button type="button" data-a="ed">Ändern</button></span></li>`).join('');
    return `<section class="card" data-n="${n.k}"><div class="ch"><h2>${esc(n.t)} <span class="n">${l.length || ''}</span><small>${esc(n.info)}</small></h2><button type="button" data-a="neu">＋ Kanal</button></div>
      ${rows ? `<ul class="kl">${rows}</ul>` : `<p class="empty">Noch keine ${esc(n.t)}-Kanäle eingetragen.${edit ? ' Mit «＋ Kanal» hinzufügen.' : ''}</p>`}</section>`;
  }).join('');
  const leer = !FK.alle(S.d).length;
  $('#hint').innerHTML = !S.user ? '' : !edit ? 'Nur ansehen: deine Rolle darf die Funkkanäle nicht ändern.'
    : leer ? 'Beispiele zum Ausprobieren gibt es unter <a href="../einstellungen/#muster">Einstellungen › Muster / Demo</a>.' : '';
}

/* ---------- Bearbeiten ---------- */
const bereit = () => {
  if (!S.user || !fs) { msg('Bitte zuerst anmelden.'); return false; }
  if (!darf()) { msg('Deine Rolle darf die Funkkanäle nicht ändern.'); return false; }
  if (!navigator.onLine) { msg('Ändern braucht Internet.'); return false; }
  if (!S.srv) { msg('Bitte kurz warten, die Liste wird noch vom Server geladen.'); return false; }
  if (S.busy) return false;
  return true;
};
async function aendern(fn, ok) {
  S.busy = true;
  try { await FK.aendern(F, fs, fn, who()); if (ok) msg(ok); return true; }
  catch (e) { if (e && e.message === 'weg') msg('Dieser Kanal wurde inzwischen gelöscht.'); else { fail(e); msg('Nicht gespeichert – bitte nochmals versuchen.'); } return false; }
  finally { S.busy = false; }
}
$('#cols').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const sec = b.closest('[data-n]'), k = sec.dataset.n, li = b.closest('li'), id = li && li.dataset.id;
  if (b.dataset.a === 'neu') return oeffnen(k, null);
  if (b.dataset.a === 'ed') return oeffnen(k, id);
  if (!bereit()) return;
  const dir = b.dataset.a === 'up' ? -1 : 1;
  aendern(d => { const l = d[k], i = l.findIndex(c => c.id === id), j = i + dir; if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; });
});
function oeffnen(k, id) {
  if (!darf()) return msg('Deine Rolle darf die Funkkanäle nicht ändern.');
  const c = id ? FK.liste(S.d, k).find(x => x.id === id) : null; if (id && !c) return;
  S.edit = { k, id };
  const f = $('#fK');
  $('#dT').textContent = (c ? 'Kanal ändern' : 'Neuer Kanal') + ' · ' + FK.netzName(k);
  f.name.value = c ? c.name : ''; f.nr.value = c ? c.nr || '' : ''; f.zweck.value = c ? c.zweck || '' : ''; f.bem.value = c ? c.bem || '' : '';
  $('#dDel').hidden = !c; $('#dErr').textContent = '';
  $('#dlg').showModal(); if (!c) setTimeout(() => f.name.focus(), 50);
}
$('#dCancel').onclick = () => $('#dlg').close();
$('#fK').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, E = S.edit; if (!E) return;
  const v = { name: f.name.value.trim(), nr: f.nr.value.trim(), zweck: f.zweck.value.trim(), bem: f.bem.value.trim() };
  if (!v.name) { $('#dErr').textContent = 'Bitte einen Namen eintragen.'; return; }
  if (FK.liste(S.d, E.k).some(c => c.id !== E.id && c.name.toLowerCase() === v.name.toLowerCase() && (c.nr || '') === v.nr)) { $('#dErr').textContent = 'Diesen Kanal gibt es schon.'; return; }
  if (!bereit()) return;
  const ok = await aendern(d => {
    const l = d[E.k];
    if (E.id) { const i = l.findIndex(c => c.id === E.id); if (i < 0) throw new Error('weg'); l[i] = { id: E.id, ...v }; }   // bearbeitet = kein Muster mehr
    else l.push({ id: uid(), ...v });
  }, E.id ? 'Kanal gespeichert' : `Kanal «${v.name}» hinzugefügt`);
  if (ok) $('#dlg').close();
});
$('#dDel').onclick = async () => {
  const E = S.edit; if (!E || !E.id) return;
  const c = FK.liste(S.d, E.k).find(x => x.id === E.id);
  if (!c || !confirm(`Kanal «${c.name}» löschen?`)) return;
  if (!bereit()) return;
  if (await aendern(d => { d[E.k] = d[E.k].filter(x => x.id !== E.id); }, `Kanal «${c.name}» gelöscht`)) $('#dlg').close();
};

render(); sync(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
console.info('Funkkanäle', VERSION);
