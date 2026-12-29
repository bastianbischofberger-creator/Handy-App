/* Brandwache: AdF tragen sich per QR-Code selbst in einen Slot ein (anonyme Anmeldung bei Firebase) */
const CFG = window.SP_CONFIG || {};
const { esc, hm, dm, dayKey, dur, slots, key, fkts, req } = window.SP;
const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const LK = 'schicht-adf';
let ME = {}; try { ME = JSON.parse(localStorage.getItem(LK)) || {}; } catch (e) {}
const saveMe = () => { try { localStorage.setItem(LK, JSON.stringify(ME)); } catch (e) {} };
const msg = t => { $('#msg').textContent = t || ''; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const pid = new URLSearchParams(location.search).get('p');

let F, fs, uid, PLAN = null, ENTS = {}, busy = false;
$('#org').textContent = CFG.feuerwehr || 'Feuerwehr';

async function boot() {
  if (!pid) return msg('Ungültiger Link – bitte den QR-Code nochmals scannen.');
  if (!CFG.firebase || !CFG.firebase.apiKey) return msg('Eintragen per QR ist noch nicht eingerichtet.');
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
    F = Fm; const app = appM.initializeApp(CFG.firebase, 'schicht-adf'); const auth = Au.getAuth(app);
    await Au.setPersistence(auth, Au.browserLocalPersistence).catch(() => {});
    await new Promise(r => { const u = Au.onAuthStateChanged(auth, () => { u(); r(); }); });
    const cred = auth.currentUser ? { user: auth.currentUser } : await withTimeout(Au.signInAnonymously(auth), 15000);
    uid = cred.user.uid; fs = F.getFirestore(app);
  } catch (e) {
    return msg(!navigator.onLine ? 'Keine Internetverbindung.' : (e && e.code === 'auth/operation-not-allowed') ? 'Anonyme Anmeldung ist in Firebase noch nicht eingeschaltet.' : 'Verbindung fehlgeschlagen. Bitte nochmals versuchen.');
  }
  const PD = F.doc(fs, 'sp_plaene', pid);
  F.onSnapshot(PD, d => {
    PLAN = d.exists() ? d.data() : null;
    if (!PLAN || !PLAN.offen) { $('#sMain').hidden = true; $('#sProfile').hidden = true; $('#sDone').hidden = true; return msg('Dieser Schichtplan ist nicht (mehr) zum Eintragen offen. Bitte beim Verantwortlichen melden.'); }
    msg(''); if (PLAN.org) $('#org').textContent = PLAN.org;
    weiter();
  }, e => msg(e && e.code === 'permission-denied' ? 'Dieser Schichtplan ist nicht (mehr) zum Eintragen offen.' : 'Verbindung unterbrochen.'));
  F.onSnapshot(F.collection(PD, 'eintraege'), q => { ENTS = {}; q.docs.forEach(d => ENTS[d.id] = d.data()); if (!$('#sMain').hidden) render(); if (!$('#sDone').hidden) renderDone(); }, () => {});
}

/* ---------- Angaben ---------- */
// ME.q = Funktionen, die auf mich zutreffen; ME.qf = schon gefragte Funktionen (neue Anforderung → nochmals fragen)
const gesucht = () => [...new Set(req(PLAN).map(r => String(r.f)))];
const fragen = () => gesucht().some(f => !(ME.qf || []).includes(f));
const kann = f => !f || (ME.q || []).includes(f);
/* Namensliste aus Einstellungen › Personen (PLAN.namen = [{ n: Name, x: verdeckte Nummer }]). Die ganze Nummer steht nie auf dieser Seite:
   sie ist ohne Anmeldung offen. Eine neue Nummer geht nur an die Verantwortlichen (kontakte). */
