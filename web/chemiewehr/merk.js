/* Feld «Merkblätter» im Chemiewehr-Dashboard (Bastian 2026-12-26: Hilfsdokumente, Merkblätter, Weisungen direkt
   als kleine Kacheln, analog Einsatzpläne). Quelle = RTL Wiki: Artikel und Anhänge der Kategorie «Chemie» (oder «Chemiewehr»).
   Dokumente pflegt man nur im Wiki (＋ öffnet ein neues Wiki-Dokument mit Kategorie Chemie). Nur lesen, keine neue Regel.
   Antippen = grosse Ansicht im Dashboard (PDF, Bild); andere Dateien in neuem Fenster.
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
box.addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return; const x = items[+b.dataset.i]; if (!x) return;
  if (!x.f) { location.href = '../wiki/#a=' + encodeURIComponent(x.a.id); return; }
  if (!isPdf(x.f) && !isImg(x.f)) return extern(x);
  mvOpen(x);
});
async function extern(x) {   // Word, Excel …: kann der Browser nicht im Dashboard zeigen
  const w = window.open('', '_blank'); msg('Dokument wird geladen …');
  try { const u = URL.createObjectURL(await datei(x.a, x.f)); if (w) w.location.href = u; else location.href = u; msg(''); }
  catch (err) { if (w) w.close(); msg(!navigator.onLine ? 'Dokument ist auf diesem Gerät noch nicht offline verfügbar.' : 'Dokument konnte nicht geladen werden.'); }
}

/* Grosse Ansicht im Dashboard (Bastian 2026-12-26: «muss im Dashboard geöffnet werden, nicht auf einer neuen Seite»),
   gleich wie die Pläne im Einsatzleiter: Knöpfe links (Zurück, ‹ Seite ›, Im Wiki), Titel, − + rechts;
   Vorschauleiste mit den anderen Merkblättern; zwei Finger / Doppeltipp zoomen, wischen blättert. */
