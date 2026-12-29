/* Rapporte – Absprache- und Lagerapport – Feuerwehr RTL (Bastian 2026-12-23).
   «Rapporte vorbereiten … rechts neben der Karte … durch den Rapport begleiten wie eine PowerPoint»;
   16:15: «durch manuellen Klick startet die Übertragung auf den ELW statt automatisch».

   - Gleiche Rapporte wie das Feld «Rapporte» im Einsatzleiter/FU (el_einsaetze.rap), keine zweite Liste.
   - Folien pro Rapport: el_einsaetze.rpf.<Rapport-ID> = { folien, upd, by }. Vorschlag aus einer Vorlage (Absprache-, Lager-,
     Schlussrapport), danach frei: Reihenfolge, ausblenden, löschen, eigene Folien, Stichworte zu jeder Folie.
   - «Auf ELW zeigen» setzt el_einsaetze.rplive = { id, idx, start, by, upd }; Blättern ändert idx; «Beenden» löscht rplive.
     Der Bildschirm (elw/anzeige.html) zeigt dann rechts neben der Karte die Folie (shared/fwrapport.js), mit aktuellen Einsatzdaten.
     Die Daten schickt shared/fwelw.js – auch diese App schickt sie, solange sie offen ist (sofort beim Blättern).
   - Bilder / Einsatzplan (Bastian 2026-12-23: «Bilder (Auswahl), Einsatzplan (Auswahl) … nur als Vorbereitungsoptionen für den FU»):
     beim Vorbereiten ausgewählt, hier zu EINEM Bild (JPEG) gemacht und in journale/<Einsatz>/rpbild/<Folien-ID> abgelegt.
   Keine neue Firestore-Regel: alles im Einsatz-Dokument (el_einsaetze, staff) bzw. unter journale/<Einsatz> (staff). */
const VERSION = '1.4.3';
const CFG = window.FW_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const RP = window.FWRapport, EL = window.FWElw;
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const tick = () => $('#clock').textContent = hm(Date.now()); tick(); setInterval(tick, 10000);
if (window.FWPlattform) $('#sub').textContent = FWPlattform.kurz() + ' · Folien vorbereiten und auf dem ELW zeigen';
RP.css();

let F, fs, A, auth;
const S = { user: null, err: '', eid: null, E: null, list: [], wahl: false, rid: null, tab: 'vor', sel: null, idx: 0, elw: null, folien: null, bilder: {} };
const subs = {}; const unsub = k => { if (subs[k]) { try { subs[k](); } catch (e) {} delete subs[k]; } };
const KEY = 'rapport-cur', NAME = 'Absprache- und Lagerapport';
const who = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {} return z && (z.rolle || z.name) ? (z.rolle && z.name ? `${z.rolle} (${z.name})` : z.rolle || z.name) : (S.user && S.user.email) || 'unbekannt'; };
const darf = r => { try { return !window.FWZugriff || FWZugriff.darf('rapport', r); } catch (e) { return true; } };
const ro = () => !S.E || !!S.E.closed;
const mayVor = () => !ro() && darf('vorbereiten');
const mayZeig = () => !ro() && darf('zeigen');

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

/* ---------- Einsatz ---------- */
function fwRead() { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } }
let started = false, elwSender = null, vorschau = null;
function start() {
  if (started) return; started = true;
  // Sender wie im Einsatzleiter: schickt dem ELW-Bildschirm die Daten (sofort beim Blättern). Im Demo nicht.
  if (EL && !(window.FWDemo && FWDemo.on)) try { elwSender = EL.sender({ F, fs, onState: st => { S.elw = st; elwStatus(); } }); } catch (e) {}
  // Standard-Folien aus Einstellungen › Apps › Rapporte
  RP.watch(F, fs, () => render());
  subs.list = F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(15)), q => { S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); if (!S.eid) waehle(); else if (S.wahl) renderWahl(); }, fail);
  addEventListener('fw-einsatz', () => { S.eid = null; waehle(); });
}
const hashQ = () => new URLSearchParams(location.hash.slice(1));
function waehle() {
  // Der Einsatzleiter gibt den Einsatz vor (Bastian 2026-12-23): nur der aktive Einsatz dieses Geräts, keine eigene Auswahl
  const FW = fwRead();
  if (FW && FW.t) return openE('fw' + FW.t);
  S.wahl = true; renderWahl();
}
function openE(id) {
  S.wahl = false; $('#vWahl').hidden = true;
  if (S.eid === id) return render();
  S.eid = id; S.E = null; S.rid = null; S.sel = null; S.folien = null; try { localStorage.setItem(KEY, id); } catch (e) {}
  unsub('E');
  subs.E = F.onSnapshot(F.doc(fs, 'el_einsaetze', id), d => { S.E = d.exists() ? d.data() : null; S.err = ''; sync(); render(); }, fail);
  // Vorbereitete Bilder der Folien (Bilder / Einsatzplan)
  unsub('bild'); S.bilder = {};
  subs.bild = F.onSnapshot(F.collection(fs, 'journale', id, 'rpbild'), q => { const B = {}; q.docs.forEach(d => { const x = d.data(); if (String(x.img || '').startsWith('data:image/jpeg')) B[d.id] = { img: x.img, upd: x.upd || 0 }; }); S.bilder = B; vorschauLater(); }, () => {});
  // Vorschau: liest denselben Einsatz wie die App (fest), schreibt nie
  if (vorschau) vorschau.stop();
  vorschau = EL ? EL.sender({ F, fs, einsatz: id, nurLesen: true, onState: () => vorschauLater() }) : null;
  render();
}
function renderWahl() {
  $('#vWahl').hidden = false; $('#lay').hidden = true; $('#vLeer').hidden = true; $('#eBar').hidden = true;
}
$('#bZumEl').onclick = () => { location.href = '../einsatzleiter/'; };

/* ---------- Rapporte ---------- */
const rapList = () => (S.E && Array.isArray(S.E.rap) ? S.E.rap : []).filter(r => r && r.id && r.t).slice().sort((a, b) => a.t - b.t);
const cur = () => rapList().find(r => r.id === S.rid) || null;
const live = () => S.E && S.E.rplive && S.E.rplive.id ? S.E.rplive : null;
const gespeichert = id => S.E && S.E.rpf && S.E.rpf[id] && Array.isArray(S.E.rpf[id].folien) ? RP.clean(S.E.rpf[id].folien) : null;
// Folien des gewählten Rapports: lokal (während dem Schreiben) oder gespeichert
const folien = () => S.folien || gespeichert(S.rid) || [];
const sichtbar = () => folien().filter(f => !f.aus);

