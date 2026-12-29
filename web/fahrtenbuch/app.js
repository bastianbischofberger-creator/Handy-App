/* Fahrtenbuch – Feuerwehr RTL (Bastian 2026-12-23: «Statistik über jedes Fahrzeug, gestützt auf die Grunddaten;
   QR-Code im Fahrzeug, Lenker scannt mit dem privaten Handy ohne Login, wählt seinen Namen aus den Grunddaten»).
   Daten (Firestore):
   - fb_fahrten/{id}   eine Fahrt: { fz, name, code, fahrer, km (Stand am Ende), liter (0 = nicht getankt), aussen, innen, text, t, uid, src 'qr'|'app' }
   - fb_codes/{code}   QR-Code eines Fahrzeugs (Zufallsschlüssel im Link): { fz, name, typ, kraftstoff, org, namen[], aktiv, km, kmT }
                       Die Namensliste ist eine Kopie der Personen aus Einstellungen › Grunddaten (das Handy ohne Login darf
                       die Grunddaten nicht lesen); die App hält sie automatisch aktuell.
   - config/fahrtenbuch { fz: { [Fahrzeug-ID]: { kraftstoff, startKm } } }
   Gefahrene Kilometer = Kilometerstand minus Stand der vorherigen Fahrt desselben Fahrzeugs (erste Fahrt: Anfangsstand).
   Erfassen ohne Login: fahrt.html (fahrt.js). */
const VERSION = '1.8.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dm = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (Number(n) || 0).toLocaleString('de-CH', { minimumFractionDigits: d, maximumFractionDigits: d });
const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
/* Grenzen für die Rückfrage (Bastian 2026-12-28), einstellbar im Zahnrad «Einstellungen», gelten für alle Fahrzeuge.
   Stehen in config/fahrtenbuch {maxKm, maxLiter} und als Kopie in jedem QR-Code (Handys ohne Login lesen nur fb_codes). */
const maxKm = () => FWFbFragen.cfg(S.set).maxKm, maxLiter = () => FWFbFragen.cfg(S.set).maxLiter;
const antTxt = r => FWFbFragen.text(r.antworten);   // Antworten auf eigene Fragen (Einstellungen › Fragen)
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Fahrzeuge, Kilometer, Tanken';

let F, fs, A, auth;
const S = { user: null, err: '', stamm: null, set: { fz: {} }, codes: [], fahrten: [], jahr: new Date().getFullYear(), view: 'alle', fz: null, alleLenker: false };
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const darf = r => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('fahrtenbuch', r); } catch (e) { return true; } };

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
  if (window.FWStamm) FWStamm.watch(F, fs, d => { S.stamm = d; namenAbgleichen(); demoSeed(); render(); });
  F.onSnapshot(F.doc(fs, 'config', 'fahrtenbuch'), d => { S.set = d.exists() ? d.data() : {}; if (!S.set.fz) S.set.fz = {}; S.setGeladen = true; namenAbgleichen(); render(); }, fail);
  F.onSnapshot(F.collection(fs, 'fb_codes'), q => { S.codes = q.docs.map(d => ({ id: d.id, ...d.data() })); namenAbgleichen(); render(); }, fail);
  F.onSnapshot(F.query(F.collection(fs, 'fb_fahrten'), F.orderBy('t', 'asc')), q => { S.fahrten = q.docs.map(d => ({ id: d.id, ...d.data() })); S.geladen = true; S.err = ''; sync(); namenAbgleichen(); demoSeed(); render(); }, fail);
}

/* ---------- Daten ---------- */
const fahrzeuge = () => {
  const l = Array.isArray(S.stamm && S.stamm.fahrzeuge) ? S.stamm.fahrzeuge : [];
  const ids = new Set(l.map(f => f.id));
  // Fahrzeuge mit Fahrten, die nicht mehr in den Grunddaten stehen, bleiben sichtbar (Statistik geht nicht verloren)
  const alt = [];
  for (const f of S.fahrten) if (f.fz && !ids.has(f.fz)) { ids.add(f.fz); alt.push({ id: f.fz, name: f.name || 'Fahrzeug', typ: '', alt: true }); }
  return [...l.filter(f => f && f.id && f.name), ...alt];
};
const namen = () => {
  const l = S.stamm && window.FWStamm ? FWStamm.personen(S.stamm).map(FWStamm.label).map(s => s.trim()).filter(Boolean) : [];
  return [...new Set(l)].sort((a, b) => a.localeCompare(b, 'de'));
};
const setFz = id => (S.set.fz && S.set.fz[id]) || {};
const kraftstoff = id => setFz(id).kraftstoff || 'Diesel';
const codeVon = id => S.codes.find(c => c.fz === id && c.aktiv) || null;
/* Alle Fahrten eines Fahrzeugs, älteste zuerst, mit gefahrenen km (diff) und Hinweis (flag) */
function verlauf(id) {
  const l = S.fahrten.filter(f => f.fz === id).sort((a, b) => a.t - b.t);
  let prev = Number.isFinite(setFz(id).startKm) ? setFz(id).startKm : null;
  return l.map(f => {
    const km = Number(f.km), r = { ...f, diff: null, flag: '', vorher: prev };
    if (prev != null && Number.isFinite(km)) {
      const d = km - prev;
      if (d < 0) { r.flag = 'Stand tiefer als bei der Fahrt davor'; r.diff = 0; }
      else { r.diff = d; if (d > maxKm()) r.flag = `Über ${nf(maxKm())} km seit der Fahrt davor – bitte prüfen`; }
    }
    if (+f.liter > maxLiter()) r.flag = (r.flag ? r.flag + ' · ' : '') + `Über ${nf(maxLiter())} Liter getankt – bitte prüfen`;
    // Der neue Stand gilt als Vergleich für die nächste Fahrt, auch wenn er tiefer ist (z. B. Vorgänger hat sich vertippt)
    if (Number.isFinite(km)) prev = km;
    return r;
  });
}
const imJahr = (l, y) => l.filter(f => new Date(f.t).getFullYear() === y);
function stat(l) {
  const s = { n: l.length, km: 0, liter: 0, tank: 0, aussen: 0, innen: 0, flags: 0, lenker: {}, monat: Array(12).fill(0) };
  for (const f of l) {
    const d = f.diff || 0; s.km += d; s.monat[new Date(f.t).getMonth()] += d;
    if (f.liter > 0) { s.liter += f.liter; s.tank++; }
    if (f.aussen) s.aussen++; if (f.innen) s.innen++; if (f.flag) s.flags++;
    const k = f.fahrer || 'unbekannt'; const L = s.lenker[k] || (s.lenker[k] = { n: 0, km: 0 }); L.n++; L.km += d;
  }
  s.verbrauch = s.km > 0 && s.liter > 0 ? s.liter / s.km * 100 : null;
  return s;
}
const verbrauchTxt = s => s.verbrauch == null ? '–' : nf(s.verbrauch, 1) + ' l/100 km';

