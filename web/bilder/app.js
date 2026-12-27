/* Einsatzbilder – Feuerwehr RTL (KP/iPad). Fotos pro Einsatz, Upload durch AdF per QR-Code (upload.html). */
const CFG = window.BI_CONFIG || {}, BI = window.BI;
const { esc, hm, dmy, uid } = BI;
// Nur echte Bild-Daten (data:image/…) als Bildquelle zulassen
const imgSrc = d => /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(d || '')) ? String(d) : '';
// Einsatz-ID = langer Zufallsschlüssel: steckt im QR-Code für den Upload und ist nicht erratbar
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);

/* ---------- gemeinsamer Einsatz (Startseite / andere Apps) ---------- */
const fwRead = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const fwWrite = e => { try { localStorage.setItem('fw-einsatz', JSON.stringify(e)); } catch (x) {} };

/* ---------- Firebase ---------- */
let F, fs, A, auth, E, FAPP, S = { list: [], eid: null, fotos: [], user: null, err: '' }, unsub = null;
const sync = () => {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline – wird nachgeladen'; } else if (S.pending) { c = 'warn'; t = 'Wird hochgeladen …'; }
  el.className = 'sync ' + c; el.textContent = t;
};
addEventListener('online', sync); addEventListener('offline', sync);
/* Status antippen = jetzt synchronisieren (gemeinsames Fenster aller FW-Apps) */
$('#sync').addEventListener('click', () => { if (F && fs && S.user && window.FWSync) FWSync.open({ F, fs, user: S.user.email, onDone: () => { S.err = ''; sync(); } }); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Regeln prüfen' : 'Sync-Fehler'; sync(); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.on ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase); // gleiche Anmeldung wie ASÜ/Journal
    FAPP = app; auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    E = F.collection(fs, 'bi_einsaetze');
  } catch (e) { $('#sync').textContent = 'Keine Verbindung'; msg('Einsatzbilder brauchen beim ersten Öffnen Internet.'); return; }
  A.onAuthStateChanged(auth, u => {
    S.user = u && !u.isAnonymous ? u : null;
    $('#login').hidden = !!S.user;
    if (S.user) start();
  });
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; }
  catch (err) { $('#lErr').textContent = !navigator.onLine ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});

let started = false;
function start() {
  if (started) return; started = true; sync();
  let first = true;
  F.onSnapshot(F.query(E, F.orderBy('created', 'desc'), F.limit(80)), q => {
    S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); S.err = ''; sync();
    if (first) { first = false;
      const FW = fwRead();
      if (FW) { const hit = S.list.find(x => x.fw === 'fw-' + FW.t || x.id === 'fw' + FW.t), id = hit ? hit.id : key();
        if (!hit) F.setDoc(F.doc(E, id), { title: FW.bez, ort: FW.adr || '', el: FW.el || '', fw: 'fw-' + FW.t, created: FW.t || Date.now(), closed: false, offen: false }).catch(fail);
        return openE(id); }   // Der Einsatzleiter gibt den Einsatz vor: immer der aktive Einsatz, kein Wechseln (Bastian 2026-12-23)
      showDash(); return; }
    if (!$('#vDash').hidden) renderDash(); else if (S.eid) renderHead();
  }, fail);
}

/* ---------- Ansichten ---------- */
function show(v) { $('#vDash').hidden = v !== 'dash'; $('#vE').hidden = v !== 'e'; scrollTo(0, 0); }
function showDash() { if (unsub) { unsub(); unsub = null; } S.eid = null; $('#hSub').textContent = 'Fotos zum Einsatz'; show('dash'); renderDash(); }
// Logo: mit aktivem Einsatz → Startseite (kein Wechseln über die Übersicht); sonst im Einsatz → Übersicht
$('#aHome').onclick = e => { if (!$('#vE').hidden && !fwRead()) { e.preventDefault(); showDash(); } };