function render() {
  if (!S.eid || S.wahl) return;
  $('#eBar').hidden = false;
  const E = S.E;
  $('#eT').textContent = E ? (E.bez || 'Einsatz') + (E.closed ? ' (beendet)' : '') : 'Wird geladen …';
  elwStatus();
  if (!E) { $('#lay').hidden = true; return; }
  const L = rapList(), lv = live();
  // Welcher Rapport? #r=<id> (aus dem Einsatzleiter), sonst der laufende, sonst der nächste, sonst der letzte
  if (!S.rid || !L.some(r => r.id === S.rid)) {
    const h = hashQ().get('r'), now = Date.now();
    const r = (h && L.find(x => x.id === h)) || (lv && L.find(x => x.id === lv.id)) || L.find(x => x.t + 15 * 60000 > now) || L[L.length - 1];
    selRap(r ? r.id : null, true); if (hashQ().get('p') === '1') S.tab = 'pr';
  }
  $('#lay').hidden = false; $('#vLeer').hidden = true;
  $('#rAdd').hidden = !mayVor();
  $('#rList').innerHTML = L.length ? L.map(r => { const f = gespeichert(r.id), n = f ? f.filter(x => !x.aus).length : 0, l = lv && lv.id === r.id;
    return `<button type="button" data-r="${esc(r.id)}" class="${r.id === S.rid ? 'on' : ''}${l ? ' live' : ''}"><span class="z"><span>${hm(r.t)}</span><span class="st">${l ? '● auf ELW' : n ? n + ' Folien' : 'nicht vorbereitet'}</span></span><span style="font-weight:700">${esc(r.art)}</span>${r.ort ? `<small>${esc(r.ort)}</small>` : ''}</button>`; }).join('')
    : `<p class="mute" style="margin:4px 0">Noch kein Rapport geplant.${mayVor() ? ' Mit «＋ Planen» einen Rapport mit Uhrzeit anlegen (erscheint auch im Einsatzleiter und auf dem ELW-Bildschirm oben).' : ''}</p>`;
  const R = cur();
  $('#rDet').hidden = !R; $('#pvCard').hidden = !R || S.tab === 'pr';
  $('#lay').classList.toggle('pr', !R || S.tab === 'pr');
  if (!R) return;
  // Noch keine Folien: Vorschlag aus der Vorlage speichern (Abspracherapport / Lagerapport / Schlussrapport)
  if (!gespeichert(R.id) && mayVor() && !S.folien) { S.folien = RP.neu(R.art); speichern(true); }
  $('#rT').textContent = R.art;
  $('#rS').textContent = `${hm(R.t)}${R.t - Date.now() > 20 * 3600000 || Date.now() - R.t > 20 * 3600000 ? ' (' + dmy(R.t) + ')' : ''}${R.ort ? ' · ' + R.ort : ''}`;
  $('#rEdit').hidden = !mayVor();
  $('#tVor').classList.toggle('on', S.tab === 'vor'); $('#tPr').classList.toggle('on', S.tab === 'pr');
  $('#vVor').hidden = S.tab !== 'vor'; $('#vPr').hidden = S.tab !== 'pr';
  // Hinweis nur, wenn er gerade zählt
  const now = Date.now(), jetzt = R.t <= now && R.t + 15 * 60000 > now, h = $('#rHint');
  let ht = '';
  if (E.closed) ht = 'Einsatz beendet – nur ansehen.';
  else if (lv && lv.id !== R.id) { const o = L.find(x => x.id === lv.id); ht = `Auf dem ELW-Bildschirm läuft gerade «${o ? o.art : 'ein anderer Rapport'}».`; }
  else if (jetzt && !lv) ht = 'Rapport ist jetzt. Mit «Präsentieren» › «Auf ELW zeigen» kommt er auf den Bildschirm.';
  h.hidden = !ht; h.textContent = ht;
  if (S.tab === 'vor') renderVor(); else renderPr();
  vorschauLater();
}
function selRap(id, still) {
  if (S.rid !== id) { S.rid = id; S.sel = null; S.folien = null; S.idx = 0; clearTimeout(speichern.t); }
  const lv = live(); if (lv && lv.id === id) S.idx = lv.idx || 0;
  if (!still) render();
}
$('#rList').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) selRap(b.dataset.r); });
$('#tVor').onclick = () => { S.tab = 'vor'; render(); };
$('#tPr').onclick = () => { S.tab = 'pr'; const lv = live(); if (lv && lv.id === S.rid) S.idx = lv.idx || 0; render(); };

