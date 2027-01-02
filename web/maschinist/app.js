/* Maschinist – Feuerwehr RTL (Bastian 2026-12-28: «mach die App für die Zukunft», gewählt: Checklisten pro Fahrzeug,
   Fahrzeugdaten, aktueller Einsatz mit Route, Direkt zu Wassertransport/Fahrtenbuch/Schadenmeldung, Ortung ein/aus).
   Gedacht für ein Handy pro Grossfahrzeug: Das Fahrzeug wird einmal pro Gerät gewählt (localStorage fw-ma-fz).
   Daten (keine neue Firestore-Regel, config/* lesen und schreiben alle Konten):
   - config/stammdaten          Fahrzeuge + Fahrzeugdaten (Einstellungen › Grunddaten), über shared/fwstamm.js
   - config/maschinist          { checklisten: [{ id, titel, fz: [Fahrzeug-IDs] (leer = alle), punkte: [Text] }], upd, by }
   - config/ma-pos              { <Fahrzeug-ID>: { lat, lng, acc, t, name, by, aus? } } – Ortung, nur solange die Seite offen ist
   - el_einsaetze               aktueller Einsatz (shared/fweinsatz.js, «Der Einsatzleiter gibt den Einsatz vor»)
   - fb_codes                   QR-Code des Fahrzeugs (gleicher Code für Fahrtenbuch und Schadenmeldung)
   - journale/{Einsatz}.mittel.fz.<Fahrzeug-ID> { ein, war, st, stT, auto } – Statusknöpfe (Ausgerückt / Vor Ort) und
                                automatisch «am Einsatzort» per Ortung (shared/fwmaort.js); Einsatzleiter sieht den Stand in «Mittel», Eintrag mit Zeit ins Journal
   - fahrzeuge[].bp + ad_state/bp-<Fz>-<Fach>   Beladeplan (erfasst in Einstellungen › Fahrzeug bearbeiten)
   - wiki_artikel               Unterlagen = Artikel/PDF mit Kategorie «Maschinisten» (abgelegt nur im Wiki)
   - config/ma-haken            { «<Fz-ID>|<Liste>»: { z: { Zeile: 1|0 }, t } } Häkchen der Checklisten, auf allen Geräten gleich
                                (Bastian 2027-01-02), bis man sie zurücksetzt; localStorage fw-ma-cl ist nur die Kopie fürs Gerät.
   Recht «checklisten» (Einstellungen › Rollen): Checklisten erstellen, ändern, löschen. Ortung immer an (kein Schalter, Bastian 2026-12-29). Recht «status»: Statusknöpfe. */
const VERSION = '1.4.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ST = window.FWStamm;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const ls = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);

/* Vorschläge, solange noch keine eigenen Checklisten gespeichert sind. Inhalt NICHT von einem Maschinisten geprüft. */
const VORSCHLAG = [
  { id: 'v-pumpe', titel: 'Pumpe in Betrieb nehmen', fz: [], vorschlag: true, punkte: [
    'Fahrzeug sichern (Feststellbremse, Unterlegkeile)', 'Warnblinker und Umgebungsbeleuchtung ein',
    'Nebenantrieb (Pumpe) einschalten', 'Wasserbezug wählen: Tank, Hydrant oder Saugbetrieb',
    'Bei Hydrant: Hydrant spülen, Zubringerleitung anschliessen, langsam öffnen', 'Bei Saugbetrieb: Saugleitung dicht kuppeln, Saugkorb ins Wasser, ansaugen',
    'Druck langsam aufbauen', 'Abgänge erst auf Kommando öffnen', 'Druck, Tankinhalt und Motortemperatur laufend kontrollieren',
    'Verbindung zum Gruppenführer halten (Funk)' ] },
  { id: 'v-stoerung', titel: 'Störungen an der Pumpe', fz: [], vorschlag: true, punkte: [
    'Pumpe saugt nicht an: Kupplungen der Saugleitung dicht? Saugkorb frei? Saughöhe zu gross?',
    'Druck fällt ab: Wasserbezug prüfen (Tank leer, Hydrant zu wenig), Schlauch geplatzt?',
    'Pumpe wird heiss: nie ohne Wasserabgabe laufen lassen, Wasser abgeben oder Pumpe ausschalten',
    'Lautes Rattern (Kavitation): Drehzahl senken, Zulauf prüfen',
    'Warnleuchte am Motor: Drehzahl senken, Gruppenführer melden',
    'Störung nicht behebbar: Gruppenführer sofort melden, Ersatz-Wasserbezug organisieren' ] },
  { id: 'v-retab', titel: 'Retablierung', fz: [], vorschlag: true, punkte: [
    'Pumpe entleeren (Frostgefahr)', 'Tank füllen', 'Schläuche zählen und ersetzen, nasse Schläuche abgeben',
    'Kupplungen und Armaturen reinigen und prüfen', 'Treibstoff und AdBlue auffüllen', 'Material vollständig? Fehlendes ersetzen',
    'Schäden melden (Schadenmeldung)', 'Fahrt im Fahrtenbuch erfassen', 'Fahrzeug wieder einsatzbereit' ] }
];