function renderDash() {
  const FW = fwRead(), key = FW && 'fw-' + FW.t;
  const run = S.list.filter(e => !e.closed).sort((a, b) => (b.fw === key) - (a.fw === key) || b.created - a.created);
  const done = S.list.filter(e => e.closed && !(window.FWStatus && FWStatus.verborgen(e.fw)));   // archivierte nur mit Recht
  $('#dRun').innerHTML = run.length ? run.map(e => `<div class="rc${key && e.fw === key ? ' fwe' : ''}" data-open="${esc(e.id)}">
      <small>Laufender Einsatz${key && e.fw === key ? ' · aktiver Einsatz' : ''}${e.offen ? ' · QR-Hochladen offen' : ''}</small><b>${esc(e.title)}</b>
      <div class="info">${[e.ort && esc(e.ort), e.el && 'EL ' + esc(e.el), 'seit ' + dmy(e.created) + ' ' + hm(e.created)].filter(Boolean).join(' · ')}</div>
      <div class="bb"><button data-open="${esc(e.id)}">Bilder öffnen →</button><button class="sec" data-close="${esc(e.id)}">Abschliessen</button></div></div>`).join('')
    : '<div class="rcempty">Kein laufender Einsatz. Links einen neuen Einsatz eröffnen oder auf der Startseite einen Einsatz generieren.</div>';
  $('#dDone').innerHTML = done.length ? done.map(e => `<li><div><b>${esc(e.title)}</b><span>${dmy(e.created)}${e.ort ? ' · ' + esc(e.ort) : ''}</span></div>
    <button data-open="${esc(e.id)}">Öffnen</button><button class="ghost" data-del="${esc(e.id)}">Löschen</button></li>`).join('') : '<li><span class="mute">Noch keine.</span></li>';
}
document.querySelector('#vDash').addEventListener('click', e => {
  const c = e.target.closest('[data-close]'), d = e.target.closest('[data-del]'), o = e.target.closest('[data-open]');
  if (c) { e.stopPropagation(); const x = S.list.find(y => y.id === c.dataset.close); if (x && confirm(`«${x.title}» abschliessen? Das QR-Hochladen wird beendet, die Bilder bleiben.`)) F.updateDoc(F.doc(E, x.id), { closed: true, offen: false, namen: [], end: Date.now() }).catch(fail); return; }
  if (d) { const x = S.list.find(y => y.id === d.dataset.del); if (x && confirm(`«${x.title}» mit allen Bildern endgültig löschen?`)) delEinsatz(x.id); return; }
  if (o) openE(o.dataset.open);
});
async function delEinsatz(id) {
  try {
    const q = await F.getDocs(F.collection(E, id, 'fotos'));
    for (const d of q.docs) await delFoto(id, d.id);
    await F.deleteDoc(F.doc(E, id)); msg('Gelöscht.');
  } catch (e) { msg('Löschen fehlgeschlagen' + (navigator.onLine ? '.' : ' – dafür braucht es Internet.')); }
}

/* ---------- Neuer Einsatz (gemeinsames Fenster wie auf der Startseite) ---------- */
$('#bNew').onclick = async () => {
  const r = await window.FWForm.open({ app: 'Einsatzbilder' }); if (!r) return;
  const hit = r.fw ? S.list.find(x => x.fw === r.fw || x.id === 'fw' + r.t) : null, id = hit ? hit.id : key();
  if (!hit) F.setDoc(F.doc(E, id), { title: r.bez, ort: r.adr, el: r.el, ...(r.fw ? { fw: r.fw } : {}), created: r.fw ? r.t : Date.now(), closed: false, offen: false }).catch(fail);
  openE(id);
};