/* ---------- Ansicht ---------- */
function jahre() {
  const ys = new Set([new Date().getFullYear(), S.jahr]); for (const f of S.fahrten) ys.add(new Date(f.t).getFullYear());
  const sel = $('#jahr'), l = [...ys].sort((a, b) => b - a);
  const html = l.map(y => `<option value="${y}"${y === S.jahr ? ' selected' : ''}>${y}</option>`).join('');
  if (sel.innerHTML !== html) sel.innerHTML = html;
}
$('#jahr').addEventListener('change', e => { S.jahr = +e.target.value; render(); });
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.view = b.dataset.v; S.fz = null; render(); scrollTo(0, 0); });

function render() {
  if (!S.user) return;
  jahre();
  $('#tQr').hidden = !darf('qr');
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.v === S.view && !S.fz);
  $('#noStamm').hidden = !!fahrzeuge().length;
  $('#vAlle').hidden = !(S.view === 'alle' && !S.fz);
  $('#vFz').hidden = !S.fz;
  $('#vQr').hidden = !(S.view === 'qr' && !S.fz);
  $('#tAus').hidden = !darf('auswertung');
  if (S.view === 'aus' && !darf('auswertung')) S.view = 'alle';
  $('#vAus').hidden = !(S.view === 'aus' && !S.fz);
  $('#bExp').hidden = !darf('export');
  $('#jahr').hidden = S.view === 'aus' && !S.fz;
  if (S.fz) renderFz(); else if (S.view === 'qr') renderQr(); else if (S.view === 'aus') renderAus(); else renderAlle();
}
const kpis = s => `<div class="kpi">
  <div><small>Fahrten</small><b>${nf(s.n)}</b></div>
  <div><small>Gefahrene Kilometer</small><b>${nf(s.km)}</b><span>km</span></div>
  <div><small>Getankt</small><b>${nf(s.liter, s.liter % 1 ? 1 : 0)}</b><span>Liter · ${nf(s.tank)}× getankt</span></div>
  <div><small>Ø Verbrauch</small><b>${s.verbrauch == null ? '–' : nf(s.verbrauch, 1)}</b><span>Liter pro 100 km</span></div>
</div>`;
function lenkerTabelle(s, max) {
  const l = Object.entries(s.lenker).sort((a, b) => b[1].n - a[1].n || b[1].km - a[1].km || a[0].localeCompare(b[0], 'de'));
  if (!l.length) return '<p class="empty">Noch keine Fahrten in diesem Jahr.</p>';
  const zeig = max && !S.alleLenker ? l.slice(0, max) : l;
  return `<table><thead><tr><th>Lenker</th><th class="n">Fahrten</th><th class="n">km</th></tr></thead><tbody>${zeig.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="n">${nf(v.n)}</td><td class="n">${nf(v.km)}</td></tr>`).join('')}</tbody></table>`
    + (max && l.length > max ? `<p style="margin:8px 0 0"><button type="button" data-a="lenkerAlle">${S.alleLenker ? 'Weniger zeigen' : `Alle ${l.length} Lenker zeigen`}</button></p>` : '');
}
function renderAlle() {
  const fzs = fahrzeuge(), all = [];
  const karten = fzs.map(f => {
    const v = verlauf(f.id), j = imJahr(v, S.jahr), s = stat(j); all.push(...j);
    const last = v[v.length - 1];
    return `<button type="button" class="fz" data-fz="${esc(f.id)}">
      <h3>${esc(f.name)}</h3><div class="t">${esc([f.info || f.typ, kraftstoff(f.id), f.alt ? 'nicht mehr in den Grunddaten' : ''].filter(Boolean).join(' · '))}</div>
      <dl><dt>Fahrten ${S.jahr}</dt><dt>Kilometer</dt><dd>${nf(s.n)}</dd><dd>${nf(s.km)} km</dd>
      <dt>Getankt</dt><dt>Ø Verbrauch</dt><dd>${nf(s.liter, s.liter % 1 ? 1 : 0)} l</dd><dd>${verbrauchTxt(s)}</dd>
      <dt>Letzter Stand</dt><dt>Letzte Fahrt</dt><dd>${last && Number.isFinite(+last.km) ? nf(last.km) + ' km' : '–'}</dd><dd>${last ? dmy(last.t) : '–'}</dd></dl>
      ${s.flags ? `<div class="warn">⚠ ${s.flags} Fahrt${s.flags === 1 ? '' : 'en'} bitte prüfen</div>` : ''}
      ${!f.alt && !codeVon(f.id) && darf('qr') ? '<div class="warn" style="color:var(--mute)">Noch kein QR-Code</div>' : ''}
    </button>`;
  }).join('');
  const s = stat(all);
  const rem = all.filter(f => f.text).sort((a, b) => b.t - a.t).slice(0, 8);
  $('#vAlle').innerHTML = `${pruefHtml()}<h2>Alle Fahrzeuge · ${S.jahr}</h2>${kpis(s)}
    <div class="grid">${karten || ''}</div>
    <div class="cols">
      <div class="card"><h2>Lenker – alle Fahrzeuge</h2>${lenkerTabelle(s, 10)}</div>
      <div class="card"><h2>Bemerkungen der Lenker</h2>${rem.length ? rem.map(f => `<div style="margin-bottom:10px"><b>${dmy(f.t)} ${hm(f.t)} · ${esc(fzName(f.fz, f.name))}</b> <span class="mute">${esc(f.fahrer)}</span><div class="rem">${esc(f.text)}</div></div>`).join('') : '<p class="empty">Keine Bemerkungen in diesem Jahr.</p>'}</div>
    </div>`;
}
/* ---------- Zu prüfen (Bastian 28.12.): Lenker hat eine Rückfrage mit «Ja» bestätigt ----------
   pruefOffen === true kommt vom Handy. Ältere Handy-Seiten / Regel noch nicht veröffentlicht: auffällige QR-Fahrten ab 28.12.2026
   ohne Prüfvermerk gelten auch als offen; die App setzt dann pruefOffen nach (für die Zahl auf der Startseite). */
const PRUEF_AB = new Date(2026, 11, 28).getTime();
const istOffen = r => r.pruefOffen === true || (r.pruefOffen === undefined && !r.geprueft && r.src === 'qr' && r.flag && r.t >= PRUEF_AB);
function zuPruefen() {
  const l = [];
  for (const f of fahrzeuge()) for (const r of verlauf(f.id)) if (istOffen(r)) l.push(r);
  return l.sort((a, b) => b.t - a.t);
}
let nachgesetzt = new Set();
function pruefNachsetzen(l) {
  if (!darf('pruefen') || (window.FWDemo && FWDemo.on)) return;
  for (const r of l) if (r.pruefOffen === undefined && !nachgesetzt.has(r.id)) { nachgesetzt.add(r.id); F.updateDoc(F.doc(fs, 'fb_fahrten', r.id), { pruefOffen: true, pruefen: r.flag.slice(0, 120) }).catch(() => {}); }
}
function pruefHtml() {
  if (!darf('pruefen')) return '';
  const l = zuPruefen(); pruefNachsetzen(l);
  if (!l.length) return '';
  return `<div class="card pruef"><h2>Zu prüfen · ${l.length}</h2>
    <p class="mute" style="margin:-4px 0 10px;font-size:15px">Der Lenker hat die Rückfrage «Ist dein Eintrag korrekt?» mit Ja bestätigt.</p>
    ${l.map(r => `<div class="prow"><div><b>${dmy(r.t)} ${hm(r.t)} · ${esc(fzName(r.fz, r.name))}</b> <span class="mute">${esc(r.fahrer)}</span>
      <div>Eingabe: ${Number.isFinite(+r.km) ? nf(r.km) + ' km' : '–'}${r.liter > 0 ? ' · ' + nf(r.liter, r.liter % 1 ? 1 : 0) + ' Liter' : ''} · Letzter Stand davor: ${Number.isFinite(+r.kmVorher) && r.kmVorher >= 0 ? nf(r.kmVorher) + ' km' : r.vorher != null ? nf(r.vorher) + ' km' : '–'}</div>
      ${r.flag ? `<div class="flag">⚠ ${esc(r.flag)}</div>` : ''}${antTxt(r) ? `<div class="mute" style="font-size:14px">${esc(antTxt(r))}</div>` : ''}${r.text ? `<div class="rem">${esc(r.text)}</div>` : ''}</div>
      <div class="row" style="margin:0"><button type="button" data-ok="${esc(r.id)}">Erledigt</button>${darf('bearbeiten') ? `<button type="button" data-edit="${esc(r.id)}">Korrigieren</button>` : ''}</div></div>`).join('')}</div>`;
}
async function pruefErledigt(id) {
  try { await F.updateDoc(F.doc(fs, 'fb_fahrten', id), { pruefOffen: false, geprueft: { t: Date.now(), by: who() } }); msg('Als erledigt markiert.'); }
  catch (e) { msg(e && e.code === 'permission-denied' ? 'Keine Berechtigung.' : 'Speichern fehlgeschlagen.'); }
}

const fzName = (id, alt) => { const f = fahrzeuge().find(x => x.id === id); return f ? f.name : alt || 'Fahrzeug'; };
$('#vAlle').addEventListener('click', e => {
  const ok = e.target.closest('[data-ok]'); if (ok) return pruefErledigt(ok.dataset.ok);
  const ed = e.target.closest('[data-edit]'); if (ed) { const r = S.fahrten.find(x => x.id === ed.dataset.edit); if (r) editFahrt(r); return; }
  const b = e.target.closest('[data-fz]'); if (b) { S.fz = b.dataset.fz; render(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-a="lenkerAlle"]')) { S.alleLenker = !S.alleLenker; render(); }
});

function renderFz() {
  const f = fahrzeuge().find(x => x.id === S.fz);
  if (!f) { S.fz = null; return render(); }
  const v = verlauf(f.id), j = imJahr(v, S.jahr), s = stat(j), max = Math.max(1, ...s.monat), set = setFz(f.id), code = codeVon(f.id);
  const zeilen = [...j].reverse().map(r => `<tr>
    <td>${dmy(r.t)}<br><small class="mute">${hm(r.t)}</small></td>
    <td>${esc(r.fahrer)}${r.src === 'app' ? '<br><small class="mute">nachgetragen</small>' : ''}</td>
    <td class="n">${Number.isFinite(+r.km) ? nf(r.km) : '–'}</td>
    <td class="n">${r.diff == null ? '–' : nf(r.diff)}</td>
    <td class="n">${r.liter > 0 ? nf(r.liter, r.liter % 1 ? 1 : 0) + ' l' : '–'}</td>
    <td>${r.aussen ? '<span class="ja">aussen</span>' : ''}${r.aussen && r.innen ? ' + ' : ''}${r.innen ? '<span class="ja">innen</span>' : ''}${!r.aussen && !r.innen ? '–' : ''}</td>
    <td>${antTxt(r) ? `<div style="font-size:14px">${esc(antTxt(r))}</div>` : ''}${r.text ? `<div class="rem">${esc(r.text)}</div>` : ''}${r.flag ? `<div class="flag">⚠ ${esc(r.flag)}</div>` : ''}</td>
    <td>${darf('bearbeiten') ? `<button type="button" data-edit="${esc(r.id)}">Ändern</button>` : ''}</td></tr>`).join('');
  $('#vFz').innerHTML = `<button type="button" class="back" data-a="zurueck">← Alle Fahrzeuge</button>
    <div class="dh"><h2>${esc(f.name)} · ${S.jahr}</h2>
      ${darf('bearbeiten') && !f.alt ? '<button type="button" data-a="neu">+ Fahrt nachtragen</button>' : ''}
      ${darf('qr') && !f.alt ? `<button type="button" data-a="qr">${code ? 'QR-Code' : 'QR-Code erstellen'}</button><button type="button" data-a="einst" title="Kraftstoff und Anfangs-Kilometerstand">⚙ Fahrzeug</button>` : ''}</div>
    <p class="mute" style="margin:-6px 0 12px">${esc([f.info || f.typ, kraftstoff(f.id), Number.isFinite(set.startKm) ? 'Anfangsstand ' + nf(set.startKm) + ' km' : ''].filter(Boolean).join(' · '))}</p>
    ${kpis(s)}
    <div class="cols">
      <div class="card"><h2>Kilometer pro Monat</h2><div class="bars">${s.monat.map((k, i) => `<div><em>${k ? nf(k) : ''}</em><i style="height:${Math.round(k / max * 100)}%"></i>${MONATE[i]}</div>`).join('')}</div></div>
      <div class="card"><h2>Lenker</h2>${lenkerTabelle(s)}</div>
    </div>
    <div class="kpi"><div><small>Aussen gereinigt</small><b>${nf(s.aussen)}×</b></div><div><small>Innen gereinigt</small><b>${nf(s.innen)}×</b></div>
      <div><small>Ø km pro Fahrt</small><b>${s.n ? nf(s.km / s.n) : '–'}</b></div><div><small>Bemerkungen</small><b>${nf(j.filter(r => r.text).length)}</b></div></div>
    <div class="card"><h2>Fahrten ${S.jahr}</h2>${zeilen ? `<div style="overflow-x:auto"><table><thead><tr><th>Datum</th><th>Lenker</th><th class="n">Km-Stand</th><th class="n">Gefahren</th><th class="n">Getankt</th><th>Gereinigt</th><th>Bemerkung</th><th></th></tr></thead><tbody>${zeilen}</tbody></table></div>` : '<p class="empty">Noch keine Fahrten in diesem Jahr.</p>'}</div>`;
}
$('#vFz').addEventListener('click', e => {
  const a = e.target.closest('[data-a]'), ed = e.target.closest('[data-edit]');
  if (ed) return editFahrt(S.fahrten.find(x => x.id === ed.dataset.edit));
  if (!a) return;
  if (a.dataset.a === 'zurueck') { S.fz = null; render(); }
  else if (a.dataset.a === 'neu') editFahrt(null);
  else if (a.dataset.a === 'qr') qrDialog(S.fz);
  else if (a.dataset.a === 'einst') einstDialog(S.fz);
  else if (a.dataset.a === 'lenkerAlle') { S.alleLenker = !S.alleLenker; render(); }
});

/* ---------- Dialoge ---------- */
const dlg = $('#dlg');
const zu = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) zu(); });
function open(html) { $('#dlgIn').innerHTML = html; if (!dlg.open) dlg.showModal(); }
const ynHtml = (k, v) => `<div class="yn" data-yn="${k}"><button type="button" data-v="1" class="${v ? 'on' : ''}">Ja</button><button type="button" data-v="0" class="${v ? '' : 'on'}">Nein</button></div>`;
const ynVal = k => !!$(`#dlgIn [data-yn="${k}"] .on[data-v="1"]`);
$('#dlgIn').addEventListener('click', e => { const b = e.target.closest('[data-yn] button'); if (b) for (const x of b.parentNode.children) x.classList.toggle('on', x === b); });