let F, fs, A, auth;
const S = { user: null, err: '', srv: false, stamm: ST && ST.active(ST.read()) ? ST.read() : null, fzId: ls('fw-ma-fz'), wahl: false,
  cfg: { checklisten: null }, codes: [], einsatz: undefined, einsatzId: null, bildFor: null, clId: ls('fw-ma-clwahl'), edit: null };
const darf = r => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('maschinist', r); } catch (e) { return true; } };
const who = () => (window.FWEinsatz && FWEinsatz.wer(S.user)) || (S.user && S.user.email) || 'unbekannt';
const fahrzeuge = () => ((S.stamm && S.stamm.fahrzeuge) || []).filter(f => f && f.id && f.name);
const fz = () => fahrzeuge().find(f => f.id === S.fzId) || null;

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
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) })); } catch (e) { fs = F.getFirestore(app); }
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

let started = false;
function start() {
  if (started) return; started = true;
  if (ST) ST.watch(F, fs, d => { S.stamm = d; S.srv = true; sync(); render(); });
  hakWatch();
  F.onSnapshot(F.doc(fs, 'config', 'maschinist'), d => {
    const v = d.exists() ? d.data() : {}; S.cfg = { checklisten: Array.isArray(v.checklisten) ? v.checklisten : null }; if (d.exists() || !d.metadata.fromCache) FWMaOrt.setCfg(v.auto || null); S.srv = true; S.err = ''; sync(); render();
  }, fail);
  if (FWMaOrt.watchCfg) FWMaOrt.watchCfg(F, fs, () => renderOrt());
  if (window.FWWerk) FWWerk.connect(F, fs);   // Hydranten auf der kleinen Einsatzkarte (Einstellungen › Werkleitungen)
  F.onSnapshot(F.collection(fs, 'fb_codes'), q => { S.codes = q.docs.map(d => ({ id: d.id, ...d.data() })); renderLinks(); }, () => {});
  if (window.FWEinsatz) FWEinsatz.folge(F, fs, (id, E) => { if (id !== S.einsatzId) jWatch(id); S.einsatzId = id; S.einsatz = id ? E : null; if (!id || E) FWMaOrt.einsatz(E); renderEinsatz(); });
  else { S.einsatz = null; renderEinsatz(); }
  F.onSnapshot(F.collection(fs, 'wiki_artikel'), q => { S.docs = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.titel); renderDocs(); }, () => { S.docs = []; renderDocs(); });
  if (S.fzId) ortStart();   // Ortung immer an (Bastian 2026-12-29: «darf bei Maschinisten nicht deaktivierbar sein»)
}

/* ---------- Fahrzeug wählen ---------- */
function renderWahl() {
  const l = fahrzeuge();
  $('#fzListe').innerHTML = l.length ? l.map(f => `<button type="button" data-fz="${esc(f.id)}"${f.id === S.fzId ? ' class="pri"' : ''}>${esc(f.name)}<small>${esc(f.typ || '')}</small></button>`).join('')
    : `<p class="empty">${S.srv ? 'In den Grunddaten sind noch keine Fahrzeuge eingetragen (Einstellungen › Grunddaten › Fahrzeuge).' : 'Fahrzeuge werden geladen …'}</p>`;
}
$('#fzListe').addEventListener('click', e => {
  const b = e.target.closest('[data-fz]'); if (!b) return;
  const alt = S.fzId; S.fzId = b.dataset.fz; ls('fw-ma-fz', S.fzId); S.wahl = false; S.bildFor = null;
  if (alt !== S.fzId) { if (ort.an) ortStop(alt); if (started) ortStart(); }
  render(); scrollTo(0, 0);
});
$('#fzWechseln').addEventListener('click', () => { S.wahl = true; render(); scrollTo(0, 0); });
$('#wahlZu').addEventListener('click', () => { S.wahl = false; render(); });