/* ---------- Ordner ---------- */
const cur = () => S.list.find(x => x.id === S.eid) || {};
function openE(id) {
  S.eid = id; S.fotos = []; show('e'); renderHead(); renderGal();
  if (unsub) unsub();
  unsub = F.onSnapshot(F.query(F.collection(E, id, 'fotos'), F.orderBy('t', 'desc')), { includeMetadataChanges: true }, q => {
    S.fotos = q.docs.map(d => ({ id: d.id, ...d.data() })); S.pending = q.metadata.hasPendingWrites; sync(); renderGal(); if (LB.open) lbRender();
  }, fail);
}
function renderHead() {
  const e = cur(), FW = fwRead(), isFw = FW && e.fw === 'fw-' + FW.t;
  $('#hSub').textContent = e.title || '';
  $('#oHead').classList.toggle('fwe', !!isFw);
  $('#oState').textContent = (e.closed ? 'Abgeschlossen' : 'Laufender Einsatz') + (isFw ? ' · aktiver Einsatz' : '');
  $('#oTitle').textContent = e.title || '…';
  $('#oInfo').textContent = [e.ort, e.el && 'EL ' + e.el, e.created && 'eröffnet ' + dmy(e.created) + ' ' + hm(e.created)].filter(Boolean).join(' · ');
  $('#oActs').hidden = !!e.closed; $('#bCloseE').textContent = e.closed ? 'Wieder öffnen' : 'Einsatz abschliessen';
  $('#qrState').hidden = !e.offen || !!e.closed;
  $('#qrState').innerHTML = '<b>●</b> QR-Hochladen ist offen – AdF können Fotos senden.';
  $('#qrSmall').textContent = e.offen ? 'offen – QR anzeigen' : 'AdF laden per Handy hoch';
}
function renderGal() {
  $('#cnt').textContent = S.fotos.length ? `(${S.fotos.length})` : '';
  $('#gal').innerHTML = S.fotos.length ? S.fotos.map((p, i) => `<div class="ph" data-i="${i}"><img src="${esc(imgSrc(p.thumb))}" alt="${esc(p.name)}" data-a="open" loading="lazy">
      <div class="nm" data-a="ren" title="Umbenennen">${esc(p.name)}</div><div class="mt">${BI.isVid(p) ? '<span class="qr vd">▶ Video' + (p.dauer ? ' ' + BI.dauer(p.dauer) : '') + '</span>' : ''}${p.src === 'qr' ? '<span class="qr">QR</span>' : ''}${hm(p.t)} · ${esc(p.by || '')}</div></div>`).join('')
    : '<p class="empty" style="grid-column:1/-1">Noch keine Bilder. Foto aufnehmen, aus der Galerie wählen oder per QR-Code von den Handys der AdF.</p>';
}
$('#gal').addEventListener('click', e => {
  const t = e.target.closest('[data-a]'), ph = e.target.closest('.ph'); if (!t || !ph) return;
  const p = S.fotos[+ph.dataset.i]; if (!p) return;
  if (t.dataset.a === 'open') lbOpen(+ph.dataset.i);
  if (t.dataset.a === 'ren') rename(p);
});
function rename(p) {
  const n = prompt('Neuer Name für das Bild', p.name); if (n == null) return;
  const v = n.trim(); if (!v || v === p.name) return;
  F.updateDoc(F.doc(E, S.eid, 'fotos', p.id), { name: v.slice(0, 80) }).catch(fail);
}
$('#bCloseE').onclick = () => {
  const e = cur();
  if (e.closed) { F.updateDoc(F.doc(E, S.eid), { closed: false, end: null }).catch(fail); return; }
  if (confirm(`«${e.title}» abschliessen? Das QR-Hochladen wird beendet, die Bilder bleiben.`)) F.updateDoc(F.doc(E, S.eid), { closed: true, offen: false, namen: [], end: Date.now() }).catch(fail);
};

/* ---------- Aufnehmen / hochladen ---------- */
$('#bCam').onclick = () => $('#fCam').click();
$('#bPick').onclick = () => $('#fPick').click();
for (const id of ['#fCam', '#fPick']) $(id).addEventListener('change', async e => { const fl = [...e.target.files]; e.target.value = ''; upload(fl); });
const myName = () => (S.user && S.user.email ? S.user.email.split('@')[0] : 'KP');
// Autor im Journal = Rolle (Name) wie in den anderen Apps
const jWho = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (z) { const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim(), r = (name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle); if (r) return r; }
  return myName(); };