const NL = () => (Array.isArray(PLAN && PLAN.namen) ? PLAN.namen : []).filter(x => x && typeof x.n === 'string' && x.n);
const inListe = n => NL().find(x => x.n === n) || null;
const flach = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let W = { n: '', frei: false, neu: false }, gestartet = false;
function weiter() {   // nach dem Laden und bei jeder Planänderung: nicht mitten im Ausfüllen umschalten
  if (gestartet && !$('#sProfile').hidden) return;
  const ok = ME.name && !fragen() && (!NL().length || inListe(ME.name) || ME.frei);
  if (!ok) { gestartet = true; return showProfile(); }
  if (gestartet && !$('#sDone').hidden) return renderDone(); gestartet = true; showMain();
}
function showProfile() {
  $('#sMain').hidden = true; $('#sDone').hidden = true; $('#sProfile').hidden = false; $('#pErr').textContent = '';
  const L = NL(), l = inListe(ME.name); W = { n: l ? l.n : '', frei: !L.length || (!l && !!ME.frei), neu: !!(l && ME.tel) };
  $('#nm').value = l ? '' : W.frei ? ME.name || '' : ''; $('#tel').value = ME.tel || '';
  const G = gesucht(); $('#qList').innerHTML = G.map(f => `<label><input type="checkbox" value="${esc(f)}"${(ME.q || []).includes(f) ? ' checked' : ''}>${esc(f)}</label>`).join('');
  renderProfile(); if (!W.n) setTimeout(() => $('#nm').focus(), 50);
}
function renderProfile() {
  const l = W.n && inListe(W.n), da = !!l || W.frei, q = flach($('#nm').value).split(/\s+/).filter(Boolean);
  $('#nmBox').hidden = !!l; $('#nmL').textContent = W.frei ? 'Grad, Name und Vorname *' : 'Name suchen *'; $('#nm').placeholder = W.frei ? 'z. B. Sdt Muster Hans' : 'Name oder Vorname tippen';
  // Treffer erst ab 2 Buchstaben, höchstens 8
  const tr = !l && !W.frei && q.join('').length > 1 ? NL().filter(x => { const f = flach(x.n); return q.every(t => f.includes(t)); }) : [];
  $('#nmTr').innerHTML = tr.slice(0, 8).map(x => `<button type="button" data-n="${esc(x.n)}">${esc(x.n)}</button>`).join('') + (tr.length > 8 ? '<p class="mute">Weiter tippen für weniger Treffer.</p>' : !tr.length && !l && !W.frei && q.join('').length > 1 ? '<p class="mute">Kein Name gefunden.</p>' : '');
  $('#nmFrei').hidden = !!l || !NL().length; $('#nmFrei').textContent = W.frei ? 'Name in der Liste suchen' : 'Mein Name ist nicht auf der Liste';
  $('#ich').hidden = !l; $('#ichN').textContent = l ? l.n : '';
  const hat = l && l.x; $('#telBox').hidden = !l; $('#telX').textContent = hat ? l.x : 'keine Nummer hinterlegt'; $('#telNeu').textContent = W.neu ? 'Bisherige behalten' : hat ? 'Nummer ändern' : 'Nummer eintragen';
  $('#telF').hidden = !(W.frei || (l && W.neu)); $('#telL').textContent = l ? 'Neue Telefonnummer' : 'Telefon (nur für den Verantwortlichen sichtbar)'; $('#telH').hidden = !l;
  $('#qBox').hidden = !da || !gesucht().length; $('#bSave').disabled = !da;
}
$('#nm').addEventListener('input', renderProfile);
$('#nmTr').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; W = { n: b.dataset.n, frei: false, neu: false }; $('#tel').value = ''; $('#nm').value = ''; $('#nm').blur(); renderProfile(); });
$('#nmFrei').onclick = () => { W = { n: '', frei: !W.frei, neu: false }; $('#nm').value = ''; $('#tel').value = ''; renderProfile(); $('#nm').focus(); };
$('#ichX').onclick = () => { W = { n: '', frei: false, neu: false }; $('#tel').value = ''; renderProfile(); $('#nm').focus(); };
$('#telNeu').onclick = () => { W.neu = !W.neu; $('#tel').value = ''; renderProfile(); if (W.neu) $('#tel').focus(); };
$('#bSave').onclick = async () => {
  const l = inListe(W.n), name = l ? l.n : $('#nm').value.trim(), roh = l && !W.neu ? '' : $('#tel').value.trim(), alt = ME.name;
  if (name.length < 2) { $('#pErr').textContent = 'Bitte den Namen wählen.'; return; }
  if (l && W.neu && !roh) { $('#pErr').textContent = 'Bitte die neue Nummer eingeben oder «Bisherige behalten» tippen.'; return; }
  if (roh && !FWTel.norm(roh)) { $('#pErr').textContent = 'Die Telefonnummer stimmt nicht (z. B. 079 123 45 67).'; return; }
  $('#pErr').textContent = ''; const G = gesucht(), an = [...document.querySelectorAll('#qList input:checked')].map(x => x.value);
  ME = { name, tel: roh ? FWTel.fmt(roh) : '', frei: !l, q: [...(ME.q || []).filter(f => !G.includes(f)), ...an], qf: [...new Set([...(ME.qf || []), ...G])] }; saveMe();
  if (alt !== name) SEL = {}; else for (const a in SEL) if (!kann(SEL[a])) delete SEL[a];
  showMain();
};
$('#bEdit').onclick = showProfile;
const putContact = () => F.setDoc(F.doc(fs, 'sp_plaene', pid, 'kontakte', uid), { name: ME.name.slice(0, 60), tel: ME.tel || '', t: Date.now() });