/* ---------- Ansicht ---------- */
function render() {
  const f = fz(), wahl = S.wahl || !f;
  $('#wahl').hidden = !wahl || !S.user; $('#cols').hidden = wahl || !S.user;
  $('#wahlZu').hidden = !f;
  if (S.user && !f && S.fzId && S.srv && S.stamm) $('#wahl .ch small').textContent = 'Das gespeicherte Fahrzeug gibt es in den Grunddaten nicht mehr. Bitte neu wählen.';
  if (wahl) { renderWahl(); $('#sub').textContent = 'Fahrzeug wählen'; return; }
  $('#sub').textContent = f.name + (window.FWPlattform ? ' · ' + FWPlattform.kurz() : '');
  if (ls('fw-ma-fzname') !== f.name) ls('fw-ma-fzname', f.name);
  const sym = window.FWFzSym ? FWFzSym.vorgabe(f) : ''; if (ls('fw-ma-fzsym') !== sym) ls('fw-ma-fzsym', sym);
  renderFz(f); renderEinsatz(); renderOrt(); renderLinks(); renderBp(); renderCl(); renderDocs();
}

function renderFz(f) {
  $('#fzName').innerHTML = esc(f.name) + `<small>${esc([f.typ, f.info].filter(Boolean).join(' · '))}</small>`;
  const z = f.fz || {};
  const felder = (ST ? ST.FZ_FELDER : []).filter(([k]) => z[k] !== undefined && z[k] !== '');
  $('#fzDaten').innerHTML = felder.map(([k, t, e]) => `<div><dt>${esc(t)}</dt><dd>${esc(String(z[k]).replace(/^(\d+)\.(\d+)$/, '$1,$2'))}${esc(e)}</dd></div>`).join('');
  $('#fzBem').hidden = !z.bem; $('#fzBem').textContent = z.bem || '';
  $('#fzHint').hidden = !!felder.length;
  $('#fzHint').innerHTML = 'Noch keine Fahrzeugdaten. Eintragen unter <a href="../einstellungen/#grunddaten">Einstellungen › Grunddaten › Fahrzeuge</a> (Bearbeiten).';
  if (S.bildFor !== f.id) {
    S.bildFor = f.id; $('#fzBild').hidden = true;
    if (f.bild && ST && F) ST.fzBild(F, fs, f.id).then(d => { if (S.bildFor === f.id && d) { $('#fzBild').src = d; $('#fzBild').hidden = false; } });
  }
}

function renderEinsatz() {
  const el = $('#ein'); if (!el) return;
  const E = S.einsatz;
  renderStatus();
  if (E === undefined) { el.innerHTML = '<p class="empty">Lädt …</p>'; renderKarte(); return; }
  if (!E) { el.innerHTML = '<p class="empty">Zurzeit kein offener Einsatz.</p>'; renderKarte(); return; }
  const nav = typeof E.lat === 'number' && typeof E.lng === 'number'
    ? `../route/?nav=${E.lat.toFixed(6)},${E.lng.toFixed(6)}&n=${encodeURIComponent(E.bez || 'Einsatz')}&von=ma` : '';
  setTimeout(renderKarte, 0);
  el.innerHTML = `<b>${esc(E.bez || 'Einsatz')}</b><div class="adr">${esc(E.adr || 'Adresse noch nicht bekannt')}${E.t ? ` · eröffnet ${hm(E.t)}` : ''}</div>
    ${nav ? `<a class="navgo" href="${esc(nav)}"><span class="ic" aria-hidden="true">▶</span>Navigation zum Einsatzort</a><p class="hint">Eigenes Navi aus «Route &amp; Sperren»: fährt um eingetragene Strassensperren und Bahnübergänge herum.</p>` : '<p class="hint">Der Einsatzort ist noch nicht auf der Karte gesetzt. Navigation folgt, sobald der Einsatzleiter ihn setzt.</p>'}`;
}
/* Kleine Karte vom Einsatzort mit Wasser / Hydranten aus den Kartendiensten (Einstellungen › Werkleitungen, shared/fwwerk.js).
   Bastian 2026-12-29: der Maschinist sieht schon bei der Alarmierung, wo der nächste Wasserbezug ist. Wasser ist von Anfang an an,
   über die runden Knöpfe änderbar (pro Gerät gemerkt). Nur anzeigen, Antippen öffnet kein Fenster. */
