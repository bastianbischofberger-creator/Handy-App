/* Anleitungen – Bedienung der Feuerwehr-Apps Schritt für Schritt (Bastian 2026-12-23).
   Inhalt: inhalt.js (Texte + Beschreibung der Bildschirmfotos), Bilder in bilder/ (tools/anleitungen-bilder.js, aus dem Demo-Modus).
   Zwei Ansichten: Lesen (alle Schritte untereinander) und Präsentation (Vollbild, ein Schritt pro Seite, wischen oder Pfeiltasten).
   Eigene Anleitungen als PDF liegen im Wiki (Kategorie «Anleitungen», gleiche Daten und Regeln wie das Wiki) und werden hier
   nur gelesen. Ohne Anmeldung sind die eingebauten Anleitungen trotzdem da. Für alle Rollen offen (fwzugriff: frei). */
const VERSION = '1.0.1';
const KAT = 'Anleitungen';
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const L = (window.ANLEITUNGEN || []).filter(a => a && a.id && Array.isArray(a.schritte));
const bild = (a, i) => a.schritte[i].foto ? `bilder/${encodeURIComponent(a.id)}-${i + 1}.jpg${window.ANLEITUNGEN_BILDER ? '?v=' + encodeURIComponent(window.ANLEITUNGEN_BILDER) : ''}` : '';
// Symbol der Anleitung (SVG-Pfade aus inhalt.js, eigener Inhalt aus dem Repo) auf farbigem Grund
const ico = (a, cls) => `<span class="ico ${cls || ''}" style="--ac:${esc(a.farbe || '#1f5f8b')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${/^[\s<>a-zA-Z0-9=".,\- \/]*$/.test(a.svg || '') ? a.svg : ''}</svg></span>`;
const sicher = u => /^(\.\.\/|\.\/|[a-z0-9_-]+\/|https:\/\/)/i.test(u || '') && !/^javascript:/i.test(u) ? u : '../start/';
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 3500); }
$('#ver').textContent = VERSION;

/* Text: Absätze (Leerzeile), Aufzählung («- »), **fett** */
function tx(s) {
  const out = [];
  for (const block of String(s || '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map(x => x.trim()).filter(Boolean); if (!lines.length) continue;
    const f = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (lines.every(x => x.startsWith('- '))) out.push('<ul>' + lines.map(x => '<li>' + f(x.slice(2)) + '</li>').join('') + '</ul>');
    else out.push('<p>' + lines.map(f).join('<br>') + '</p>');
  }
  return out.join('');
}
const plain = a => nrm([a.titel, a.app, a.kurz, ...a.schritte.flatMap(s => [s.titel, s.text, s.tipp])].join(' ').replace(/\*\*/g, ''));

/* ---------- Liste ---------- */
let Q = '';
function renderList() {
  const q = nrm(Q).trim(), words = q.split(/\s+/).filter(Boolean);
  const hits = L.map(a => {
    if (!words.length) return { a, st: [] };
    if (!words.every(w => plain(a).includes(w))) return null;
    const st = a.schritte.map((s, i) => ({ s, i })).filter(({ s }) => words.every(w => nrm([s.titel, s.text, s.tipp].join(' ')).includes(w)));
    return { a, st };
  }).filter(Boolean);
  $('#list').innerHTML = hits.length ? hits.map(({ a, st }) => `<article class="an" style="--ac:${esc(a.farbe || '#1f5f8b')}">
      <div class="hd" data-open="${esc(a.id)}">${ico(a)}<div><b>${esc(a.titel)}</b><small>${a.schritte.length} Schritte</small></div></div>
      <p>${esc(a.kurz || '')}</p>
      ${st.slice(0, 3).map(({ s, i }) => `<button type="button" class="hit" data-open="${esc(a.id)}" data-p="${i + 1}">Schritt ${i + 1}: <mark>${esc(s.titel)}</mark></button>`).join('')}
      <div class="bt"><button type="button" data-open="${esc(a.id)}">Lesen</button><button type="button" class="pri" data-show="${esc(a.id)}">▶ Präsentation</button></div>
    </article>`).join('') : `<div class="empty">Keine Anleitung gefunden für «${esc(Q)}».</div>`;
}
$('#q').addEventListener('input', e => { Q = e.target.value; renderList(); });
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), s = e.target.closest('[data-show]'), z = e.target.closest('[data-zoom]');
  if (s) { e.preventDefault(); location.hash = 'a=' + s.dataset.show + '&p=0'; return; }
  if (z) { e.preventDefault(); location.hash = 'a=' + z.dataset.zoom + '&p=' + z.dataset.i; return; }
  if (o) { e.preventDefault(); location.hash = 'a=' + o.dataset.open + (o.dataset.p ? '&s=' + o.dataset.p : ''); }
});