/* ---------- Folien vorbereiten ---------- */
function renderVor() {
  const L = folien(), may = mayVor();
  if (S.sel && !L.some(f => f.id === S.sel)) S.sel = null;
  if (!S.sel && L.length) S.sel = L[0].id;
  let n = 0;
  $('#fList').innerHTML = L.length ? L.map((f, i) => { const T = RP.TYP[f.typ]; if (!f.aus) n++;
    return `<li data-f="${esc(f.id)}" class="${f.id === S.sel ? 'on' : ''}${f.aus ? ' aus' : ''}"><span class="nr">${f.aus ? '–' : n}</span><span class="tx" data-pick><b>${esc(RP.titel(f, cur()))}</b><small>${esc(T.id === 'text' ? 'eigene Folie' : RP.BILD.includes(T.id) ? (f.img ? 'ausgewählt' : 'noch nichts ausgewählt') : 'automatisch')}${f.text && f.typ !== 'text' ? ' + Stichworte' : ''}${f.bau && f.bau.length ? ' + ' + f.bau.map(b => RP.TYP[b] ? RP.TYP[b].name : b).join(', ') : ''}${f.aus ? ' · ausgeblendet' : ''}</small></span>${may ? `<span class="bt"><button type="button" data-up ${i ? '' : 'disabled'} title="Nach oben">▲</button><button type="button" data-dn ${i < L.length - 1 ? '' : 'disabled'} title="Nach unten">▼</button></span>` : ''}</li>`; }).join('')
    : '<li class="empty">Noch keine Folien.</li>';
  $('#fAdd').hidden = !may; $('#fVorl').hidden = !may;
  $('#fAdd').innerHTML = '<span class="mute" style="font-size:13px;align-self:center;font-weight:600">＋ Folie:</span>' + RP.TYPEN.map(t => `<button type="button" data-add="${t.id}" title="${esc(t.info)}">${esc(t.name)}</button>`).join('');
  const f = L.find(x => x.id === S.sel), ed = $('#fEd');
  ed.hidden = !f; if (!f) return;
  const T = RP.TYP[f.typ], auto = f.typ !== 'text';
  $('#edTL').textContent = auto ? `Titel (leer = «${f.typ === 'titel' ? 'Name des Rapports' : T.name}»)` : 'Titel';
  $('#edXL').textContent = auto ? 'Eigene Stichworte unter den Daten' : 'Stichworte';
  $('#edI').textContent = auto ? 'Inhalt kommt automatisch aus dem Einsatz: ' + T.info + '.' : '';
  // Felder nur füllen, wenn nicht gerade darin geschrieben wird
  if (document.activeElement !== $('#edT')) $('#edT').value = f.titel || '';
  if (document.activeElement !== $('#edX')) $('#edX').value = f.text || '';
  $('#edT').placeholder = auto ? (f.typ === 'titel' ? cur().art : T.name) : 'z. B. Lage der Partner';
  [$('#edT'), $('#edX')].forEach(i => { i.disabled = !may; });
  $('#edAus').hidden = $('#edDel').hidden = !may;
  $('#edAus').textContent = f.aus ? 'Wieder einblenden' : 'Ausblenden';
  const bau = f.bau || [];
  // Bilder / Einsatzplan: was ausgewählt ist und Knopf zum Auswählen
  const ba = RP.bildArt(f), m = f.img;
  $('#edImg').hidden = !ba;
  if (ba) { $('#edImgT').innerHTML = m ? (m.art === 'plan' ? `Plan: <b>${esc(m.name || 'Einsatzplan')}</b>${m.page > 1 ? ', Seite ' + m.page : ''}` : `<b>${m.ids.length}</b> ${m.ids.length === 1 ? 'Bild' : 'Bilder'} ausgewählt`) : `<b>${ba === 'plan' ? 'Noch kein Einsatzplan ausgewählt' : 'Noch keine Bilder ausgewählt'}</b>`;
    $('#edImgB').textContent = ba === 'plan' ? (m ? 'Anderen Plan …' : 'Plan auswählen …') : (m ? 'Andere Bilder …' : 'Bilder auswählen …'); $('#edImgB').hidden = !may; }
  $('#edBau').innerHTML = RP.BAU.filter(b => b !== f.typ && !(RP.BILD.includes(f.typ) && RP.BILD.includes(b))).map(b => `<button type="button" data-bau="${b}" class="${bau.includes(b) ? 'on' : ''}" title="${esc(RP.TYP[b].info)}"${may && (bau.includes(b) || bau.length < RP.BAU_MAX) ? '' : ' disabled'}>${bau.includes(b) ? '✓ ' : ''}${esc(RP.TYP[b].name)}</button>`).join('');
}
function aendern(fn) { const L = folien().map(f => ({ ...f })); fn(L); S.folien = L; speichern(); renderVor(); vorschauLater(); }
$('#fList').addEventListener('click', e => {
  const li = e.target.closest('[data-f]'); if (!li) return; const id = li.dataset.f;
  if (e.target.closest('[data-up]') || e.target.closest('[data-dn]')) {
    const d = e.target.closest('[data-up]') ? -1 : 1;
    return aendern(L => { const i = L.findIndex(f => f.id === id), j = i + d; if (i < 0 || j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; });
  }
  S.sel = id; renderVor(); vorschauLater();
});
$('#fAdd').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return;
  const f = { id: RP.uid(), typ: b.dataset.add, titel: '', text: '' };
  aendern(L => { const i = L.findIndex(x => x.id === S.sel); L.splice(i < 0 ? L.length : i + 1, 0, f); });
  S.sel = f.id; renderVor(); vorschauLater();
  if (f.typ === 'text') setTimeout(() => $('#edT').focus(), 50);
  if (RP.BILD.includes(f.typ)) bildWahl(f.typ);
});
$('#edT').addEventListener('input', () => aendern(L => { const f = L.find(x => x.id === S.sel); if (f) f.titel = $('#edT').value.slice(0, 80); }));
$('#edX').addEventListener('input', () => aendern(L => { const f = L.find(x => x.id === S.sel); if (f) f.text = $('#edX').value.slice(0, 1200); }));
$('#edBau').addEventListener('click', e => { const b = e.target.closest('[data-bau]'); if (!b) return;
  let wahl = null;
  aendern(L => { const f = L.find(x => x.id === S.sel); if (!f) return; const s = new Set(f.bau || []), id = b.dataset.bau;
    if (s.has(id)) s.delete(id);
    else if (s.size < RP.BAU_MAX || (RP.BILD.includes(id) && [...s].some(x => RP.BILD.includes(x)))) {
      // Bilder oder Einsatzplan: pro Folie nur eines davon (das andere fällt weg, ebenso die alte Auswahl)
      if (RP.BILD.includes(id)) { RP.BILD.forEach(x => s.delete(x)); if (f.img && f.img.art !== (id === 'plan' ? 'plan' : 'foto')) delete f.img; if (!f.img) wahl = id; }
      s.add(id); }
    f.bau = [...s]; if (!f.bau.length) delete f.bau; if (!RP.bildArt(f)) delete f.img; });
  if (wahl) bildWahl(wahl); });
$('#edImgB').onclick = () => { const f = folien().find(x => x.id === S.sel), a = f && RP.bildArt(f); if (a) bildWahl(a); };
$('#edAus').onclick = () => aendern(L => { const f = L.find(x => x.id === S.sel); if (f) { if (f.aus) delete f.aus; else f.aus = true; } });
$('#edDel').onclick = () => {
  const L = folien(), i = L.findIndex(x => x.id === S.sel); if (i < 0) return;
  if (!confirm(`Folie «${RP.titel(L[i], cur())}» löschen?`)) return;
  aendern(L2 => { L2.splice(i, 1); }); const N = folien(); S.sel = N[Math.min(i, N.length - 1)] ? N[Math.min(i, N.length - 1)].id : null; renderVor(); vorschauLater();
};
$('#fVorl').onclick = () => {
  $('#vlList').innerHTML = Object.entries(RP.VORLAGEN).map(([k, v]) => `<button type="button" data-v="${k}" style="justify-content:flex-start;min-height:44px;font-size:15px">${esc(v.name)}<small class="mute" style="font-weight:500">&nbsp;· ${v.folien().length} Folien${v.eigen ? ' (eigener Standard)' : ''}</small></button>`).join('');
  $('#dVorl').showModal();
};
$('#vlList').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.folien = RP.VORLAGEN[b.dataset.v].folien().map(f => ({ id: RP.uid(), ...f })); S.sel = null; speichern(true); $('#dVorl').close(); render(); msg('Vorlage geladen ✓'); });