/* Hochladen ins Journal des Einsatzes eintragen (ein Eintrag pro Hochladen); legt das Journal an, falls es noch fehlt */
async function jBild(e, text) {
  const jid = BI.jId(e && e.fw); if (!jid) return;
  const ref = F.doc(fs, 'journale', jid), now = Date.now(), xid = 'bild-' + uid();
  try { if (!(await F.getDoc(ref)).exists()) await F.setDoc(ref, { title: e.title || 'Einsatz', ort: e.ort || '', el: e.el || '', fu: jWho(), start: +String(e.fw).slice(3), end: null, closed: false, createdBy: jWho(), fw: e.fw }, { merge: true }); } catch (x) {}
  F.setDoc(F.doc(ref, 'eintraege', xid), { id: xid, t: now, text, src: 'bilder', who: jWho(), dev: 'Einsatzbilder', created: now }).catch(fail);
}
async function upload(files) {
  if (!files.length || !S.eid) return;
  const eid = S.eid, pr = $('#prog'); pr.hidden = false; let ok = 0;
  for (let i = 0; i < files.length; i++) {
    pr.textContent = `Bild ${i + 1} von ${files.length} wird verarbeitet …`;
    try {
      const im = await BI.prepare(files[i]), parts = BI.parts(im.full), fid = uid(), t = files[i].lastModified && Math.abs(Date.now() - files[i].lastModified) < 864e5 * 3 ? files[i].lastModified : Date.now();
      const b = F.writeBatch(fs);
      b.set(F.doc(E, eid, 'fotos', fid), { name: 'Bild ' + BI.stamp(t).replace('_', ' '), t, by: myName(), w: im.w, h: im.h, n: parts.length, size: im.full.length, thumb: im.thumb, src: 'kp', uid: S.user.uid });
      parts.forEach((d, k) => b.set(F.doc(E, eid, 'fotos', fid, 'chunks', String(k).padStart(3, '0')), { d }));
      b.commit().catch(fail); ok++;
    } catch (err) { msg('Ein Bild konnte nicht gelesen werden.'); }
  }
  pr.textContent = `${ok} Bild${ok === 1 ? '' : 'er'} gespeichert${navigator.onLine ? '' : ' – wird hochgeladen, sobald Internet da ist'}.`;
  if (ok) jBild(S.list.find(x => x.id === eid), BI.jText(ok, 'hochgeladen (Einsatzbilder)'));
  setTimeout(() => pr.hidden = true, 4000);
}

/* ---------- Grossansicht ---------- */
const LB = { open: false, i: 0 }, CACHE = new Map();
async function full(p) {
  if (CACHE.has(p.id)) return CACHE.get(p.id);
  const q = await F.getDocs(F.collection(E, S.eid, 'fotos', p.id, 'chunks'));
  const b64 = q.docs.sort((a, b) => a.id.localeCompare(b.id)).map(d => d.data().d).join('');
  if (!b64) throw new Error('leer');
  const url = 'data:image/jpeg;base64,' + b64; CACHE.set(p.id, url); return url;
}
function lbOpen(i) { LB.open = true; LB.i = i; $('#lb').hidden = false; lbRender(); }
async function lbRender() {
  const p = S.fotos[LB.i]; if (!p) return lbClose();
  $('#lbName').innerHTML = `${esc(p.name)}<small>Bild ${LB.i + 1}/${S.fotos.length} · ${dmy(p.t)} ${hm(p.t)} · ${esc(p.by || '')}${p.src === 'qr' ? ' · per QR' : ''}</small>`;
  lbStrip();
  const vv = $('#lbVid'), isV = BI.isVid(p); vv.pause(); vv.hidden = !isV; $('#lbImg').hidden = isV;
  $('#lbP').disabled = LB.i <= 0; $('#lbN').disabled = LB.i >= S.fotos.length - 1;
  if (isV) { const u = BI.vidUrl(p); vv.poster = imgSrc(p.thumb); if (vv.dataset.id !== p.id) { vv.dataset.id = p.id; u ? vv.src = u : vv.removeAttribute('src'); }
    $('#lbLd').hidden = !!u; $('#lbLd').textContent = 'Video nicht verfügbar'; return; }
  $('#lbImg').src = imgSrc(p.thumb); $('#lbLd').hidden = false; $('#lbLd').textContent = 'Lädt …';
  $('#lbP').disabled = LB.i <= 0; $('#lbN').disabled = LB.i >= S.fotos.length - 1;
  try { const u = await full(p); if (S.fotos[LB.i] === p) { $('#lbImg').src = u; $('#lbLd').hidden = true; } }
  catch (e) { $('#lbLd').textContent = navigator.onLine ? 'Bild wird noch hochgeladen …' : 'Offline – nur Vorschau'; }
}
/* Zeile mit allen Vorschaubildern; aktuelles weiss umrandet, antippen = dieses Bild */
function lbStrip() {
  const st = $('#lbS'), sig = S.fotos.map(x => x.id).join(',');
  if (st.dataset.s !== sig) { st.dataset.s = sig;
    st.innerHTML = S.fotos.map((x, i) => `<button type="button" data-li="${i}" title="${esc(x.name)}"><img alt="" src="${esc(imgSrc(x.thumb))}"><span>${i + 1} · ${hm(x.t)}</span></button>`).join(''); }
  st.querySelectorAll('[data-li]').forEach(b => b.classList.toggle('on', +b.dataset.li === LB.i));
  const cur = st.querySelector('.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
}
$('#lbS').addEventListener('click', e => { const b = e.target.closest('[data-li]'); if (b) { LB.i = +b.dataset.li; lbRender(); } });
// wischen: nach links = nächstes Bild
{ let x0 = null, y0 = 0; const el = $('#lb .lbimg');
  el.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? $('#lbN') : $('#lbP')).click(); }); }