let eMap = null, eMk = null, eWerk = null, eOrt = '';
const istWasser = e => /wasser|hydrant/i.test(e.layer + ' ' + e.t) && !/abwasser/i.test(e.layer + ' ' + e.t);
function renderKarte() {
  const E = S.einsatz, box = $('#eMap'), h = $('#eMapH'); if (!box) return;
  const ok = !!(E && typeof E.lat === 'number' && typeof E.lng === 'number' && window.L && !$('#cols').hidden);
  box.hidden = !ok; h.hidden = !ok; if (!ok) return;
  if (!eMap) {
    L.Control.Attribution.prototype.options.prefix = false;
    eMap = L.map(box, { zoomControl: true, attributionControl: true });
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(eMap);
    if (window.FWKarte) FWKarte.wisch(eMap);
    if (window.FWWerk) { eWerk = FWWerk.control(eMap, { app: 'maschinist', darf: () => !!S.user, klick: ev => !(ev.originalEvent && ev.originalEvent.target && ev.originalEvent.target.closest && ev.originalEvent.target.closest('.leaflet-control')) });
      if (F && fs) FWWerk.connect(F, fs); wasserStd(); }
  }
  const k = E.id + '|' + E.lat + ',' + E.lng;
  if (k !== eOrt) { eOrt = k; setTimeout(() => { eMap.invalidateSize(); eMap.setView([E.lat, E.lng], 17); }, 60);
    const ic = L.divIcon({ className: '', html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>', iconSize: [22, 22], iconAnchor: [11, 22] });
    if (eMk) eMk.setLatLng([E.lat, E.lng]); else eMk = L.marker([E.lat, E.lng], { icon: ic, interactive: false, zIndexOffset: 1000 }).addTo(eMap); }
  const w = window.FWWerk ? FWWerk.EBENEN.filter(istWasser) : [];
  h.textContent = !window.FWWerk || (FWWerk.bereit() && !w.length) ? 'Rote Nadel = Einsatzort. Für Hydranten ist noch kein Kartendienst eingetragen (Einstellungen › Plattform › Werkleitungen).'
    : 'Rote Nadel = Einsatzort, blau = Wasserleitungen und Hydranten. Mit zwei Fingern verschieben.';
}
// Wasser / Hydranten beim ersten Mal einschalten (danach gilt die Wahl auf dem Gerät)
function wasserStd() {
  let n = 0; const t = setInterval(() => {
    if (++n > 40) return clearInterval(t);
    if (!eWerk || !FWWerk.bereit()) return;
    clearInterval(t);
    if (!ls('fw-ma-werk-std')) { ls('fw-ma-werk-std', true); for (const e of FWWerk.EBENEN) if (istWasser(e) && !eWerk.an(e.k)) eWerk.set(e.k, true); }
    renderKarte();
  }, 500);
}


function renderLinks() {
  const el = $('#links'); if (!el) return;
  const c = S.codes.find(x => x.fz === S.fzId && x.aktiv !== false);
  const q = c ? '?c=' + encodeURIComponent(c.id) : '';
  const a = (href, t, s) => `<a class="btn" href="${esc(href)}"><span>${esc(t)}<small>${esc(s)}</small></span></a>`;
  el.innerHTML = a('../wasser/', 'Wassertransport', 'Relaisleitung, Pendelverkehr')
    + a(c ? '../fahrtenbuch/fahrt.html' + q : '../fahrtenbuch/', 'Fahrtenbuch', c ? 'Fahrt erfassen' : 'Noch kein QR-Code für dieses Fahrzeug')
    + a(c ? '../material/melden.html' + q : '../material/', 'Schadenmeldung', c ? 'Schaden oder Verlust melden' : 'Noch kein QR-Code für dieses Fahrzeug')
    + a('../route/', 'Route & Sperren', 'Strassensperren, Bahnübergänge');
}

/* ---------- Statusknöpfe (Bastian 2026-12-28) ----------
   Schreiben in die Mittelübersicht des Einsatzes (gleich wie Einsatzleiter/Journal, shared/fwmittel.js) und als Eintrag ins Einsatzjournal. */
// Knopf «Einsatzbereit» entfernt (Bastian 2026-12-29); der Status endet mit dem Einsatz
const STATI = [['ausgerueckt', 'Ausgerückt'], ['vorort', 'Vor Ort']];
let unJ = null;
function jWatch(id) {
  if (unJ) { unJ(); unJ = null; } S.jm = null;
  if (id) unJ = F.onSnapshot(F.doc(fs, 'journale', id), d => { S.jm = d.exists() ? (d.data().mittel || {}) : {}; renderStatus(); }, () => {});
}
function renderStatus() {
  const box = $('#stb'); if (!box) return;
  const E = S.einsatz, x = S.jm && S.jm.fz && S.jm.fz[S.fzId], ok = !!E && darf('status') && !S.stBusy;
  box.innerHTML = STATI.map(([k, t]) => { const on = x && x.st === k; return `<button type="button" data-st="${k}"${on ? ' class="on"' : ''}${ok ? '' : ' disabled'}>${esc(t)}<small>${on && x.stT ? hm(x.stT) : '&nbsp;'}</small></button>`; }).join('');
  $('#stInfo').textContent = !E ? 'Die Statusknöpfe gehen, sobald ein Einsatz offen ist.' : !darf('status') ? 'Deine Rolle darf den Status nicht melden.'
    : 'Die Zeit kommt ins Einsatzjournal, der Einsatzleiter sieht den Stand bei «Mittel». Mit Ortung kommt «am Einsatzort» automatisch (näher als ' + FWMaOrt.cfg().radius + ' m).';
}
$('#stb').addEventListener('click', async e => {
  const b = e.target.closest('[data-st]'), f = fz(); if (!b || !S.einsatz || !f || S.stBusy) return;
  const st = b.dataset.st;
  S.stBusy = true; renderStatus();
  try {
    FWMaOrt.einsatz(S.einsatz); ls('fw-ma-fzname', f.name);
    const r = await FWMaOrt.status(F, fs, { st, by: who() });
    msg(r === 'ok' ? `${f.name} Status ${FWMaOrt.LAB[st]} – ${hm(Date.now())} im Journal.` : r === 'doppelt' ? `${f.name} ist gerade erst «vor Ort» gemeldet worden – kein zweiter Eintrag.` : 'Kein offener Einsatz.');
  } catch (err) { msg('Melden ging nicht: ' + (err.code || err.message)); }
  S.stBusy = false; renderStatus();
});

/* ---------- Beladeplan (erfasst in Einstellungen › Grunddaten › Fahrzeug bearbeiten) ---------- */
const nrm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
const bpFoto = {};
function renderBp() {
  const f = fz(), card = $('#cBp'); if (!f) return;
  const bp = Array.isArray(f.bp) ? f.bp : [];
  if (!bp.length) { card.querySelector('#bpQ').hidden = true; $('#bpTreffer').innerHTML = ''; $('#bp').innerHTML = `<p class="empty">Für dieses Fahrzeug ist noch kein Beladeplan erfasst. Erfassen unter <a href="../einstellungen/#grunddaten">Einstellungen › Grunddaten › Fahrzeuge</a> (Bearbeiten › Beladeplan).</p>`; return; }
  card.querySelector('#bpQ').hidden = false;
  const q = nrm($('#bpQ').value.trim()), w = q.split(/\s+/).filter(Boolean);
  const hit = t => w.length && w.every(x => nrm(t).includes(x));
  const mark = t => { if (!w.length) return esc(t); let h = esc(t); for (const x of w) { const i = nrm(t).indexOf(x); if (i >= 0 && nrm(t).length === t.length) { h = esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + x.length)) + '</mark>' + esc(t.slice(i + x.length)); break; } } return h; };
  const tr = []; for (const x of bp) for (const it of x.items || []) if (hit(it) || hit(x.name + ' ' + it)) tr.push([it, x]);
  $('#bpTreffer').innerHTML = !w.length ? '' : tr.length ? tr.slice(0, 30).map(([it, x]) => `<div class="tr" data-go="${esc(x.id)}"><b>${esc(it)}</b><span>→ ${esc(x.name)}</span></div>`).join('')
    : '<p class="empty">Nichts gefunden.</p>';
  const ids = new Set(tr.map(([, x]) => x.id));
  $('#bp').innerHTML = bp.map(x => { const k = f.id + '|' + x.id + '|' + (x.bild || ''), d = bpFoto[k];
    return `<div class="fach${ids.has(x.id) ? ' hit' : ''}" id="fach-${esc(x.id)}"><h3>${esc(x.name)}</h3>${x.bild ? `<img data-k="${esc(k)}" data-t="${esc(x.name)}" alt="Foto ${esc(x.name)}"${d ? ` src="${d}"` : ''}>` : ''}
      ${(x.items || []).length ? `<ul>${x.items.map(it => `<li>${mark(it)}</li>`).join('')}</ul>` : '<p class="empty" style="padding:2px 0">Keine Gegenstände eingetragen.</p>'}</div>`; }).join('');
  if (F) for (const x of bp) { const k = f.id + '|' + x.id + '|' + (x.bild || ''); if (x.bild && bpFoto[k] === undefined) { bpFoto[k] = ''; ST.bpBild(F, fs, f.id, x.id).then(d => { bpFoto[k] = d; const im = document.querySelector(`#bp img[data-k="${CSS.escape(k)}"]`); if (im && d) im.src = d; }); } }
}
$('#bpQ').addEventListener('input', renderBp);
$('#bpTreffer').addEventListener('click', e => { const t = e.target.closest('[data-go]'); if (t) { const el = document.getElementById('fach-' + t.dataset.go); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
$('#bp').addEventListener('click', e => { const im = e.target.closest('img[data-k]'); if (!im || !im.src) return; $('#dBildImg').src = im.src; $('#dBildT').textContent = im.dataset.t; $('#dBild').showModal(); });

/* ---------- Unterlagen aus dem RTL Wiki (Kategorie «Maschinisten», abgelegt nur im Wiki) ---------- */
const KAT = 'Maschinisten';
function renderDocs() {
  const ul = $('#docs'); if (!ul) return;
  if (window.FWPlattform) $('#cDoc .ch small').textContent = 'Aus dem ' + FWPlattform.wiki() + ', Kategorie «' + KAT + '»';
  $('#docNeu').hidden = !S.user;
  if (!S.docs) { ul.innerHTML = '<li class="empty">Wird geladen …</li>'; return; }
  const l = S.docs.filter(a => nrm(a.kat) === nrm(KAT) || (a.anh || []).some(x => nrm(x.kat) === nrm(KAT))).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  ul.innerHTML = l.map(a => { const docs = (a.anh || []).filter(x => nrm(a.kat) === nrm(KAT) || nrm(x.kat) === nrm(KAT));
    return `<li><a href="../wiki/#a=${encodeURIComponent(a.id)}"><span class="pdf">${docs.length ? 'PDF' : 'TXT'}</span><span><b>${esc(a.titel)}</b><small>${docs.length ? docs.length + (docs.length === 1 ? ' Dokument' : ' Dokumente') + ' · ' : ''}im Wiki öffnen</small></span></a></li>`; }).join('')
    || `<li class="empty">Noch keine Unterlagen. Im Wiki einen Artikel mit Kategorie «${KAT}» anlegen und z. B. die Bedienungsanleitung der Pumpe als PDF anhängen.</li>`;
}

/* ---------- Checklisten ---------- */
const listen = () => S.cfg.checklisten || VORSCHLAG;
const meine = () => listen().filter(c => !c.fz || !c.fz.length || c.fz.includes(S.fzId));
const hakKey = c => S.fzId + '|' + c.id;
// Häkchen speichern: auf dem Gerät und für alle anderen Geräte, jede Zeile einzeln (so überschreiben sich Geräte nicht)
const erledigt = e => Object.entries((e && e.z) || {}).filter(([, v]) => v).map(([i]) => +i);
function hakSenden(k, i, v) { F.setDoc(F.doc(fs, 'config', 'ma-haken'), { [k]: { z: { [i]: v }, t: Date.now() } }, { mergeFields: [new F.FieldPath(k, 'z', String(i)), new F.FieldPath(k, 't')] }).catch(() => msg('Häkchen nicht geteilt – Verbindung prüfen')); }
function hakSetzen(k, i, v) {
  const hk = ls('fw-ma-cl') || {}; hk[k] = { z: { ...((hk[k] || {}).z || {}), [i]: v }, t: Date.now() }; ls('fw-ma-cl', hk);
  if (F && fs && S.user) hakSenden(k, i, v);
  else ls('fw-ma-offen', [...(ls('fw-ma-offen') || []), [k, i, v, Date.now()]]);   // noch nicht angemeldet: nachher senden
}
const hakLeeren = k => { for (const i of erledigt((ls('fw-ma-cl') || {})[k])) hakSetzen(k, i, 0); };
function hakWatch() {
  for (const [k, i, v, t] of ls('fw-ma-offen') || []) if (Date.now() - t < 2 * 86400000) hakSenden(k, i, v);
  ls('fw-ma-offen', []);
  F.onSnapshot(F.doc(fs, 'config', 'ma-haken'), { includeMetadataChanges: true }, d => {
    if (d.metadata.fromCache && !d.exists()) return;
    ls('fw-ma-cl', { ...(ls('fw-ma-cl') || {}), ...(d.exists() ? d.data() : {}) }); renderCl();
  }, () => {});
}
function renderCl() {
  const l = meine(), edit = darf('checklisten');
  $('#clNeu').hidden = !edit;
  $('#clSub').textContent = S.cfg.checklisten ? 'für dieses Fahrzeug' : 'Vorschläge, noch nicht von einem Maschinisten geprüft';
  if (!l.length) {
    $('#clWahl').hidden = true; $('#cl').innerHTML = '<li class="empty">Für dieses Fahrzeug gibt es keine Checkliste.' + (edit ? ' Mit «＋ Checkliste» erstellen.' : '') + '</li>'; $('#clFuss').innerHTML = ''; return;
  }
  const c = l.find(x => x.id === S.clId) || l[0]; S.clId = c.id;
  const hk = ls('fw-ma-cl') || {}, done = erledigt(hk[hakKey(c)]);
  $('#clWahl').hidden = false;
  $('#clWahl').innerHTML = l.map(x => { const d = erledigt(hk[hakKey(x)]).filter(i => i < x.punkte.length).length;
    return `<option value="${esc(x.id)}"${x.id === c.id ? ' selected' : ''}>${esc(x.titel)} (${d}/${x.punkte.length})</option>`; }).join('');
  $('#cl').innerHTML = c.punkte.map((p, i) => { const ok = done.includes(i);
    return `<li${ok ? ' class="ok"' : ''}><label><input type="checkbox" data-i="${i}"${ok ? ' checked' : ''}><span>${esc(p)}</span></label></li>`; }).join('');
  const n = done.filter(i => i < c.punkte.length).length;
  $('#clFuss').innerHTML = `<span class="st">${n === c.punkte.length ? '✓ Alles erledigt' : `${n} von ${c.punkte.length} erledigt`}${c.vorschlag ? '<span class="vs">Vorschlag · noch nicht geprüft</span>' : ''}</span>
    <button type="button" id="clReset"${n ? '' : ' disabled'}>Häkchen zurücksetzen</button>${edit ? '<button type="button" id="clEdit">Ändern</button>' : ''}`;
}
$('#clWahl').addEventListener('change', e => { S.clId = e.target.value; ls('fw-ma-clwahl', S.clId); renderCl(); });
$('#cl').addEventListener('change', e => {
  const i = +e.target.dataset.i, c = meine().find(x => x.id === S.clId); if (!c || isNaN(i)) return;
  hakSetzen(hakKey(c), i, e.target.checked ? 1 : 0); renderCl();
});
$('#clFuss').addEventListener('click', e => {
  const c = meine().find(x => x.id === S.clId); if (!c) return;
  if (e.target.id === 'clReset') { hakLeeren(hakKey(c)); renderCl(); }
  if (e.target.id === 'clEdit') dialog(c);
});
$('#clNeu').addEventListener('click', () => dialog(null));

function dialog(c) {
  S.edit = c; const f = $('#fCl'); $('#dErr').textContent = '';
  $('#dT').textContent = c ? 'Checkliste ändern' : 'Neue Checkliste';
  f.titel.value = c ? c.titel : ''; f.punkte.value = c ? c.punkte.join('\n') : '';
  const sel = c ? (c.fz || []) : [S.fzId];
  $('#dFz').innerHTML = `<label><input type="checkbox" value=""${sel.length ? '' : ' checked'}> Alle Fahrzeuge</label>`
    + fahrzeuge().map(x => `<label><input type="checkbox" value="${esc(x.id)}"${sel.includes(x.id) ? ' checked' : ''}> ${esc(x.name)}</label>`).join('');
  $('#dDel').hidden = !c;
  $('#dlg').showModal();
}
$('#dFz').addEventListener('change', e => {
  const alle = $('#dFz input[value=""]');
  if (e.target === alle && alle.checked) $('#dFz').querySelectorAll('input:not([value=""])').forEach(x => x.checked = false);
  else if (e.target !== alle && e.target.checked) alle.checked = false;
});
$('#dCancel').addEventListener('click', () => $('#dlg').close());
async function speichern(fn) {
  // Erstes Speichern: die Vorschläge werden zur eigenen Liste (danach ohne Marke «Vorschlag»)
  const ref = F.doc(fs, 'config', 'maschinist');
  await F.runTransaction(fs, async tx => {
    const d = await tx.get(ref); const v = d.exists() ? d.data() : {};
    let l = Array.isArray(v.checklisten) ? v.checklisten : VORSCHLAG.map(({ vorschlag, ...x }) => ({ ...x }));
    l = fn(l.map(x => ({ ...x })));
    tx.set(ref, { checklisten: l, upd: Date.now(), by: who() }, { merge: true });
  });
}
$('#fCl').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  const titel = f.titel.value.trim(), punkte = f.punkte.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 80);
  if (!titel || !punkte.length) { $('#dErr').textContent = 'Titel und mindestens ein Punkt nötig.'; return; }
  const fzl = [...$('#dFz').querySelectorAll('input:checked')].map(x => x.value).filter(Boolean);
  const id = S.edit ? S.edit.id : uid();
  try {
    await speichern(l => { const n = { id, titel, fz: fzl, punkte }; const i = l.findIndex(x => x.id === id); if (i >= 0) l[i] = n; else l.push(n); return l; });
    // Punkte geändert: Häkchen dieser Liste zurücksetzen, damit sie nicht auf falschen Zeilen stehen
    if (S.edit && S.edit.punkte.join('\n') !== punkte.join('\n')) { for (const k of Object.keys(ls('fw-ma-cl') || {})) if (k.endsWith('|' + id)) hakLeeren(k); }
    S.clId = id; ls('fw-ma-clwahl', id); $('#dlg').close(); msg('Checkliste gespeichert.');
  } catch (err) { $('#dErr').textContent = 'Speichern ging nicht: ' + (err.code || err.message); }
});
$('#dDel').addEventListener('click', async () => {
  const c = S.edit; if (!c || !confirm(`Checkliste «${c.titel}» für alle Fahrzeuge löschen?`)) return;
  try { await speichern(l => l.filter(x => x.id !== c.id)); $('#dlg').close(); msg('Checkliste gelöscht.'); }
  catch (err) { $('#dErr').textContent = 'Löschen ging nicht: ' + (err.code || err.message); }
});