// Speichern: kurz nach der letzten Änderung (beim Schreiben nicht bei jedem Buchstaben)
function speichern(sofort) {
  clearTimeout(speichern.t);
  const rid = S.rid, eid = S.eid;
  speichern.t = setTimeout(() => {
    if (!S.folien || S.rid !== rid || S.eid !== eid || !mayVor()) return;
    const L = RP.clean(S.folien);
    F.updateDoc(F.doc(fs, 'el_einsaetze', eid), new F.FieldPath('rpf', rid), { folien: L, upd: Date.now(), by: who() }, 'upd', Date.now())
      .then(() => { if (S.rid === rid && JSON.stringify(RP.clean(S.folien)) === JSON.stringify(L)) S.folien = null; })
      .catch(fail);
  }, sofort ? 50 : 700);
}

/* ---------- Vorschau ---------- */
// Adressen der Absprachepunkte: bekannte, sonst einmal bei swisstopo nachschlagen
const adrC = {};
function adr(ll, known) {
  if (known) return known;
  const k = ll[0].toFixed(5) + ',' + ll[1].toFixed(5);
  if (k in adrC) return adrC[k] || 'Koordinaten ' + k.replace(',', ', ');
  adrC[k] = ''; if (window.LAGE_TYPEN && !(window.FWDemo && FWDemo.on)) LAGE_TYPEN.addressAt(ll[0], ll[1]).then(a => { if (a) { adrC[k] = a; vorschauLater(); } }).catch(() => {});
  return 'Koordinaten ' + k.replace(',', ', ');
}
// rp-Objekt wie auf dem Bildschirm. alle = auch ausgeblendete Folien (Vorbereiten), sonst nur sichtbare (Präsentieren)
function rpObj(alle) {
  if (!vorschau || !S.rid) return null;
  const L = alle ? folien() : sichtbar();
  return vorschau.rapport(S.rid, 0, L.length ? L : [{ typ: 'text', titel: 'Keine Folien', text: '' }]);
}
let vT = null;
function vorschauLater() { if (vT) return; vT = requestAnimationFrame(() => { vT = null; vorschauMalen(); }); }
function vorschauMalen() {
  if (!S.rid) return;
  if (S.tab === 'vor') {
    const rp = rpObj(true); if (!rp) { $('#pv').innerHTML = ''; return; }
    const i = Math.max(0, folien().findIndex(f => f.id === S.sel));
    $('#pv').innerHTML = RP.folie(rp, i, { adr, ...bildOpt(folien()[i]) });
  } else {
    const rp = rpObj(false), lv = live(), l = !!(lv && lv.id === S.rid);
    if (!rp) return;
    const n = rp.folien.length; S.idx = Math.max(0, Math.min(n - 1, S.idx));
    const html = RP.folie(rp, S.idx, { adr, live: l, ...bildOpt(sichtbar()[S.idx]) });
    $('#pvG').innerHTML = html; if (!$('#voll').hidden) $('#pvV').innerHTML = html;
  }
}
setInterval(() => { if (S.rid && document.visibilityState === 'visible') vorschauMalen(); }, 30000);
// Bild der Folie für die Vorschau (nur wenn es zur aktuellen Auswahl passt)
function bildOpt(f) {
  if (!f || !f.img || !RP.bildArt(f)) return {};
  const b = S.bilder[f.id]; if (b && b.upd === (f.img.upd || 0)) return { bild: b.img };
  return S.bildArbeit && S.bildArbeit === f.id ? { bildFehlt: 'Bild wird vorbereitet …' } : {};
}

/* ---------- Bilder / Einsatzplan auswählen (nur beim Vorbereiten) ---------- */
const B = { art: null, fid: null, fotos: null, biId: null, wahl: [], plans: null, plan: null, d: 0, page: 1, doc: null, n: 0, q: '' };
const imgOk = d => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(d || '')) ? String(d) : '';
function bildWahl(art) {
  const f = folien().find(x => x.id === S.sel); if (!f || !mayVor() || !S.E) return;
  Object.assign(B, { art, fid: f.id, wahl: f.img && f.img.art === 'foto' ? f.img.ids.slice() : [], plan: f.img && f.img.art === 'plan' ? f.img.id : null, d: f.img && f.img.art === 'plan' ? f.img.d : 0, page: f.img && f.img.art === 'plan' ? f.img.page : 1, doc: null, n: 0, q: '' });
  $('#dBiT').textContent = art === 'plan' ? 'Einsatzplan auswählen' : 'Bilder auswählen';
  $('#dBiH').textContent = art === 'plan' ? 'Plan und Seite wählen. Diese Seite erscheint auf der Folie.' : 'Bis zu 4 Bilder antippen (Reihenfolge = Reihenfolge auf der Folie). Bilder kommen aus der App «Einsatzbilder» zu diesem Einsatz.';
  $('#dBiB').innerHTML = '<p class="mute">Wird geladen …</p>'; $('#dBiS').textContent = ''; $('#dBiOk').disabled = true;
  $('#dBild').showModal();
  if (art === 'plan') planListe(); else fotoListe();
}
async function fotoListe() {
  const E = S.E, fwk = E.fw || 'fw-' + E.t;
  try {
    const q = await F.getDocs(F.query(F.collection(fs, 'bi_einsaetze'), F.where('fw', '==', fwk), F.limit(1)));
    const d = q.docs[0]; B.biId = d ? d.id : null;
    if (!d) { B.fotos = []; } else {
      const qq = await F.getDocs(F.query(F.collection(fs, 'bi_einsaetze', d.id, 'fotos'), F.orderBy('t', 'desc'), F.limit(100)));
      B.fotos = qq.docs.map(x => ({ id: x.id, t: x.data().t || 0, by: x.data().by || '', thumb: imgOk(x.data().thumb) }));
    }
  } catch (e) { B.fotos = []; $('#dBiB').innerHTML = '<p class="err">Bilder konnten nicht geladen werden.</p>'; return; }
  fotoMalen();
}
function fotoMalen() {
  if (B.art !== 'bilder' || !$('#dBild').open) return;
  const L = B.fotos || [];
  $('#dBiB').innerHTML = L.length ? `<div class="bigr">${L.map(p => { const k = B.wahl.indexOf(p.id);
    return `<button type="button" data-p="${esc(p.id)}" class="${k >= 0 ? 'on' : ''}">${p.thumb ? `<img alt="" src="${esc(p.thumb)}">` : ''}<span>${hm(p.t)}${p.by ? ' · ' + esc(p.by) : ''}</span>${k >= 0 ? `<b>${k + 1}</b>` : ''}</button>`; }).join('')}</div>`
    : '<p class="mute">Zu diesem Einsatz gibt es noch keine Bilder. Bilder kommen über die App «Einsatzbilder» (oder den QR-Code auf dem ELW-Bildschirm).</p>';
  $('#dBiS').textContent = B.wahl.length ? B.wahl.length + ' von 4 ausgewählt' : '';
  $('#dBiOk').disabled = !B.wahl.length;
}
$('#dBiB').addEventListener('click', e => {
  const p = e.target.closest('[data-p]');
  if (p) { const id = p.dataset.p, k = B.wahl.indexOf(id); if (k >= 0) B.wahl.splice(k, 1); else if (B.wahl.length < 4) B.wahl.push(id); else msg('Höchstens 4 Bilder pro Folie'); return fotoMalen(); }
  const pl = e.target.closest('[data-pl]'); if (pl) { B.plan = pl.dataset.pl; B.d = 0; B.page = 1; return planMalen(); }
  const dd = e.target.closest('[data-d]'); if (dd) { B.d = +dd.dataset.d; B.page = 1; return planMalen(); }
  const pg = e.target.closest('[data-pg]'); if (pg) { B.page = Math.max(1, Math.min(B.n || 1, B.page + +pg.dataset.pg)); return planSeite(); }
  if (e.target.closest('[data-zur]')) { B.plan = null; return planMalen(); }
});
$('#dBiB').addEventListener('input', e => { if (e.target.id === 'plQ') { B.q = e.target.value; planMalen(true); } });