function editFahrt(r) {
  if (!darf('bearbeiten')) return;
  const fzId = r ? r.fz : S.fz, t = r ? r.t : Date.now(), d = new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const nl = namen(); if (r && r.fahrer && !nl.includes(r.fahrer)) nl.unshift(r.fahrer);
  open(`<h2>${r ? 'Fahrt ändern' : 'Fahrt nachtragen'} · ${esc(fzName(fzId, r && r.name))}</h2>
    <form id="fEd">
      <label>Datum und Zeit<input name="t" type="datetime-local" value="${d}" required></label>
      ${(() => { const fa = FWFbFragen.alle(FWFbFragen.cfg(S.set).fragen).find(q => q.key === 'fahrtart'), cur = r && r.antworten && r.antworten.fahrtart ? r.antworten.fahrtart.a : ''; return fa ? `<label>${esc(fa.text)}<select name="fahrtart"><option value="">– wählen –</option>${[...new Set([...(fa.optionen || []), ...(cur ? [cur] : [])])].map(o => `<option${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : ''; })()}
      <label>Lenker<select name="fahrer" required><option value="">– wählen –</option>${nl.map(n => `<option${r && r.fahrer === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="two"><label>Km-Stand am Ende<input name="km" type="number" inputmode="numeric" min="0" max="2000000" step="1" value="${r && Number.isFinite(+r.km) ? r.km : ''}" required></label>
      <label>Getankt (Liter, 0 = nein)<input name="liter" type="number" inputmode="decimal" min="0" max="1000" step="0.01" value="${r ? r.liter || 0 : 0}"></label></div>
      <div class="two"><label>Aussen gereinigt${ynHtml('aussen', r && r.aussen)}</label><label>Innen gereinigt${ynHtml('innen', r && r.innen)}</label></div>
      <label>Bemerkung<textarea name="text" maxlength="500">${esc(r ? r.text : '')}</textarea></label>
      <p class="err" id="edErr"></p>
      <div class="row">${r ? '<button type="button" class="danger" data-a="del" style="margin-right:auto">Löschen</button>' : ''}<button type="button" data-a="ab">Abbrechen</button><button class="pri">Speichern</button></div>
    </form>`);
  const f = $('#fEd');
  f.querySelector('[data-a="ab"]').onclick = zu;
  const del = f.querySelector('[data-a="del"]');
  if (del) del.onclick = async () => { if (!confirm('Diese Fahrt wirklich löschen?')) return; try { await F.deleteDoc(F.doc(fs, 'fb_fahrten', r.id)); zu(); msg('Fahrt gelöscht.'); } catch (e) { $('#edErr').textContent = 'Löschen fehlgeschlagen.'; } };
  f.onsubmit = async e => {
    e.preventDefault();
    const km = Math.round(+f.km.value), liter = Math.round((+f.liter.value || 0) * 100) / 100, tt = new Date(f.t.value).getTime();
    if (!f.fahrer.value || !Number.isFinite(km) || km < 0 || !Number.isFinite(tt)) return $('#edErr').textContent = 'Bitte Lenker, Datum und Km-Stand angeben.';
    /* Bastian 28.12.: tiefer als die Fahrt davor, höher als die Fahrt danach oder über 500 km mehr nur nach Bestätigung */
    const nb = S.fahrten.filter(x => x.fz === fzId && (!r || x.id !== r.id) && Number.isFinite(+x.km));
    const vor = nb.filter(x => x.t <= tt).sort((a, b) => b.t - a.t)[0], nach = nb.filter(x => x.t > tt).sort((a, b) => a.t - b.t)[0];
    const st = setFz(fzId).startKm, vKm = vor ? +vor.km : Number.isFinite(st) ? st : null;
    let warn = '';
    if (vKm != null && km < vKm) warn = `Der Stand ist tiefer als ${vor ? 'bei der Fahrt davor (' + dmy(vor.t) + ')' : 'der Anfangsstand'}: ${nf(vKm)} km.`;
    else if (vKm != null && km - vKm > maxKm()) warn = `Das wären ${nf(km - vKm)} km seit ${vor ? 'der Fahrt davor' : 'dem Anfangsstand'} (${nf(vKm)} km), mehr als ${nf(maxKm())} km.`;
    else if (nach && km > +nach.km) warn = `Der Stand ist höher als bei der Fahrt danach (${dmy(nach.t)}): ${nf(+nach.km)} km.`;
    if (!warn && liter > maxLiter()) warn = `Das sind mehr als ${nf(maxLiter())} Liter.`;
    if (warn && f.dataset.ok !== km + '/' + liter) { f.dataset.ok = km + '/' + liter; return $('#edErr').textContent = warn + ' Stimmt er trotzdem? Dann nochmals «Speichern» tippen.'; }
    const fa = f.fahrtart ? f.fahrtart.value : '', antworten = { ...((r && r.antworten) || {}) };
    if (fa) antworten.fahrtart = { f: 'Art der Fahrt?', a: fa }; else delete antworten.fahrtart;
    const data = { antworten, fz: fzId, name: fzName(fzId, r && r.name), fahrer: f.fahrer.value, km, liter: liter > 0 ? liter : 0, aussen: ynVal('aussen'), innen: ynVal('innen'), text: f.text.value.trim().slice(0, 500), t: tt };
    try {
      if (r) await F.setDoc(F.doc(fs, 'fb_fahrten', r.id), { ...data, geaendert: { t: Date.now(), by: who() }, ...(r.pruefOffen || r.pruefOffen === undefined && r.src === 'qr' && r.t >= PRUEF_AB ? { pruefOffen: false, geprueft: { t: Date.now(), by: who() } } : {}) }, { merge: true });
      else await F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), { ...data, code: '', uid: '', src: 'app', by: who() });
      zu(); msg(r ? 'Fahrt geändert.' : 'Fahrt nachgetragen.');
    } catch (err) { $('#edErr').textContent = err && err.code === 'permission-denied' ? 'Keine Berechtigung.' : 'Speichern fehlgeschlagen.'; }
  };
}

function einstDialog(id) {
  const s = setFz(id);
  open(`<h2>${esc(fzName(id))} – Fahrzeug</h2><form id="fSet">
    <label>Kraftstoff<select name="k">${['Diesel', 'Benzin'].map(k => `<option${kraftstoff(id) === k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
    <label>Anfangs-Kilometerstand (wenn bekannt)<input name="km" type="number" inputmode="numeric" min="0" step="1" value="${Number.isFinite(s.startKm) ? s.startKm : ''}"></label>
    <p class="mute" style="font-size:14px;margin-top:-6px">Damit zählen schon bei der ersten Fahrt die gefahrenen Kilometer. Leer lassen: gezählt wird ab der zweiten Fahrt.</p>
    <p class="err" id="sErr"></p>
    <div class="row"><button type="button" data-a="ab">Abbrechen</button><button class="pri">Speichern</button></div></form>`);
  const f = $('#fSet'); f.querySelector('[data-a="ab"]').onclick = zu;
  f.onsubmit = async e => {
    e.preventDefault();
    const v = f.km.value.trim(), startKm = v === '' ? null : Math.round(+v);
    if (startKm != null && (!Number.isFinite(startKm) || startKm < 0)) return $('#sErr').textContent = 'Kilometerstand prüfen.';
    try {
      await F.setDoc(F.doc(fs, 'config', 'fahrtenbuch'), { fz: { [id]: { kraftstoff: f.k.value, startKm: startKm == null ? F.deleteField() : startKm } }, upd: Date.now(), by: who() }, { merge: true });
      const c = codeVon(id); if (c && c.kraftstoff !== f.k.value) await F.updateDoc(F.doc(fs, 'fb_codes', c.id), { kraftstoff: f.k.value });
      zu(); msg('Gespeichert.');
    } catch (err) { $('#sErr').textContent = 'Speichern fehlgeschlagen.'; }
  };
}

/* Zahnrad «Einstellungen»: Grenzen für die Rückfrage beim Erfassen (für alle Fahrzeuge) */
$('#bSet').addEventListener('click', () => {
  if (!S.user) return;
  open(`<h2>Einstellungen · Fragen und Grenzen</h2><p class="mute" style="font-size:15px;margin:0 0 10px">Dasselbe wie in der Kachel Einstellungen › Apps › Fahrtenbuch. Eine Änderung gilt sofort an beiden Orten und auf allen Handys.</p>
    <div id="fbEd"></div><div class="row"><button type="button" data-a="ab">Schliessen</button></div>`);
  $('#dlg').style.width = 'min(860px,96vw)';
  const ed = FWFbFragen.editor($('#fbEd'), { F, fs, darf: darf('fragen'), who, msg, done: zu });
  $('#dlgIn [data-a="ab"]').onclick = () => { if (ed.dirty && !confirm('Änderungen verwerfen?')) return; zu(); };
  dlg.addEventListener('close', () => { ed.stop(); $('#dlg').style.width = ''; }, { once: true });
});

/* ---------- QR-Codes ---------- */
const token = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const linkVon = c => new URL('fahrt.html?c=' + encodeURIComponent(c.id), location.href).href;
const qrSvg = (txt, cell = 6) => { const q = qrcode(0, 'M'); q.addData(txt, 'Byte'); q.make(); return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true }); };
const org = () => (window.FWPlattform && FWPlattform.kurz()) || (S.stamm && S.stamm.org) || CFG.feuerwehr || 'Feuerwehr';
async function codeErstellen(id) {
  const f = fahrzeuge().find(x => x.id === id); if (!f) return null;
  const alt = S.codes.filter(c => c.fz === id);
  const c = { id: token(), fz: id, name: f.name, typ: f.info || f.typ || '', kraftstoff: kraftstoff(id), org: org(), namen: namen(), maxKm: maxKm(), maxLiter: maxLiter(), fragen: FWFbFragen.cfg(S.set).fragen, aktiv: true, t: Date.now(), by: who() };
  const last = verlauf(id).pop(); if (last && Number.isFinite(+last.km)) { c.km = +last.km; c.kmT = last.t; }
  const { id: cid, ...data } = c;
  await F.setDoc(F.doc(fs, 'fb_codes', cid), data);
  for (const o of alt) await F.deleteDoc(F.doc(fs, 'fb_codes', o.id)).catch(() => {});
  S.codes = [...S.codes.filter(x => x.fz !== id), c];
  return c;
}
/* Namensliste und Fahrzeugname in den QR-Codes aktuell halten (Handys ohne Login lesen nur diese Kopie) */
let abgl = 0;
function namenAbgleichen() {
  if (!S.stamm || !S.codes.length || !darf('qr') || !S.setGeladen) return;
  clearTimeout(abgl); abgl = setTimeout(() => {
    const nl = namen(), sig = JSON.stringify(nl);
    for (const c of S.codes) {
      const f = fahrzeuge().find(x => x.id === c.fz && !x.alt); const upd = {};
      if (nl.length && JSON.stringify(c.namen || []) !== sig) upd.namen = nl;
      if (f && f.name !== c.name) upd.name = f.name;
      if (c.maxKm !== maxKm()) upd.maxKm = maxKm(); if (c.maxLiter !== maxLiter()) upd.maxLiter = maxLiter();
      { const fr = FWFbFragen.cfg(S.set).fragen; if (!FWFbFragen.gleich(c.fragen || null, fr)) upd.fragen = fr; }
      if (S.geladen) { const last = verlauf(c.fz).filter(x => Number.isFinite(+x.km)).pop(); const km = last ? Math.round(+last.km) : null;
        if (km != null && (c.km !== km || c.kmT !== last.t)) { upd.km = km; upd.kmT = Math.round(last.t); } }
      if (Object.keys(upd).length) F.updateDoc(F.doc(fs, 'fb_codes', c.id), upd).catch(e => console.warn(e));
    }
  }, 800);
}
async function qrDialog(id) {
  let c = codeVon(id);
  if (!c) { try { c = await codeErstellen(id); } catch (e) { return msg('QR-Code konnte nicht erstellt werden.'); } if (!c) return; }
  const url = linkVon(c);
  open(`<h2>QR-Code ${esc(c.name)}</h2>
    <p class="mute" style="margin:0">Ausdrucken und ins Fahrzeug kleben. Der Lenker scannt ihn mit dem eigenen Handy – ohne Anmeldung – und wählt zuerst «Fahrt erfassen» oder «Schaden- oder Verlustmeldung». Derselbe Code erscheint auch in der Materialverwaltung.</p>
    <div class="qrbig">${qrSvg(url)}</div>
    <p class="link">${esc(url)}</p>
    <div class="row" style="justify-content:flex-start"><button type="button" class="pri" data-a="druck">Drucken</button><button type="button" data-a="kopie">Link kopieren</button>${window.FWDemo && FWDemo.on ? '' : '<button type="button" data-a="test">Testen</button>'}</div>
    <p class="mute" style="font-size:14px;margin:14px 0 4px">Code verloren oder missbraucht? Ein neuer Code macht den alten sofort ungültig (dann neu ausdrucken). Die Fahrten bleiben.</p>
    <div class="row" style="justify-content:space-between"><button type="button" class="danger" data-a="neu">Neuen Code erstellen</button><button type="button" data-a="ab">Schliessen</button></div>`);
  const q = s => $('#dlgIn [data-a="' + s + '"]');
  q('ab').onclick = zu;
  q('druck').onclick = () => drucken([c]);
  if (q('test')) q('test').onclick = () => window.open(url, '_blank', 'noopener');
  q('kopie').onclick = async () => { try { await navigator.clipboard.writeText(url); msg('Link kopiert.'); } catch (e) { msg('Kopieren nicht möglich.'); } };
  q('neu').onclick = async () => { if (!confirm(`Neuen QR-Code für ${c.name} erstellen? Der alte Code im Fahrzeug funktioniert danach nicht mehr.`)) return; try { await codeErstellen(id); qrDialog(id); msg('Neuer Code erstellt – bitte neu ausdrucken.'); } catch (e) { msg('Fehlgeschlagen.'); } };
}
function drucken(list) {
  const logo = (document.querySelector('.top img') || {}).src || 'logo.png';
  $('#print').innerHTML = list.map(c => `<div class="lab"><img src="${esc(logo)}" alt=""><div><p class="k">FAHRTENBUCH · SCHADEN / VERLUST</p><h3>${esc(c.name)}</h3></div>
    ${qrSvg(linkVon(c), 4)}<div><p><b>Nach jeder Fahrt scannen</b> · auch für Schaden- oder Verlustmeldungen</p><p>Handy-Kamera auf den Code halten · kein Login nötig</p><p style="margin-top:2mm">${esc(c.org || org())}</p></div></div>`).join('');
  setTimeout(() => window.print(), 300);
}
function renderQr() {
  if (!darf('qr')) { $('#vQr').innerHTML = '<p class="empty">Deine Rolle darf die QR-Codes nicht verwalten.</p>'; return; }
  const fzs = fahrzeuge().filter(f => !f.alt);
  $('#vQr').innerHTML = `<div class="dh"><h2 style="font-size:24px">QR-Codes für die Fahrzeuge</h2>${fzs.some(f => codeVon(f.id)) ? '<button type="button" data-a="alle">Alle drucken</button>' : ''}</div>
    <p class="mute" style="margin:0 0 6px">Pro Fahrzeug ein eigener Code. Die Namen zum Antippen kommen aus Einstellungen › Grunddaten › Personen und werden automatisch nachgeführt.</p>
    ${fzs.map(f => { const c = codeVon(f.id); return `<div class="qr"><div><b>${esc(f.name)}</b><span class="st${c ? ' on' : ''}">${c ? '✓ QR-Code aktiv · ' + esc(kraftstoff(f.id)) : 'Noch kein QR-Code'}</span></div>
      <button type="button" data-qr="${esc(f.id)}"${c ? '' : ' class="pri"'}>${c ? 'Anzeigen / drucken' : 'QR-Code erstellen'}</button><button type="button" data-set="${esc(f.id)}">⚙ Fahrzeug</button></div>`; }).join('') || '<p class="empty">Keine Fahrzeuge in den Grunddaten.</p>'}
    ${namen().length ? '' : '<p class="err" style="margin-top:10px">Noch keine Personen in den Grunddaten – ohne Namen kann niemand eine Fahrt erfassen.</p>'}`;
}
$('#vQr').addEventListener('click', e => {
  const b = e.target.closest('[data-qr]'), st = e.target.closest('[data-set]'), a = e.target.closest('[data-a="alle"]');
  if (b) qrDialog(b.dataset.qr); else if (st) einstDialog(st.dataset.set);
  else if (a) drucken(fahrzeuge().map(f => codeVon(f.id)).filter(Boolean));
});

/* ---------- Export (Excel, PDF, Word, Text) und Auswertung – Bastian 2026-12-28, eigene Rechte «export» / «auswertung» ---------- */
/* Art der Fahrt: Antwort der festen Frage «fahrtart»; ist die neue Regel noch nicht veröffentlicht, steht sie vorne in der Bemerkung */
const fahrtArt = r => { const a = r.antworten && r.antworten.fahrtart && r.antworten.fahrtart.a; if (a) return String(a); const m = /Art der Fahrt\?\s*([^·\n]+)/.exec(r.text || ''); return m ? m[1].trim() : ''; };
const antwortWert = x => !x ? '' : typeof x.a === 'boolean' ? (x.a ? 'Ja' : 'Nein') : x.a == null || x.a === '' ? '' : String(x.a).replace('.', ',') + (x.e ? ' ' + x.e : '');
const jn = v => v ? 'Ja' : 'Nein';
const alleZeilen = ids => ids.flatMap(id => verlauf(id));
function exportSpalten() {
  const sp = [
    { id: 'datum', label: 'Datum', art: 'datum', fix: true, get: r => r.t },
    { id: 'fz', label: 'Fahrzeug', art: 'text', fix: true, get: r => fzName(r.fz, r.name) },
    { id: 'zeit', label: 'Zeit', art: 'text', get: r => hm(r.t) },
    { id: 'fahrer', label: 'Lenker', art: 'text', get: r => r.fahrer || '' },
    { id: 'fahrtart', label: 'Art der Fahrt', art: 'text', get: fahrtArt },
    { id: 'km', label: 'Km-Stand', art: 'zahl', get: r => Number.isFinite(+r.km) ? +r.km : '' },
    { id: 'vorher', label: 'Km-Stand davor', art: 'zahl', get: r => r.vorher ?? '' },
    { id: 'diff', label: 'Gefahrene km', art: 'zahl', get: r => r.diff ?? '' },
    { id: 'liter', label: 'Getankt (Liter)', art: 'zahl', get: r => r.liter > 0 ? +r.liter : '' },
    { id: 'kraftstoff', label: 'Kraftstoff', art: 'text', get: r => kraftstoff(r.fz) },
    { id: 'aussen', label: 'Aussen gereinigt', art: 'text', get: r => jn(r.aussen) },
    { id: 'innen', label: 'Innen gereinigt', art: 'text', get: r => jn(r.innen) }
  ];
  // Antworten auf selbst angelegte Fragen: je Frage eine Spalte (auch gelöschte Fragen bleiben lesbar)
  const fr = new Map();
  for (const q of FWFbFragen.alle(FWFbFragen.cfg(S.set).fragen)) if (!q.key) fr.set(q.id, q.text);
  for (const r of S.fahrten) for (const [id, x] of Object.entries(r.antworten || {})) if (id !== 'fahrtart' && x && !fr.has(id)) fr.set(id, x.f || 'Frage');
  for (const [id, f] of fr) sp.push({ id: 'q_' + id, label: String(f).replace(/\?$/, ''), art: 'text', get: r => antwortWert(r.antworten && r.antworten[id]) });
  sp.push(
    { id: 'text', label: 'Bemerkung', art: 'text', get: r => r.text || '' },
    { id: 'flag', label: 'Hinweis', art: 'text', get: r => r.flag || '' },
    { id: 'pruef', label: 'Zu prüfen', art: 'text', get: r => istOffen(r) ? 'offen' : r.geprueft ? 'erledigt ' + dmy(r.geprueft.t) + (r.geprueft.by ? ' (' + r.geprueft.by + ')' : '') : '' },
    { id: 'src', label: 'Erfasst', art: 'text', get: r => r.src === 'app' ? 'nachgetragen' + (r.by ? ' von ' + r.by : '') : 'QR-Code' },
    { id: 'geaendert', label: 'Geändert', art: 'text', get: r => r.geaendert ? dmy(r.geaendert.t) + ' ' + hm(r.geaendert.t) + (r.geaendert.by ? ' (' + r.geaendert.by + ')' : '') : '' }
  );
  return sp;
}
const alleJahre = () => { const ys = new Set([new Date().getFullYear(), S.jahr]); for (const f of S.fahrten) ys.add(new Date(f.t).getFullYear()); return [...ys].sort((a, b) => b - a); };
$('#bExp').addEventListener('click', () => {
  if (!darf('export') || !window.FBExport) return;
  FBExport.open({ fahrzeuge: fahrzeuge().map(f => ({ id: f.id, name: f.name })), zeilen: alleZeilen, spalten: exportSpalten(), jahre: alleJahre(), jahr: S.jahr, vorwahl: S.fz, org: org(), wer: who(), msg });
});
function renderAus() {
  if (!darf('auswertung') || !window.FBAuswertung) { $('#vAus').innerHTML = '<p class="empty">Deine Rolle darf keine Auswertungen machen.</p>'; return; }
  FBAuswertung.render($('#vAus'), { fahrzeuge: fahrzeuge().map(f => ({ id: f.id, name: f.name })), zeilen: alleZeilen, namen: namen(), art: fahrtArt,
    antworten: r => Object.entries(r.antworten || {}).filter(([id]) => id !== 'fahrtart').map(([, x]) => x), jahre: alleJahre(), jahr: S.jahr, org: org(), wer: who(), msg });
}

/* ---------- Demo-Modus: Beispielfahrten, damit die Statistik etwas zeigt ---------- */
let seeded = false;
function demoSeed() {
  if (seeded || !(window.FWDemo && FWDemo.on) || !S.stamm || S.fahrten.length) return;
  const fzs = fahrzeuge().filter(f => !f.alt), nl = namen(); if (!fzs.length || !nl.length) return;
  seeded = true;
  let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const jetzt = Date.now(), y0 = new Date(new Date().getFullYear(), 0, 5).getTime();
  fzs.forEach((f, i) => {
    let km = 18000 + Math.round(rnd() * 40000), t = y0 + rnd() * 5 * 864e5;
    const lenker = nl.filter((_, k) => (k + i) % 4 === 0).slice(0, 8);
    while (t < jetzt) {
      const d = 4 + Math.round(rnd() * 60); km += d;
      const tank = rnd() < 0.18, ref = { fz: f.id, name: f.name, code: '', uid: '', src: 'qr', fahrer: lenker[Math.floor(rnd() * lenker.length)] || nl[0], km, liter: tank ? Math.round((20 + rnd() * 60) * 10) / 10 : 0, aussen: rnd() < 0.15, innen: rnd() < 0.1, text: rnd() < 0.06 ? ['Reifendruck vorne links tief', 'Blaulicht hinten flackert', 'Wischerblätter ersetzen', 'Kleiner Kratzer Tür rechts'][Math.floor(rnd() * 4)] : '', t: Math.round(t) };
      F.setDoc(F.doc(F.collection(fs, 'fb_fahrten')), ref);
      t += (2 + rnd() * 9) * 864e5;
    }
  });
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
