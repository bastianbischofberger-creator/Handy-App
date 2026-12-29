/* Einsatzdisplay ELW – Feuerwehr RTL (Bastian 2026-12-22): hier wird eingestellt, was der Bildschirm (TV) im ELW zeigt.
   Der TV öffnet einfach den festen Link (anzeige.html?k=…), ohne Anmeldung. Änderungen erscheinen sofort.
   Speicher und Ablauf: shared/fwelw.js. Diese Seite schickt die Daten auch selbst an den Bildschirm, solange sie offen ist
   (wie der Einsatzleiter). */
const VERSION = '1.2.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => { const d = new Date(t), n = new Date(); return (d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '. ') + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
const EL = window.FWElw;

let F, fs, A, auth, SND = null;
const S = { user: null, err: '', st: null, felder: null, saveT: null };
function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
$('#sync').addEventListener('click', () => { if (!F) return location.reload(); if (S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Konto prüfen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); sync(); msg(S.err); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
  } catch (e) { $('#sync').className = 'sync err'; $('#sync').textContent = 'Keine Verbindung – antippen'; return; }
  A.onAuthStateChanged(auth, u => { S.user = u && !u.isAnonymous ? u : null; $('#login').hidden = !!S.user; sync(); if (S.user) start(); });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

function start() {
  if (SND) return;
  SND = EL.sender({ F, fs, onState: st => { S.st = st; if (st.err === 'permission-denied') fail({ code: st.err }); render(); } });
}

/* ---------- Anzeige der Einstellungen ---------- */
const cfg = () => (S.st && S.st.cfg) || null;
function aktFelder() { const c = cfg(); if (S.felder) return S.felder; if (!(c && Array.isArray(c.felder))) return EL.standard();
  const l = EL.clean(c.felder); if (!c.qrb && !l.includes('qrbilder')) l.push('qrbilder'); return l; }   // neues Feld QR-Code Bilder: bis zur ersten Änderung an
function render() {
  const c = cfg(), st = S.st || {};
  $('#linkNo').hidden = !!(c && c.key); $('#linkYes').hidden = !(c && c.key);
  if (c && c.key) { const u = EL.url(c.key); $('#url').textContent = u; $('#bOpen').href = u; }
  // Einsatz
  const w = (c && c.einsatz) || 'auto', now = Date.now();
  const offen = (st.list || []).filter(e => !e.closed && e.t && now - e.t < 3 * 86400000);
  if (w !== 'auto' && w !== 'aus' && !offen.some(e => e.id === w)) { const e = (st.list || []).find(x => x.id === w); offen.push(e || { id: w, bez: 'Gewählter Einsatz' }); }
  const chip = (id, t, s) => `<button type="button" data-e="${esc(id)}" class="${w === id ? 'on' : ''}">${esc(t)}${s ? `<small>${esc(s)}</small>` : ''}</button>`;
  $('#cEin').innerHTML = chip('auto', 'Automatisch', 'neuster laufender Einsatz') + offen.map(e => chip(e.id, e.bez || 'Einsatz', [e.adr, e.t ? 'seit ' + dt(e.t) : '', e.closed ? 'abgeschlossen' : ''].filter(Boolean).join(' · '))).join('') + chip('aus', 'Nichts zeigen', 'nur Logo und Uhr');
  $('#now').innerHTML = st.E && st.cur ? `Jetzt auf dem Bildschirm: <b>${esc(st.E.bez || 'Einsatz')}</b>${st.E.adr ? ' · ' + esc(st.E.adr) : ''}` : `Jetzt auf dem Bildschirm: <b>Ruhebild</b> (Logo und Uhr)${w === 'auto' ? ' – es läuft kein Einsatz im Einsatzleiter.' : ''}`;
  renderFelder();
  preview();
  // Übertragung
  const el = $('#st');
  if (!(c && c.key)) { el.className = 'st'; el.textContent = ''; }
  else if (st.err) { el.className = 'st warn'; el.textContent = 'Übertragung an den Bildschirm fehlgeschlagen (' + st.err + ').'; }
  else { el.className = 'st'; el.textContent = 'Der Bildschirm wird aktualisiert, solange der Einsatzleiter oder diese Seite auf einem Gerät offen ist.' + (st.lastT ? ' Von diesem Gerät zuletzt um ' + hm(st.lastT) + '.' : ''); }
}
let flSig = '';
function renderFelder() {
  const sel = aktFelder(), rest = EL.FELDER.filter(f => !sel.includes(f.id)).map(f => f.id), order = sel.concat(rest);
  const st = S.st || {}, bi = st.bi, qrInfo = !st.cur ? '' : bi && bi.offen && !bi.closed ? '<span class="qok">● Hochladen ist offen – der Code steht auf dem Bildschirm.</span>'
    : '<button type="button" class="pri" id="bQrOpen">Hochladen öffnen</button> <span class="mute" style="font-size:13.5px">Erst dann erscheint der Code auf dem Bildschirm.</span>';
  const w = st.wache, wInfo = !st.cur ? '' : w ? `<span class="qok">● Eintragen ist offen: «${esc(w.title || 'Brandwache')}»</span>` : '<a href="../schicht/">Zur Schichtplanung ›</a> <span class="mute" style="font-size:13.5px">Dort einen Plan öffnen und «QR-Code erstellen» tippen. Erst dann erscheint der Code.</span>';
  const sig = JSON.stringify([sel, order, qrInfo, wInfo]); if (sig === flSig) return; flSig = sig;
  $('#fl').innerHTML = order.map((id, i) => { const f = EL.FELDER.find(x => x.id === id), on = sel.includes(id);
    return `<li class="${on ? '' : 'off'}"><label><input type="checkbox" data-f="${id}"${on ? ' checked' : ''}><span>${esc(f.name)}<small>${esc(f.info)}</small>${id === 'qrbilder' && on && qrInfo ? `<span class="qri">${qrInfo}</span>` : ''}${id === 'qrwache' && on && wInfo ? `<span class="qri">${wInfo}</span>` : ''}</span></label>
      ${on ? `<span class="mv"><button type="button" data-up="${id}" aria-label="${esc(f.name)} nach oben"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" data-dn="${id}" aria-label="${esc(f.name)} nach unten"${i === sel.length - 1 ? ' disabled' : ''}>▼</button></span>` : ''}</li>`; }).join('');
}
function setFelder(l) {
  S.felder = EL.clean(l); flSig = ''; renderFelder(); preview();
  clearTimeout(S.saveT);
  S.saveT = setTimeout(() => { const v = S.felder; F.setDoc(F.doc(fs, 'config', 'elw'), { felder: v, qrb: true, upd: Date.now(), by: S.user.email }, { merge: true }).then(() => { if (JSON.stringify(S.felder) === JSON.stringify(v)) S.felder = null; }).catch(fail); }, 400);
}
$('#fl').addEventListener('change', e => {
  const k = e.target.dataset.f; if (!k) return; let l = aktFelder().slice();
  if (e.target.checked) { l.push(k); if (k === 'journal') l = l.filter(x => x !== 'jprio'); if (k === 'jprio') l = l.filter(x => x !== 'journal'); } else l = l.filter(x => x !== k);
  setFelder(l);
});
$('#fl').addEventListener('click', e => {
  const u = e.target.closest('[data-up]'), d = e.target.closest('[data-dn]'); if (!u && !d) return;
  const l = aktFelder().slice(), id = (u || d).dataset[u ? 'up' : 'dn'], i = l.indexOf(id), j = u ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setFelder(l);
});
$('#bStd').onclick = () => setFelder(EL.standard());
/* QR-Hochladen der Einsatzbilder öffnen (wie in der App «Einsatzbilder»: Einsatz anlegen falls nötig, Namensvorschläge aus den Grunddaten) */
async function namenListe() {
  let d = null; try { const x = await F.getDoc(F.doc(fs, 'config', 'stammdaten')); d = x.exists() ? x.data() : null; } catch (e) {}
  const l = d && d.init && Array.isArray(d.personen) ? d.personen.map(p => [p.vorname, p.name].filter(Boolean).join(' ').trim().slice(0, 60)).filter(Boolean) : [];
  return [...new Set(l)].slice(0, 500);
}
$('#fl').addEventListener('click', async e => {
  if (!e.target.closest('#bQrOpen')) return; e.preventDefault();
  const st = S.st || {}, E = st.E; if (!E || !S.user) return;
  try {
    const namen = await namenListe();
    if (st.bi) await F.updateDoc(F.doc(fs, 'bi_einsaetze', st.bi.id), { offen: true, closed: false, namen });
    else { const id = Array.from(crypto.getRandomValues(new Uint8Array(15)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
      await F.setDoc(F.doc(fs, 'bi_einsaetze', id), { title: E.bez || 'Einsatz', ort: E.adr || '', el: E.el || '', fw: E.fw || 'fw-' + E.t, created: E.t || Date.now(), closed: false, offen: true, namen }); }
    msg('Hochladen geöffnet – der QR-Code erscheint auf dem Bildschirm');
  } catch (x) { fail(x); }
});
$('#cEin').addEventListener('click', e => {
  const b = e.target.closest('[data-e]'); if (!b || !S.user) return;
  F.setDoc(F.doc(fs, 'config', 'elw'), { einsatz: b.dataset.e, upd: Date.now(), by: S.user.email }, { merge: true }).then(() => msg(b.dataset.e === 'aus' ? 'Bildschirm zeigt das Ruhebild' : 'Gespeichert')).catch(fail);
});

/* ---------- Link ---------- */
async function machLink(neu) {
  if (!S.user) return msg('Zuerst anmelden');
  if (neu && !confirm('Neuen Link erstellen? Der bisherige Link funktioniert danach nicht mehr – auf dem TV muss der neue Link geöffnet werden.')) return;
  try { const c = Object.assign({}, cfg() || {}, { felder: aktFelder() }); await EL.neuerLink(F, fs, c, S.user.email); msg(neu ? 'Neuer Link erstellt' : 'Link erstellt'); if (SND) SND.write(); }
  catch (e) { fail(e); }
}
$('#bMake').onclick = () => machLink(false);
$('#bNew').onclick = () => machLink(true);
$('#bCopy').onclick = async () => { const c = cfg(); if (!c || !c.key) return; try { await navigator.clipboard.writeText(EL.url(c.key)); msg('Link kopiert'); } catch (e) { msg('Kopieren nicht möglich – Link lange antippen'); } };
$('#bQr').onclick = () => { const c = cfg(); if (!c || !c.key || !window.qrcode) return; const q = qrcode(0, 'M'); q.addData(EL.url(c.key)); q.make(); $('#qr').innerHTML = q.createSvgTag(6, 2); $('#dQr').showModal(); };
$('#qClose').onclick = () => $('#dQr').close();
$('#dQr').addEventListener('click', e => { if (e.target === $('#dQr')) $('#dQr').close(); });

/* ---------- Vorschau (TV-Bild verkleinert) ---------- */
let pvSrc = '';
function preview() {
  const st = S.st || {}, live = !!(st.cur && st.E);
  // Live: diese Seite schickt dem Vorschau-Bild genau die Daten, die auch an den TV gehen (auch im Demo-Modus)
  const src = live ? 'anzeige.html?vorschau=1&pm=1' : 'anzeige.html?vorschau=1&beispiel=1&f=' + aktFelder().join(',');
  $('#pvTag').textContent = live ? (window.FWDemo && FWDemo.on ? 'Demo – wie auf dem TV' : 'Live – wie auf dem TV') : 'Beispiel';
  $('#pvTag').className = 'tag' + (live ? ' live' : '');
  $('#pvTag').title = live ? '' : 'Es läuft kein Einsatz: Vorschau mit Beispieldaten';
  if (src !== pvSrc) { pvSrc = src; $('#pvF').src = src; }
  if (live) pvSend();
}
function pvSend() {
  const st = S.st || {}, w = $('#pvF').contentWindow; if (!w || !st.cur) return;
  try { w.postMessage({ elw: { aktiv: true, felder: aktFelder(), upd: st.lastT || Date.now(), data: st.data || {} } }, location.origin); } catch (e) {}
}
$('#pvF').addEventListener('load', () => setTimeout(pvSend, 300));
const fit = () => { const w = $('#pv').clientWidth; $('#pvF').style.transform = `scale(${w / 1920})`; };
if (window.ResizeObserver) new ResizeObserver(fit).observe($('#pv')); fit();

render(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.ELW_VERSION = VERSION;