// Einsatzpläne: zuerst die zum Einsatz passenden (wie im Einsatzleiter), dann alle übrigen nach Distanz; Suche
const decL = a => (a || []).map(p => Array.isArray(p) ? p : [p.la, p.lo]);
const docsOf = o => (o.docs && o.docs.length) ? o.docs : (o.pdfm ? [o.pdfm] : []);
async function planListe() {
  if (!B.plans) try {
    const q = await F.getDocs(F.collection(fs, 'pl_objekte'));
    B.plans = q.docs.map(d => { const o = d.data(); return { id: d.id, name: o.name || 'Plan', adr: o.adr || '', lat: o.lat ?? null, lng: o.lng ?? null, radius: o.radius || null, rEigen: o.rEigen, bis: o.bis || null, tags: o.tags || [], geo: o.geo || 'punkt', pts: decL(o.line), trig: o.trig || '', pdfm: o.pdf || null, docs: (o.pdfs && o.pdfs.length) ? o.pdfs : (o.pdf ? [o.pdf] : []), upd: o.upd || 0 }; }).filter(o => docsOf(o).length);
  } catch (e) { $('#dBiB').innerHTML = '<p class="err">Einsatzpläne konnten nicht geladen werden.</p>'; return; }
  planMalen();
}
function planMalen(nurListe) {
  if (B.art !== 'plan' || !$('#dBild').open) return;
  const E = S.E, all = B.plans || [];
  if (!B.plan) {
    const et = { bez: E.bez, stufe: E.stufe, lat: E.lat, lng: E.lng }, plx = E.plx || {};
    const auto = window.FWMatch ? FWMatch.plans(et, all) : [], man = all.filter(o => plx[o.id] && !auto.some(a => a.id === o.id));
    const pass = man.map(o => ({ ...o, why: 'von Hand hinzugefügt' })).concat(auto), ids = new Set(pass.map(o => o.id));
    const km = o => E.lat == null || o.lat == null ? Infinity : Math.hypot((o.lat - E.lat) * 111.32, (o.lng - E.lng) * 111.32 * Math.cos(E.lat * Math.PI / 180));
    const qn = B.q.trim().toLowerCase(), rest = all.filter(o => !ids.has(o.id) && (!qn || (o.name + ' ' + o.adr + ' ' + (o.tags || []).join(' ')).toLowerCase().includes(qn))).sort((a, b) => km(a) - km(b)).slice(0, 40);
    const row = (o, why) => `<button type="button" data-pl="${esc(o.id)}">${esc(o.name)}<small>${esc([o.adr, why].filter(Boolean).join(' · '))}</small></button>`;
    const liste = `${pass.length ? `<div class="sec2">Zu diesem Einsatz</div><div class="pll">${pass.map(o => row(o, o.why)).join('')}</div>` : ''}
      <div class="sec2" style="margin-top:10px">${pass.length ? 'Weitere Pläne' : 'Alle Pläne'} (nächste zuerst)</div><div class="pll">${rest.map(o => { const d = km(o); return row(o, isFinite(d) ? (d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1) + ' km') : ''); }).join('') || '<p class="mute">Kein Plan gefunden.</p>'}</div>`;
    if (nurListe && $('#plL')) { $('#plL').innerHTML = liste; return; }
    $('#dBiB').innerHTML = all.length ? `<input type="search" id="plQ" placeholder="Plan suchen (Name, Adresse)" value="${esc(B.q)}" autocomplete="off"><div id="plL">${liste}</div>` : '<p class="mute">Es sind noch keine Einsatzpläne erfasst (App «Einsatzpläne»).</p>';
    $('#dBiS').textContent = ''; $('#dBiOk').disabled = true; return;
  }
  const o = all.find(x => x.id === B.plan); if (!o) { B.plan = null; return planMalen(); }
  const D = docsOf(o);
  $('#dBiB').innerHTML = `<div class="plv"><div class="plnav"><button type="button" class="sm" data-zur>◀ Alle Pläne</button><b>${esc(o.name)}</b></div>
    ${D.length > 1 ? `<div class="add">${D.map((d, i) => `<button type="button" data-d="${i}" class="${i === B.d ? 'on' : ''}" style="${i === B.d ? 'background:var(--c);color:#fff;border-color:var(--c)' : ''}">${esc(d.titel || 'PDF ' + (i + 1))}</button>`).join('')}</div>` : ''}
    <div class="plnav"><button type="button" class="sm" data-pg="-1">◀ Seite</button><span id="plPg">Seite …</span><button type="button" class="sm" data-pg="1">Seite ▶</button></div>
    <canvas id="plC"></canvas></div>`;
  planSeite();
}
const PJ = '../vendor/pdfjs/';
const pdfLib = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PJ + 'pdf.min.js'; sc.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PJ + 'pdf.worker.min.js'; res(); }; sc.onerror = () => rej(new Error('PDF-Leser konnte nicht geladen werden')); document.head.appendChild(sc); });
async function planBytes(o, dm, fromCache) {
  const C = F.collection(fs, 'pl_objekte', o.id, 'chunks'), get = fromCache ? F.getDocsFromCache : F.getDocs;
  const q = await get(dm.v ? F.query(C, F.where('v', '==', dm.v)) : F.query(C, F.orderBy(F.documentId())));
  if (q.size < (dm.n || 1)) throw new Error('unvollständig');
  const bin = atob([...q.docs].sort((a, b) => a.id < b.id ? -1 : 1).map(d => d.data().d).join('')), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
const pdfCache = {};
function pdfDoc(o, di) {
  const dm = docsOf(o)[di || 0], k = o.id + '|' + (di || 0) + '|' + ((dm && dm.v) || o.upd);
  if (!pdfCache[k]) pdfCache[k] = (async () => {
    await pdfLib(); let data = null;
    if (F.getDocsFromCache) try { data = await planBytes(o, dm, true); } catch (e) {}
    if (!data) data = await planBytes(o, dm, false);
    return pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  })().catch(e => { delete pdfCache[k]; throw e; });
  return pdfCache[k];
}
// Seite als Leinwand: längste Seite max. px Pixel
async function seiteBild(doc, n, px) {
  const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), sc = px / Math.max(v1.width, v1.height), vp = pg.getViewport({ scale: sc });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: vp }).promise; return c;
}
async function planSeite() {
  const o = (B.plans || []).find(x => x.id === B.plan); if (!o) return;
  const want = B.plan + '|' + B.d + '|' + B.page; $('#dBiOk').disabled = true; $('#dBiS').textContent = 'Seite wird geladen …';
  try {
    const doc = await pdfDoc(o, B.d); B.n = doc.numPages; B.page = Math.max(1, Math.min(B.n, B.page));
    const c = await seiteBild(doc, B.page, 900), cv = $('#plC');
    if (!cv || want !== B.plan + '|' + B.d + '|' + B.page) return;
    cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); cv.style.maxHeight = '46vh';
    $('#plPg').textContent = `Seite ${B.page} von ${B.n}`; $('#dBiS').textContent = ''; $('#dBiOk').disabled = false;
  } catch (e) { $('#dBiS').textContent = navigator.onLine ? 'Plan konnte nicht geladen werden.' : 'Plan ist offline nicht verfügbar.'; }
}