/* ---------- Schichten wählen, am Schluss alles zusammen speichern (Bastian 2026-12-29) ---------- */
let SEL = {};   // gewählt, noch nicht gespeichert: { <Schichtbeginn>: Funktion }
const meine = () => Object.values(ENTS).filter(e => e.uid === uid && e.name === ME.name);
function showMain() {
  $('#sProfile').hidden = true; $('#sDone').hidden = true; $('#sMain').hidden = false;
  $('#evT').textContent = PLAN.title;
  $('#evD').textContent = `${dm(PLAN.start)} ${hm(PLAN.start)} – ${dm(PLAN.end)} ${hm(PLAN.end)}${PLAN.ort ? ' · ' + PLAN.ort : ''}${PLAN.ver ? ' · Verantwortlich: ' + PLAN.ver : ''}`;
  $('#evN').hidden = !PLAN.note; $('#evN').textContent = PLAN.note ? 'Hinweis: ' + PLAN.note : '';
  $('#meN').textContent = ME.name + (gesucht().some(kann) ? ' · ' + gesucht().filter(kann).join(', ') : ''); render();
}
function render() {
  if (!PLAN) return;
  const now = Date.now(), sl = slots(PLAN), FK = fkts(PLAN), mitReq = req(PLAN).length > 0; let h = '', lastDay = null; const mine = [];
  for (const s of sl) {
    if (dayKey(s.a) !== lastDay) { h += `<div class="day">${dm(s.a)}</div>`; lastDay = dayKey(s.a); }
    const ins = [], offen = []; let meIn = false;
    for (let i = 1; i <= PLAN.adf; i++) { const e = ENTS[key(s.a, i)]; if (e) { ins.push({ n: e.name, f: FK[i - 1] }); if (e.uid === uid && e.name === ME.name) meIn = true; } else offen.push(FK[i - 1]); }
    const free = PLAN.adf - ins.length, past = s.b <= now;
    if (meIn) mine.push(`${dm(s.a)} ${hm(s.a)}–${hm(s.b)}`);
    if (past || meIn || (s.a in SEL && !offen.includes(SEL[s.a]))) delete SEL[s.a];   // inzwischen besetzt
    const sel = s.a in SEL;
    const btn = past ? '' : meIn ? `<button data-out="${s.a}">Austragen</button>` : free > 0 ? (() => { const w = [...new Set(offen)].filter(kann); if (!mitReq) return `<button class="${sel ? 'gew' : 'ok'}" data-in="${s.a}" data-f="" aria-pressed="${sel}"${busy ? ' disabled' : ''}>${sel ? '✓ Gewählt' : 'Wählen'}</button>`;   // nur Plätze, für die ich die Funktion habe
      return w.length ? `<div class="bs">${w.map(f => `<button class="${sel && SEL[s.a] === f ? 'gew' : 'ok'}" data-in="${s.a}" data-f="${esc(f)}" aria-pressed="${sel && SEL[s.a] === f}"${busy ? ' disabled' : ''}>${sel && SEL[s.a] === f ? '✓ ' : ''}Als ${f ? esc(f) : 'AdF'}</button>`).join('')}</div>` : '<span class="nix">Kein Platz für deine Funktion</span>'; })() : '';
    const such = mitReq && free > 0 ? '<br>Gesucht: ' + [...new Set(offen)].map(f => `${offen.filter(x => x === f).length} × ${esc(f || 'AdF')}`).join(', ') : '';
    h += `<div class="slot${mitReq ? ' rq' : ''}${meIn ? ' me' : ''}${sel ? ' sel' : ''}${past ? ' past' : ''}"><div class="t">${hm(s.a)}–${hm(s.b)}<small>${dur((s.b - s.a) / 60000)}</small></div>
      <div class="n">${free > 0 ? `<span class="free">${free} von ${PLAN.adf} frei</span>` : '<span class="full">voll</span>'}${such}${ins.length ? '<br>' + ins.map(x => `<b>${esc(x.n)}</b>${x.f ? ` (${esc(x.f)})` : ''}`).join(', ') : ''}</div>${btn}</div>`;
  }
  $('#slots').innerHTML = h;
  $('#mine').hidden = !mine.length; $('#mine').innerHTML = mine.length ? `<b>Du bist eingetragen:</b> ${mine.map(esc).join(' · ')}` : '';
  const n = Object.keys(SEL).length; $('#endN').textContent = n ? `${n} ${n === 1 ? 'Schicht' : 'Schichten'} gewählt, noch nicht gespeichert` : mine.length ? 'Alles gespeichert' : 'Tippe auf die Schichten, die du übernimmst';
  $('#bEnd').textContent = busy ? 'Speichert …' : n ? 'Speichern und abschliessen' : 'Abschliessen'; $('#bEnd').disabled = busy || (!n && !mine.length);
}
$('#slots').addEventListener('click', async e => {
  const bi = e.target.closest('[data-in]'), bo = e.target.closest('[data-out]');
  if (bi && !busy) { const a = bi.dataset.in, f = bi.dataset.f || ''; $('#mErr').textContent = ''; if (a in SEL && SEL[a] === f) delete SEL[a]; else if (kann(f)) SEL[a] = f; render(); }
  if (bo) signOut(+bo.dataset.out);
});
$('#bEnd').onclick = async () => {
  if (busy) return; $('#mErr').textContent = ''; const L = Object.entries(SEL).map(([a, f]) => [+a, f]).sort((x, y) => x[0] - y[0]);
  if (!navigator.onLine) return $('#mErr').textContent = 'Keine Internetverbindung. Deine Auswahl ist noch nicht gespeichert.';
  busy = true; render(); const voll = []; let fehler = false;
  try { await withTimeout(putContact(), 12000); for (const [a, f] of L) { if (await eintragen(a, f)) delete SEL[a]; else { voll.push(a); delete SEL[a]; } } }
  catch (err) { fehler = true; }
  busy = false; render();
  if (fehler) return $('#mErr').textContent = 'Speichern fehlgeschlagen. Bitte nochmals versuchen.';
  if (voll.length) return $('#mErr').textContent = `Inzwischen besetzt: ${voll.map(a => dm(a) + ' ' + hm(a)).join(', ')}. ${voll.length < L.length ? 'Die übrigen sind gespeichert. ' : ''}Bitte eine andere Schicht wählen.`;
  $('#sMain').hidden = true; $('#sDone').hidden = false; renderDone(); scrollTo(0, 0);
};
// Erste freie Position dieser Funktion nehmen; ist sie inzwischen besetzt, die nächste versuchen
async function eintragen(a, f) {
  const FK = fkts(PLAN);
  for (let i = 1; i <= PLAN.adf; i++) {
    const k = key(a, i); if (ENTS[k] || FK[i - 1] !== f) continue;
    try { await withTimeout(F.setDoc(F.doc(fs, 'sp_plaene', pid, 'eintraege', k), { slot: a, pos: i, name: ME.name.slice(0, 60), uid, src: 'qr', t: Date.now() }), 12000); return true; }
    catch (err) { if (!(err && err.code === 'permission-denied')) throw err; }
  }
  return false;
}
function renderDone() {
  const FK = fkts(PLAN), sl = slots(PLAN), L = meine().sort((a, b) => a.slot - b.slot);
  $('#dN').textContent = ME.name; $('#dL').innerHTML = L.length ? L.map(e => { const s = sl.find(x => x.a === e.slot), f = FK[e.pos - 1]; return s ? `<li><b>${dm(s.a)} ${hm(s.a)}–${hm(s.b)}</b>${f ? ' als ' + esc(f) : ''}</li>` : ''; }).join('') : '<li>Keine Schicht eingetragen.</li>';
  $('#dT').hidden = !(ME.tel && !ME.frei);
}
$('#bMehr').onclick = () => { showMain(); scrollTo(0, 0); };
async function signOut(a) {
  const k = Object.keys(ENTS).find(k => ENTS[k].slot === a && ENTS[k].uid === uid && ENTS[k].name === ME.name); if (!k) return;
  if (!confirm('Aus dieser Schicht austragen?')) return;
  try { await F.deleteDoc(F.doc(fs, 'sp_plaene', pid, 'eintraege', k)); } catch (err) { $('#mErr').textContent = 'Austragen fehlgeschlagen.'; }
}
setInterval(() => { if (!$('#sMain').hidden) render(); }, 60000);
boot();
