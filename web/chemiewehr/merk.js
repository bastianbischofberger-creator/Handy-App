/* Feld «Merkblätter» im Chemiewehr-Dashboard (Bastian 2026-12-26: Hilfsdokumente, Merkblätter, Weisungen direkt
   als kleine Kacheln, analog Einsatzpläne). Quelle = RTL Wiki: Artikel und Anhänge der Kategorie «Chemie» (oder «Chemiewehr»).
   Dokumente pflegt man nur im Wiki (＋ öffnet ein neues Wiki-Dokument mit Kategorie Chemie). Nur lesen, keine neue Regel.
   Vorschau = erste PDF-Seite, einmal erzeugt und auf dem Gerät gespeichert (localStorage cw-th-<Datei>). */
(function () {
'use strict';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const KATS = ['chemie', 'chemiewehr'];
const PJ = '../vendor/pdfjs/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const isKat = k => KATS.includes(nrm(k));
const isPdf = f => /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
const isImg = f => /^image\//i.test(f.type || '');
function msg(t) { const m = $('#msg'); if (!m) return; m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 3500); }
let F = null, fs = null, items = [];
const box = $('#mk');
const darfWiki = () => { try { return !window.FWZugriff || FWZugriff.allows(FWZugriff.read(), 'wiki'); } catch (e) { return true; } };

function render(state) {
  $('#mkAdd').hidden = !darfWiki();
  $('#mkAlle').href = '../wiki/#kat=Chemie';
  if (state) { box.innerHTML = `<p class="leer">${esc(state)}</p>`; $('#mkN').textContent = ''; return; }
  $('#mkN').textContent = items.length ? String(items.length) : '';
  box.innerHTML = items.map((x, i) => `<button type="button" data-i="${i}" title="${esc(x.name)}"><span class="th" data-th="${esc(x.key)}">${x.f ? (isPdf(x.f) ? 'PDF' : isImg(x.f) ? 'Bild' : 'Datei') : 'Artikel'}</span><span class="nm">${esc(x.name)}</span></button>`).join('')
    || `<p class="leer">Noch keine Merkblätter. Im Wiki Dokumente mit der Kategorie «Chemie» ablegen – sie erscheinen dann hier als Kacheln.</p>`;
  for (const x of items) { const c = thGet(x.key); if (c) setTh(x.key, c); }
  vorschauen();
}
const setTh = (k, url) => { const el = box.querySelector(`[data-th="${CSS.escape(k)}"]`); if (el) el.innerHTML = `<img src="${url}" alt="">`; };
const thGet = k => { try { return localStorage.getItem('cw-th-' + k); } catch (e) { return null; } };
const thSet = (k, v) => { try { localStorage.setItem('cw-th-' + k, v); } catch (e) {} };

async function datei(a, f) {
  const q0 = F.query(F.collection(fs, 'wiki_artikel', a.id, 'dateien'), F.where('f', '==', f.id));
  let q; try { q = await F.getDocsFromCache(q0); if (q.size < f.n) throw 0; } catch (e) { q = await F.getDocs(q0); }
  if (q.size < f.n) throw new Error('unvollständig');
  const b64 = q.docs.map(d => d.data()).sort((x, y) => x.i - y.i).map(x => x.d).join(''), bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: f.type || (isPdf(f) ? 'application/pdf' : '') });
}
const pdfLib = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PJ + 'pdf.min.js'; sc.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PJ + 'pdf.worker.min.js'; res(); }; sc.onerror = rej; document.head.appendChild(sc); });
async function bild(blob, f) {
  const cv = document.createElement('canvas'), W = 180;
  if (isPdf(f)) {
    await pdfLib();
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise, pg = await doc.getPage(1);
    const v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: W / v0.width });
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  } else {
    const im = await createImageBitmap(blob); cv.width = W; cv.height = Math.round(im.height * W / im.width); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  }
  return cv.toDataURL('image/jpeg', .7);
}
let busy = false;
async function vorschauen() {   // nacheinander, damit das iPad nicht hängt
  if (busy) return; busy = true;
  try { for (const x of items) { if (!x.f || thGet(x.key) || !(isPdf(x.f) || isImg(x.f))) continue; try { const u = await bild(await datei(x.a, x.f), x.f); thSet(x.key, u); setTh(x.key, u); } catch (e) {} } }
  finally { busy = false; }
}
box.addEventListener('click', async e => {
  const b = e.target.closest('[data-i]'); if (!b) return; const x = items[+b.dataset.i]; if (!x) return;
  if (!x.f) { location.href = '../wiki/#a=' + encodeURIComponent(x.a.id); return; }
  const w = window.open('', '_blank'); msg('Dokument wird geladen …');
  try { const u = URL.createObjectURL(await datei(x.a, x.f)); if (w) w.location.href = u; else location.href = u; msg(''); }
  catch (err) { if (w) w.close(); msg(!navigator.onLine ? 'Dokument ist auf diesem Gerät noch nicht offline verfügbar.' : 'Dokument konnte nicht geladen werden.'); }
});

function liste(docs) {
  const out = [];
  for (const a of docs) {
    const anh = (a.anh || []).filter(f => isKat(f.kat || a.kat));
    if (anh.length) anh.forEach(f => out.push({ key: f.id + '-' + (f.n || 0), name: f.name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' '), a, f }));
    else if (isKat(a.kat)) out.push({ key: 'a-' + a.id, name: a.titel, a, f: null });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, 'de'));
}
async function boot() {
  if (!darfWiki()) { render('Deine Rolle hat keinen Zugriff auf das Wiki.'); return; }
  render('Wird geladen …');
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.on ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    const auth = Au.getAuth(app);
    let db; try { db = (window.FWFs ? FWFs.init(Fm, app) : Fm.getFirestore(app)); } catch (e) { db = Fm.getFirestore(app); }
    Au.onAuthStateChanged(auth, u => {
      if (!u || u.isAnonymous) { render('Nicht angemeldet: Merkblätter gibt es nach dem Anmelden auf der Startseite.'); return; }
      if (F) return; F = Fm; fs = db;
      F.onSnapshot(F.collection(fs, 'wiki_artikel'), q => { items = liste(q.docs.map(d => ({ id: d.id, ...d.data() }))); render(); }, () => render('Merkblätter konnten nicht geladen werden.'));
    });
  } catch (e) { render(navigator.onLine ? 'Merkblätter konnten nicht geladen werden.' : 'Offline: Merkblätter brauchen beim ersten Öffnen Internet.'); }
}
addEventListener('fw-zugriff', () => { if (!F) boot(); else render(); });
boot();
})();
