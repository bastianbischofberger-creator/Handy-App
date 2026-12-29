/* Materialverwaltung – Feuerwehr RTL (Bastian 2026-12-23: «App Materialverwaltung: QR-Codes für Atemschutz (Personal),
   Fahrzeuge und Schadenmeldungen drucken. Fahrzeug-Code zuerst Auswahl Fahrtenbuch / Schaden- oder Verlustmeldung.
   Weiterer Code beim Büro des Materialwarts für persönliche Schäden oder Schäden an Feuerwehrmaterial»).
   Daten (Firestore):
   - sm_meldungen/{id}  { code, quelle 'fz'|'buero', kat 'fz'|'material'|'pers', art 'schaden'|'verlust', was, wo, gr, besch, urg 0–2,
                          melder, t, uid, status 'offen'|'arbeit'|'erledigt', nf (Anzahl Fotos), fz, fzName, bereit, notiz, notizBy, notizT, stT, stBy }
     sm_meldungen/{id}/fotos/{0|1|2}  { d: data:image/jpeg… }  (eigene Dokumente, damit die Liste schnell bleibt)
   - sm_codes/{code}   Code für einen Ort (z. B. Büro Materialwart): { name, org, namen[], aktiv, t, by }
   - fb_codes/{code}   Fahrzeug-Codes: GLEICHE Codes wie im Fahrtenbuch (eine Quelle, Bastian: «gespiegelt»).
   - config/stammdaten.geraete  Geräteliste (Bastian 2026-12-23: «die Gerätschaften gehören in die Materialverwaltung»); dieselbe Liste wie
     früher in Einstellungen › Grunddaten (dort jetzt nur ein Link hierher). Geändert wird nur das Feld geraete (Transaktion).
   Atemschutz-Code pro Person: Text «ASUE:<Nr>|<Name Vorname>» (oder «ASUE:<Name Vorname>» ohne Nr.); die Atemschutzüberwachung
   liest ihn mit dem QR-Knopf beim Namen eines Trupps. Kein Server nötig. */
const VERSION = '1.2.1';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Meldungen und QR-Codes';

const ST = { offen: 'Offen', arbeit: 'In Arbeit', erledigt: 'Erledigt' };
const URG = ['Normal', 'Dringend', 'Sofort – nicht einsatzbereit'];
const KAT = { fz: 'Fahrzeug', material: 'Feuerwehrmaterial', pers: 'Persönliche Ausrüstung' };

let F, fs, A, auth;
const S = { user: null, err: '', stamm: null, fbset: { fz: {} }, fzCodes: [], orte: [], meld: [], view: 'meld', filter: 'offen', q: '', asSel: null, asGr: (() => { try { return localStorage.getItem('material.asGr') || 'klein'; } catch (e) { return 'klein'; } })() };
try { const v = localStorage.getItem('sm-view'); if (v) S.view = v; } catch (e) {}
if (location.hash === '#geraete') S.view = 'ge';
S.geQ = '';
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const darf = r => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('material', r); } catch (e) { return true; } };

function sync() {
  const el = $('#sync'); let c = 'ok', t = 'Synchronisiert';
  if (S.err) { c = 'err'; t = S.err; } else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; } else if (!S.user) { c = 'warn'; t = 'Nicht angemeldet'; }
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

let started = false;
function start() {
  if (started) return; started = true;
  S.stamm = window.FWStamm ? FWStamm.read() : null;
  if (window.FWStamm) FWStamm.watch(F, fs, d => { S.stamm = d; namenAbgleichen(); render(); });
  F.onSnapshot(F.doc(fs, 'config', 'fahrtenbuch'), d => { S.fbset = d.exists() ? d.data() : {}; if (!S.fbset.fz) S.fbset.fz = {}; }, () => {});
  F.onSnapshot(F.collection(fs, 'fb_codes'), q => { S.fzCodes = q.docs.map(d => ({ id: d.id, ...d.data() })); namenAbgleichen(); render(); }, fail);
  F.onSnapshot(F.collection(fs, 'sm_codes'), q => { S.orte = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.t - b.t); namenAbgleichen(); render(); }, fail);
  F.onSnapshot(F.query(F.collection(fs, 'sm_meldungen'), F.orderBy('t', 'desc')), q => { S.meld = q.docs.map(d => ({ id: d.id, ...d.data() })); S.err = ''; sync(); demoSeed(); render(); }, fail);
}

