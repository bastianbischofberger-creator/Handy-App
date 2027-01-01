/* Alarmeingang – Feuerwehr RTL (Bastian 2027-01-01: «Wenn du die App für die Überwachung bereits programmieren kannst, ist das gut,
   oder die Vorbereitungen machen»). Der genaue Ablauf der Alarmmeldung ist noch nicht geklärt.
   - Status: Lebenszeichen des Server-Programms (server/alarmeingang), config/alarmeingang_status { t, verbunden, fehler, postfach, version, start, betrieb }
   - Letzte Alarm-Mails: config/alarmeingang_log { mails:[{ id, t, von, betreff, text, art, grund, erg:{felder}, koord }] } (neueste zuerst, höchstens 30)
   - Testen: Text einfügen → shared/fwalarmmail.js liest ihn wie das Server-Programm. Nichts wird gespeichert, kein Einsatz.
   - Einstellungen (Zahnrad): config/alarmeingang { betrieb:'aus'|'probe', absender:[], stichwortAus:[], folge:{an,min}, felder:{feld:[Namen]} }
   Einsätze eröffnet vorerst NIEMAND automatisch (Betrieb «Einsatz automatisch eröffnen» ist gesperrt, bis der Ablauf feststeht). */
const VERSION = '1.0.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const AM = window.FWAlarmMail;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dat = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const dhm = t => dat(t) + ' ' + hm(t);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Alarm-E-Mails überwachen und testen';

const STD = { betrieb: 'aus', absender: [], stichwortAus: ['Probealarm', 'Testalarm', 'Testmeldung'], folge: { an: true, min: 60 }, felder: {} };
let F, fs, A, auth;
const S = { user: null, err: '', srv: false, cfg: null, st: null, log: [], busy: false };
const cfg = () => ({ ...STD, ...(S.cfg || {}), folge: { ...STD.folge, ...((S.cfg && S.cfg.folge) || {}) } });
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const darf = () => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('alarmeingang', 'einstellungen'); } catch (e) { return true; } };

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
  const w = (id, fn) => F.onSnapshot(F.doc(fs, 'config', id), { includeMetadataChanges: true }, d => { fn(d.exists() ? d.data() : null); if (!d.metadata.fromCache) { S.srv = true; S.err = ''; } sync(); render(); }, fail);
  w('alarmeingang', d => S.cfg = d);
  w('alarmeingang_status', d => S.st = d);
  w('alarmeingang_log', d => S.log = d && Array.isArray(d.mails) ? d.mails.slice(0, 30) : []);
}
setInterval(() => renderStatus(), 20000);