// Übernehmen: Bild bauen (Collage oder Planseite), ablegen, Folie merken
const ladeBild = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
async function fotoVoll(id) {
  const q = await F.getDocs(F.collection(fs, 'bi_einsaetze', B.biId, 'fotos', id, 'chunks'));
  const b64 = [...q.docs].sort((a, b) => a.id.localeCompare(b.id)).map(x => x.data().d).join('');
  if (b64 && /^[A-Za-z0-9+/=]+$/.test(b64)) return ladeBild('data:image/jpeg;base64,' + b64);
  const p = (B.fotos || []).find(x => x.id === id); if (p && p.thumb) return ladeBild(p.thumb);
  throw new Error('Bild fehlt');
}
function collage(ims) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  if (ims.length === 1) { const im = ims[0], sc = Math.min(1, 1920 / Math.max(im.naturalWidth, im.naturalHeight)); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc); g.drawImage(im, 0, 0, c.width, c.height); return c; }
  c.width = 1920; c.height = 1080; g.fillStyle = '#0b0f14'; g.fillRect(0, 0, c.width, c.height);
  const cols = 2, rows = ims.length === 2 ? 1 : 2, gap = 8, cw = (c.width - gap) / cols, ch = (c.height - gap * (rows - 1)) / rows;
  ims.forEach((im, i) => { const r = Math.floor(i / cols), k = i % cols, x0 = k * (cw + gap), y0 = r * (ch + gap);
    const w0 = ims.length === 3 && i === 2 ? c.width : cw, xs = ims.length === 3 && i === 2 ? 0 : x0;
    const sc = Math.min(w0 / im.naturalWidth, ch / im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc;
    g.drawImage(im, xs + (w0 - w) / 2, y0 + (ch - h) / 2, w, h); });
  return c;
}
const jpeg = c => { let qu = .82, url = c.toDataURL('image/jpeg', qu); while (url.length > 850000 && qu > .35) { qu -= .1; url = c.toDataURL('image/jpeg', qu); } return url; };
$('#dBiOk').onclick = async () => {
  const fid = B.fid, eid = S.eid, art = B.art; if (!fid || !eid) return;
  const btn = $('#dBiOk'); btn.disabled = true; $('#dBiS').textContent = 'Bild wird vorbereitet …';
  try {
    let url, meta; const upd = Date.now();
    if (art === 'plan') {
      const o = (B.plans || []).find(x => x.id === B.plan); if (!o) throw new Error('kein Plan');
      const doc = await pdfDoc(o, B.d), D = docsOf(o)[B.d] || {};
      url = jpeg(await seiteBild(doc, B.page, 1920));
      meta = { art: 'plan', id: o.id, d: B.d, page: B.page, name: (o.name + (docsOf(o).length > 1 && D.titel ? ' – ' + D.titel : '')).slice(0, 120), upd };
    } else {
      const ims = []; for (const id of B.wahl) ims.push(await fotoVoll(id));
      url = jpeg(collage(ims)); meta = { art: 'foto', ids: B.wahl.slice(), upd };
    }
    S.bildArbeit = fid;
    await F.setDoc(F.doc(fs, 'journale', eid, 'rpbild', fid), { img: url, art: meta.art, upd, by: who() });
    S.bilder[fid] = { img: url, upd };
    if (S.eid === eid) aendern(L => { const f = L.find(x => x.id === fid); if (f) f.img = meta; });
    $('#dBild').close(); msg(art === 'plan' ? 'Plan übernommen ✓' : 'Bilder übernommen ✓');
  } catch (e) { $('#dBiS').textContent = 'Bild konnte nicht vorbereitet werden' + (e && e.code ? ' (' + e.code + ')' : '') + '.'; btn.disabled = false; }
  finally { S.bildArbeit = null; }
};