function lbClose() { LB.open = false; $('#lb').hidden = true; const v = $('#lbVid'); v.pause(); v.removeAttribute('src'); v.load(); delete v.dataset.id; }
$('#lbX').onclick = lbClose;
$('#lbP').onclick = () => { if (LB.i > 0) { LB.i--; lbRender(); } };
$('#lbN').onclick = () => { if (LB.i < S.fotos.length - 1) { LB.i++; lbRender(); } };
addEventListener('keydown', e => { if (!LB.open) return; if (e.key === 'Escape') lbClose(); if (e.key === 'ArrowLeft') $('#lbP').click(); if (e.key === 'ArrowRight') $('#lbN').click(); });
$('#lbRen').onclick = () => rename(S.fotos[LB.i]);
const vidExt = p => (/\.(mov|mp4|m4v|webm)$/i.exec(p.pfad || '') || [, 'mp4'])[1].toLowerCase();
const fileName = p => `${BI.stamp(p.t)}_${p.name.replace(/[^\wäöüÄÖÜ\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50)}.${BI.isVid(p) ? vidExt(p) : 'jpg'}`;
async function blobOf(p) { const u = BI.isVid(p) ? BI.vidUrl(p) : await full(p); if (!u) throw new Error('leer'); return await (await fetch(u)).blob(); }
$('#lbDl').onclick = async () => { const p = S.fotos[LB.i]; if (BI.isVid(p)) { const u = BI.vidUrl(p); if (u) window.open(u, '_blank'); else msg('Video nicht verfügbar.'); return; } try { const a = document.createElement('a'); a.href = URL.createObjectURL(await blobOf(p)); a.download = fileName(p); a.click(); } catch (e) { msg('Bild noch nicht verfügbar.'); } };
$('#lbShare').onclick = async () => {
  const p = S.fotos[LB.i];
  if (BI.isVid(p)) return $('#lbDl').click();   // Videos: im Browser öffnen, dort Teilen/Sichern
  try { const file = new File([await blobOf(p)], fileName(p), { type: BI.isVid(p) ? (p.mime || 'video/mp4') : 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: p.name }); else $('#lbDl').click(); }
  catch (e) { if (!(e && e.name === 'AbortError')) msg('Teilen nicht möglich.'); }
};
$('#lbDel').onclick = () => { const p = S.fotos[LB.i]; if (confirm(`«${p.name}» löschen?`)) { delFoto(S.eid, p.id).catch(fail); if (LB.i >= S.fotos.length - 1) LB.i = Math.max(0, LB.i - 1); } };
async function delFoto(eid, fid) {
  const v = S.fotos.find(x => x.id === fid) || (await F.getDoc(F.doc(E, eid, 'fotos', fid))).data();
  if (BI.isVid(v) && v.pfad) await BI.vidDelete(FAPP, v.pfad);
  const q = await F.getDocs(F.collection(E, eid, 'fotos', fid, 'chunks'));
  await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); await F.deleteDoc(F.doc(E, eid, 'fotos', fid));
}
$('#bAll').onclick = async () => {
  if (!S.fotos.length) return;
  if (!confirm(`${S.fotos.length} Bilder und Videos einzeln herunterladen?`)) return;
  for (const p of [...S.fotos].reverse()) { try { const a = document.createElement('a'); a.href = URL.createObjectURL(await blobOf(p)); a.download = fileName(p); a.click(); await new Promise(r => setTimeout(r, 400)); } catch (e) {} }
};