/* ---------- Status ---------- */
const alter = t => { const s = Math.round((Date.now() - t) / 1000); return s < 90 ? `vor ${Math.max(0, s)} Sek.` : s < 5400 ? `vor ${Math.round(s / 60)} Min.` : s < 172800 ? `vor ${Math.round(s / 3600)} Std.` : `am ${dhm(t)}`; };
function renderStatus() {
  const st = S.st, c = cfg(), card = $('#cStatus');
  let k = 'off', t = 'Noch nicht eingerichtet', h = 'Das Programm auf dem Server der Feuerwehr fehlt noch. Sobald es läuft, meldet es sich hier jede Minute. Anleitung: <a href="https://github.com/bastianbischofberger-creator/Handy-App/tree/main/server/alarmeingang" target="_blank" rel="noopener">server/alarmeingang</a>.';
  if (st && st.t) {
    const alt = Date.now() - st.t;
    if (alt > 180000) { k = 'err'; t = 'Meldet sich nicht mehr'; h = `Letztes Lebenszeichen ${alter(st.t)}. Server und Internet prüfen. Der bisherige Alarmweg (eAlarm, SMS, Telefon) ist davon nicht betroffen.`; }
    else if (st.betrieb === 'aus' || c.betrieb === 'aus') { k = 'warn'; t = 'Läuft, Betrieb ist aus'; h = 'Das Programm läuft, liest aber keine Mails. Einschalten über das Zahnrad › Betrieb.'; }
    else if (!st.verbunden) { k = 'err'; t = 'Keine Verbindung zum Postfach'; h = st.fehler ? 'Fehler: ' + esc(st.fehler) : 'Das Programm läuft, kommt aber nicht ins Postfach (Passwort? Internet?).'; }
    else { k = 'ok'; t = 'Verbunden'; h = c.betrieb === 'probe' ? 'Probebetrieb: Mails werden gelesen und unten gezeigt. Es wird kein Einsatz eröffnet.' : ''; }
  } else if (!S.srv) { t = 'Lädt …'; h = ''; }
  card.className = 'card st-' + k;
  $('#stT').textContent = t;
  const rows = [];
  rows.push(['Betrieb', c.betrieb === 'probe' ? 'Probebetrieb (nur anzeigen)' : c.betrieb === 'einsatz' ? 'Einsatz eröffnen' : 'Aus']);
  if (st && st.t) {
    rows.push(['Lebenszeichen', alter(st.t)]);
    if (st.postfach) rows.push(['Postfach', st.postfach]);
    if (st.letzteMail) rows.push(['Letzte Mail', dhm(st.letzteMail)]);
    if (st.start) rows.push(['Läuft seit', dhm(st.start)]);
    if (st.version) rows.push(['Version', st.version]);
  }
  rows.push(['Erlaubte Absender', c.absender.length ? c.absender.join(', ') : '<span class="fehlt">alle (noch keine eingetragen)</span>']);
  $('#stD').innerHTML = rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${a === 'Erlaubte Absender' && !c.absender.length ? b : esc(b)}</dd>`).join('');
  $('#stH').innerHTML = h;
}

/* ---------- Ergebnis anzeigen (Testen + Letzte Mails) ---------- */
const FNAME = Object.fromEntries(AM.FELDER.map(f => [f.k, f.t]));
const ZEIGE = ['stichwort', 'alarmstufe', 'wehr', 'objekt', 'adresse', 'bemerkung', 'zeit', 'meldender', 'telefon', 'einsatznr'];
function ergHtml(r, koord) {
  const a = AM.ART[r.art] || { t: r.art, c: 'mute' }, f = r.felder || {};
  const k = koord || r.koord;
  const rows = ZEIGE.filter(x => f[x] || x === 'stichwort' || x === 'adresse').map(x => `<dt>${esc(FNAME[x] || x)}</dt><dd>${f[x] ? esc(f[x]).replace(/\n/g, '<br>') : '<span class="fehlt">nicht erkannt</span>'}</dd>`);
  if (k) rows.push(`<dt>Koordinaten</dt><dd>${k.lat.toFixed(5)}, ${k.lon.toFixed(5)} <a href="https://map.geo.admin.ch/?swisssearch=${k.lat},${k.lon}&crosshair=marker" target="_blank" rel="noopener">Auf Karte</a>${k.quelle ? ` <small style="color:var(--mute)">(${esc(k.quelle)})</small>` : ''}</dd>`);
  else rows.push('<dt>Koordinaten</dt><dd><span class="fehlt">keine</span></dd>');
  if (r.zeitT) rows.push(`<dt>Zeit erkannt</dt><dd>${esc(dhm(r.zeitT))}</dd>`);
  return `<div class="erg"><div class="eh"><span class="badge b-${a.c}">${esc(a.t)}</span></div><p class="grund">${esc(r.grund || '')}</p><dl class="kv">${rows.join('')}</dl></div>`;
}

/* ---------- Letzte Mails ---------- */
function renderLog() {
  const L = S.log || [];
  $('#logN').textContent = L.length || '';
  $('#logL').innerHTML = L.length ? `<ul class="ml">${L.map((m, i) => {
    const a = AM.ART[m.art] || { t: m.art || '?', c: 'mute' }, f = (m.erg && m.erg.felder) || m.erg || {};
    const titel = [f.stichwort, f.alarmstufe].filter(Boolean).join(' · ') || m.betreff || '(ohne Stichwort)';
    const unter = [f.objekt, f.adresse].filter(Boolean).join(', ') || (m.koord ? 'Ort aus Koordinaten' : 'keine Adresse erkannt');
    return `<li><button type="button" data-i="${i}"><span class="mz">${esc(hm(m.t))}<small>${esc(dat(m.t).slice(0, 6))}</small></span><span class="mt"><b>${esc(titel)}</b><small>${esc(unter)}</small></span><span class="badge b-${a.c}">${esc(a.t)}</span></button></li>`;
  }).join('')}</ul>` : `<p class="empty">${S.st && S.st.t ? 'Noch keine Mails angekommen.' : 'Hier erscheinen die Alarm-Mails, sobald das Server-Programm läuft.'}</p>`;
}
$('#logL').addEventListener('click', e => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  const m = S.log[+b.dataset.i]; if (!m) return;
  const r = { art: m.art, grund: m.grund, felder: (m.erg && m.erg.felder) || m.erg || {}, koord: m.koord || null, zeitT: m.zeitT || null };
  $('#mInh').innerHTML = `<h2>Alarm-Mail ${esc(dhm(m.t))}</h2><dl class="kv"><dt>Absender</dt><dd>${esc(m.von || '–')}</dd><dt>Betreff</dt><dd>${esc(m.betreff || '–')}</dd></dl>${ergHtml(r)}<pre class="orig">${esc(m.text || '')}</pre>`;
  $('#dMail').showModal();
});
$('#mZu').onclick = () => $('#dMail').close();

/* ---------- Testen ---------- */
$('#fTest').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target;
  const text = f.text.value.trim();
  if (!text) { $('#tErg').innerHTML = '<p class="err" style="margin-top:10px">Bitte zuerst den Text einer Alarmmeldung einfügen.</p>'; return; }
  const r = AM.pruefen({ von: f.von.value.trim(), betreff: f.betreff.value.trim(), text, t: Date.now() }, cfg(), S.log);
  const abs = f.von.value.trim() ? '' : (cfg().absender.length ? '<p class="note" style="margin-top:8px">Ohne Absender ist die Absender-Prüfung übersprungen.</p>' : '');
  if (!f.von.value.trim() && r.art === 'absender') { const r2 = AM.pruefen({ betreff: f.betreff.value.trim(), text, t: Date.now() }, { ...cfg(), absender: [] }, S.log); $('#tErg').innerHTML = ergHtml(r2) + abs; return; }
  $('#tErg').innerHTML = ergHtml(r) + '<p class="note" style="margin-top:8px">Nur ein Test: nichts gespeichert, kein Einsatz ausgelöst.</p>';
});
$('#tLeer').onclick = () => { $('#fTest').reset(); $('#tErg').innerHTML = ''; };

/* ---------- Einstellungen ---------- */
const FELDEDIT = AM.FELDER;
$('#feldN').innerHTML = FELDEDIT.map(f => `<label>${esc(f.t)} <small style="font-weight:500">(bekannt: ${esc(f.n.slice(0, 5).join(', '))} …)</small><input data-feld="${f.k}" maxlength="300"></label>`).join('');
$('#bSet').onclick = () => {
  if (!S.user) return msg('Bitte zuerst anmelden.');
  const c = cfg(), f = $('#fSet'), ed = darf();
  for (const r of f.betrieb) r.checked = r.value === (c.betrieb === 'einsatz' ? 'probe' : c.betrieb);
  f.absender.value = c.absender.join('\n'); f.stichwortAus.value = c.stichwortAus.join('\n');
  f.folgeAn.checked = c.folge.an !== false; f.folgeMin.value = c.folge.min || 60;
  for (const i of f.querySelectorAll('[data-feld]')) i.value = AM.liste((c.felder || {})[i.dataset.feld]).join(', ');
  for (const el of f.querySelectorAll('input,textarea')) if (!(el.name === 'betrieb' && el.value === 'einsatz')) el.disabled = !ed;
  $('#sOk').hidden = !ed; $('#sErr').textContent = ed ? '' : 'Nur ansehen: deine Rolle darf die Einstellungen des Alarmeingangs nicht ändern.';
  $('#dSet').showModal();
};
$('#sCancel').onclick = () => $('#dSet').close();
$('#fSet').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (!darf()) return;
  if (!navigator.onLine) { $('#sErr').textContent = 'Speichern braucht Internet.'; return; }
  if (!S.srv) { $('#sErr').textContent = 'Bitte kurz warten, die Einstellungen werden noch vom Server geladen.'; return; }
  const abs = AM.liste(f.absender.value).map(s => s.toLowerCase());
  const bad = abs.find(a => !/^@?[a-z0-9._%+\-]*@?[a-z0-9.\-]+\.[a-z]{2,}$/.test(a));
  if (bad) { $('#sErr').textContent = `«${bad}» ist keine E-Mail-Adresse.`; return; }
  const felder = {};
  for (const i of f.querySelectorAll('[data-feld]')) { const l = AM.liste(i.value).slice(0, 20); if (l.length) felder[i.dataset.feld] = l; }
  const min = Math.max(5, Math.min(1440, Math.round(+f.folgeMin.value || 60)));
  const d = { betrieb: f.betrieb.value === 'probe' ? 'probe' : 'aus', absender: abs.slice(0, 30), stichwortAus: AM.liste(f.stichwortAus.value).slice(0, 50), folge: { an: f.folgeAn.checked, min }, felder, upd: Date.now(), by: who() };
  if (S.busy) return; S.busy = true;
  try { await F.setDoc(F.doc(fs, 'config', 'alarmeingang'), d); $('#dSet').close(); msg('Einstellungen gespeichert'); }
  catch (err) { fail(err); $('#sErr').textContent = 'Nicht gespeichert – bitte nochmals versuchen.'; }
  finally { S.busy = false; }
});

function render() {
  renderStatus(); renderLog();
  $('#hint').textContent = S.user && !darf() ? 'Nur ansehen: deine Rolle darf die Einstellungen nicht ändern. Testen geht trotzdem.' : '';
}

render(); sync(); boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
console.info('Alarmeingang', VERSION);