/* ---------- Präsentieren ---------- */
function renderPr() {
  const L = sichtbar(), lv = live(), l = !!(lv && lv.id === S.rid), andere = !!(lv && lv.id !== S.rid);
  if (l) S.idx = Math.max(0, Math.min(L.length - 1, lv.idx || 0));
  S.idx = Math.max(0, Math.min(Math.max(0, L.length - 1), S.idx));
  const may = mayZeig(), st = S.elw;
  let s = '', cls = '';
  if (l) { s = `Läuft auf dem ELW-Bildschirm · Folie ${S.idx + 1} von ${L.length}`; cls = 'live'; }
  else if (!L.length) s = 'Keine Folien. Zuerst unter «Folien vorbereiten» Folien zusammenstellen.';
  else s = 'Nur hier auf dem Gerät. Der Bildschirm im ELW zeigt noch die normale Ansicht.';
  if (!l && st && !(window.FWDemo && FWDemo.on)) {
    if (!st.cfg || !st.cfg.key) s += ' Achtung: Es ist noch kein ELW-Bildschirm eingerichtet (Kachel «Einsatzdisplay ELW»).';
    else if (st.cur && st.cur !== S.eid) {
      const o = (st.list || []).find(x => x.id === st.cur), name = o ? `«${o.bez || 'Einsatz'}»` : 'einen anderen Einsatz';
      s += (st.cfg.einsatz || 'auto') === 'auto'
        ? ` Der Bildschirm zeigt gerade ${name} (neuster offener Einsatz). Mit «Auf ELW zeigen» wechselt er zu diesem Einsatz.`
        : ` Achtung: In der Kachel «Einsatzdisplay ELW» ist fest ${name} eingestellt. Dort «Automatisch» wählen, sonst kommt der Rapport nicht auf den Bildschirm.`;
    }
    else if (!st.cur) s += ' Achtung: Der ELW-Bildschirm zeigt gerade keinen Einsatz (Kachel «Einsatzdisplay ELW»).';
  }
  $('#lS').className = 's ' + cls; $('#lS').textContent = s;
  $('#bLive').hidden = l || !may; $('#bLive').disabled = !L.length;
  $('#bLive').textContent = andere ? 'Diesen Rapport auf ELW zeigen' : 'Auf ELW zeigen';
  $('#bEnde').hidden = !l || !may;
  $('#bZur').disabled = S.idx <= 0; $('#bWei').disabled = S.idx >= L.length - 1;
  $('#bWei').textContent = S.idx >= L.length - 1 && L.length ? 'Letzte Folie' : 'Weiter ▶';
  $('#strip').innerHTML = L.map((f, i) => `<button type="button" data-i="${i}" class="${i === S.idx ? 'on' : ''}">${i + 1}. ${esc(RP.titel(f, cur()))}</button>`).join('');
  const on = $('#strip .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function gehe(i) {
  const L = sichtbar(); if (!L.length) return;
  i = Math.max(0, Math.min(L.length - 1, i)); if (i === S.idx && !$('#vPr').hidden) { renderPr(); vorschauMalen(); return; }
  S.idx = i; const lv = live();
  if (lv && lv.id === S.rid && mayZeig()) F.updateDoc(F.doc(fs, 'el_einsaetze', S.eid), 'rplive', { ...lv, idx: i, upd: Date.now() }, 'upd', Date.now()).catch(fail);
  renderPr(); vorschauMalen();
}
$('#bZur').onclick = () => gehe(S.idx - 1);
$('#bWei').onclick = () => gehe(S.idx + 1);
$('#strip').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) gehe(+b.dataset.i); });
$('#bLive').onclick = () => {
  if (!mayZeig() || !sichtbar().length) return;
  const lv = live();
  if (lv && lv.id !== S.rid) { const o = rapList().find(x => x.id === lv.id); if (!confirm(`Auf dem Bildschirm läuft «${o ? o.art : 'ein anderer Rapport'}». Stattdessen diesen Rapport zeigen?`)) return; }
  const now = Date.now(), args = ['rplive', { id: S.rid, idx: S.idx, start: now, by: who(), upd: now }, 'elwz', F.deleteField(), 'upd', now];
  // Erster Start von Hand = Journaleintrag mit dem Namen dieser Person (Bastian 2026-12-29); gleiche ID wie der Eintrag,
  // den der Einsatzleiter sonst zur Uhrzeit mit «System» schreibt – ersetzt ihn also. Merker js: kein zweiter Eintrag.
  const R = rapList().find(x => x.id === S.rid);
  if (R && !R.js) {
    F.setDoc(F.doc(fs, 'journale', S.eid, 'eintraege', 'rap-' + R.id), { id: 'rap-' + R.id, t: now, text: `Rapport: ${R.art} ${hm(R.t)}${R.ort ? ' · ' + R.ort : ''}`, src: 'rapport', who: who(), dev: NAME, created: now }).catch(fail);
    args.push('rap', (S.E.rap || []).map(x => x && x.id === R.id ? { ...x, j: true, js: true } : x));
  }
  F.updateDoc(F.doc(fs, 'el_einsaetze', S.eid), ...args).then(() => msg('Läuft auf dem ELW-Bildschirm')).catch(fail);
};
$('#bEnde').onclick = () => {
  if (!mayZeig()) return;
  F.updateDoc(F.doc(fs, 'el_einsaetze', S.eid), 'rplive', F.deleteField(), 'upd', Date.now()).then(() => msg('Rapport beendet – der Bildschirm zeigt wieder die normale Ansicht')).catch(fail);
};
// Präsentations-Fernbedienung / Tastatur: Pfeile, Leertaste, Bild auf/ab
addEventListener('keydown', e => {
  if (S.tab !== 'pr' || e.target.closest('input,textarea') || document.querySelector('dialog[open]')) return;
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); gehe(S.idx + 1); }
  else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); gehe(S.idx - 1); }
  else if (e.key === 'Escape' && !$('#voll').hidden) $('#voll').hidden = true;
});
// Vollbild auf diesem Gerät (z. B. iPad am Beamer): tippen links = zurück, rechts = weiter
$('#bVoll').onclick = () => { $('#voll').hidden = false; vorschauMalen(); };
$('#vZu').onclick = () => { $('#voll').hidden = true; };
$('#vZur').onclick = () => gehe(S.idx - 1);
$('#vWei').onclick = () => gehe(S.idx + 1);
$('#pvV').addEventListener('click', e => { const r = e.currentTarget.getBoundingClientRect(); gehe(S.idx + (e.clientX < r.left + r.width / 3 ? -1 : 1)); });