/* ---------- QR-Code für AdF ---------- */
const upUrl = () => new URL('upload.html?e=' + encodeURIComponent(S.eid), location.href).href;
/* Namensvorschläge für die QR-Handys ohne Konto (Bastian 2026-12-23): nur «Vorname Name» aus den Grunddaten, ohne Grad (Bastian),
   liegt im Einsatz nur solange das Hochladen offen ist und wird beim Beenden/Abschliessen wieder geleert. */
async function namenListe() {
  let d = null;
  try { const x = await F.getDoc(F.doc(fs, 'config', 'stammdaten')); d = x.exists() ? x.data() : null; } catch (e) {}
  if (!d || !d.init) { try { d = JSON.parse(localStorage.getItem('fw-stammdaten') || 'null'); } catch (e) {} }
  const l = d && d.init && Array.isArray(d.personen) ? d.personen.map(p => [p.vorname, p.name].filter(Boolean).join(' ').trim().slice(0, 60)).filter(Boolean) : [];
  return [...new Set(l)].slice(0, 500);
}
const namenSetzen = async eid => { try { const n = await namenListe(); await F.updateDoc(F.doc(E, eid), { offen: true, namen: n }); } catch (e) { fail(e); } };
const qrSvg = (t, c) => { const q = window.qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag(c || 7, 2); };
$('#bQR').onclick = () => {
  namenSetzen(S.eid); // öffnet das Hochladen und frischt die Namensliste auf
  $('#qrBody').innerHTML = (window.qrcode ? qrSvg(upUrl()) : '<p class="err">QR-Modul nicht geladen.</p>') +
    `<p class="mute" style="margin:8px 0 0">AdF scannen den Code mit dem Handy, geben einmal ihren Namen ein und können dann direkt fotografieren oder Bilder aus der Galerie hochladen – alles landet in diesem Einsatz.</p>`;
  $('#dQR').showModal();
};
$('#qrX').onclick = () => $('#dQR').close();
$('#qrStop').onclick = () => { F.updateDoc(F.doc(E, S.eid), { offen: false, namen: [] }).catch(fail); $('#dQR').close(); msg('QR-Hochladen beendet.'); };
$('#qrCopy').onclick = async () => { try { await navigator.clipboard.writeText(upUrl()); msg('Link kopiert.'); } catch (e) { msg(upUrl()); } };
$('#qrPrint').onclick = () => {
  const e = cur(), w = window.open('', '_blank'); if (!w) return;
  w.document.write(`<!doctype html><html lang="de-CH"><head><meta charset="utf-8"><title>Einsatzbilder</title><style>body{font-family:Helvetica,Arial,sans-serif;text-align:center;margin:40px}h1{font-size:30px}svg{width:340px;height:340px}img{width:100px}</style></head><body>
    <img src="${new URL('logo.png', location.href).href}" alt=""><h1>Einsatzbilder: ${esc(e.title)}</h1><p style="font-size:18px">Fotos vom Einsatz hier hochladen</p>${qrSvg(upUrl(), 10)}
    <p style="font-size:18px"><b>1.</b> QR-Code scannen &nbsp; <b>2.</b> Name eingeben &nbsp; <b>3.</b> Fotografieren oder Bilder wählen</p></body></html>`);
  w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 500);
};

boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