/* ---------- Ortung ----------
   Eine Web-App kann den Standort nur senden, solange sie offen und der Bildschirm an ist.
   Darum hält sie den Bildschirm wach (Wake Lock). Senden: shared/fwmaort.js (auch im Navi von «Route & Sperren»),
   höchstens alle 15 Sekunden, sonst alle 30 Sekunden oder sobald das Fahrzeug mehr als 25 m gefahren ist. */
const ort = { an: false, watch: null, lock: null, err: '', pos: null, ok: 0 };
async function wach() { try { if (ort.an && 'wakeLock' in navigator && document.visibilityState === 'visible' && !ort.lock) { ort.lock = await navigator.wakeLock.request('screen'); ort.lock.addEventListener('release', () => ort.lock = null); } } catch (e) {} }
document.addEventListener('visibilitychange', () => { wach(); if (document.visibilityState === 'visible' && ort.an && ort.pos) senden(true); });
function ortStart() {
  if (!('geolocation' in navigator)) { ort.err = 'Dieses Gerät kann keinen Standort liefern.'; renderOrt(); return; }
  ort.an = true; ort.err = ''; ls('fw-ma-ort', true); wach();
  if (ort.watch == null) ort.watch = navigator.geolocation.watchPosition(p => {
    ort.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) }; ort.err = ''; senden(false); renderOrt();
  }, e => { ort.err = e.code === 1 ? 'Standort nicht erlaubt – das Fahrzeug wird nicht geortet. iPhone: Einstellungen › Datenschutz & Sicherheit › Ortungsdienste › Safari-Websites «Beim Verwenden der App», danach diese Seite neu laden.' : 'Kein GPS-Empfang – das Fahrzeug wird im Moment nicht geortet.'; renderOrt(); },
  { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  clearInterval(ort.iv); ort.iv = setInterval(() => senden(false), 30000);
  renderOrt();
}
function ortStop(fzAlt) {
  ort.an = false; ls('fw-ma-ort', false);
  if (ort.watch != null) navigator.geolocation.clearWatch(ort.watch); ort.watch = null; clearInterval(ort.iv);
  if (ort.lock) ort.lock.release().catch(() => {}); ort.lock = null;
  const id = fzAlt || S.fzId;
  if (F && fs && S.user && id && window.FWMaOrt) FWMaOrt.aus(F, fs, id, who());
  ort.pos = null; ort.ok = 0; renderOrt();
}
function senden(jetzt) {
  if (!ort.an || !ort.pos || !F || !S.user || !S.fzId || !window.FWMaOrt) return;
  FWMaOrt.senden(F, fs, ort.pos, { by: who(), quelle: 'Maschinist', jetzt }).then(ok => { if (ok) { ort.ok = Date.now(); renderOrt(); } })
    .catch(e => { ort.err = 'Senden ging nicht (' + (e.code || e.message) + ').'; renderOrt(); });
}
function renderOrt() {
  const st = $('#ortStat');
  st.className = 'ostat' + (ort.err ? ' err' : ort.an ? ' an' : '');
  st.innerHTML = ort.err ? `<b>⚠ ${esc(ort.err)}</b>`
    : !ort.an ? 'Startet, sobald ein Fahrzeug gewählt ist …'
    : !FWMaOrt.erlaubt(S.fzId, FWMaOrt.modus(S.einsatz)) ? '<b>Sendet jetzt nicht.</b> Laut Einstellungen › Apps › Maschinist wird dieses Fahrzeug ' + ortWann() + ' gezeigt.'
    : !ort.pos ? '<b>Sucht GPS …</b>'
    : `<b>Sendet</b> · Genauigkeit ±${ort.pos.acc} m${ort.ok ? ` · zuletzt gesendet ${hm(ort.ok)}` : ''}${'wakeLock' in navigator ? ' · Bildschirm bleibt an' : ''}`;
}
setInterval(renderOrt, 30000);

render(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