/* ELW-Status oben (nur Information) */
function elwStatus() {
  const el = $('#elw'), lv = live(), st = S.elw;
  if (lv) { const r = rapList().find(x => x.id === lv.id); el.className = 'elw live'; el.textContent = '● ELW: ' + (r ? r.art : 'Rapport'); el.hidden = false; return; }
  if (window.FWDemo && FWDemo.on) { el.hidden = true; return; }
  el.hidden = false;
  if (!st) { el.className = 'elw'; el.textContent = 'ELW: …'; return; }
  if (!st.cfg || !st.cfg.key) { el.className = 'elw warn'; el.textContent = 'ELW-Bildschirm nicht eingerichtet'; return; }
  if (st.cur && st.cur !== S.eid) { const fest = (st.cfg.einsatz || 'auto') !== 'auto'; el.className = 'elw' + (fest ? ' warn' : ''); el.textContent = fest ? 'ELW fest auf anderen Einsatz' : 'ELW: anderer Einsatz'; return; }
  el.className = 'elw'; el.textContent = 'ELW: normale Ansicht';
}

/* ---------- Rapport planen / ändern (gleich wie im Einsatzleiter) ---------- */
const DR = { id: null };
function artChips() {
  const L = rapList(), nr = L.filter(r => /lagerapport/i.test(r.art)).length + 1, curA = $('#dRp [name=art]').value;
  $('#dArt').innerHTML = ['Abspracherapport', nr + '. Lagerapport', 'Schlussrapport'].map(a => `<button type="button" data-a="${esc(a)}" class="${curA === a ? 'on' : ''}">${esc(a)}</button>`).join('');
}
function planen(id) {
  if (!S.E) return; const r = id ? rapList().find(x => x.id === id) : null, f = $('#dRp form');
  if (!r && !mayVor()) return;
  f.reset(); DR.id = r ? r.id : null;
  const vorbei = !!r && r.t <= Date.now();
  $('#dRpT').textContent = r ? (vorbei ? 'Rapport ' + hm(r.t) : 'Rapport ändern') : 'Rapport planen';
  if (r) { f.art.value = r.art; f.zeit.value = hm(r.t); f.ort.value = r.ort || ''; }
  else { const L = rapList(), nr = L.filter(x => /lagerapport/i.test(x.art)).length; f.art.value = nr || L.some(x => /absprache/i.test(x.art)) ? (nr + 1) + '. Lagerapport' : 'Abspracherapport';
    const d = new Date(Date.now() + 30 * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); f.zeit.value = hm(d); }
  [f.art, f.zeit, f.ort].forEach(i => { i.disabled = vorbei; });
  $('#dArt').hidden = vorbei; artChips();
  $('#dOk').hidden = vorbei; $('#dDel').hidden = !r;
  $('#dRpH').textContent = vorbei ? 'Dieser Rapport steht schon im Journal. Hat er nicht stattgefunden: «Löschen» – das wird im Journal vermerkt.'
    : 'Zur Uhrzeit kommt der Rapport automatisch ins Journal. Auf den ELW-Bildschirm kommt er nur, wenn du «Auf ELW zeigen» tippst.';
  $('#dRp').showModal();
}
function zeit(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); if (!m) return null;
  const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); let t = d.getTime();
  if (t < Date.now() - 3600000) { d.setDate(d.getDate() + 1); t = d.getTime(); }
  return t;
}
$('#rAdd').onclick = () => planen(null);
$('#rEdit').onclick = () => planen(S.rid);
$('#dArt').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; $('#dRp [name=art]').value = b.dataset.a; artChips(); });
$('#dRp [name=art]').addEventListener('input', artChips);
const upd = patch => F.updateDoc(F.doc(fs, 'el_einsaetze', S.eid), { ...patch, upd: Date.now() }).catch(fail);
$('#dRp form').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value !== 'ok') return;
  const f = e.target, art = f.art.value.trim().slice(0, 60), t = zeit(f.zeit.value), ort = f.ort.value.trim().slice(0, 60);
  if (!S.E || !art || !t) { e.preventDefault(); return; }
  if (t <= Date.now() && !confirm(`${hm(t)} ist schon vorbei. Den Rapport trotzdem eintragen? Er kommt dann gleich ins Journal.`)) { e.preventDefault(); return; }
  const L = (S.E.rap || []).filter(r => r && r.id), alt = DR.id && L.find(r => r.id === DR.id);
  if (alt && alt.t <= Date.now()) { e.preventDefault(); return; }
  const neu = { id: alt ? alt.id : uid(), art, t, ort, by: who(), ...(alt && alt.js ? { j: true, js: true } : {}) };   // schon von Hand gestartet: bleibt so (kein zweiter Journaleintrag)
  upd({ rap: alt ? L.map(r => r.id === alt.id ? neu : r) : [...L, neu] });
  if (!alt) { S.rid = neu.id; S.sel = null; S.folien = null; S.tab = 'vor'; }
  msg(alt ? 'Rapport geändert ✓' : 'Rapport geplant ✓');
});
$('#dDel').onclick = () => {
  const L = (S.E && S.E.rap || []).filter(r => r && r.id), r = L.find(x => x.id === DR.id); if (!r) return;
  const vorbei = r.t <= Date.now();
  if (!confirm(vorbei ? `«${r.art} ${hm(r.t)}» löschen? Im Journal wird vermerkt, dass er nicht stattgefunden hat.` : `«${r.art} ${hm(r.t)}» löschen? Er kommt dann nicht ins Journal. Die vorbereiteten Folien werden ebenfalls gelöscht.`)) return;
  if (vorbei) F.setDoc(F.doc(fs, 'journale', S.eid, 'eintraege', 'rapx-' + r.id), { id: 'rapx-' + r.id, t: Date.now(), text: `${r.art} ${hm(r.t)} hat nicht stattgefunden`, src: 'rapport', who: who(), dev: NAME, created: Date.now() }).catch(fail);
  const rest = L.filter(x => x.id !== r.id), lv = live();
  const args = ['rap', rest, 'upd', Date.now(), new F.FieldPath('rpf', r.id), F.deleteField()];
  if (lv && lv.id === r.id) args.push('rplive', F.deleteField());
  F.updateDoc(F.doc(fs, 'el_einsaetze', S.eid), ...args).catch(fail);
  $('#dRp').close(); S.rid = null; msg('Rapport gelöscht');
};

addEventListener('fw-zugriff', render);
addEventListener('hashchange', () => { const h = hashQ().get('r'); if (h) { S.rid = null; if (hashQ().get('p') === '1') S.tab = 'pr'; render(); } });
setInterval(() => { if (S.E && document.visibilityState === 'visible' && !document.activeElement.closest('input,textarea')) render(); }, 30000);

boot();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.RP_TEST = { S, render, VERSION, gehe };