/* ---------- Anleitung lesen ---------- */
function renderArt(a, scrollTo) {
  const v = $('#vArt'); v.style.setProperty('--ac', a.farbe || '#1f5f8b');
  v.innerHTML = `<div class="vbt" style="margin-top:0"><a class="btn" href="#">← Alle Anleitungen</a></div>
    <div class="vhead">${ico(a)}<h2>${esc(a.titel)}<small>${esc(a.kurz || '')}</small></h2></div>
    <div class="vbt"><button type="button" class="pri" data-show="${esc(a.id)}">▶ Als Präsentation zeigen</button>${a.link ? `<a class="btn" href="${esc(sicher(a.link))}">${esc(a.app || a.titel)} öffnen →</a>` : ''}</div>
    ${a.schritte.map((s, i) => `<section class="step" id="s${i + 1}">
      <h3><span class="nr">${i + 1}</span>${esc(s.titel)}</h3>
      ${bild(a, i) ? `<button type="button" class="shot" data-zoom="${esc(a.id)}" data-i="${i + 1}" title="Gross anzeigen"><img src="${bild(a, i)}" alt="Bildschirmfoto: ${esc(s.titel)}" loading="lazy"></button>` : ''}
      <div class="tx">${tx(s.text)}</div>${s.tipp ? `<p class="tipp">${esc(s.tipp)}</p>` : ''}
    </section>`).join('')}
    <div class="vbt"><a class="btn" href="#">← Alle Anleitungen</a><button type="button" class="pri" data-show="${esc(a.id)}">▶ Als Präsentation zeigen</button></div>`;
  const t = scrollTo && document.getElementById('s' + scrollTo);
  if (t) t.scrollIntoView({ block: 'start' }); else scrollTo === 0 || window.scrollTo(0, 0);
}

