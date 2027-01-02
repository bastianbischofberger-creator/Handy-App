/* Startseite: «Einsatz abschliessen & archivieren».
   Sammelt alles zum aktiven Einsatz (Schlüssel «fw-<Zeit>» aus «fw-einsatz») aus Firebase:
   Journale, Mehrfachereignisse, Atemschutzüberwachung, Einsatzbilder, Teilen-Freigaben, Alarmdisplay.
   → eine ZIP-Datei (Gesamtjournal, jedes Journal, Ereignisrapport, Journal der Atemschutzüberwachung als PDF, alle Fotos und Anhänge)
   → auf Wunsch alles abschliessen, auf allen Geräten (Firestore), TV zurück auf Ruheanzeige.
   Aufruf: FWArchiv.open(firebaseConfig, onClosed[, { bez, adr, t, uebung }])  (ohne 3. Angabe: Einsatz dieses Geräts)   ·   FWArchiv.checkClosed(firebaseConfig, onClosedElsewhere) */
(function () {
'use strict';
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const JSPDF = '../journal/vendor/jspdf.umd.min.js', JSZIP = '../vendor/jszip/jszip.min.js';
const LTYP = '../shared/lagetypen.js?v=10', LPDF = '../shared/fwlagepdf.js?v=4', PLAN = '../schicht/plan.js?v=1.1.0', TITEL = '../shared/fwtitel.js?v=3';
const KEY = 'fw-einsatz';
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dmy = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const dt = t => t ? dmy(t) + ' ' + hm(t) : '-';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'ohne-Name';
const fwGet = () => { try { const e = JSON.parse(localStorage.getItem(KEY)); return e && e.bez ? e : null; } catch (e) { return null; } };
const load = src => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`) && (src === JSPDF ? window.jspdf : window.JSZip)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Modul nicht geladen: ' + src)); document.head.appendChild(s); });

/* ---------- Firebase: erste angemeldete App (ASÜ/Bilder, Journal oder Mehrfachereignisse) ---------- */
let FB = null;
async function fb(cfg) {
  if (FB) return FB;
  const [appM, Au, F] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
  for (const name of ['[DEFAULT]', 'journal', 'mehrfach']) {
    const app = appM.getApps().find(x => x.name === name) || (name === '[DEFAULT]' ? appM.initializeApp(cfg) : appM.initializeApp(cfg, name));
    const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    const user = await new Promise(r => { const u = Au.onAuthStateChanged(auth, x => { u(); r(x); }); });
    if (user && !user.isAnonymous) { let fs; try { fs = F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) }); } catch (e) { fs = F.getFirestore(app); } FB = { F, fs, user }; return FB; }
  }
  throw new Error('login');
}

/* ---------- Daten sammeln ---------- */
const sub = async (path) => { const { F, fs } = FB; return (await F.getDocs(F.collection(fs, ...path))).docs.map(d => ({ id: d.id, ...d.data() })); };
// Unterlisten zu bereits bekannten Dokumenten laden (Einträge, Aufträge, Trupps, Fotos …)
async function fill(D, step) {
  step = step || (() => {});
  step('Journale …');
  for (const j of D.journale) { j.eintraege = (await sub(['journale', j.id, 'eintraege'])).sort((a, b) => a.t - b.t); try { j.pend = (await sub(['journale', j.id, 'pendenzen'])).filter(p => p && p.txt).sort((a, b) => a.t - b.t); } catch (e) { j.pend = []; } }
  step('Mehrfachereignisse …');
  for (const e of D.mf) {
    e.auftraege = (await sub(['mf_ereignisse', e.id, 'auftraege'])).sort((a, b) => a.nr - b.nr);
    e.log = (await sub(['mf_ereignisse', e.id, 'log'])).sort((a, b) => a.t - b.t);
    e.files = await sub(['mf_ereignisse', e.id, 'files']);
    e.res = await sub(['mf_ereignisse', e.id, 'res']);
  }
  step('Atemschutz …');
  for (const e of D.asue) { e.teams = await sub(['einsaetze', e.id, 'teams']); e.log = (await sub(['einsaetze', e.id, 'log'])).sort((a, b) => a.t - b.t); }
  // Schichtpläne der Brandwache (App Schichtplanung); fehlt das Recht, geht der Rest trotzdem
  D.wache = []; if (/^fw-\d+$/.test(D.key || '')) try { const { F, fs } = FB; step('Brandwache …'); D.wache = (await F.getDocs(F.query(F.collection(fs, 'sp_plaene'), F.where('eid', '==', D.key.replace('fw-', 'fw'))))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.start - b.start); for (const p of D.wache) p.eintraege = await sub(['sp_plaene', p.id, 'eintraege']); } catch (e) { D.wache = D.wache.filter(p => p.eintraege); }
  step('Einsatzbilder …');
  for (const e of D.bilder) e.fotos = (await sub(['bi_einsaetze', e.id, 'fotos'])).sort((a, b) => a.t - b.t);
  return D;
}
async function collect(cfg, key, step) {
  const { F, fs } = await fb(cfg), t0 = +key.replace('fw-', '');
  const byFw = async coll => (await F.getDocs(F.query(F.collection(fs, coll), F.where('fw', '==', key)))).docs.map(d => ({ id: d.id, ...d.data() }));
  const one = async (coll, id) => { try { const d = await F.getDoc(F.doc(fs, coll, id)); return d.exists() ? { id: d.id, ...d.data() } : null; } catch (e) { return null; } };
  const D = { key, t0, journale: [], mf: [], asue: [], bilder: [], shares: [], alarm: null, adMf: null, el: null, lk: null };
  step('Journale …');
  D.journale = await byFw('journale');
  if (!D.journale.some(j => j.id === 'fw' + t0)) { const j = await one('journale', 'fw' + t0); if (j) D.journale.push(j); }
  D.mf = await byFw('mf_ereignisse'); D.asue = await byFw('einsaetze'); D.bilder = await byFw('bi_einsaetze');
  D.el = await one('el_einsaetze', 'fw' + t0); D.lk = await one('lk_skizzen', 'fw' + t0);
  await fill(D, step);
  try { D.shares = (await byFw('sh_freigaben')).filter(s => s.aktiv); } catch (e) {}
  try { const a = await F.getDoc(F.doc(fs, 'ad_state', 'current')); D.alarm = a.exists() ? a.data() : null; const m = await F.getDoc(F.doc(fs, 'ad_state', 'mf')); D.adMf = m.exists() ? m.data() : null; } catch (e) {}
  return D;
}
const chunks = async (path) => { const { F, fs } = FB; const q = await F.getDocs(F.collection(fs, ...path)); return q.docs.sort((a, b) => a.id.localeCompare(b.id)).map(d => d.data().d).join(''); };
const b64bin = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

/* ---------- PDF ---------- */
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[«»„“”]/g, '"').replace(/[‘’]/g, "'").replace(/·/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const RED = '#c8102e', INK = '#16181a', MUTE = '#5b6166', LINE = '#cfcac3';
function pdfDoc(title, sub, landscape) {
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36, CW = W - 2 * M;
  const P = { doc, W, H, M, CW, y: M };
  P.font = (s, b, c) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(s); doc.setTextColor(c || INK); };
  P.t = (x, yy, s, size, b, c, o) => { P.font(size, b, c); doc.text(clean(s), x, yy, { baseline: 'top', ...(o || {}) }); };
  P.wrap = (s, w, size, b) => { P.font(size, b); return doc.splitTextToSize(clean(s || '-'), w); };
  P.need = h => { if (P.y + h > H - M - 16) { doc.addPage(); P.y = M; return true; } return false; };
  P.h = s => { P.need(40); P.y += 6; P.t(M, P.y, s, 13, 1, RED); P.y += 18; };
  P.t(M, P.y, title, 17, 1); P.y += 22; (sub || []).forEach(s => { P.t(M, P.y, s, 9.5, 0, MUTE); P.y += 13; });
  P.y += 4; doc.setFillColor(RED); doc.rect(M, P.y, CW, 2, 'F'); P.y += 12;
  // Zeitleiste: Zeit | (Quelle) | Text | von
  P.rows = (rows, withSrc) => {
    const wT = 58, wS = withSrc ? 92 : 0, wB = 120, wX = CW - wT - wS - wB; let day = '';
    if (!rows.length) { P.t(M, P.y, 'Keine Einträge.', 9, 0, MUTE); P.y += 14; return; }
    for (const r of rows) {
      const d = dmy(r.t); if (d !== day) { day = d; P.need(30); P.t(M, P.y + 2, d, 9, 1, MUTE); P.y += 15; }
      const L = P.wrap(r.text, wX - 6, 9, !!r.prio), V = r.by ? P.wrap(r.by, wB - 4, 7.5) : [], h = Math.max(L.length * 11.5, V.length * 9) + 5; P.need(h);
      P.t(M, P.y, hm(r.t) + ':' + pad(new Date(r.t).getSeconds()), 9, 1, MUTE);
      if (withSrc) P.t(M + wT, P.y, r.srcL || '', 8, 1, r.srcC || MUTE);
      const pc = (window.FWPlattform ? (FWPlattform.prioFor || FWPlattform.prio)(r) : { bg: '#ffe600', ink: '#16181a' });   // Prio-Meldung (vermisst/gefunden: eigene Farbe): in der Prio-Farbe (Einstellungen › Plattform) hinterlegt, fett (wie Journal-App)
      if (r.prio) { doc.setFillColor(pc.bg); doc.rect(M + wT + wS - 3, P.y - 2, wX, L.length * 11.5 + 3, 'F'); }
      L.forEach((ln, i) => P.t(M + wT + wS, P.y + i * 11.5, ln, 9, !!r.prio, r.prio ? pc.ink : INK));
      V.forEach((ln, i) => P.t(M + wT + wS + wX, P.y + 1 + i * 9, ln, 7.5, 0, MUTE));
      P.y += h; doc.setFillColor(LINE); doc.rect(M, P.y - 2, CW, .5, 'F'); P.y += 2;
    }
  };
  P.kv = pairs => { pairs.forEach(([k, v]) => { const L = P.wrap(v || '-', CW - 130, 9.5); P.need(L.length * 12 + 4); P.t(M, P.y, k, 9, 0, MUTE); L.forEach((ln, i) => P.t(M + 130, P.y + i * 12, ln, 9.5, 1)); P.y += L.length * 12 + 4; }); P.y += 4; };
  P.done = foot => { const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); P.font(7.5, 0, MUTE); doc.text(clean(foot), M, H - 22); doc.text(`Seite ${i} / ${n}`, W - M, H - 22, { align: 'right' }); } return doc.output('arraybuffer'); };
  return P;
}
const SRC = { j: ['Journal', '#7a3db8'], asue: ['Atemschutz', '#c8102e'], mf: ['Mehrfachereignisse', '#1557c0'], bild: ['Einsatzbilder', '#b8860b'] };
function gesamtRows(D) {
  const out = [];
  D.journale.forEach(j => j.eintraege.filter(e => e.src !== 'bilder').forEach(e => out.push({ t: e.t, src: e.src === 'asue' ? 'asue' : e.src === 'mf' ? 'mf' : 'j', text: e.text, by: e.src === 'mf' ? String(e.who || '').replace(/^Mehrfachereignisse \(?|\)$/g, '') : (e.who || ''), prio: !!e.prio, pa: e.pa })));
  D.asue.forEach(e => e.log.forEach(l => out.push({ t: l.t, src: 'asue', text: l.text, by: l.dev, prio: !!l.prio })));
  D.mf.forEach(e => e.log.forEach(l => out.push({ t: l.t, src: 'mf', text: l.text, by: l.dev, prio: !!l.prio })));
  D.bilder.forEach(e => e.fotos.forEach(f => out.push({ t: f.t, src: 'bild', text: `Foto «${f.name}»${f.src === 'qr' ? ' (per QR)' : ''}`, by: f.by })));
  const seen = new Set();
  return out.filter(r => r.t && r.text).filter(r => { const k = r.prio ? 'prio' + Math.round(r.t / 5000) + r.text : r.src + r.t + r.text; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.t - b.t).map(r => ({ ...r, srcL: SRC[r.src][0], srcC: SRC[r.src][1] }));
}
const STL = { offen: 'Offen', reko: 'Reko', pendent: 'Pendent', bew: 'In Bewältigung', nach: 'Nacharbeiten', abg: 'Abgeschlossen' };
function mfPdf(e, foot) {
  const P = pdfDoc('Ereignisrapport Mehrfachereignis', [e.name || '', `Beginn ${dt(e.start)} - Ende ${e.closed ? dt(e.end) : 'laufend'}`], true);
  const n = st => (e.res || []).filter(r => r.kind === 'p' && r.status === st).length, v = n('verfuegbar'), ez = n('einsatz'), ab = n('abgetreten');
  P.kv([['Einsatzleiter', e.el], ['Führungsunterstützung', e.fu], ['Lage', e.lage], ['Aufträge', `${e.auftraege.length} total - ${e.auftraege.filter(a => a.status === 'abg').length} abgeschlossen`],
    ['AdF ' + (e.closed ? 'beim Abschluss' : 'jetzt'), `${v + ez} eingerückt (${ez} im Einsatz, ${v} verfügbar)${ab ? `, ${ab} abgetreten` : ''}`]]);
  P.h('Aufträge');
  const cols = [['Nr', 28], ['Eingang', 70], ['Art / Adresse / Text', 300], ['Prio', 50], ['Status', 90], ['Abschluss', 232]];
  const sc = P.CW / cols.reduce((s, x) => s + x[1], 0); cols.forEach(x => x[1] *= sc);
  const head = () => { P.doc.setFillColor('#f1efec'); P.doc.rect(P.M, P.y, P.CW, 15, 'F'); let x = P.M; cols.forEach(c => { P.t(x + 3, P.y + 4, c[0], 7.5, 1, MUTE); x += c[1]; }); P.y += 17; };
  head();
  for (const a of e.auftraege) {
    const st = a.status === 'bew' ? (a.sub === 'vorort' ? 'Vor Ort tätig' : 'Disponiert') : STL[a.status] || a.status;
    const cells = [String(a.nr), (a.tEin ? hm(a.tEin) : '') + ' ' + (a.quelle || ''), [a.art, a.adresse, a.text].filter(Boolean).join(' - '), a.prio === 'D' ? 'dringend' : (a.prio || '-'), st,
      a.status === 'abg' ? (a.tAbg ? hm(a.tAbg) + ' ' : '') + (a.abschluss || '') : '-'].map((v, i) => P.wrap(v, cols[i][1] - 6, 8.5, i === 0));
    const h = Math.max(...cells.map(l => l.length)) * 10.5 + 6; if (P.need(h)) head();
    let x = P.M; cells.forEach((l, i) => { l.forEach((ln, j) => P.t(x + 3, P.y + 3 + j * 10.5, ln, 8.5, i === 0)); x += cols[i][1]; });
    P.y += h; P.doc.setFillColor(LINE); P.doc.rect(P.M, P.y, P.CW, .6, 'F'); P.y += 2;
  }
  if (!e.auftraege.length) { P.t(P.M, P.y, 'Keine Aufträge.', 9, 0, MUTE); P.y += 14; }
  return P.done(foot);
}
/* Journal des Mehrfachereignisses: eigenes PDF (Bastian 2026-12-22) */
function mfJournalPdf(e, foot) {
  const P = pdfDoc('Journal Mehrfachereignis', [e.name || '', `Einsatzleiter: ${e.el || '-'}  -  Beginn ${dt(e.start)} - Ende ${e.closed ? dt(e.end) : 'laufend'}`]);
  P.rows(e.log.map(l => ({ t: l.t, text: l.text, by: l.dev, prio: !!l.prio })));
  return P.done(foot);
}
function asuePdf(e, foot) {
  const P = pdfDoc('Atemschutzüberwachung - Journal', [e.ereignis || '', [e.ort, `Beginn ${dt(e.start || e.created)} - Ende ${e.closed ? dt(e.end) : 'laufend'}`].filter(Boolean).join('  -  ')]);
  P.kv([['Einsatzleiter', e.el], ['Atemschutzüberwacher', e.asue], ['Atemschutz-Offizier', e.aso], ['Trupps', String(e.teams.length)]]);
  if (e.teams.length) { P.h('Trupps');
    for (const T of e.teams) { const leute = (T.members || []).map(m => { const r = m.readings || [], a = r[0], z = r[r.length - 1]; return (m.name || '?') + (a ? ` (${a.p}${z && z !== a ? ' -> ' + z.p : ''} bar)` : ''); }).join(', ');
      const L = P.wrap(`Trupp ${T.nr || ''}: ${leute || '-'}${T.auftrag ? ' - ' + [T.auftrag, T.zusatz].filter(Boolean).join(' - ') : ''}`, P.CW, 9); P.need(L.length * 11.5 + 4); L.forEach((ln, i) => P.t(P.M, P.y + i * 11.5, ln, 9)); P.y += L.length * 11.5 + 4; } }
  P.h('Journal'); P.rows(e.log.map(l => ({ t: l.t, text: l.text, by: l.dev, prio: !!l.prio })));
  return P.done(foot);
}

/* Schichtplan Brandwache: Stand beim Herunterladen, freie Plätze als «frei», keine Telefonnummern */
async function wachePdf(p, foot) {
  if (!window.SP) await load(PLAN); const { slots, fkts, req, reqText, dayKey, dur } = window.SP, SL = slots(p), FK = fkts(p), es = p.eintraege || [], hat = (s, i) => es.find(e => e.slot === s.a && e.pos === i);
  let n = 0; SL.forEach(s => { for (let i = 1; i <= p.adf; i++) if (hat(s, i)) n++; });
  const P = pdfDoc('Schichtplan Brandwache', [p.title || '', `${dt(p.start)} bis ${dt(p.end)}  -  ${SL.length} Schichten à ${dur(p.len)}  -  ${p.adf} AdF pro Schicht`]);
  P.kv([['Status', p.geloescht ? 'gelöscht ' + dt(p.geloescht) : p.fertig ? 'abgeschlossen ' + dt(p.fertig) : 'nicht abgeschlossen'], ['Besetzt', `${n} von ${SL.length * p.adf} Plätzen`], ['Verantwortlich', p.ver], ['Ort', p.ort], ...(req(p).length ? [['Pro Schicht', reqText(p).replace(/×/g, 'x')]] : []), ...(p.note ? [['Hinweis', p.note]] : [])]);
  let tag = null; for (const s of SL) { if (dayKey(s.a) !== tag) { tag = dayKey(s.a); P.h(dmy(s.a)); }
    P.kv([[`${hm(s.a)} - ${hm(s.b)}`, Array.from({ length: p.adf }, (_, i) => { const e = hat(s, i + 1), f = FK[i]; return (f ? f + ': ' : '') + (e ? e.name : 'frei'); }).join('   |   ')]]); }
  return P.done(foot);
}

/* ---------- Lageskizze: Link zum Öffnen in der Lagekarte («Nur ansehen», gleiches Format wie «Lage teilen») ---------- */
function lageLink(lk) {
  let d; try { d = typeof lk.d === 'string' ? JSON.parse(lk.d) : lk.d; } catch (e) { return null; }
  if (!d) return null;
  const I = n => Math.round(n * 1e5), pts = [];
  (d.symbols || []).forEach(x => x.coordinate && pts.push([x.coordinate.latitude, x.coordinate.longitude]));
  (d.lines || []).forEach(x => (x.points || []).forEach(p => pts.push([p.latitude, p.longitude])));
  (d.circles || []).forEach(x => x.coordinate && pts.push([x.coordinate.latitude, x.coordinate.longitude]));
  (d.measures || []).forEach(x => (x.points || []).forEach(p => pts.push([p.latitude, p.longitude])));
  if (d.pin) pts.push([d.pin.latitude, d.pin.longitude]);
  if (!pts.length) return null;
  const la = pts.map(p => p[0]), lo = pts.map(p => p[1]), span = Math.max(Math.max(...la) - Math.min(...la), (Math.max(...lo) - Math.min(...lo)) * .67, .0005);
  const z = Math.max(12, Math.min(18, Math.floor(Math.log2(.012 / span)) + 16));
  const data = { v: 1, e: 0, c: [I((Math.max(...la) + Math.min(...la)) / 2), I((Math.max(...lo) + Math.min(...lo)) / 2), z],
    s: (d.symbols || []).filter(x => x.coordinate).map(x => { const a = [x.typeId, I(x.coordinate.latitude), I(x.coordinate.longitude), Math.round(x.rotation || 0), x.scale || 1, x.z || 17]; if (x.typeId === 'text') a.push(x.text || '', x.color || '#000000'); return a; }),
    l: (d.lines || []).map(x => { const flat = []; let pa = 0, po = 0; (x.points || []).forEach(p => { const a = I(p.latitude), o = I(p.longitude); flat.push(a - pa, o - po); pa = a; po = o; }); return [x.typeId, flat, x.scale || 1, x.color || 0]; }) };
  if ((d.circles || []).length) data.r = d.circles.filter(x => x.coordinate && Array.isArray(x.radii)).map(x => [I(x.coordinate.latitude), I(x.coordinate.longitude), x.radii]);
  if ((d.measures || []).length) data.m = d.measures.filter(x => (x.points || []).length > 1).map(x => x.points.map(p => [I(p.latitude), I(p.longitude)]));
  if (d.pin) data.p = [I(d.pin.latitude), I(d.pin.longitude), d.pin.label || ''];
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return new URL('../', location.href).href + '#lage=' + b64;
}
const lageHtml = (url, E, lk) => `<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>Lageskizze ${esc(E.bez)}</title><meta http-equiv="refresh" content="0;url=${esc(url)}"></head>
<body style="font-family:sans-serif;padding:30px"><h1>Lageskizze ${esc(E.bez)}</h1><p>Stand ${esc(dt(lk.t))}. Die Skizze öffnet sich in der Lagekarte (Internet nötig).</p><p><a href="${esc(url)}">Lageskizze jetzt öffnen</a></p></body></html>`;

/* ---------- Dateien eines Einsatzes ---------- */
// Liste aller Dateien, die sich aus den Daten erstellen lassen. make() erzeugt den Inhalt erst bei Bedarf.
// grp: Übersicht | Journale | Mehrfachereignisse | Atemschutz | Bilder | Lageskizze
function fileList(D, E) {
  const foot = `${E.bez} - ${E.adr || ''} - erstellt ${dt(Date.now())}`;
  const sub = [`${E.adr || ''}`, `Einsatzleiter: ${E.el || '-'}  -  eröffnet ${dt(D.t0)}  -  erstellt ${dt(Date.now())}`];
  const L = [];
  // Titelblatt: immer das erste Blatt (Bastian 2027-01-01)
  L.push({ path: '00_Titelblatt.pdf', grp: 'Übersicht', label: 'Titelblatt (die wichtigsten Angaben auf einer Seite)', make: async () => titelPdf(D, E) });
  if (D.journale.length || D.asue.length || D.mf.length || D.bilder.length)
    L.push({ path: '01_Gesamtjournal.pdf', grp: 'Übersicht', label: 'Gesamtjournal (alles in einer Zeitreihe)', make: async () => { const P = pdfDoc('Gesamtjournal - ' + E.bez, sub); P.rows(gesamtRows(D), true); return P.done(foot); } });
  D.journale.forEach((j, i) => L.push({ path: `Journale/Journal_${pad(i + 1)}_${slug(j.title)}.pdf`, grp: 'Journale', label: `Journal «${j.title || 'ohne Titel'}» (${(j.eintraege || []).length} Einträge)`, make: async () => {
    const P = pdfDoc('Einsatzjournal - ' + (j.title || ''), [j.ort || '', `Einsatzleiter: ${j.el || '-'}  -  Journalführung: ${j.fu || '-'}  -  ${dt(j.start)} bis ${j.closed ? dt(j.end) : 'laufend'}`]);
    P.rows(j.eintraege.map(e => ({ t: e.t, text: e.text, by: e.who, prio: !!e.prio, pa: e.pa }))); return P.done(foot); } }));
  // Mittelübersicht: was im Einsatz war (eigene Fahrzeuge, höchste AdF-Zahl, Partner & Externe) – ohne Uhrzeiten
  if (window.FWMittel) D.journale.forEach((j, i) => { if (!j.mittel || FWMittel.bericht(j.mittel).leer) return;
    L.push({ path: `Mittel/Mittel_${pad(i + 1)}_${slug(j.title)}.pdf`, grp: 'Übersicht', label: `Mittelübersicht «${j.title || 'ohne Titel'}» (was im Einsatz war)`,
      make: async () => FWMittel.pdf(j.mittel, { title: j.title, ort: j.ort, el: j.el, start: j.start, org: window.FWPlattform ? FWPlattform.kurz() : '' }) }); });
  // Führungsstruktur (Organigramm A4 quer) – nur wenn beim Einsatz erfasst
  // Kachel «Führung mit Einsatzleiter»: ein PDF, nur ausgefüllte Felder (Bastian 2027-01-01)
  if (window.FWFuehrung && FWFuehrung.pdf1) D.journale.forEach((j, i) => { const at = (D.asue || []).find(a => a.fw === 'fw-' + String(j.id || '').replace(/^fw/, '')) || null;
    if (FWFuehrung.leer1(FWFuehrung.daten1(j, null, at))) return;
    L.push({ path: `Fuehrung/Fuehrungsstruktur_${pad(i + 1)}_Einsatzleiter_${slug(j.title)}.pdf`, grp: 'Übersicht', label: `Führungsstruktur «${j.title || 'ohne Titel'}» Führung mit Einsatzleiter (Organigramm)`,
      make: async () => FWFuehrung.pdf1(j, { title: j.title, ort: j.ort, org: window.FWPlattform ? FWPlattform.kurz() : '' }, null, at) }); });
  if (window.FWFuehrung) D.journale.forEach((j, i) => { if (!j.fuehrung || FWFuehrung.leer(j.fuehrung)) return;
    // jede Fassung (gilt ab …) als eigenes PDF; «zurück zur einfachen Führung» hat kein Organigramm
    const meta = { title: j.title, ort: j.ort, org: window.FWPlattform ? FWPlattform.kurz() : '' }, FL = FWFuehrung.fassungen(j.fuehrung).filter(x => x.aktiv);
    if (!FL.length) return L.push({ path: `Fuehrung/Fuehrungsstruktur_${pad(i + 1)}_${slug(j.title)}.pdf`, grp: 'Übersicht', label: `Führungsstruktur «${j.title || 'ohne Titel'}» (Organigramm)`,
      make: async () => FWFuehrung.pdf(j.fuehrung, meta) });
    FL.forEach(x => { const t = new Date(x.gilt || x.seit || x.upd || Date.now());
      L.push({ path: `Fuehrung/Fuehrungsstruktur_${pad(i + 1)}_Fassung${pad(x.nr)}_ab_${pad(t.getHours())}${pad(t.getMinutes())}_${slug(j.title)}.pdf`, grp: 'Übersicht',
        label: `Führungsstruktur «${j.title || 'ohne Titel'}» Fassung ${x.nr}, gilt ab ${pad(t.getHours())}:${pad(t.getMinutes())} (Organigramm)`, make: async () => FWFuehrung.pdf(x, meta) }); }); });
  D.mf.forEach((e, i) => {
    L.push({ path: `Mehrfachereignisse/Ereignisrapport_${pad(i + 1)}_${slug(e.name)}.pdf`, grp: 'Mehrfachereignisse', label: `Ereignisrapport «${e.name || ''}» (${(e.auftraege || []).length} Aufträge)`, make: async () => mfPdf(e, foot) });
    L.push({ path: `Mehrfachereignisse/Journal_${pad(i + 1)}_${slug(e.name)}.pdf`, grp: 'Mehrfachereignisse', label: `Journal «${e.name || ''}» (${(e.log || []).length} Einträge)`, make: async () => mfJournalPdf(e, foot) });
    (e.files || []).forEach(f => L.push({ path: `Mehrfachereignisse/Anhaenge/${slug(e.name)}/${f.id.slice(-6)}_${String(f.name || 'Anhang').replace(/[\\/:*?"<>|]+/g, '_')}`, grp: 'Mehrfachereignisse', label: `Anhang «${f.name || 'Anhang'}»`,
      make: async () => { const b = await chunks(['mf_ereignisse', e.id, 'files', f.id, 'chunks']); return b ? b64bin(b) : null; } }));
  });
  D.asue.forEach((e, i) => L.push({ path: `Atemschutz/ASUE-Journal_${pad(i + 1)}_${slug(e.ereignis)}.pdf`, grp: 'Atemschutz', label: `Journal der Atemschutzüberwachung «${e.ereignis || ''}» (${(e.teams || []).length} Trupps)`, make: async () => asuePdf(e, foot) }));
  D.bilder.forEach(e => (e.fotos || []).forEach(f => { const t = new Date(f.t);
    if (f.typ === 'video') { const u = /^https:\/\/firebasestorage\.googleapis\.com\//.test(String(f.url || '')) ? String(f.url) : '', ext = (/\.(mov|mp4|m4v|webm)$/i.exec(f.pfad || '') || [, 'mp4'])[1].toLowerCase();
      // Video aus dem Firebase-Dateispeicher; lässt es sich nicht herunterladen, kommt eine Seite mit dem Link ins ZIP
      const it = { path: `Bilder/${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}_${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}_${slug(f.name)}.${ext}`, grp: 'Bilder', label: `Video «${f.name || ''}»`, t: f.t, by: f.by, thumb: f.thumb, url: u || undefined,
        make: async () => { if (!u) return null; try { const r = await fetch(u); if (!r.ok) throw 0; return new Uint8Array(await r.arrayBuffer()); }
          catch (x) { it.path = it.path.replace(/\.[a-z0-9]+$/i, '_oeffnen.html'); return new TextEncoder().encode(`<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>${esc(f.name || 'Video')}</title></head><body style="font-family:sans-serif;padding:30px"><h1>${esc(f.name || 'Video')}</h1><p><a href="${esc(u)}">Video öffnen</a> (Internet nötig)</p></body></html>`); } } };
      L.push(it); return; }
    L.push({ path: `Bilder/${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}_${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}_${slug(f.name)}.jpg`, grp: 'Bilder', label: `Foto «${f.name || ''}»`, t: f.t, by: f.by, thumb: f.thumb,
      make: async () => { const b = await chunks(['bi_einsaetze', e.id, 'fotos', f.id, 'chunks']); return b ? b64bin(b) : null; } }); }));
  (D.wache || []).forEach((p, i) => L.push({ path: `Brandwache/Schichtplan_${pad(i + 1)}_${slug(p.title)}.pdf`, grp: 'Übersicht', label: `Schichtplan «${p.title || 'Brandwache'}»${p.geloescht ? ' (gelöscht)' : ''}`, make: async () => wachePdf(p, foot) }));
  if (D.lk) { const url = lageLink(D.lk);
    if (url) L.push({ path: 'Lageskizze/Lageskizze_oeffnen.html', grp: 'Lageskizze', label: `Lageskizze (Stand ${hm(D.lk.t)}, öffnet in der Lagekarte)`, url, make: async () => new TextEncoder().encode(lageHtml(url, E, D.lk)) });
    // Lageskizze als PDF: nah (Luftbild) und weit (Landeskarte), je mit und ohne Fahrzeuge (shared/fwlagepdf.js)
    let sk = null; try { sk = typeof D.lk.d === 'string' ? JSON.parse(D.lk.d) : D.lk.d; } catch (e) {}
    if (window.FWLagePdf) FWLagePdf.varianten(sk).forEach(v => L.push({ path: `Lageskizze/Lageskizze_${v.name.replace(/ /g, '_')}.pdf`, grp: 'Lageskizze', label: `Lageskizze ${v.name} (PDF, Stand ${hm(D.lk.t)})`,
      make: async () => FWLagePdf.pdf(sk, v, { titel: clean(E.bez), zeile: clean([E.adr, 'Stand ' + dt(D.lk.t)].filter(Boolean).join('  -  ')), fuss: clean(foot) }) })); }
  // eindeutige Pfade (gleiche Fotonamen in derselben Sekunde)
  const seen = new Map(); L.forEach(f => { const n = seen.get(f.path) || 0; seen.set(f.path, n + 1); if (n) f.path = f.path.replace(/(\.[a-z]+)$/i, `_${n + 1}$1`); });
  return L;
}
/* ---------- Titelblatt (shared/fwtitel.js) ---------- */
async function titelPdf(D, E) {
  if (!window.FWTitel) await load(TITEL); if (!window.jspdf) await load(JSPDF);
  const J = window.FWTitel.haupt(D);
  let verm = []; if (J && FB) try { verm = await sub(['journale', J.id, 'vermisste']); } catch (e) {}
  // Bild: Lageskizze (Nahaufnahme), sonst das erste Foto der Einsatzbilder
  let bild = null;
  if (D.lk) try { if (!window.LAGE_TYPEN) await load(LTYP); if (!window.FWLagePdf || !FWLagePdf.bild) await load(LPDF);
    const sk = typeof D.lk.d === 'string' ? JSON.parse(D.lk.d) : D.lk.d, v = FWLagePdf.varianten(sk)[0];
    if (v) { const b = await FWLagePdf.bild(sk, v); bild = { ...b, art: 'lage', zeile: 'Stand ' + dt(D.lk.t) + '  -  Karte (c) swisstopo' }; } } catch (e) { console.warn('Titelblatt: Lageskizze', e); }
  if (!bild) for (const e of D.bilder || []) { const f = (e.fotos || []).find(x => x.typ !== 'video'); if (!f) continue;
    try { const b = await chunks(['bi_einsaetze', e.id, 'fotos', f.id, 'chunks']); if (!b) continue; const url = 'data:image/jpeg;base64,' + b;
      const i = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      bild = { url, w: i.naturalWidth, h: i.naturalHeight, art: 'foto', zeile: [f.name, f.t ? hm(f.t) : ''].filter(Boolean).join('  -  ') }; break; } catch (x) {} }
  const dateien = fileList(D, E).map(f => f.path).filter(p => p !== '00_Titelblatt.pdf');
  return window.FWTitel.pdf(D, E, { verm, bild, dateien });
}
/* Beim Schliessen: Zusammenfassung und fehlende Ankunftszeiten (freiwillig) → journale/fw<Zeit>.titel. false = abgebrochen */
async function titelFrage(D, E, o) {
  try { if (!window.FWTitel) await load(TITEL); } catch (e) { return true; }
  const J = window.FWTitel.haupt(D);
  if (J && !J.eintraege && FB) try { J.eintraege = await sub(['journale', J.id, 'eintraege']); } catch (e) {}
  const r = await window.FWTitel.frage(D, E, o); if (!r) return false;
  const { F, fs, user } = FB || {}; if (!F) return true;
  const alt = window.FWTitel.titelDaten(D), neu = { ...alt, zus: r.zus, ank: r.ank || (window.FWTitel.autoAnkunft(D).erstes ? alt.ank || null : null), ankElw: r.ankElw || (window.FWTitel.autoAnkunft(D).elw ? alt.ankElw || null : null), upd: Date.now(), by: window.FWStatus ? FWStatus.wer(user) : (user && user.email || '') };
  try { if (J) { await F.setDoc(F.doc(fs, 'journale', J.id), { titel: neu }, { merge: true }); J.titel = neu; }
    else if (D.el && D.el.id) { await F.setDoc(F.doc(fs, 'el_einsaetze', D.el.id), { titel: neu }, { merge: true }); D.el.titel = neu; } } catch (e) { console.warn('Titelblatt speichern', e); }
  return true;
}
const rootName = (D, E) => { const d = new Date(D.t0 || Date.now()); return `Einsatz_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${slug(E.bez)}`; };
async function libs() { await Promise.all([load(JSPDF), load(JSZIP)]); if (!window.FWTitel) await load(TITEL).catch(() => {}); if (!window.LAGE_TYPEN) await load(LTYP).catch(() => {}); if (!window.FWLagePdf) await load(LPDF).catch(() => {}); if (!window.SP) await load(PLAN).catch(() => {}); }
// Dateien eines Einsatzes in einen ZIP-Ordner legen; keep(path) wählt aus (ohne = alles)
async function addZip(zip, D, E, step, keep) {
  await libs(); step = step || (() => {});
  const root = rootName(D, E), z = zip.folder(root), list = [], all = fileList(D, E).filter(f => !keep || keep(f.path));
  for (const [i, f] of all.entries()) { step(`${E.bez}: Datei ${i + 1} / ${all.length} …`);
    try { const c = await f.make(); if (!c) continue; z.file(f.path, c); list.push(f.path); } catch (x) { console.warn('Datei fehlt', f.path, x); } }
  z.file('Inhalt.txt', [`Einsatz: ${E.bez}`, `Adresse: ${E.adr || '-'}`, `Einsatzleiter: ${E.el || '-'}`, `Eröffnet: ${dt(D.t0)}`, `Erstellt: ${dt(Date.now())}`, '', 'Dateien:', ...list.map(x => '  ' + x)].join('\r\n'));
  return list;
}
async function zipBlob(zip, step) { return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } }, m => step && step(`ZIP wird erstellt … ${Math.round(m.percent)} %`)); }
async function buildZip(D, E, step) {
  await libs(); const zip = new window.JSZip();
  step('Dateien werden erstellt …'); const list = await addZip(zip, D, E, step);
  step('ZIP wird erstellt …'); const blob = await zipBlob(zip, step);
  return { blob, name: rootName(D, E) + '.zip', n: list.length };
}
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/zip' });
  const touch = matchMedia('(pointer:coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- Abschliessen (auf allen Geräten) ---------- */
// Rechte der Rolle (Einstellungen › Rollen): Journal «abschliessen», Mehrfachereignisse «eröffnen und abschliessen»
const darf = (app, r) => !window.FWZugriff || window.FWZugriff.darf(app, r);
// Seit 2026-12-27 wird zentral geschlossen (shared/fwstatus.js): wer das Recht «Einsatz schliessen und wieder eröffnen» hat
// (Einsatzarchiv › abschliessen), schliesst alle Teile in allen Apps. Ohne fwstatus.js gelten die Rechte der einzelnen Apps wie früher.
const canClose = () => window.FWStatus ? (o => ({ journal: o, mf: o }))(FWStatus.darfSchliessen()) : ({ journal: darf('journal', 'abschliessen'), mf: darf('mehrfach', 'eroeffnen') });
// opt.src: wer schliesst ('Startseite' | 'Einsatzarchiv'); opt.can: { journal, mf } = Rechte der Rolle (ohne Angabe: erlaubt).
// Teile, die die Rolle nicht schliessen darf, bleiben offen. Einsätze ohne Startseiten-Schlüssel («x-…») und opt.partial (Teile bleiben wegen Rechten offen) bekommen keinen Merker.
async function closeAll(D, E, opt) {
  opt = opt || {}; const src = opt.src || 'Startseite', can = { ...canClose(), ...(opt.can || {}) };
  const { F, fs, user } = FB, now = Date.now(), wer = window.FWStatus ? FWStatus.wer(user) : '', by = wer ? wer + ', ' + src : src + (user && user.email ? ' (' + user.email + ')' : ''), ops = [];
  const ueb = !!(D.el && D.el.uebung === true);
  const uid = () => now.toString(36) + Math.random().toString(36).slice(2, 8);
  if (can.journal) D.journale.filter(j => !j.closed).forEach(j => { ops.push(F.setDoc(F.doc(fs, 'journale', j.id), { closed: true, end: now, closedBy: by }, { merge: true }));
    const jx = 'abschluss-' + uid(); ops.push(F.setDoc(F.doc(fs, 'journale', j.id, 'eintraege', jx), { id: jx, t: now, text: ueb ? `Übung geschlossen (${by}). Sie wird ${window.FWStatus ? FWStatus.UEB_STD : 24} Std. danach automatisch gelöscht.` : `Einsatz geschlossen (${by}). Wieder eröffnen im Einsatzarchiv.`, src: 'auto', who: wer || src, created: now })); });
  if (can.mf) D.mf.filter(e => !e.closed).forEach(e => { ops.push(F.setDoc(F.doc(fs, 'mf_ereignisse', e.id), { closed: true, end: now }, { merge: true }));
    ops.push(F.setDoc(F.doc(fs, 'mf_ereignisse', e.id, 'log', 'abschluss-' + uid()), { t: now, text: `Ereignis geschlossen (Einsatz zentral geschlossen: ${by})`, dev: src }));
    ops.push((async () => { const p = await F.getDoc(F.doc(fs, 'mf_public', 'aktuell')); if (p.exists() && p.data().eid === e.id) await F.setDoc(F.doc(fs, 'mf_public', 'aktuell'), { eid: null, t: now }); })()); });
  if (can.mf && D.adMf && D.adMf.aktiv && D.mf.some(e => e.id === D.adMf.eid)) ops.push(F.setDoc(F.doc(fs, 'ad_state', 'mf'), { aktiv: false, eid: D.adMf.eid, t: now }));
  D.asue.filter(e => !e.closed).forEach(e => { ops.push(F.setDoc(F.doc(fs, 'einsaetze', e.id), { closed: true, end: now }, { merge: true }));
    ops.push(F.setDoc(F.doc(fs, 'einsaetze', e.id, 'log', 'abschluss-' + uid()), { t: now, text: `Einsatz geschlossen (zentral: ${by})`, dev: src })); });
  D.bilder.filter(e => !e.closed || e.offen).forEach(e => ops.push(F.setDoc(F.doc(fs, 'bi_einsaetze', e.id), { closed: true, offen: false, namen: [], end: now }, { merge: true })));
  if (D.el && !D.el.closed) ops.push(F.setDoc(F.doc(fs, 'el_einsaetze', D.el.id), { closed: true, end: now }, { merge: true }));
  (D.shares || []).filter(s => s.aktiv).forEach(s => ops.push(F.setDoc(F.doc(fs, 'sh_freigaben', s.id), { aktiv: false, endGrund: 'Einsatz abgeschlossen', upd: now }, { merge: true })));
  if (D.alarm && D.alarm.aktiv) ops.push(F.setDoc(F.doc(fs, 'ad_state', 'current'), { aktiv: false, ende: now }, { merge: true }));
  // Merker für die Startseiten der anderen Geräte: dort wird der Einsatz beim nächsten Öffnen ebenfalls beendet
  if (/^fw-\d+$/.test(D.key) && !opt.partial) ops.push(F.setDoc(F.doc(fs, 'config', 'fw_abschluss'), { [D.key.replace('fw-', 'k')]: now, [D.key.replace('fw-', 'kv')]: by, ...(ueb ? { [D.key.replace('fw-', 'u')]: true } : {}), last: D.key, t: now, bez: E.bez || '' }, { merge: true }));
  const r = await Promise.allSettled(ops);
  r.filter(x => x.status === 'rejected').forEach(x => console.warn('Abschliessen', x.reason));
  return r.filter(x => x.status === 'rejected').length;
}

/* ---------- Fenster ---------- */
const CSS = `
.fwa{border:0;border-radius:14px;padding:18px 20px;width:min(560px,94vw);max-height:92vh;overflow:auto;background:#fff;color:#16181a;box-shadow:0 20px 60px rgba(0,0,0,.4);font:16px/1.45 Barlow,system-ui,sans-serif}
.fwa::backdrop{background:rgba(0,0,0,.55)}
.fwa h3{font:700 26px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 4px}
.fwa .sub{color:#5b6166;margin:0 0 12px}
.fwa ul{list-style:none;margin:0 0 12px;padding:0;border:1px solid #e5e1dc;border-radius:10px}
.fwa li{display:flex;gap:10px;padding:8px 12px;border-bottom:1px solid #eee}.fwa li:last-child{border:0}.fwa li b{flex:1}.fwa li span{color:#5b6166;text-align:right}
.fwa .st{min-height:24px;font-weight:600;margin:6px 0 10px}.fwa .st.err{color:#c8102e}.fwa .st.ok{color:#1d7a46}
.fwa .note{background:#fff6dc;border:2px solid #f2b705;padding:8px 12px;border-radius:6px;font-size:14.5px;margin:0 0 12px}
.fwa .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.fwa button{font:600 16px Barlow,sans-serif;min-height:46px;padding:8px 14px;border-radius:8px;border:1px solid #d8d4ce;background:#f7f6f4;color:#16181a;cursor:pointer}
.fwa button.pri{background:#c8102e;border-color:#c8102e;color:#fff}.fwa button:disabled{opacity:.5;cursor:default}`;
let dlg = null, ctx = null, busy = false;
function toast(t) {
  const d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;background:#1d7a46;color:#fff;font:600 16px/1.35 Barlow,system-ui,sans-serif;padding:12px 18px;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.3);max-width:min(560px,92vw);text-align:center';
  document.body.appendChild(d); setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 450); }, 4000);
}
function ui() {
  if (dlg) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  dlg = document.createElement('dialog'); dlg.className = 'fwa';
  dlg.innerHTML = `<h3>Einsatz schliessen</h3><p class="sub"></p><ul></ul><p class="note">«Einsatz schliessen» schliesst alles oben Aufgeführte auf <b>allen Geräten</b>: Journale, Mehrfachereignisse, Atemschutz, Einsatzbilder (QR-Hochladen), Teilen-Links und die Anzeige auf dem TV. Danach nur noch ansehen. Die Daten bleiben gespeichert. <span data-frist></span></p><p class="st"></p>
    <div class="bt"><button type="button" data-a="x">Abbrechen</button><button type="button" class="pri" data-a="all">Einsatz schliessen</button></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || busy) return; if (b.dataset.a === 'x') dlg.close(); else run(b.dataset.a === 'all'); });
  dlg.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
}
const stat = (t, c) => { const s = dlg.querySelector('.st'); s.textContent = t; s.className = 'st' + (c ? ' ' + c : ''); };
const btns = on => dlg.querySelectorAll('[data-a]').forEach(b => { b.disabled = b.dataset.a === 'x' ? false : !on; });
function renderList(D) {
  const nE = D.journale.reduce((s, j) => s + j.eintraege.length, 0), nF = D.bilder.reduce((s, e) => s + e.fotos.length, 0), nA = D.mf.reduce((s, e) => s + e.files.length, 0);
  const open = a => a.filter(x => !x.closed).length;
  const rows = [
    ['Journale', D.journale.length ? `${D.journale.length} (${nE} Einträge)${open(D.journale) ? ' · ' + open(D.journale) + ' offen' : ''}` : 'keine'],
    ['Mehrfachereignisse', D.mf.length ? `${D.mf.length} (${D.mf.reduce((s, e) => s + e.auftraege.length, 0)} Aufträge${nA ? ', ' + nA + ' Anhänge' : ''})${open(D.mf) ? ' · ' + open(D.mf) + ' offen' : ''}` : 'keine'],
    ['Atemschutzüberwachung', D.asue.length ? `${D.asue.length}${open(D.asue) ? ' · ' + open(D.asue) + ' offen' : ''}` : 'keine'],
    ['Einsatzbilder', D.bilder.length ? `${nF} Fotos` : 'keine'],
    ['Teilen-Links aktiv', String(D.shares.length)],
    ['Alarm auf dem TV', D.alarm && D.alarm.aktiv ? 'läuft' : 'nein']];
  dlg.querySelector('ul').innerHTML = rows.map(r => `<li><b>${esc(r[0])}</b><span>${esc(r[1])}</span></li>`).join('');
}
async function run(close) {
  const { D, E } = ctx; if (!D) return;
  if (close && !(await titelFrage(D, E, { titel: E.uebung ? 'Übung beenden: Titelblatt' : 'Einsatz schliessen: Titelblatt', knopf: 'Weiter', abbrechen: 'Zurück' }))) return;
  if (close && !confirm(`${E.uebung ? 'Übung' : 'Einsatz'} «${E.bez}» wirklich auf allen Geräten schliessen?`)) return;
  busy = true; btns(false);
  if (close) {   // Schliessen braucht keine ZIP-Datei mehr (herunterladen geht jederzeit im Einsatzarchiv)
    stat('Schliesse auf allen Geräten …'); let err = 0;
    try { err = await closeAll(D, E); } catch (e) { err = 1; }
    if (!err) try { const h = fwGet(); if (h && h.t === E.t) localStorage.removeItem(KEY); } catch (e) {}
    busy = false; btns(true);
    // Fehler: Fenster bleibt mit Meldung offen. Erfolg: Fenster geht zu, kurze Meldung auf der Seite (Bastian 2026-12-27)
    if (err) { stat(`${err} Teil(e) konnten nicht geschlossen werden – bitte Internet prüfen und nochmals.`, 'err'); return; }
    dlg.close(); toast(E.uebung ? '✓ Übung beendet. Sie wird 24 Std. danach automatisch gelöscht.' : '✓ Einsatz geschlossen. Wieder eröffnen im Einsatzarchiv.');
    if (ctx.onClosed) try { ctx.onClosed(); } catch (e) {}
    return;
  }
  try {
    // beim Abschliessen steht im Archiv schon das Ende (jetzt)
    let DZ = D; if (close) { const now = Date.now(); DZ = JSON.parse(JSON.stringify(D)); [...DZ.journale, ...DZ.mf, ...DZ.asue].forEach(x => { if (!x.closed) { x.closed = true; x.end = now; } }); }
    const z = await buildZip(DZ, E, t => stat(t));
    stat('ZIP bereit – wird gespeichert …'); await deliver(z.blob, z.name);
    if (close) { stat('Schliesse auf allen Geräten …'); const err = await closeAll(D, E);
      try { localStorage.removeItem(KEY); } catch (e) {}
      stat(err ? `ZIP gespeichert. ${err} Teil(e) konnten nicht geschlossen werden – bitte Internet prüfen und nochmals.` : `✓ ZIP gespeichert (${z.n} Dateien) und Einsatz überall abgeschlossen.`, err ? 'err' : 'ok');
      if (!err && ctx.onClosed) try { ctx.onClosed(); } catch (e) {} }
    else stat(`✓ ZIP gespeichert (${z.n} Dateien). Nichts wurde geschlossen.`, 'ok');
  } catch (e) { stat('Fehler: ' + (e && e.message || e), 'err'); }
  busy = false; btns(true);
}
// E (wahlweise): ein anderer Einsatz als der dieses Geräts, z. B. aus der Liste der Startseite: { bez, adr, t, uebung }
async function open(cfg, onClosed, E0) {
  ui(); const E = E0 && E0.t ? E0 : fwGet(); ctx = { E, D: null, onClosed };
  dlg.querySelector('.sub').textContent = E ? `${E.bez} · ${E.adr || ''} · eröffnet ${dt(E.t)}` : '';
  dlg.querySelector('ul').innerHTML = ''; btns(false); dlg.showModal();
  if (!E) { stat('Kein aktiver Einsatz auf diesem Gerät.', 'err'); return; }
  if (!navigator.onLine) { stat('Kein Internet – Archivieren braucht eine Verbindung.', 'err'); return; }
  busy = true; stat('Daten werden gesammelt …');
  const ueb = !!E.uebung; dlg.querySelector('h3').textContent = ueb ? 'Übung beenden' : 'Einsatz schliessen'; dlg.querySelector('[data-a=all]').textContent = ueb ? 'Übung beenden' : 'Einsatz schliessen';
  dlg.querySelector('[data-frist]').textContent = !window.FWStatus ? '' : ueb ? `Übungen kommen ins Einsatzarchiv und werden ${FWStatus.UEB_STD} Std. nach dem Beenden automatisch gelöscht.` : `Wieder eröffnen geht im Einsatzarchiv während ${FWStatus.fristStd()} Std., danach nur noch durch die Person, die archivieren darf.`;
  try { ctx.D = await collect(cfg, 'fw-' + E.t, t => stat('Daten werden gesammelt: ' + t)); renderList(ctx.D); stat(''); busy = false; btns(true);
    if (window.FWStatus && !FWStatus.darfSchliessen()) { dlg.querySelector('[data-a=all]').disabled = true; stat('Deine Rolle darf Einsätze nicht schliessen (Recht «Einsatz schliessen und wieder eröffnen»). ', 'err'); } }
  catch (e) { busy = false;
    stat(e && e.message === 'login' ? 'Dieses Gerät ist nicht angemeldet. Einmal in der Atemschutzüberwachung, im Journal oder in den Mehrfachereignissen mit dem Konto anmelden.' : e && e.code === 'permission-denied' ? 'Kein Zugriff (Konto nicht freigegeben).' : 'Daten konnten nicht geladen werden: ' + (e && (e.code || e.message)), 'err'); }
}
/* Andere Geräte: wurde der aktive Einsatz anderswo abgeschlossen? (nur wenn hier schon angemeldet) */
async function checkClosed(cfg, cb) {
  const E = fwGet(); if (!E || !navigator.onLine) return;
  try { const { F, fs } = await fb(cfg); const d = await F.getDoc(F.doc(fs, 'config', 'fw_abschluss')); if (d.exists() && d.data()['k' + E.t]) { try { localStorage.removeItem(KEY); } catch (e) {} cb && cb(E); } } catch (e) {}
}
window.FWArchiv = { open, titelPdf, titelFrage, checkClosed, collect, fill, fileList, addZip, zipBlob, buildZip, deliver, lageLink, libs, gesamtRows, SRC, closeAll, canClose, setFB: x => { FB = x; }, _t: { collect, buildZip, closeAll, gesamtRows, setFB: x => { FB = x; } } };
})();
