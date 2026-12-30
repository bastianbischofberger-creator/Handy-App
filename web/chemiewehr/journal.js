/* Feld «Journal» im Chemiewehr-Dashboard (Bastian 2026-12-26: «auch in der Chemiewehr gehört eine Journalfunktion als Widget»).
   Dasselbe Einsatzjournal wie im Einsatzleiter (journale/{Einsatz}/eintraege), kein eigenes. Einsatz = shared/fweinsatz.js.
   Aufbau wie überall: Eingabe + Mikrofon + «!» (Prio) + «Eintragen» oben, neueste Einträge darunter, Autor = Rolle (Name).
   Schreiben nur mit dem Recht «Einträge schreiben» der App Journal. */
(function () {
'use strict';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const tagD = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? '' : pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function msg(t) { const m = $('#msg'); if (!m) return; m.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => m.textContent = '', 3500); }
const darf = r => { try { return !window.FWZugriff || FWZugriff.darf('journal', r); } catch (e) { return true; } };
const S = { F: null, fs: null, U: null, id: null, E: null, jl: [], lade: true, un: null, meta: '' };
const inp = $('#qTxt'), bP = $('#qPrio'), bA = $('#qAdd');
let prio = false;

function render() {
  const kann = !!S.id && !!S.U && darf('schreiben') && !(S.E && S.E.closed);
  inp.disabled = bP.disabled = bA.disabled = !kann;
  const h = $('#cjH'), why = !S.U ? 'Nicht angemeldet: Journal gibt es nach dem Anmelden auf der Startseite.' : !S.id ? 'Kein laufender Einsatz. Das Journal kommt mit dem Einsatz des Einsatzleiters.' : S.E && S.E.closed ? 'Einsatz ist beendet.' : !darf('schreiben') ? 'Deine Rolle darf im Journal nur lesen.' : '';
  h.hidden = !why; h.textContent = why;
  if (window.FWFelder) FWFelder.mark('journal', S.jl.length ? (S.jl[0].id || S.jl[0].t) : '');
  $('#jLog').innerHTML = S.jl.slice(0, 10).map(e => `<li class="${e.prio ? 'prio' + (window.FWPlattform ? FWPlattform.prioCls(e) : '') : ''}"><time>${hm(e.t)}${tagD(e.t) ? `<small class="d">${tagD(e.t)}</small>` : ''}</time><span>${esc(e.text)}${e.who ? `<small>${esc(e.who)}</small>` : ''}</span></li>`).join('')
    || (S.id ? `<li class="empty">${S.lade ? 'Journal wird geladen …' : 'Noch keine Einträge.'}</li>` : '');
}
function folgen(id, E) {
  S.E = E; if (id !== S.id) { S.id = id; S.jl = []; S.lade = true; if (S.un) { S.un(); S.un = null; }
    if (id) S.un = S.F.onSnapshot(S.F.query(S.F.collection(S.fs, 'journale', id, 'eintraege'), S.F.orderBy('t', 'desc'), S.F.limit(10)), q => { S.lade = false; S.jl = q.docs.map(d => d.data()); render(); }, () => { S.lade = false; render(); }); }
  render();
}
async function metaSicher() {   // Journal-Kopf wie im Einsatzleiter anlegen, falls es ihn noch nicht gibt
  if (S.meta === S.id || !S.E) return; S.meta = S.id;
  const ref = S.F.doc(S.fs, 'journale', S.id);
  try { if ((await S.F.getDoc(ref)).exists()) return; } catch (e) {}
  const w = window.FWEinsatz ? FWEinsatz.wer(S.U) : '';
  S.F.setDoc(ref, { title: S.E.bez || '', ort: S.E.adr || '', el: S.E.el || '', fu: w, start: S.E.t || Date.now(), end: null, closed: false, createdBy: w, fw: S.E.fw || 'fw-' + S.E.t }, { merge: true }).catch(() => {});
}
function add() {
  const t = inp.value.trim(); if (!t || inp.disabled) return;
  metaSicher(); const now = Date.now(), id = uid();
  S.F.setDoc(S.F.doc(S.fs, 'journale', S.id, 'eintraege', id), { id, t: now, text: t, src: 'text', who: (window.FWEinsatz && FWEinsatz.wer(S.U)) || 'Chemiewehr', dev: 'Chemiewehr', created: now, ...(prio ? { prio: true } : {}) })
    .catch(e => msg(e && e.code === 'permission-denied' ? 'Kein Zugriff aufs Journal' : 'Nicht gespeichert – Verbindung prüfen'));
  inp.value = ''; prio = false; bP.classList.remove('on'); bP.setAttribute('aria-pressed', 'false'); msg('Eingetragen ✓');
}
bP.addEventListener('click', () => { prio = !prio; bP.classList.toggle('on', prio); bP.setAttribute('aria-pressed', String(prio)); });
if (window.FWDiktat) FWDiktat.attach(inp, { before: bP, submit: bA });   // Mikrofon vor «!», wie in allen Journal-Feldern
bA.addEventListener('click', add); inp.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
render();

(async function boot() {
  if (window.FWZugriff && !FWZugriff.allows(FWZugriff.read(), 'journal')) return;
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    let db; try { db = window.FWFs ? FWFs.init(Fm, app) : Fm.getFirestore(app); } catch (e) { db = Fm.getFirestore(app); }
    Au.onAuthStateChanged(Au.getAuth(app), u => {
      S.U = u && !u.isAnonymous ? u : null; if (!S.U || S.F) return render();
      S.F = Fm; S.fs = db; if (window.FWDiktat) FWDiktat.connect(Fm, db);
      if (window.FWEinsatz) FWEinsatz.folge(Fm, db, folgen);
    });
  } catch (e) { render(); }
})();
addEventListener('fw-zugriff', render);
})();
