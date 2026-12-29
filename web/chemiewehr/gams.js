/* GAMS-Checkliste – Chemiewehr (Bastian 2026-12-26).
   REGEL «Checklisten sind immer gespiegelt»: Die Häkchen sind dieselben wie im Einsatzleiter und in der FU.
   Speicher: el_einsaetze/{id}.ticks['cl-gams~<Punkt-ID>'] = { t, by, cl, txt, pf, sec } (gleich wie einsatzleiter/app.js),
   dazu ein Eintrag im Einsatzjournal (journale/{id}/eintraege) und «extra: cl-gams», damit sie beim Einsatzleiter sicher erscheint.
   Welcher Einsatz: der aktive Einsatz der Startseite (fw-einsatz: el_id bzw. gleiche Zeit t), sonst der neuste offene der letzten 3 Tage.
   Text der Checkliste: cl_vorlagen/cl-gams (App «Checklisten»), sonst FWCL.GAMS.
   Ohne Anmeldung oder ohne Einsatz im Einsatzleiter: Häkchen nur auf diesem Gerät (Hinweis oben). */
(function () {
'use strict';
const VERSION = '1.5.0';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const LKEY = 'chemiewehr.gams', CID = FWCL.GAMS.id;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 3500); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
const fw = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const who = () => FWEinsatz.wer(S.user) || 'Chemiewehr';
const tkey = id => CID + '~' + id;

/* ---------- Häkchen nur auf diesem Gerät (Rückfall) ---------- */
const einKey = () => { const e = fw(); return e ? e.bez + '|' + (e.t || '') : ''; };
const lLoad = () => { try { const v = JSON.parse(localStorage.getItem(LKEY)); return v && v.ticks && v.ein === einKey() ? v : { ein: einKey(), ticks: {} }; } catch (e) { return { ein: einKey(), ticks: {} }; } };
const lSave = () => { try { localStorage.setItem(LKEY, JSON.stringify(L)); } catch (e) {} };
let L = lLoad();

let F = null, fs = null;
const S = { user: null, vorlage: (FWCL.readCache() || []).find(c => c.id === CID) || null, id: null, E: null, err: '', ready: false };
const vorlage = () => S.vorlage && S.vorlage.text ? S.vorlage : FWCL.GAMS;
const live = () => !!(S.id && S.E && !S.E.closed && fs);
const ticks = () => live() ? Object.fromEntries(Object.entries(S.E.ticks || {}).filter(([k]) => k.startsWith(CID + '~')).map(([k, v]) => [k.slice(CID.length + 1), v])) : L.ticks;
const tt = v => v && typeof v === 'object' ? v.t : v;

function render() {
  const c = vorlage(), secs = FWCL.parse(c.text), T = ticks();
  const E = live() ? S.E : null, e = fw();
  const kopf = E ? `<span>Einsatz</span><b>${esc(E.bez)}</b>${E.adr ? `<span>${esc(E.adr)}</span>` : ''}<span class="ok">● gleich wie beim Einsatzleiter</span>`
    : e ? `<span>Einsatz</span><b>${esc(e.bez)}</b>` : '';
  const hinweis = !S.ready ? 'Verbinde …' : !S.user ? 'Nicht angemeldet: Häkchen nur auf diesem Gerät. Auf der Startseite anmelden, dann sind sie gleich wie beim Einsatzleiter.'
    : !E ? 'Kein offener Einsatz im Einsatzleiter: Häkchen nur auf diesem Gerät.' : '';
  $('#ein').innerHTML = kopf + (hinweis ? `<span class="hw">${esc(hinweis)}</span>` : '');
  let done = 0, all = 0;
  $('#list').innerHTML = secs.map(s => {
    const d = s.items.filter(i => T[i.id]).length, pfo = s.items.some(i => i.pflicht && !T[i.id]);
    done += d; all += s.items.length;
    const m = /^([A-ZÄÖÜ])\s*[·:\-–]\s*(.*)$/.exec(s.title || ''), bu = m ? m[1] : '', ti = m ? m[2] : s.title;
    return `<section class="card${d === s.items.length && s.items.length ? ' fertig' : pfo ? ' pfo' : ''}"><h2>${bu ? `<span class="bu">${esc(bu)}</span>` : ''}${esc(ti)}<small>${d}/${s.items.length}</small></h2>${FWCL.note ? FWCL.note(s, esc, 'cl-nt sn') : ''}
      ${s.items.map(i => { const v = T[i.id]; return `<button type="button" class="it${i.pflicht ? ' pf' : ''}${v ? ' on' : ''}" data-i="${i.id}" aria-pressed="${v ? 'true' : 'false'}"><span class="bx">${v ? '✓' : ''}</span><span class="tx">${esc(i.text)}${FWCL.note ? FWCL.note(i, esc) : ''}</span>${v ? `<span class="tm">${hm(tt(v))}${v.by ? ' ' + esc(v.by) : ''}</span>` : ''}</button>`; }).join('')}</section>`;
  }).join('');
  $('#stand').textContent = `${done} von ${all} erledigt`;
  $('#bNeu').hidden = live();   // im Einsatz: zurücknehmen nur einzeln (wie im Einsatzleiter)
}

const jEntry = text => FWEinsatz.journal(F, fs, S.id, text, 'Chemiewehr', S.user);
$('#list').addEventListener('click', ev => {
  const b = ev.target.closest('[data-i]'); if (!b) return;
  const c = vorlage(), it = FWCL.items(c.text).find(i => i.id === b.dataset.i); if (!it) return;
  if (live()) {
    const k = tkey(it.id), was = (S.E.ticks || {})[k], ref = F.doc(fs, 'el_einsaetze', S.id);
    if (was) {
      if (!confirm(`Haken bei «${it.text}» zurücknehmen?`)) return;
      F.updateDoc(ref, new F.FieldPath('ticks', k), F.deleteField(), 'upd', Date.now()).catch(fail);
      jEntry(`☐ Checkliste ${c.name}: «${it.text}» zurückgenommen`);
    } else {
      const v = { t: Date.now(), by: who(), cl: c.name, txt: it.text, pf: !!it.pflicht, sec: it.sec || '' };
      F.updateDoc(ref, new F.FieldPath('ticks', k), v, 'upd', Date.now(), 'extra', F.arrayUnion(CID), 'hidden', F.arrayRemove(CID)).catch(fail);
      jEntry(`☑ Checkliste ${c.name}: ${it.text}`);
    }
    return;   // Anzeige kommt über onSnapshot
  }
  if (L.ticks[it.id]) { if (!confirm('Haken zurücknehmen?')) return; delete L.ticks[it.id]; } else L.ticks[it.id] = Date.now();
  lSave(); render();
});
$('#bNeu').addEventListener('click', () => { if (!Object.keys(L.ticks).length) return msg('Die Liste ist schon leer.'); if (!confirm('Alle Häkchen löschen und neu beginnen?')) return; L = { ein: einKey(), ticks: {} }; lSave(); render(); msg('Neu begonnen'); });
const fail = e => { S.err = e && e.code === 'permission-denied' ? 'Kein Zugriff' : 'Sync-Fehler: ' + (e && (e.code || e.message)); msg(S.err); if (window.FWSyncKopf) FWSyncKopf.fehler(e); };

async function boot() {
  try {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    let db; try { db = (window.FWFs ? FWFs.init(Fm, app) : Fm.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(Fm) : Fm.persistentLocalCache({ tabManager: navigator.onLine !== false && Fm.persistentSingleTabManager ? Fm.persistentSingleTabManager({}) : Fm.persistentMultipleTabManager() })) })); } catch (e) { db = Fm.getFirestore(app); }
    if (window.FWSyncKopf) FWSyncKopf.verbinde({ F: Fm, fs: db, Au, auth });   // Sync-Status oben rechts
    Au.onAuthStateChanged(auth, u => {
      S.user = u && !u.isAnonymous ? u : null; S.ready = true;
      if (!S.user || F) { render(); return; }
      F = Fm; fs = db;
      F.onSnapshot(F.doc(fs, 'cl_vorlagen', CID), d => { S.vorlage = d.exists() ? { id: d.id, ...d.data() } : null; if (!d.exists() && !d.metadata.fromCache) FWCL.seed(F, fs, [], S.user.email); render(); }, () => {});
      FWEinsatz.folge(F, fs, (id, E) => { S.id = id; S.E = E; render(); });
      // Standard-Anordnung der Felder (Einstellungen › Apps › Einsatzleiter › Felder › Chemiewehr, Bastian 2026-12-27)
      F.onSnapshot(F.doc(fs, 'config', 'einsatzleiter'), d => { if (!d.exists() && d.metadata.fromCache) return; if (!window.FWFelder || !FWFelder.org) return;
        let o = null; try { const j = d.exists() ? d.data().felderCw : null; o = typeof j === 'string' ? JSON.parse(j) : null; } catch (e) {} FWFelder.org(o); }, () => {});
    });
  } catch (e) { S.ready = true; render(); if (window.FWSyncKopf) FWSyncKopf.kaputt(); }
}
addEventListener('storage', ev => { if (ev.key === 'fw-einsatz') { L = lLoad(); render(); } });
render(); boot();
window.GAMS_VERSION = VERSION;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