/* ---------- Präsentation (Seite 0 = Titel, dann ein Schritt pro Seite) ---------- */
let P = null;
function slide() {
  const { a, i } = P, pr = $('#pr'), n = a.schritte.length, s = i ? a.schritte[i - 1] : null, b = s ? bild(a, i - 1) : '';
  pr.style.setProperty('--ac', a.farbe || '#1f5f8b');
  pr.classList.toggle('ohne', !b);
  const body = s ? `<div class="pimg">${b ? `<img src="${b}" alt="Bildschirmfoto: ${esc(s.titel)}" draggable="false">` : ''}</div>
      <div class="ptx"><h3><span class="nr">${i}</span>${esc(s.titel)}</h3><div class="tx">${tx(s.text)}</div>${s.tipp ? `<p class="tipp">${esc(s.tipp)}</p>` : ''}</div>`
    : `<div class="tit">${ico(a)}<h3>${esc(a.titel)}</h3><p>${esc(a.kurz || '')}</p><p>${n} Schritte · weiter mit ▶ oder wischen</p></div>`;
  pr.innerHTML = `<div class="pt"><b>${esc(a.titel)}</b><span>${i ? i + ' / ' + n : ''}</span><button type="button" id="prX">✕ Schliessen</button></div>
    <div class="pb">${body}</div>
    <div class="pf"><button type="button" id="prB"${i ? '' : ' disabled'}>◀ Zurück</button><div class="dots">${Array.from({ length: n + 1 }, (_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button type="button" class="pri" id="prN">${i < n ? 'Weiter ▶' : 'Fertig ✓'}</button></div>`;
  // nächstes Bild schon laden
  if (i < n && bild(a, i)) { const im = new Image(); im.src = bild(a, i); }
}
function go(d) {
  if (!P) return; const n = P.a.schritte.length, k = P.i + d;
  if (k > n) { closePr(); return; } if (k < 0) return;
  history.replaceState(null, '', '#a=' + P.a.id + '&p=' + k); P.i = k; slide();
}
function openPr(a, i) {
  const pr = $('#pr'), neu = pr.hidden;
  P = { a, i: Math.max(0, Math.min(i, a.schritte.length)) }; pr.hidden = false; document.body.style.overflow = 'hidden'; slide();
  if (neu) { const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen; if (f && !document.fullscreenElement && !document.webkitFullscreenElement) try { const r = f.call(el); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
}
function closePr() {
  const a = P && P.a; P = null; $('#pr').hidden = true; document.body.style.overflow = '';
  const x = document.exitFullscreen || document.webkitExitFullscreen; if ((document.fullscreenElement || document.webkitFullscreenElement) && x) try { const r = x.call(document); if (r && r.catch) r.catch(() => {}); } catch (e) {}
  location.hash = a ? 'a=' + a.id : '';
}
$('#pr').addEventListener('click', e => {
  if (e.target.closest('#prX')) closePr(); else if (e.target.closest('#prN')) go(1); else if (e.target.closest('#prB')) go(-1);
});
addEventListener('keydown', e => {
  if (!P) return;
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter') { e.preventDefault(); go(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
  else if (e.key === 'Escape') closePr();
});
// Wischen: nach links = weiter, nach rechts = zurück
let sw = null;
$('#pr').addEventListener('pointerdown', e => { if (!e.target.closest('button')) sw = { x: e.clientX, y: e.clientY, t: Date.now() }; });
$('#pr').addEventListener('pointerup', e => {
  if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y, quick = Date.now() - sw.t < 800; sw = null;
  if (quick && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? 1 : -1);
});
$('#pr').addEventListener('pointercancel', () => { sw = null; });
// Vollbild mit der Taste Esc verlassen = Präsentation bleibt offen (nur ohne Vollbild)

/* ---------- Seiten (#a=id, &p=Seite der Präsentation, &s=Schritt beim Lesen) ---------- */
function route() {
  const h = location.hash, id = (h.match(/a=([\w-]+)/) || [])[1], p = h.match(/[&#]p=(\d+)/), s = h.match(/[&#]s=(\d+)/);
  const a = id && L.find(x => x.id === id);
  if (!a) { if (P) { P = null; $('#pr').hidden = true; document.body.style.overflow = ''; } $('#vArt').hidden = true; $('#vList').hidden = false; document.title = 'Anleitungen'; return; }
  document.title = a.titel + ' · Anleitungen';
  const wasList = !$('#vList').hidden || $('#vArt').dataset.id !== a.id;
  $('#vList').hidden = true; $('#vArt').hidden = false;
  if (wasList) { $('#vArt').dataset.id = a.id; renderArt(a, s ? +s[1] : null); } else if (s) renderArt(a, +s[1]);
  if (p) openPr(a, +p[1]); else if (P) { P = null; $('#pr').hidden = true; document.body.style.overflow = ''; }
}
addEventListener('hashchange', route);
renderList(); route();

/* ---------- Eigene Anleitungen: Artikel im Wiki mit Kategorie «Anleitungen» (nur lesen) ---------- */
const S = { user: null, list: null, err: '' };
function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'warn'; t = 'Eigene Anleitungen nicht geladen'; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
  el.className = 'sync ' + c; el.textContent = t;
}
addEventListener('online', sync); addEventListener('offline', sync);
const istAnl = a => nrm(a.kat) === nrm(KAT) || (a.anh || []).some(f => nrm(f.kat) === nrm(KAT));
function renderOwn() {
  const ul = $('#own'), info = $('#ownInfo');
  if (!S.user) { ul.innerHTML = ''; info.textContent = 'Eigene Anleitungen sieht man nach der Anmeldung (Startseite).'; return; }
  if (S.err) { ul.innerHTML = ''; info.textContent = S.err; return; }
  if (!S.list) { ul.innerHTML = ''; info.textContent = 'Wird geladen …'; return; }
  const l = S.list.filter(istAnl);
  ul.innerHTML = l.map(a => { const docs = (a.anh || []).filter(f => !f.kat || nrm(f.kat) === nrm(KAT) || nrm(a.kat) === nrm(KAT));
    return `<li><a href="../wiki/#a=${encodeURIComponent(a.id)}"><span class="pdf">${docs.length ? 'PDF' : 'TXT'}</span><span><b>${esc(a.titel)}</b><small>${docs.length ? docs.length + (docs.length === 1 ? ' Dokument' : ' Dokumente') + ' · ' : ''}im Wiki öffnen</small></span>→</a></li>`; }).join('');
  info.textContent = l.length ? '' : 'Noch keine eigenen Anleitungen. Mit «+ Eigene Anleitung hinzufügen» im Wiki einen Artikel mit Kategorie «Anleitungen» anlegen und das PDF anhängen.';
}
async function boot() {
  renderOwn(); sync();
  const CFG = window.WIKI_CONFIG || {};
  try {
    const [appM, Au, F] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    let fs; try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    let unsub = null;
    Au.onAuthStateChanged(auth, u => {
      S.user = u && !u.isAnonymous ? u : null; S.err = ''; if (unsub) { unsub(); unsub = null; }
      if (S.user) unsub = F.onSnapshot(F.collection(fs, 'wiki_artikel'), q => { S.list = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.titel).sort((a, b) => a.titel.localeCompare(b.titel, 'de')); S.err = ''; renderOwn(); sync(); },
        e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff auf das Wiki (Rolle).' : 'Eigene Anleitungen konnten nicht geladen werden.'; renderOwn(); sync(); });
      renderOwn(); sync();
    });
  } catch (e) { S.err = 'Eigene Anleitungen brauchen beim ersten Öffnen Internet.'; renderOwn(); sync(); }
}
boot();
if ('serviceWorker' in navigator && !(window.FWDemo && FWDemo.on)) navigator.serviceWorker.register('sw.js').catch(() => {});