const MV = { x: null, doc: null, img: null, zoom: 1, page: 1, io: null, fw: 0, fh: 0 };
const BL = new Map();   // geladene Dateien (nur solange die Seite offen ist)
const dl = $('#dMb'), B = $('#mbB');
const blob = x => { const k = x.key; if (!BL.has(k)) BL.set(k, datei(x.a, x.f).catch(e => { BL.delete(k); throw e; })); return BL.get(k); };
const zeigbar = x => x.f && (isPdf(x.f) || isImg(x.f));
async function pageTo(doc, n, cv, wCss, hCss, z) {
  const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), sc = Math.min(wCss / v1.width, hCss / v1.height) * (z || 1);
  const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(12e6 / (v1.width * v1.height * sc * sc)));   // höchstens 12 MP (iPad-Grenze)
  const vp = pg.getViewport({ scale: sc * dpr });
  const tmp = document.createElement('canvas'); tmp.width = Math.round(vp.width); tmp.height = Math.round(vp.height);
  const g = tmp.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, tmp.width, tmp.height);
  if (cv._task) try { cv._task.cancel(); } catch (e) {}
  const task = cv._task = pg.render({ canvasContext: g, viewport: vp });
  try { await task.promise; } catch (e) { if (e && e.name === 'RenderingCancelledException') return; throw e; }
  if (cv._task !== task) return; cv._task = null;
  cv.width = tmp.width; cv.height = tmp.height; cv.getContext('2d').drawImage(tmp, 0, 0);
  cv.style.width = Math.round(vp.width / dpr) + 'px'; cv.style.height = Math.round(vp.height / dpr) + 'px';
  tmp.width = tmp.height = 0;
}
function mvStrip() {
  const st = $('#mbR'), L = items.filter(zeigbar); st.hidden = L.length < 2; if (L.length < 2) return;
  st.innerHTML = L.map(x => { const t = thGet(x.key); return `<button type="button" class="st${x === MV.x ? ' on' : ''}" data-k="${esc(x.key)}" title="${esc(x.name)}"><span class="thi">${t ? `<img alt="" src="${t}">` : (isPdf(x.f) ? 'PDF' : 'Bild')}</span><span>${esc(x.name)}</span></button>`; }).join('');
  const c = st.querySelector('.st.on'); if (c) c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
async function mvOpen(x) {
  if (MV.io) MV.io.disconnect();
  MV.x = x; MV.doc = null; MV.img = null; MV.zoom = 1; MV.page = 1;
  $('#mbT').textContent = x.name; $('#mbW').href = '../wiki/#a=' + encodeURIComponent(x.a.id); $('#mbP').textContent = '';
  B.innerHTML = '<p class="mbl">Dokument wird geladen …</p>'; dl.classList.add('one');
  if (!dl.open) dl.showModal(); mvStrip();
  let bl; try { bl = await blob(x); } catch (e) { if (MV.x === x) B.innerHTML = `<p class="mbl">${navigator.onLine ? 'Dokument konnte nicht geladen werden.' : 'Dokument ist auf diesem Gerät noch nicht offline verfügbar.'}</p>`; return; }
  if (MV.x !== x) return;
  try {
    if (isPdf(x.f)) { await pdfLib(); const d = await pdfjsLib.getDocument({ data: new Uint8Array(await bl.arrayBuffer()), isEvalSupported: false }).promise; if (MV.x !== x) return; MV.doc = d; }
    else { const u = URL.createObjectURL(bl), im = new Image(); im.src = u; await im.decode(); if (MV.x !== x) return; MV.img = im; }
  } catch (e) { B.innerHTML = '<p class="mbl">Dokument konnte nicht angezeigt werden.</p>'; return; }
  mvBuild(1);
}
function mvBuild(go) {
  if (MV.io) MV.io.disconnect();
  MV.fw = B.clientWidth - 24; MV.fh = B.clientHeight - 24;   // Zoom 1 = ganze Seite sichtbar
  if (MV.img) {
    const im = MV.img, sc = Math.min(MV.fw / im.naturalWidth, MV.fh / im.naturalHeight) * MV.zoom;
    B.innerHTML = '<div class="pvin"><div class="pvpg"></div></div>'; B.querySelector('.pvpg').appendChild(im);
    im.style.width = Math.round(im.naturalWidth * sc) + 'px'; im.style.height = Math.round(im.naturalHeight * sc) + 'px';
    dl.classList.add('one'); mvLabel(); return;
  }
  const doc = MV.doc; if (!doc) return;
  B.innerHTML = '<div class="pvin">' + Array.from({ length: doc.numPages }, (_, i) => `<div class="pvpg" data-n="${i + 1}"><canvas></canvas>${doc.numPages > 1 ? `<span>${i + 1}</span>` : ''}</div>`).join('') + '</div>';
  dl.classList.toggle('one', doc.numPages < 2);
  doc.getPage(1).then(p => { const v = p.getViewport({ scale: 1 }), sc = Math.min(MV.fw / v.width, MV.fh / v.height) * MV.zoom;
    B.querySelectorAll('.pvpg').forEach(d => { d.style.minHeight = Math.round(v.height * sc) + 'px'; d.style.minWidth = Math.round(v.width * sc) + 'px'; });
    MV.io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting && !en.target._done) { en.target._done = true;
      pageTo(doc, +en.target.dataset.n, en.target.querySelector('canvas'), MV.fw, MV.fh, MV.zoom).then(() => { en.target.style.minHeight = ''; en.target.style.minWidth = ''; }).catch(() => {}); } }), { root: B, rootMargin: '200px' });
    B.querySelectorAll('.pvpg').forEach(d => MV.io.observe(d));
    mvGo(go, false); });
}
function mvZoom(z, fx, fy, mx, my) {
  const el = B.querySelector('.pvin'); z = Math.min(5, Math.max(1, z)); if (z < 1.05) z = 1;
  const k = z / MV.zoom; MV.zoom = z; if (!el) return;
  el.style.transform = '';
  const px = (s, f) => s ? (parseFloat(s) * f) + 'px' : s;
  el.querySelectorAll('.pvpg').forEach(d => { const c = d.querySelector('canvas,img'); if (c) { c.style.width = px(c.style.width, k); c.style.height = px(c.style.height, k); }
    d.style.minHeight = px(d.style.minHeight, k); d.style.minWidth = px(d.style.minWidth, k);
    if (MV.doc) { d._done = false; if (MV.io) { MV.io.unobserve(d); MV.io.observe(d); } } });
  B.scrollLeft = (fx - 12) * k + 12 - mx; B.scrollTop = (fy - 12) * k + 12 - my;
}
const mvZoomBtn = f => { const mx = B.clientWidth / 2, my = B.clientHeight / 2; mvZoom(MV.zoom * f, B.scrollLeft + mx, B.scrollTop + my, mx, my); };
if (window.FWPinch) FWPinch.attach(B, { zoom: () => MV.zoom, min: 1, max: 5, done: mvZoom });
function mvGo(n, smooth) {
  if (!MV.doc) return; n = Math.min(Math.max(1, n), MV.doc.numPages);
  const d = B.querySelector(`.pvpg[data-n="${n}"]`); if (d) d.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  MV.page = n; mvLabel();
}
const mvLabel = () => { $('#mbP').textContent = MV.doc && MV.doc.numPages > 1 ? `Seite ${MV.page}/${MV.doc.numPages}` : ''; };
B.addEventListener('scroll', () => {
  const r = B.getBoundingClientRect(), y = r.top + r.height / 3; let n = MV.page;
  for (const d of B.querySelectorAll('.pvpg[data-n]')) { const q = d.getBoundingClientRect(); if (q.top <= y && q.bottom >= y) { n = +d.dataset.n; break; } }
  if (n !== MV.page) { MV.page = n; mvLabel(); }
}, { passive: true });
{ let sx = 0, sy = 0, one = false;   // wischen = blättern (nur ungezoomt)
  B.addEventListener('touchstart', e => { one = e.touches.length === 1; if (one) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  B.addEventListener('touchend', e => { if (!one || e.touches.length || MV.zoom > 1 || !MV.doc) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) mvGo(MV.page + (dx < 0 ? 1 : -1), true); }, { passive: true }); }
dl.addEventListener('click', e => {
  const k = e.target.closest('[data-k]'); if (k) { const x = items.find(y => y.key === k.dataset.k); if (x && x !== MV.x) mvOpen(x); return; }
  const b = e.target.closest('[data-v]'); if (!b) return; const a = b.dataset.v;
  if (a === 'prev') mvGo(MV.page - 1, true); if (a === 'next') mvGo(MV.page + 1, true);
  if (a === 'zin' || a === 'zout') mvZoomBtn(a === 'zin' ? 1.5 : 1 / 1.5);
  if (a === 'zu') dl.close();
});
dl.addEventListener('close', () => { if (MV.io) MV.io.disconnect(); B.innerHTML = ''; if (MV.img) URL.revokeObjectURL(MV.img.src); MV.x = MV.doc = MV.img = null; });
{ let rt = 0; addEventListener('resize', () => { if (!dl.open || (!MV.doc && !MV.img)) return; clearTimeout(rt); rt = setTimeout(() => mvBuild(MV.page), 200); }); }   // iPad gedreht
addEventListener('keydown', e => { if (!dl.open) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') mvGo(MV.page + 1, true); if (e.key === 'ArrowLeft' || e.key === 'PageUp') mvGo(MV.page - 1, true); });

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