/* ---------- Grunddaten ---------- */
const personen = () => S.stamm && window.FWStamm ? FWStamm.personen(S.stamm).filter(p => p && (p.name || p.vorname)) : [];
const fahrzeuge = () => (Array.isArray(S.stamm && S.stamm.fahrzeuge) ? S.stamm.fahrzeuge : []).filter(f => f && f.id && f.name);
const namen = () => [...new Set(personen().map(FWStamm.label).map(s => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
const org = () => (window.FWPlattform && FWPlattform.kurz()) || (S.stamm && S.stamm.org) || CFG.feuerwehr || 'Feuerwehr';
const codeVon = id => S.fzCodes.find(c => c.fz === id && c.aktiv) || null;
const kraftstoff = id => ((S.fbset.fz || {})[id] || {}).kraftstoff || 'Diesel';
const cmp = (a, b) => a.localeCompare(b, 'de');

/* Namensliste und Namen in den Codes aktuell halten (Handys ohne Login lesen nur diese Kopie) */
let abgl = 0;
function namenAbgleichen() {
  if (!S.stamm || !darf('qr')) return;
  clearTimeout(abgl); abgl = setTimeout(() => {
    const nl = namen(), sig = JSON.stringify(nl); if (!nl.length) return;
    for (const c of S.orte) if (JSON.stringify(c.namen || []) !== sig) F.updateDoc(F.doc(fs, 'sm_codes', c.id), { namen: nl }).catch(e => console.warn(e));
    for (const c of S.fzCodes) {
      const f = fahrzeuge().find(x => x.id === c.fz), upd = {};
      if (JSON.stringify(c.namen || []) !== sig) upd.namen = nl;
      if (f && f.name !== c.name) upd.name = f.name;
      if (Object.keys(upd).length) F.updateDoc(F.doc(fs, 'fb_codes', c.id), upd).catch(e => console.warn(e));
    }
  }, 900);
}

/* ---------- Ansicht ---------- */
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.view = b.dataset.v; try { localStorage.setItem('sm-view', S.view); } catch (x) {} render(); scrollTo(0, 0); });
$('#filter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; S.filter = b.dataset.f; renderMeld(); });
$('#such').addEventListener('input', e => { S.q = e.target.value.trim().toLowerCase(); renderMeld(); });

function render() {
  if (!S.user) return;
  if (!darf('qr') && S.view === 'qr') S.view = 'meld';
  $('#tQr').hidden = !darf('qr');
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.v === S.view);
  const nO = S.meld.filter(m => (m.status || 'offen') === 'offen').length;
  $('#nOffen').textContent = nO; $('#nOffen').hidden = !nO;
  $('#vMeld').hidden = S.view !== 'meld'; $('#vQr').hidden = S.view !== 'qr'; $('#vGe').hidden = S.view !== 'ge';
  if (S.view === 'meld') renderMeld(); else if (S.view === 'ge') renderGe(); else renderQr();
}

/* ---------- Meldungen ---------- */
const titel = m => m.quelle === 'fz' ? (m.fzName || 'Fahrzeug') + (m.was ? ' · ' + m.was : '') : (m.was || KAT[m.kat] || 'Meldung');
const sichtbar = () => S.meld.filter(m => (S.filter === 'alle' || (m.status || 'offen') === S.filter)
  && (!S.q || [titel(m), m.besch, m.melder, m.wo, KAT[m.kat], m.notiz].join(' ').toLowerCase().includes(S.q)));
function renderMeld() {
  for (const b of document.querySelectorAll('#filter button')) {
    b.classList.toggle('on', b.dataset.f === S.filter);
    const n = b.dataset.f === 'alle' ? S.meld.length : S.meld.filter(m => (m.status || 'offen') === b.dataset.f).length;
    b.textContent = (b.dataset.f === 'alle' ? 'Alle' : ST[b.dataset.f]) + (n ? ` (${n})` : '');
  }
  const l = sichtbar(), edit = darf('meldungen');
  $('#list').innerHTML = l.map(m => {
    const st = m.status || 'offen';
    return `<article class="m u${m.urg || 0} st-${st}" data-id="${esc(m.id)}">
      <div class="h"><h3>${esc(titel(m))}</h3><span class="tag ${m.art === 'verlust' ? 'verlust' : 'schaden'}">${m.art === 'verlust' ? 'Verlust' : 'Schaden / Mangel'}</span>${m.urg ? `<span class="tag u${m.urg}">${esc(URG[m.urg])}</span>` : ''}<span class="tag st ${st}">${ST[st]}</span></div>
      <div class="meta">${dmy(m.t)} ${hm(m.t)} · ${esc(KAT[m.kat] || '')}${m.wo ? ' · ' + esc(m.wo) : ''}${m.gr ? ' · Grösse ' + esc(m.gr) : ''}${m.bereit ? ' · Einsatzbereit: ' + esc(m.bereit) : ''} · gemeldet von <b>${esc(m.melder)}</b></div>
      <div class="b">${esc(m.besch)}</div>
      ${m.nf ? `<div class="thumbs" data-f="${esc(m.id)}">${'<button type="button" disabled>…</button>'.repeat(Math.min(3, m.nf))}</div>` : ''}
      ${m.notiz ? `<div class="notiz">${esc(m.notiz)}<small>${esc(m.notizBy || '')}${m.notizT ? ' · ' + dmy(m.notizT) + ' ' + hm(m.notizT) : ''}</small></div>` : ''}
      ${edit ? `<div class="act"><div class="chips">${Object.entries(ST).map(([k, t]) => `<button type="button" data-st="${k}" class="${k === st ? 'on' : ''}">${t}</button>`).join('')}</div>
        <button type="button" data-a="notiz">Notiz</button><button type="button" class="danger" data-a="del">Löschen</button></div>`
        : m.stBy ? `<div class="meta" style="margin-top:6px">${ST[st]} · ${esc(m.stBy)}</div>` : ''}
    </article>`;
  }).join('') || `<p class="empty">${S.meld.length ? 'Keine Meldungen in dieser Auswahl.' : 'Noch keine Meldungen. Sie kommen über die QR-Codes (Fahrzeuge, Büro Materialwart).'}</p>`;
  for (const el of document.querySelectorAll('#list .thumbs')) ladeFotos(el.dataset.f).then(fl => { if (el.isConnected) el.innerHTML = fl.map((d, i) => `<button type="button" data-foto="${i}"><img src="${esc(d)}" alt="Foto ${i + 1}"></button>`).join(''); });
}
/* Fotos erst laden, wenn die Meldung angezeigt wird (und nur einmal) */
const FOTOS = new Map();
function ladeFotos(id) {
  if (!FOTOS.has(id)) FOTOS.set(id, F.getDocs(F.collection(fs, 'sm_meldungen', id, 'fotos'))
    .then(q => q.docs.sort((a, b) => a.id.localeCompare(b.id)).map(d => d.data().d).filter(d => typeof d === 'string' && d.startsWith('data:image/jpeg;base64,')))
    .catch(() => { FOTOS.delete(id); return []; }));
  return FOTOS.get(id);
}
$('#list').addEventListener('click', async e => {
  const art = e.target.closest('[data-id]'); if (!art) return;
  const m = S.meld.find(x => x.id === art.dataset.id); if (!m) return;
  const st = e.target.closest('[data-st]'), a = e.target.closest('[data-a]'), fo = e.target.closest('[data-foto]');
  if (fo) { const fl = await ladeFotos(m.id); const d = fl[+fo.dataset.foto]; if (d) { open(`<img class="big" src="${esc(d)}" alt="Foto"><div class="row"><button type="button" data-a="ab">Schliessen</button></div>`); $('#dlgIn [data-a="ab"]').onclick = zu; } return; }
  if (!darf('meldungen')) return;
  if (st && st.dataset.st !== (m.status || 'offen')) {
    try { await F.updateDoc(F.doc(fs, 'sm_meldungen', m.id), { status: st.dataset.st, stT: Date.now(), stBy: who() }); msg('Status: ' + ST[st.dataset.st]); }
    catch (err) { msg(err && err.code === 'permission-denied' ? 'Keine Berechtigung.' : 'Speichern fehlgeschlagen.'); }
  } else if (a && a.dataset.a === 'notiz') notizDialog(m);
  else if (a && a.dataset.a === 'del') {
    if (!confirm(`Meldung «${titel(m)}» wirklich löschen?`)) return;
    try {
      const q = await F.getDocs(F.collection(fs, 'sm_meldungen', m.id, 'fotos'));
      for (const d of q.docs) await F.deleteDoc(d.ref);
      await F.deleteDoc(F.doc(fs, 'sm_meldungen', m.id)); msg('Meldung gelöscht.');
    } catch (err) { msg('Löschen fehlgeschlagen.'); }
  }
});
function notizDialog(m) {
  open(`<h2>Notiz Materialwart</h2><form id="fNo"><p class="mute" style="margin:0 0 8px">${esc(titel(m))}</p>
    <label>Notiz (z. B. bestellt, in Reparatur, ersetzt)<textarea name="n" maxlength="500">${esc(m.notiz || '')}</textarea></label>
    <div class="row"><button type="button" data-a="ab">Abbrechen</button><button class="pri">Speichern</button></div></form>`);
  const f = $('#fNo'); f.querySelector('[data-a="ab"]').onclick = zu;
  f.onsubmit = async e => {
    e.preventDefault();
    try { await F.updateDoc(F.doc(fs, 'sm_meldungen', m.id), { notiz: f.n.value.trim().slice(0, 500), notizBy: who(), notizT: Date.now() }); zu(); msg('Notiz gespeichert.'); }
    catch (err) { msg('Speichern fehlgeschlagen.'); }
  };
}
$('#bCsv').addEventListener('click', () => {
  const rows = [['Datum', 'Zeit', 'Art', 'Bereich', 'Fahrzeug', 'Gegenstand', 'Standort', 'Grösse', 'Einsatzbereit', 'Beschreibung', 'Dringlichkeit', 'Gemeldet von', 'Fotos', 'Status', 'Notiz']];
  for (const m of sichtbar()) rows.push([dmy(m.t), hm(m.t), m.art === 'verlust' ? 'Verlust' : 'Schaden / Mangel', KAT[m.kat] || '', m.fzName || '', m.was || '', m.wo || '', m.gr || '', m.bereit || '', m.besch || '', URG[m.urg || 0], m.melder || '', m.nf || 0, ST[m.status || 'offen'], m.notiz || '']);
  const csv = '\ufeff' + rows.map(r => r.map(v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `Materialmeldungen_${dmy(Date.now()).replace(/\./g, '-')}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
});

/* ---------- Geräte (config/stammdaten.geraete) ---------- */
const geraete = () => (Array.isArray(S.stamm && S.stamm.geraete) ? S.stamm.geraete : []).filter(g => g && g.id);
const geNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function renderGe() {
  const l = geraete().slice().sort((a, b) => cmp(a.name || '', b.name || '')), edit = darf('geraete'), q = geNorm(S.geQ);
  const hit = l.filter(g => !q || geNorm([g.name, g.typ, g.info].join(' ')).includes(q));
  const keep = document.activeElement && document.activeElement.id === 'geQ';
  $('#vGe').innerHTML = `<div class="card"><h2 style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 auto">Geräte <span class="mute" style="font:500 16px Barlow,sans-serif">(${l.length})</span></span>${edit ? '<button type="button" class="pri" data-a="geNeu">+ Hinzufügen</button>' : ''}</h2>
    <p class="mute" style="margin:-4px 0 10px;font-size:15px">Z. B. Wassersauger, Tauchpumpe, Motorsäge, Notstromaggregat. Dieselbe Liste wie in Einstellungen › Grunddaten: die Geräte erscheinen bei den anderen Apps als Vorschlag.</p>
    ${l.length > 7 ? `<input id="geQ" type="search" placeholder="Suchen …" value="${esc(S.geQ)}" style="margin:0 0 6px">` : ''}
    ${hit.map(g => `<div class="ge"><div><b>${esc(g.name)}</b>${g.muster ? ' <span class="tag st">Muster</span>' : ''}${g.typ || g.info ? `<small>${esc([g.typ, g.info].filter(Boolean).join(' · '))}</small>` : ''}</div>${edit ? `<button type="button" data-ge="${esc(g.id)}">Bearbeiten</button><button type="button" class="danger" data-gdel="${esc(g.id)}" aria-label="Löschen">✕</button>` : ''}</div>`).join('') || `<p class="empty">${l.length ? 'Nichts gefunden.' : 'Noch keine Geräte erfasst.'}</p>`}</div>`;
  if (keep) { const i = $('#geQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
$('#vGe').addEventListener('input', e => { if (e.target.id === 'geQ') { S.geQ = e.target.value; renderGe(); } });
$('#vGe').addEventListener('click', e => {
  if (!darf('geraete')) return;
  const n = e.target.closest('[data-a="geNeu"]'), ed = e.target.closest('[data-ge]'), del = e.target.closest('[data-gdel]');
  if (n) geDialog(null);
  else if (ed) geDialog(geraete().find(g => g.id === ed.dataset.ge));
  else if (del) { const g = geraete().find(x => x.id === del.dataset.gdel); if (g && confirm(`Gerät «${g.name}» löschen? Es verschwindet in allen Apps.`)) geSpeichern(l => l.filter(x => x.id !== g.id), 'Gelöscht.'); }
});
function geDialog(g) {
  open(`<h2>${g ? 'Gerät bearbeiten' : 'Neues Gerät'}</h2><form id="fGe">
    <label>Name<input name="name" maxlength="60" value="${esc(g ? g.name : '')}" placeholder="z. B. Wassersauger 1" required></label>
    <label>Typ / Gattung<input name="typ" maxlength="60" value="${esc(g ? g.typ : '')}" placeholder="z. B. Wassersauger"></label>
    <label>Info (freiwillig)<input name="info" maxlength="80" value="${esc(g ? g.info : '')}" placeholder="z. B. Standort Depot Thal"></label>
    <p class="mute" style="font-size:14px;margin:-4px 0 8px">«Typ» fasst Gleiches zusammen, z. B. Wassersauger 1 und 2 → Wassersauger.</p>
    <p class="err" id="geErr"></p>
    <div class="row"><button type="button" data-a="ab">Abbrechen</button><button class="pri">Speichern</button></div></form>`);
  const f = $('#fGe'); f.querySelector('[data-a="ab"]').onclick = zu; setTimeout(() => f.name.focus(), 50);
  f.onsubmit = async e => {
    e.preventDefault();
    const o = { name: f.name.value.trim(), typ: f.typ.value.trim(), info: f.info.value.trim() };
    if (!o.name) return $('#geErr').textContent = 'Bitte einen Namen eingeben.';
    const ok = await geSpeichern(l => g ? l.map(x => x.id === g.id ? { ...x, ...o, muster: false } : x) : [...l, { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...o }], g ? 'Gespeichert.' : 'Gerät hinzugefügt.');
    if (ok) zu(); else $('#geErr').textContent = 'Speichern fehlgeschlagen.';
  };
}
/* Nur das Feld «geraete» ändern, mit dem neusten Stand vom Server (Personen/Fahrzeuge bleiben unberührt) */
async function geSpeichern(fn, ok) {
  try {
    const D = F.doc(fs, 'config', 'stammdaten');
    await F.runTransaction(fs, async tx => {
      const snap = await tx.get(D), d = snap.exists() ? snap.data() : {};
      const l = fn(Array.isArray(d.geraete) ? d.geraete : []).sort((a, b) => cmp(a.name || '', b.name || ''));
      const upd = { geraete: JSON.parse(JSON.stringify(l)), upd: Date.now(), by: S.user ? S.user.email : '' };
      if (!snap.exists()) throw { code: 'keine-grunddaten' };
      tx.update(D, upd);
    });
    msg(ok); return true;
  } catch (e) { msg(e && e.code === 'keine-grunddaten' ? 'Zuerst in Einstellungen › Grunddaten die Feuerwehr anlegen.' : e && e.code === 'permission-denied' ? 'Keine Berechtigung.' : !navigator.onLine ? 'Keine Internetverbindung – Geräte ändern geht nur online.' : 'Speichern fehlgeschlagen.'); return false; }
}

/* ---------- Dialog ---------- */
const dlg = $('#dlg');
const zu = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) zu(); });
function open(html) { $('#dlgIn').innerHTML = html; if (!dlg.open) dlg.showModal(); }

/* ---------- QR-Codes ---------- */
const token = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fzLink = c => new URL('../fahrtenbuch/fahrt.html?c=' + encodeURIComponent(c.id), location.href).href;
const ortLink = c => new URL('melden.html?m=' + encodeURIComponent(c.id), location.href).href;
/* UTF-8, sonst werden Umlaute (Müller) als Latin-1 geschrieben und die iPad-Kamera liest den Namen leer */
if (window.qrcode && qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
const qrSvg = (txt, cell = 6, lvl = 'M', rand = 2) => { const q = qrcode(0, lvl); q.addData(txt, 'Byte'); q.make(); return q.createSvgTag({ cellSize: cell, margin: rand, scalable: true }); };
const asName = p => `${p.name || ''} ${p.vorname || ''}`.trim();   // so heisst die Person in der Atemschutzüberwachung
const asText = p => 'ASUE:' + (p.nr ? String(p.nr).trim() + '|' : '') + asName(p);
const logo = () => (document.querySelector('.top img') || {}).src || 'logo.png';

function renderQr() {
  if (!darf('qr')) { $('#vQr').innerHTML = '<p class="empty">Deine Rolle darf die QR-Codes nicht verwalten.</p>'; return; }
  const ps = personen().slice().sort((a, b) => cmp(asName(a), asName(b)));
  if (!S.asSel) S.asSel = new Set(ps.filter(p => p.nr).map(p => p.id));
  const fzs = fahrzeuge(), nl = namen();
  $('#vQr').innerHTML = `
  <div class="card sec"><h2><span>Atemschutz – persönlicher Code</span><button type="button" class="pri" data-a="asDruck">Auswahl drucken (${ps.filter(p => S.asSel.has(p.id)).length})</button></h2>
    <div class="row" style="justify-content:flex-start;margin:0 0 8px;align-items:center"><span class="mute">Grösse:</span><button type="button" data-a="asKlein"${S.asGr !== 'gross' ? ' class="pri"' : ''}>Klein – QR 1,5 × 1,5 cm</button><button type="button" data-a="asGross"${S.asGr === 'gross' ? ' class="pri"' : ''}>Gross – QR 3 × 3 cm</button></div>
    <p class="info">${S.asGr === 'gross' ? 'Etikett pro Person mit Atemschutz-Nr. und Name (A4, 3 × 7).' : 'Kleines Etikett pro Person: QR-Code höchstens 1,5 × 1,5 cm, daneben Nr. und Name (A4, 4 × 13, mit Schnittlinien).'} In der Atemschutzüberwachung beim Trupp den QR-Knopf neben dem Namen antippen und das Etikett scannen – der Name wird eingesetzt. Personen und Nummern kommen aus <a href="../einstellungen/">Einstellungen</a> › Grunddaten › Personen.</p>
    <div class="row" style="justify-content:flex-start;margin:0 0 8px"><button type="button" data-a="asAlle">Alle wählen</button><button type="button" data-a="asNr">Nur mit Atemschutz-Nr.</button><button type="button" data-a="asKeine">Keine</button></div>
    <div class="plist">${ps.map(p => `<label class="qr" style="margin:0;color:var(--ink)"><input type="checkbox" data-as="${esc(p.id)}"${S.asSel.has(p.id) ? ' checked' : ''}><div><b>${esc(asName(p))}</b><span class="st">${esc(p.grad || '')}${p.nr ? ' · Nr. ' + esc(p.nr) : ' · keine Atemschutz-Nr.'}</span></div></label>`).join('') || '<p class="empty">Keine Personen in den Grunddaten.</p>'}</div>
  </div>
  <div class="card sec"><h2><span>Fahrzeuge – Fahrtenbuch und Schaden/Verlust</span>${fzs.some(f => codeVon(f.id)) ? '<button type="button" data-a="fzAlle">Alle drucken</button>' : ''}</h2>
    <p class="info">Ein Code pro Fahrzeug. Wer ihn scannt, wählt «Fahrt erfassen» oder «Schaden- oder Verlustmeldung». Es sind dieselben Codes wie im Fahrtenbuch: schon aufgeklebte Codes gelten weiter.</p>
    ${fzs.map(f => { const c = codeVon(f.id); return `<div class="qr"><div><b>${esc(f.name)}</b><span class="st${c ? ' on' : ''}">${c ? '✓ QR-Code aktiv' : 'Noch kein QR-Code'}</span></div>
      <button type="button" data-fz="${esc(f.id)}"${c ? '' : ' class="pri"'}>${c ? 'Anzeigen / drucken' : 'QR-Code erstellen'}</button></div>`; }).join('') || '<p class="empty">Keine Fahrzeuge in den Grunddaten.</p>'}
  </div>
  <div class="card sec"><h2><span>Schaden- und Verlustmeldung – Büro Materialwart</span><button type="button" data-a="ortNeu"${S.orte.length ? '' : ' class="pri"'}>${S.orte.length ? '+ Weiterer Ort' : 'QR-Code erstellen'}</button></h2>
    <p class="info">Plakat A4 zum Aufhängen, z. B. beim Eingang zum Büro des Materialwarts. Für Schäden oder Verluste an der persönlichen Ausrüstung oder am Feuerwehrmaterial. Ohne Login, Name aus den Grunddaten.</p>
    ${S.orte.map(c => `<div class="qr"><div><b>${esc(c.name)}</b><span class="st on">✓ QR-Code aktiv</span></div><button type="button" data-ort="${esc(c.id)}">Anzeigen / drucken</button></div>`).join('')}
  </div>
  ${nl.length ? '' : '<p class="err">Noch keine Personen in den Grunddaten – ohne Namen kann niemand etwas melden.</p>'}`;
}
$('#vQr').addEventListener('change', e => { const c = e.target.closest('[data-as]'); if (!c) return; if (c.checked) S.asSel.add(c.dataset.as); else S.asSel.delete(c.dataset.as); renderQr(); });
$('#vQr').addEventListener('click', e => {
  const a = e.target.closest('[data-a]'), fz = e.target.closest('[data-fz]'), ort = e.target.closest('[data-ort]');
  if (fz) return fzDialog(fz.dataset.fz);
  if (ort) return ortDialog(S.orte.find(c => c.id === ort.dataset.ort));
  if (!a) return;
  const ps = personen();
  if (a.dataset.a === 'asAlle') { S.asSel = new Set(ps.map(p => p.id)); renderQr(); }
  else if (a.dataset.a === 'asNr') { S.asSel = new Set(ps.filter(p => p.nr).map(p => p.id)); renderQr(); }
  else if (a.dataset.a === 'asKeine') { S.asSel = new Set(); renderQr(); }
  else if (a.dataset.a === 'asKlein' || a.dataset.a === 'asGross') { S.asGr = a.dataset.a === 'asGross' ? 'gross' : 'klein'; try { localStorage.setItem('material.asGr', S.asGr); } catch (e) {} renderQr(); }
  else if (a.dataset.a === 'asDruck') { const l = ps.filter(p => S.asSel.has(p.id)).sort((x, y) => cmp(asName(x), asName(y))); if (!l.length) return msg('Bitte zuerst Personen wählen.'); druckAs(l); }
  else if (a.dataset.a === 'fzAlle') druckFz(fahrzeuge().map(f => codeVon(f.id)).filter(Boolean));
  else if (a.dataset.a === 'ortNeu') ortNeu();
});

/* Fahrzeug-Code: gleiches Format wie im Fahrtenbuch (fb_codes) */
async function fzCodeErstellen(id) {
  const f = fahrzeuge().find(x => x.id === id); if (!f) return null;
  const alt = S.fzCodes.filter(c => c.fz === id);
  const c = { id: token(), fz: id, name: f.name, typ: f.info || f.typ || '', kraftstoff: kraftstoff(id), org: org(), namen: namen(), aktiv: true, t: Date.now(), by: who() };
  const last = alt.filter(x => Number.isFinite(x.km)).sort((a, b) => (b.kmT || 0) - (a.kmT || 0))[0];
  if (last) { c.km = last.km; c.kmT = last.kmT; }
  const { id: cid, ...data } = c;
  await F.setDoc(F.doc(fs, 'fb_codes', cid), data);
  for (const o of alt) await F.deleteDoc(F.doc(fs, 'fb_codes', o.id)).catch(() => {});
  S.fzCodes = [...S.fzCodes.filter(x => x.fz !== id), c];
  return c;
}
async function fzDialog(id) {
  let c = codeVon(id);
  if (!c) { try { c = await fzCodeErstellen(id); } catch (e) { return msg('QR-Code konnte nicht erstellt werden.'); } if (!c) return; }
  const url = fzLink(c);
  codeDialog(`QR-Code ${c.name}`, 'Ins Fahrzeug kleben. Beim Scannen kommt zuerst die Auswahl «Fahrt erfassen» oder «Schaden- oder Verlustmeldung».', url,
    () => druckFz([c]),
    async () => { if (!confirm(`Neuen QR-Code für ${c.name} erstellen? Der alte Code im Fahrzeug funktioniert danach nicht mehr (auch nicht fürs Fahrtenbuch).`)) return; try { await fzCodeErstellen(id); fzDialog(id); msg('Neuer Code erstellt – bitte neu ausdrucken.'); } catch (e) { msg('Fehlgeschlagen.'); } });
}
async function ortNeu() {
  const name = (prompt('Name des Orts (steht auf dem Plakat):', S.orte.length ? '' : 'Büro Materialwart') || '').trim().slice(0, 60);
  if (!name) return;
  const id = token();
  try { await F.setDoc(F.doc(fs, 'sm_codes', id), { name, org: org(), namen: namen(), aktiv: true, t: Date.now(), by: who() }); }
  catch (e) { return msg(e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln prüfen.' : 'QR-Code konnte nicht erstellt werden.'); }
  ortDialog({ id, name, org: org() });
}
function ortDialog(c) {
  if (!c) return;
  codeDialog(`QR-Code ${c.name}`, 'Als Plakat aufhängen. Wer scannt, meldet einen Schaden oder Verlust an Feuerwehrmaterial oder persönlicher Ausrüstung.', ortLink(c),
    () => druckOrt(c),
    async () => {
      if (!confirm(`Neuen QR-Code für «${c.name}» erstellen? Das alte Plakat funktioniert danach nicht mehr.`)) return;
      const id = token();
      try { await F.setDoc(F.doc(fs, 'sm_codes', id), { name: c.name, org: org(), namen: namen(), aktiv: true, t: Date.now(), by: who() }); await F.deleteDoc(F.doc(fs, 'sm_codes', c.id)); ortDialog({ ...c, id }); msg('Neuer Code erstellt – bitte neu ausdrucken.'); }
      catch (e) { msg('Fehlgeschlagen.'); }
    },
    async () => { if (!confirm(`QR-Code «${c.name}» löschen? Das Plakat funktioniert danach nicht mehr. Die Meldungen bleiben.`)) return; try { await F.deleteDoc(F.doc(fs, 'sm_codes', c.id)); zu(); msg('Gelöscht.'); } catch (e) { msg('Fehlgeschlagen.'); } });
}
function codeDialog(t, info, url, druck, neu, del) {
  open(`<h2>${esc(t)}</h2><p class="mute" style="margin:0">${esc(info)}</p>
    <div class="qrbig">${qrSvg(url)}</div><p class="link">${esc(url)}</p>
    <div class="row" style="justify-content:flex-start"><button type="button" class="pri" data-a="druck">Drucken</button><button type="button" data-a="kopie">Link kopieren</button>${window.FWDemo && FWDemo.on ? '' : '<button type="button" data-a="test">Testen</button>'}</div>
    <p class="mute" style="font-size:14px;margin:14px 0 4px">Code verloren oder missbraucht? Ein neuer Code macht den alten sofort ungültig (dann neu ausdrucken).</p>
    <div class="row" style="justify-content:space-between"><span><button type="button" class="danger" data-a="neu">Neuen Code erstellen</button>${del ? ' <button type="button" class="danger" data-a="del">Löschen</button>' : ''}</span><button type="button" data-a="ab">Schliessen</button></div>`);
  const q = s => $('#dlgIn [data-a="' + s + '"]');
  q('ab').onclick = zu; q('druck').onclick = () => { zu(); druck(); }; q('neu').onclick = neu; if (del) q('del').onclick = del;
  if (q('test')) q('test').onclick = () => window.open(url, '_blank', 'noopener');
  q('kopie').onclick = async () => { try { await navigator.clipboard.writeText(url); msg('Link kopiert.'); } catch (e) { msg('Kopieren nicht möglich.'); } };
}

/* ---------- Drucken ---------- */
function drucke(html) { $('#print').innerHTML = html; setTimeout(() => window.print(), 300); }
function druckAs(l) {
  /* Klein (Bastian 2026-12-25: «maximal 1,5 cm hoch und breit»): Code 15 × 15 mm inkl. 1 Feld Rand, Fehlerkorrektur M
     (so wenig Punkte wie möglich, damit sie für die iPad-Kamera gross genug bleiben); weisser Rand des Etiketts = Ruhezone. */
  if (S.asGr !== 'gross') return drucke(`<div class="pg-as2">${l.map(p => `<div class="as2">${qrSvg(asText(p), 2, 'M', 1)}<div><img class="lg" src="${esc(logo())}" alt="">${p.nr ? `<p class="nr">${esc(p.nr)}</p>` : '<p class="k">ATEMSCHUTZ</p>'}<b>${esc(asName(p))}</b></div></div>`).join('')}</div>`);
  drucke(`<div class="pg-as">${l.map(p => `<div class="as">${qrSvg(asText(p), 3, 'Q')}<div><p class="k">ATEMSCHUTZ</p><b>${esc(asName(p))}</b><span>${esc(p.grad || '')}</span>${p.nr ? `<p class="nr">Nr. ${esc(p.nr)}</p>` : ''}</div></div>`).join('')}</div>`);
}
function druckFz(list) {
  drucke(`<div class="pg-fz">${list.map(c => `<div class="lab"><img src="${esc(logo())}" alt=""><div><p class="k">FAHRTENBUCH · SCHADEN / VERLUST</p><h3>${esc(c.name)}</h3></div>
    ${qrSvg(fzLink(c), 4)}<div><p><b>Nach jeder Fahrt scannen</b> · auch für Schaden- oder Verlustmeldungen</p><p>Handy-Kamera auf den Code halten · kein Login nötig</p><p style="margin-top:2mm">${esc(c.org || org())}</p></div></div>`).join('')}</div>`);
}
function druckOrt(c) {
  drucke(`<div class="poster"><img src="${esc(logo())}" alt=""><div><p class="k">MATERIALWART</p><h3>Schaden oder Verlust melden</h3>
    <p>Persönliche Ausrüstung oder Feuerwehrmaterial kaputt oder verloren?</p></div>
    ${qrSvg(ortLink(c), 6)}<div><p><b>Handy-Kamera auf den Code halten</b> · kein Login nötig</p><p style="margin-top:3mm">${esc(c.name)} · ${esc(c.org || org())}</p></div></div>`);
}

/* ---------- Demo-Modus: Beispielmeldungen ---------- */
let seeded = false;
function demoSeed() {
  if (seeded || !(window.FWDemo && FWDemo.on) || !S.stamm || S.meld.length) return;
  const nl = namen(), fz = fahrzeuge()[0]; if (!nl.length) return;
  seeded = true;
  const t = Date.now(), base = { code: '', uid: '', nf: 0, wo: '', gr: '' };
  const l = [
    { quelle: 'fz', kat: 'fz', art: 'schaden', was: 'Blaulicht hinten links', besch: 'Blaulicht hinten links flackert und fällt immer wieder aus.', urg: 1, bereit: 'Eingeschränkt', fz: fz ? fz.id : '', fzName: fz ? fz.name : 'TLF', status: 'offen', t: t - 2 * 3600e3 },
    { quelle: 'buero', kat: 'pers', art: 'schaden', was: 'Helm', gr: 'L', besch: 'Visier zerkratzt, Sicht schlecht.', urg: 0, status: 'arbeit', notiz: 'Neues Visier bestellt', t: t - 3 * 864e5 },
    { quelle: 'buero', kat: 'material', art: 'verlust', was: 'Handlampe', wo: 'Einsatz Hauptstrasse', besch: 'Nach dem Einsatz nicht mehr gefunden.', urg: 0, status: 'offen', t: t - 864e5 },
    { quelle: 'buero', kat: 'material', art: 'schaden', was: 'Leiter 4-teilig', wo: 'Depot Rheineck', besch: 'Sprosse 3 verbogen.', urg: 2, status: 'erledigt', notiz: 'Repariert und geprüft', t: t - 9 * 864e5 }
  ];
  l.forEach((m, i) => F.setDoc(F.doc(F.collection(fs, 'sm_meldungen')), { ...base, ...m, melder: nl[(i * 7) % nl.length] }));
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
