/* Schichtplanung (Brandwache) – Feuerwehr RTL
   Pläne werden auf diesem Gerät gespeichert. Optional: Plan per QR-Code freigeben,
   dann tragen sich AdF auf eintragen.html selbst in einen Slot ein (Firebase). */
(function () {
'use strict';
const CFG = window.SP_CONFIG || {};
const { esc, hm, dm, dmy, dayKey, dur, slots, key, pad, fkts, reqText } = window.SP;
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 3500); }
function confirmBox(t, x, ok, okLbl) { $('#cT').textContent = t; $('#cX').textContent = x; $('#cOk').textContent = okLbl || 'OK'; $('#cOk').onclick = () => { $('#dC').close(); ok(); }; $('#dC').showModal(); }
$('#cNo').onclick = () => $('#dC').close();

/* ---------- Speicher (dieses Gerät) ---------- */
const KEY = 'schicht-db-v1';
let DB; try { DB = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (!DB || !DB.plaene) DB = { plaene: {}, names: [] };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { msg('Speicher auf diesem Gerät ist voll.'); } };
let cur = null; // aktive Plan-ID
let wantP = null; // Plan aus dem Link (#p=…), der auf diesem Gerät noch nicht da ist
const P = () => DB.plaene[cur];

/* ---------- Uhr ---------- */
const tick = () => { $('#clock').textContent = hm(Date.now()); };
tick(); setInterval(() => { tick(); if (cur && !$('#vPlan').hidden) renderSlots(); }, 30000);

/* ---------- Ansichten ---------- */
function show(v) { for (const id of ['vDash', 'vForm', 'vPlan']) $('#' + id).hidden = id !== v; scrollTo(0, 0); }
function go(v, id) {
  if (v === 'plan') { cur = id; location.hash = 'p=' + id; show('vPlan'); renderPlan(); if (P().published) cloudWatch(id); }
  else { cur = null; cloudUnwatch(); history.replaceState(null, '', location.pathname); show('vDash'); renderDash(); }
  renderSync();
}

/* ---------- Zählen ---------- */
function stats(p) {
  const sl = slots(p), tot = sl.length * p.adf, ents = Object.values(p.eintraege || {}).filter(e => fits(p, e));
  const min = ents.reduce((s, e) => { const x = sl.find(z => z.a === e.slot); return s + (x ? (x.b - x.a) / 60000 : 0); }, 0);
  return { sl, tot, n: ents.length, min, pers: new Set(ents.map(e => e.name.trim().toLowerCase())).size };
}
const fits = (p, e) => e.pos >= 1 && e.pos <= p.adf && slots(p).some(s => s.a === e.slot);

/* ---------- Offener Einsatz dieses Geräts (Bastian 2026-12-27: «Ein Einsatz ist ja offen, also sollte direkt dieser gezogen werden») ----------
   Der Einsatzleiter / die Startseite gibt den Einsatz vor (fw-einsatz). Zentral geschlossene oder archivierte Einsätze zählen nicht. */
function einsatz() {
  let e = null; try { e = JSON.parse(localStorage.getItem('fw-einsatz')); } catch (x) {}
  if (!e || !e.bez || !e.t) return null;
  let abs = {}; try { abs = JSON.parse(localStorage.getItem('fw-abschluss') || '{}') || {}; } catch (x) {}
  if (abs['k' + e.t] || abs['a' + e.t]) return null;
  return e;
}
const brandwacheName = bez => /^(ÜBUNG\s*[–-]\s*)?brandwache\b/i.test(bez) ? bez : 'Brandwache – ' + bez;
addEventListener('storage', ev => { if ((ev.key === 'fw-einsatz' || ev.key === 'fw-abschluss') && !$('#vDash').hidden) renderDash(); });

/* ---------- Dashboard ---------- */
function renderDash() {
  const list = Object.entries(DB.plaene).sort((a, b) => b[1].start - a[1].start);
  const now = Date.now();
  const E = einsatz();
  $('#dash').innerHTML = `<button class="tile new" id="bNew"><b>+ Neue Brandwache</b>${E ? `<span class="ein">Für den offenen Einsatz «${esc(E.bez)}»</span>` : ''}<span class="mute">Startzeit, Schichtlänge, Anzahl AdF und Endzeit festlegen</span></button>` +
    list.map(([id, p]) => {
      const s = stats(p), past = p.end < now, pc = s.tot ? Math.round(s.n / s.tot * 100) : 0;
      return `<button class="tile${past ? ' past' : ''}" data-id="${id}">
        <h3>${esc(p.title)}${p.published && p.offen ? '<span class="badge">QR offen</span>' : ''}${p.fertig ? '<span class="badge ok">abgeschlossen</span>' : ''}${past ? '<span class="badge g">vorbei</span>' : p.start <= now ? '<span class="badge ok">läuft</span>' : ''}</h3>
        <span class="d">${dm(p.start)} ${hm(p.start)} – ${dayKey(p.start) === dayKey(p.end) ? '' : dm(p.end) + ' '}${hm(p.end)}${p.ort ? ' · ' + esc(p.ort) : ''}</span>
        ${p.einsatz ? `<span class="d">Einsatz: <b style="color:var(--ink)">${esc(p.einsatz.bez)}</b></span>` : ''}
        <span class="d">${s.sl.length} Schichten à ${dur(p.len)} · ${p.adf} AdF</span>
        <span class="bar"><i style="width:${pc}%"></i></span>
        <span class="d"><b style="color:var(--ink)">${s.n} / ${s.tot}</b> besetzt${s.n < s.tot ? ` · <b style="color:var(--red)">${s.tot - s.n} offen</b>` : ' · komplett'}</span>
      </button>`;
    }).join('');
}
$('#dash').addEventListener('click', e => {
  if (e.target.closest('#bNew')) return openForm(null);
  const t = e.target.closest('[data-id]'); if (t) go('plan', t.dataset.id);
});

/* ---------- Formular ---------- */
const TAG24 = 24 * 3600000;   // neue Brandwache: Ende = Start + 24 Stunden (Bastian 2026-12-29)
let fDur = TAG24, fReq = [];
const LENS = [60, 120, 180, 240, 360, 480, 720];
let fLen = 180, fLenOther = false, editId = null, fEinsatz = null;
const toLocal = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = v => v ? new Date(v).getTime() : NaN;
function renderLenChips() {
  $('#fLenChips').innerHTML = LENS.map(m => `<button type="button" data-m="${m}" class="${!fLenOther && fLen === m ? 'on' : ''}">${dur(m)}</button>`).join('') +
    `<button type="button" data-m="x" class="${fLenOther ? 'on' : ''}">Andere …</button>`;
  $('#fLenMin').hidden = !fLenOther;
}
$('#fLenChips').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  if (b.dataset.m === 'x') { fLenOther = true; $('#fLenMin').value = fLen; setTimeout(() => $('#fLenMin').focus(), 30); }
  else { fLenOther = false; fLen = +b.dataset.m; }
  renderLenChips(); preview();
});
$('#fLenMin').addEventListener('input', () => { fLen = Math.round(+$('#fLenMin').value) || 0; preview(); });
$('#fAdfM').onclick = () => { $('#fAdf').value = Math.max(1, (+$('#fAdf').value || 1) - 1); preview(); };
$('#fAdfP').onclick = () => { $('#fAdf').value = Math.min(20, (+$('#fAdf').value || 0) + 1); preview(); };
for (const id of ['#fStart', '#fEnd', '#fAdf']) $(id).addEventListener('input', preview);
// Startzeit geändert → Endzeit zählt ab Start neu (24 Stunden, bzw. die von Hand gewählte Dauer)
$('#fStart').addEventListener('input', () => { const a = fromLocal($('#fStart').value); if (a) { $('#fEnd').value = toLocal(a + fDur); preview(); } });
$('#fEnd').addEventListener('change', () => { const a = fromLocal($('#fStart').value), b = fromLocal($('#fEnd').value); if (a && b > a) fDur = b - a; });
/* Anforderungen: pro Funktion, wie viele es pro Schicht braucht */
function renderReq() {
  const adf = Math.round(+$('#fAdf').value) || 0, n = fReq.reduce((s, r) => s + r.n, 0), rest = adf - n;
  $('#fReqInfo').textContent = !n ? 'Keine Anforderung: Alle AdF dürfen sich melden.' : rest > 0 ? `Pro Schicht noch ${rest} AdF ohne Anforderung.` : rest === 0 ? 'Alle Plätze haben eine Anforderung.' : `${-rest} zu viel: Anzahl AdF erhöhen oder Anforderungen senken.`;
  $('#fReq').innerHTML = fReq.map((r, i) => `<div class="reqz${r.n ? ' an' : ''}"><span>${esc(r.f)}</span><div class="step"><button type="button" data-r="${i}" data-d="-1" aria-label="${esc(r.f)} weniger"${r.n ? '' : ' disabled'}>−</button><b>${r.n}</b><button type="button" data-r="${i}" data-d="1" aria-label="${esc(r.f)} mehr"${rest > 0 ? '' : ' disabled'}>+</button></div></div>`).join('');
}
$('#fReq').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; const r = fReq[+b.dataset.r]; r.n = Math.max(0, r.n + +b.dataset.d); preview(); });
function reqNeu() {
  const el = $('#fReqNeu'), f = el.value.trim(); if (!f) return el.focus();
  if (fReq.some(r => r.f.toLowerCase() === f.toLowerCase())) return msg(`«${f}» steht schon in der Liste.`);
  const voll = fReq.reduce((s, r) => s + r.n, 0) >= (+$('#fAdf').value || 0);
  fReq.push({ f, n: voll ? 0 : 1 }); el.value = ''; preview();
}
$('#bReqNeu').onclick = reqNeu;
$('#fReqNeu').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); reqNeu(); } });

/* Verantwortlich aus der Personenliste: Telefonnummer kommt von selbst (Einstellungen › Personen), kann überschrieben werden.
   Name und Nummer stehen auf dem Zettel (Ausdruck, Text); auf der QR-Seite nur der Name. */
let verAuto = '';
const verText = p => p.ver + (p.verTel ? ' · Tel. ' + p.verTel : '');
function verHolen() {
  const el = $('#fVerTel'), x = perVon($('#fVer').value), t = x ? telVon(x.n) : ''; if (el.value.trim() && el.value !== verAuto) return;   // von Hand eingetippte Nummer nie überschreiben
  el.value = verAuto = t ? FWTel.fmt(t) : ''; el.placeholder = x && cloud.tel && !t ? 'keine Nummer hinterlegt' : x && !cloud.tel ? 'zuerst anmelden oder von Hand' : 'kommt aus der Personenliste';
}
$('#fVer').addEventListener('input', verHolen);
function readForm() {
  return { title: $('#fName').value.trim(), ort: $('#fOrt').value.trim(), ver: $('#fVer').value.trim(), verTel: $('#fVer').value.trim() ? $('#fVerTel').value.trim() : '', note: $('#fNote').value.trim(),
    start: fromLocal($('#fStart').value), end: fromLocal($('#fEnd').value), len: fLen, adf: Math.round(+$('#fAdf').value) || 0, req: fReq.filter(r => r.n > 0).map(r => ({ f: r.f, n: r.n })),
    einsatz: fEinsatz ? { t: fEinsatz.t, bez: fEinsatz.bez, ...(fEinsatz.el_id ? { el_id: fEinsatz.el_id } : {}) } : null };
}
function check(f) {
  if (!f.start || isNaN(f.start)) return 'Startzeit fehlt.';
  if (!f.end || isNaN(f.end)) return 'Endzeit fehlt.';
  if (f.end <= f.start) return 'Die Endzeit muss nach der Startzeit liegen.';
  if (f.end - f.start > 14 * 86400000) return 'Maximal 14 Tage.';
  if (!(f.len >= 15)) return 'Schichtlänge mindestens 15 Minuten.';
  if (!(f.adf >= 1 && f.adf <= 20)) return 'Anzahl AdF zwischen 1 und 20.';
  if (SP.req(f).reduce((s, r) => s + r.n, 0) > f.adf) return `Mehr Anforderungen als AdF pro Schicht (${f.adf}).`;
  if ((f.end - f.start) / (f.len * 60000) > SP.MAX_SLOTS) return `Zu viele Schichten (max. ${SP.MAX_SLOTS}).`;
  return '';
}
function preview() {
  renderReq();
  const f = readForm(), err = check(f), el = $('#fPrev');
  el.classList.toggle('bad', !!err);
  if (err) { el.textContent = err; return; }
  const sl = slots(f), last = sl[sl.length - 1], short = (last.b - last.a) / 60000 < f.len;
  el.innerHTML = `${sl.length} Schichten à ${dur(f.len)} · ${f.adf} AdF pro Schicht = <b>${sl.length * f.adf} Einsätze</b> · total ${dur(Math.round((f.end - f.start) / 60000))}` +
    (SP.req(f).length ? `<br><span class="mute" style="font-weight:500">Pro Schicht: ${esc(reqText(f))}</span>` : '') +
    (short ? `<br><span class="mute" style="font-weight:500">Letzte Schicht ist kürzer: ${hm(last.a)}–${hm(last.b)} (${dur((last.b - last.a) / 60000)})</span>` : '');
}
/* Standard der Feuerwehr (Einstellungen › Schichtplanung, config/schicht { fkt: [{ f, n }], adf }; Bastian 2026-12-29), auf dem Gerät gemerkt für offline */
let stdCfg = {}; try { stdCfg = JSON.parse(localStorage.getItem('schicht-std')) || {}; } catch (e) {}
// Zur Auswahl stehen die Gruppen aus Einstellungen › Personen (Bastian: «direkt im Schichtplan als Vorlagen, gespiegelt»), die Anzahl kommt aus Einstellungen › Schichtplanung
const stdFkt = () => { const st = window.FWStamm && FWStamm.read(), n = {}, k = f => String(f).trim().toLowerCase(); (Array.isArray(stdCfg.fkt) ? stdCfg.fkt : []).forEach(r => { if (r && r.f) n[k(r.f)] = Math.max(0, +r.n || 0); });
  return (window.FWStamm ? FWStamm.adfGruppen(st) : SP.FKT).map(f => ({ f, n: n[k(f)] || 0 })); };
function openForm(id) {
  editId = id; const p = id ? DB.plaene[id] : null;
  $('#fTitle').textContent = p ? 'Brandwache bearbeiten' : 'Neue Brandwache';
  $('#bFSave').textContent = p ? 'Speichern' : 'Plan erstellen';
  const nextHour = Math.ceil(Date.now() / 3600000) * 3600000;
  // Neue Brandwache: offenen Einsatz direkt übernehmen (änderbar); Bearbeiten: Verknüpfung des Plans behalten
  const E = p ? null : einsatz(); fEinsatz = p ? (p.einsatz || null) : E;
  $('#fName').value = p ? p.title : E ? brandwacheName(E.bez) : ''; $('#fOrt').value = p ? p.ort : E ? (E.adr || '') : '';
  $('#fVer').value = p ? p.ver : '';   // immer selbst auswählen, nicht vom Einsatzleiter übernehmen (Bastian 2026-12-29)
  $('#fVerTel').value = p ? p.verTel || '' : ''; verAuto = ''; if (p && p.ver && !p.verTel) verHolen();
  $('#fNote').value = p ? p.note : '';
  renderEin();
  $('#fStart').value = toLocal(p ? p.start : nextHour); $('#fEnd').value = toLocal(p ? p.end : nextHour + TAG24); fDur = p ? p.end - p.start : TAG24;
  fReq = p ? stdFkt().map(r => ({ f: r.f, n: 0 })) : stdFkt().map(r => ({ ...r }));   // Vorgabe: Einstellungen › Schichtplanung
  for (const r of SP.req(p)) { const x = fReq.find(y => y.f === r.f); if (x) x.n = r.n; else fReq.push({ f: r.f, n: r.n }); }
  $('#fReqNeu').value = '';
  fLen = p ? p.len : 180; fLenOther = !LENS.includes(fLen); $('#fAdf').value = p ? p.adf : stdCfg.adf || 2; $('#fErr').textContent = '';
  renderLenChips(); preview(); show('vForm'); if (!p) setTimeout(() => $('#fName').focus(), 50);
}
function renderEin() { $('#fEin').hidden = !fEinsatz; $('#fEinBez').textContent = fEinsatz ? '«' + fEinsatz.bez + '»' : ''; }
$('#bEinWeg').onclick = () => {
  // Felder nur leeren, wenn sie noch die übernommenen Werte zeigen
  const E = fEinsatz; fEinsatz = null; renderEin(); if (!E || !E.t || editId) return;
  if ($('#fName').value === brandwacheName(E.bez)) $('#fName').value = '';
  if ($('#fOrt').value === (E.adr || '')) $('#fOrt').value = '';
  $('#fName').focus();
};
$('#bFCancel').onclick = () => editId ? go('plan', editId) : go('dash');
$('#bFSave').onclick = () => {
  const f = readForm(); const err = !f.title ? 'Bezeichnung fehlt.' : check(f);
  $('#fErr').textContent = err; if (err) return;
  if (!editId) {
    const id = uid(); DB.plaene[id] = { ...f, created: Date.now(), eintraege: {}, published: false, offen: false, qr: false, jn: 1 }; save(); hochladen(id); go('plan', id); return;
  }
  const p = DB.plaene[editId], test = { ...p, ...f };
  const { next, lost } = umsetzen(p, test);
  const tun = () => {
    const alt = p.eintraege, id = editId; Object.assign(p, f); p.eintraege = next;
    save(); cloudMeta(id); cloudUmsetzen(id, alt, next); verWeg(id); go('plan', id);
  };
  const apply = () => p.published && !cloud.user ? needLogin(tun) : tun();
  if (lost.length) confirmBox('Einträge fallen weg', `${lost.length} eingetragene AdF passen nicht mehr in die neuen Schichten oder Anforderungen (${lost.map(([, e]) => e.name).join(', ')}) und werden entfernt.`, apply, 'Trotzdem speichern');
  else apply();
};

/* Plan geändert: bestehende Einträge behalten ihre Funktion, auch wenn die Positionen neu verteilt sind.
   Wer keinen passenden Platz mehr hat, nimmt einen Platz ohne Anforderung; gibt es keinen, fällt der Eintrag weg (mit Rückfrage). */
function umsetzen(p, neu) {
  const next = {}, lost = [], A = fkts(p), N = fkts(neu), ok = new Set(slots(neu).map(s => s.a)), rest = [];
  const setz = (e, pos) => { next[key(e.slot, pos)] = { ...e, pos }; };
  const frei = (e, f) => { for (let i = 1; i <= neu.adf; i++) if (N[i - 1] === f && !next[key(e.slot, i)]) return i; return 0; };
  for (const x of Object.entries(p.eintraege || {})) { const e = x[1];
    if (!ok.has(e.slot)) lost.push(x); else if (e.pos <= neu.adf && N[e.pos - 1] === (A[e.pos - 1] || '')) setz(e, e.pos); else rest.push(x); }
  for (const x of rest) { const e = x[1], i = frei(e, A[e.pos - 1] || '') || frei(e, ''); if (i) setz(e, i); else lost.push(x); }
  return { next, lost };
}

/* ---------- Plan anzeigen ---------- */
function renderPlan() {
  const p = P(); if (!p) return go('dash');
  const s = stats(p);
  $('#pTitle').textContent = p.title;
  $('#pMeta').innerHTML = [
    `<span><b>${dm(p.start)} ${hm(p.start)}</b> bis <b>${dayKey(p.start) === dayKey(p.end) ? '' : dm(p.end) + ' '}${hm(p.end)}</b></span>`,
    p.ort && `<span>Ort: <b>${esc(p.ort)}</b></span>`, p.ver && `<span>Verantwortlich: <b>${esc(verText(p))}</b></span>`, p.einsatz && `<span>Einsatz: <b>${esc(p.einsatz.bez)}</b></span>`,
    SP.req(p).length && `<span style="flex-basis:100%">Pro Schicht: <b>${esc(reqText(p))}</b></span>`,
    p.note && `<span style="flex-basis:100%">Hinweis: <b>${esc(p.note)}</b></span>`].filter(Boolean).join('');
  $('#pStats').innerHTML = [['Schichten', `${s.sl.length} × ${dur(p.len)}`], ['AdF pro Schicht', p.adf], ['Besetzt', `${s.n} / ${s.tot}`],
    ['Noch offen', s.tot - s.n], ['Personen', s.pers], ['Personenstunden', (Math.round(s.min / 6) / 10).toString().replace('.0', '')]]
    .map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('');
  renderQrBox(); renderTel(); renderSlots();
}
/* ---------- Namensliste und Telefonnummern (Einstellungen › Personen; config/telefone) ----------
   Mit dem offenen Plan gehen Namen und nur die verdeckte Nummer (079 ••• •• 67) auf die QR-Seite. Wer dort «Nummer ändern» tippt,
   meldet die neue Nummer; hier erscheint sie zum Übernehmen (nie automatisch: auf der QR-Seite ist niemand angemeldet). */
const personen = () => { const st = window.FWStamm && FWStamm.read(); return st && FWStamm.active(st) ? FWStamm.personen(st).map(x => ({ id: x.id, n: FWStamm.label(x).slice(0, 60) })) : []; };
const perVon = name => { const k = String(name || '').trim().toLowerCase(); return personen().find(x => x.n.toLowerCase() === k) || null; };
const telVon = name => { const x = perVon(name); return x && cloud.tel && cloud.tel[x.id] || ''; };
function namenListe() { const s = new Set(); return personen().filter(x => x.n.length > 1 && !s.has(x.n) && s.add(x.n)).slice(0, 500).map(x => ({ n: x.n, x: FWTel.verdeckt(cloud.tel && cloud.tel[x.id]) })); }
function telNeu() { return Object.values(cloud.kont || {}).map(k => ({ ...k, p: perVon(k.name) })).filter(k => k.p && cloud.tel && FWTel.norm(k.tel) && FWTel.norm(k.tel) !== FWTel.norm(cloud.tel[k.p.id])); }
function renderTel() {
  const L = P() && P().published ? telNeu() : [], el = $('#pTel'); el.hidden = !L.length;
  el.innerHTML = L.length ? `<b>Neue Telefonnummern gemeldet</b>` + L.map(k => `<div class="tz"><span><b>${esc(k.p.n)}</b><small>${cloud.tel[k.p.id] ? 'bisher ' + esc(FWTel.fmt(cloud.tel[k.p.id])) + ' → ' : 'neu: '}<b>${esc(FWTel.fmt(k.tel))}</b></small></span><button type="button" class="ok" data-tn="${esc(k.p.id)}">In die Liste übernehmen</button><button type="button" data-tm="${esc(k.p.id)}">Per Mail melden</button></div>`).join('') : '';
}
$('#pTel').addEventListener('click', async e => {
  const b = e.target.closest('[data-tn],[data-tm]'); if (!b || !cloud.user) return; const k = telNeu().find(x => x.p.id === (b.dataset.tn || b.dataset.tm)); if (!k) return; const { F, fs } = cloud, neu = FWTel.fmt(k.tel);
  if (b.dataset.tn) { try { await F.setDoc(F.doc(fs, 'config', 'telefone'), { nr: { [k.p.id]: neu }, upd: Date.now(), by: cloud.user.email }, { merge: true }); msg(`Nummer von ${k.p.n} übernommen`); } catch (x) { fail(x); msg(cloud.err); } return; }
  const text = `NEUE TELEFONNUMMER\n\nName: ${k.p.n}\nBisher: ${cloud.tel[k.p.id] ? FWTel.fmt(cloud.tel[k.p.id]) : 'keine'}\nNeu: ${neu}\nGemeldet: ${dmy(k.t)} ${hm(k.t)} über die Brandwache «${P().title}»\n`;
  location.href = `mailto:${(cloud.mailTel || '').split(',').map(a => encodeURIComponent(a.trim()).replace(/%40/g, '@')).join(',')}?subject=${encodeURIComponent('Schadenmeldung Personalien: neue Telefonnummer ' + k.p.n)}&body=${encodeURIComponent(text)}`;
});
// Personen oder Nummern geändert: Liste beim offenen Plan nachführen (nur wenn wirklich anders)
let nlT = null; const nlSig = {};
function namenNeu() { clearTimeout(nlT); nlT = setTimeout(() => { const id = cur, p = P(); if (!p || !p.published || !p.offen || !cloud.user || !cloud.tel) return; if (nlSig[id] !== JSON.stringify(namenListe())) cloudMeta(id); }, 800); }

const hatQr = p => p.qr !== undefined ? !!p.qr : !!p.published;   // Pläne von vor 1.6.0: veröffentlicht = QR-Code erstellt
function renderQrBox() {
  $('#bFertig').hidden = !!P().fertig; $('#pSlots').classList.toggle('fertig', !!P().fertig); $('#bEdit').hidden = !!P().fertig;
  const p = P(), el = $('#pQr');
  if (!CFG.firebase) { el.hidden = true; return; } el.hidden = false;
  el.classList.toggle('off', !(p.published && p.offen));
  if (p.fertig) el.innerHTML = `<div><b>Plan abgeschlossen</b><br><span class="mute">${dm(p.fertig)} ${hm(p.fertig)} · Eintragen per QR ist geschlossen.</span></div><button id="bAuf">Wieder öffnen</button>`;
  else if (!hatQr(p)) el.innerHTML = `<div><b>Optional: AdF tragen sich selbst ein</b><br><span class="mute">QR-Code erstellen – AdF scannen und wählen einen freien Slot.</span></div><button class="ok" id="bPub">QR-Code erstellen</button>`;
  else if (p.offen) el.innerHTML = `<div><b>Eintragen per QR ist offen</b><br><span class="mute">Neue Einträge erscheinen hier automatisch.</span></div><button class="ok" id="bQR">QR-Code zeigen</button><button id="bLock">Eintragen schliessen</button>`;
  else el.innerHTML = `<div><b>Eintragen per QR ist geschlossen</b><br><span class="mute">Der QR-Code zeigt den Plan nicht mehr an.</span></div><button id="bUnlock">Wieder öffnen</button>`;
}
function renderSlots() {
  const p = P(); if (!p) return;
  const now = Date.now(), byKey = p.eintraege, FK = fkts(p); let lastDay = null, h = '';
  for (const s of slots(p)) {
    const dk = dayKey(s.a); if (dk !== lastDay) { h += `<div class="day">${dm(s.a)} ${new Date(s.a).getFullYear()}</div>`; lastDay = dk; }
    const cls = s.b <= now ? ' past' : s.a <= now ? ' now' : '';
    let pos = '';
    for (let i = 1; i <= p.adf; i++) {
      const e = byKey[key(s.a, i)], fk = FK[i - 1];
      pos += e ? `<span class="p">${fk ? `<span class="fk">${esc(fk)}</span>` : ''}${esc(e.name)}${e.tel ? ` <small>${esc(e.tel)}</small>` : ''}${e.src === 'qr' ? '<span class="src" title="Selbst eingetragen per QR">QR</span>' : ''}<button data-del="${key(s.a, i)}" title="Entfernen" aria-label="Entfernen">×</button></span>`
        : `<button class="p free" data-add="${s.a}" data-pos="${i}">+ ${fk ? esc(fk) : 'frei'}</button>`;
    }
    h += `<div class="slot${cls}"><div class="t">${hm(s.a)}–${hm(s.b)}<small>${dur((s.b - s.a) / 60000)}</small></div><div class="pos">${pos}</div></div>`;
  }
  $('#pSlots').innerHTML = h || '<p class="empty">Keine Schichten.</p>';
}
$('#pSlots').addEventListener('click', e => {
  const a = e.target.closest('[data-add]'), d = e.target.closest('[data-del]'), p = P();
  if (a) openAssign(+a.dataset.add, +a.dataset.pos);
  if (d) { const en = p.eintraege[d.dataset.del]; confirmBox('Eintrag entfernen?', `${en.name} aus dieser Schicht entfernen?`, () => {
    if (p.published && !cloud.user) return needLogin(() => { delete p.eintraege[d.dataset.del]; save(); cloudDel(cur, d.dataset.del); renderPlan(); });
    delete p.eintraege[d.dataset.del]; save(); cloudDel(cur, d.dataset.del); renderPlan(); }, 'Entfernen'); }
});

/* ---------- Von Hand eintragen ---------- */
let asTarget = null;
// Passt die Person (Grunddaten: Grad, Funktion, Atemschutz-Nr.) zur Anforderung? Nur für die Reihenfolge der Vorschläge, nichts wird gesperrt
function passt(x, f) {
  const t = String(x.fkt || '').toLowerCase(), g = String(f).toLowerCase(), T = t.split(/\s*[,;]\s*/);
  if (T.includes(g)) return true;   // Person gehört zur Gruppe
  const L = ['Kpl', 'Wm', 'Fw', 'Four', 'Adj', 'Lt', 'Oblt', 'Hptm', 'Maj'], i = L.indexOf(x.grad);
  if (/^unteroffizier/.test(g)) return i >= 0 && i < 5; if (/^offizier/.test(g)) return i >= 5; if (g === 'kader') return i >= 0 || /kader|offizier|kommando/.test(t);
  if (/atemschutz|^adf-as$/.test(g)) return !!x.nr || t.includes('atemschutz') || T.includes('adf-as');
  return g.length > 3 && t.includes(g.replace(/(en|e)$/, ''));
}
function openAssign(slotA, pos) {
  const p = P(), s = slots(p).find(x => x.a === slotA);
  asTarget = { slotA, pos };
  $('#asSlot').textContent = `${dm(s.a)} ${hm(s.a)}–${hm(s.b)} · Position ${pos} von ${p.adf}${fkts(p)[pos - 1] ? ' · gesucht: ' + fkts(p)[pos - 1] : ''}`;
  $('#asName').value = ''; $('#asTel').value = ''; $('#asErr').textContent = '';
  // zuletzt eingetragene Namen (mit Telefon) zuerst, dann die Personen aus Einstellungen › Grunddaten
  const st = window.FWStamm && FWStamm.read(), fk = fkts(p)[pos - 1],
    stP = st && FWStamm.active(st) ? FWStamm.personen(st) : [], stN = [...stP.filter(x => fk && passt(x, fk)), ...stP].map(FWStamm.label);
  $('#names').innerHTML = [...new Set([...(fk ? stN : []), ...(DB.names || []).map(n => n.name), ...stN])].filter(Boolean).map(n => `<option value="${esc(n)}">`).join('');
  $('#dAs').showModal(); setTimeout(() => $('#asName').focus(), 50);
}
$('#asName').addEventListener('change', () => { const n = (DB.names || []).find(x => x.name === $('#asName').value); const t = telVon($('#asName').value) || (n && n.tel) || ''; if (t && !$('#asTel').value) $('#asTel').value = t; });
$('#fAs').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value !== 'ok') return;
  const name = $('#asName').value.trim(), tel = $('#asTel').value.trim(), p = P();
  if (!name) { e.preventDefault(); $('#asErr').textContent = 'Name fehlt.'; return; }
  const k = key(asTarget.slotA, asTarget.pos);
  if (Object.values(p.eintraege).some(x => x.slot === asTarget.slotA && x.name.trim().toLowerCase() === name.toLowerCase())) { e.preventDefault(); $('#asErr').textContent = `${name} ist in dieser Schicht schon eingetragen.`; return; }
  const ent = { slot: asTarget.slotA, pos: asTarget.pos, name, tel, src: 'manuell', t: Date.now() };
  const doIt = () => {
    p.eintraege[k] = ent; DB.names = [{ name, tel }, ...(DB.names || []).filter(n => n.name !== name)].slice(0, 80);
    save(); cloudPut(cur, k, ent); renderPlan();
  };
  if (p.published && !cloud.user) needLogin(doIt); else doIt();
});

/* ---------- Teilen als Text ---------- */
function planText(p) {
  const L = [`BRANDWACHE: ${p.title}`, p.einsatz && `Einsatz: ${p.einsatz.bez}`, p.ort && `Ort: ${p.ort}`, `${dm(p.start)} ${hm(p.start)} – ${dm(p.end)} ${hm(p.end)}`, p.ver && `Verantwortlich: ${verText(p)}`, p.note && `Hinweis: ${p.note}`].filter(Boolean);
  if (SP.req(p).length) L.push('Pro Schicht: ' + reqText(p));
  L.push('');
  const FK = fkts(p); let lastDay = null;
  for (const s of slots(p)) {
    if (dayKey(s.a) !== lastDay) { L.push(`— ${dm(s.a)} —`); lastDay = dayKey(s.a); }
    const n = []; for (let i = 1; i <= p.adf; i++) { const e = p.eintraege[key(s.a, i)]; n.push((FK[i - 1] ? FK[i - 1] + ': ' : '') + (e ? e.name : 'FREI')); }
    L.push(`${hm(s.a)}–${hm(s.b)}: ${n.join(', ')}`);
  }
  if (p.published && p.offen) L.push('', 'Selbst eintragen: ' + adfUrl(cur));
  return L.join('\n');
}
$('#bShare').onclick = async () => {
  const t = planText(P());
  if (navigator.share) { try { await navigator.share({ title: 'Brandwache', text: t }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(t); msg('Plan als Text kopiert – z. B. in WhatsApp einfügen.'); } catch (e) { msg('Kopieren nicht möglich.'); }
};

/* ---------- Drucken / PDF ----------
   Vorschau in der App statt in einem neuen Fenster (Bastian 2026-12-29: auf dem iPad kam man nicht mehr zurück).
   Blattgrösse A4/A3 und Hoch-/Querformat wählbar, auf diesem Gerät gemerkt; A3 druckt alles 1,4-mal grösser. */
const FORM = { A4: [210, 297], A3: [297, 420] };
let DR = { g: 'A4', q: null }; try { DR = { ...DR, ...JSON.parse(localStorage.getItem('schicht-druck') || '{}') }; } catch (e) {}
let drArt = 'plan';
function drPlan() {
  const p = P(), s = stats(p), FK = fkts(p); let lastDay = null, rows = '';
  for (const x of s.sl) {
    if (dayKey(x.a) !== lastDay) { rows += `<tr class="d"><td colspan="${p.adf + 1}">${dm(x.a)} ${new Date(x.a).getFullYear()}</td></tr>`; lastDay = dayKey(x.a); }
    rows += `<tr><td class="t">${hm(x.a)}–${hm(x.b)}</td>`;
    for (let i = 1; i <= p.adf; i++) { const e = p.eintraege[key(x.a, i)]; rows += `<td>${e ? `<b>${esc(e.name)}</b>${e.tel ? `<br><small>${esc(e.tel)}</small>` : ''}` : ''}</td>`; }
    rows += '</tr>';
  }
  const qr = p.published && p.offen && window.qrcode ? `<div class="qr">${qrSvg(adfUrl(cur), 4)}<p>Selbst eintragen:<br>QR-Code scannen</p></div>` : '';
  return `<header><img src="logo.png" data-fw-logo alt=""><div><h1>Brandwache: ${esc(p.title)}</h1>
    <p>${dm(p.start).slice(0, 2)} ${dmy(p.start)} ${hm(p.start)} – ${dm(p.end).slice(0, 2)} ${dmy(p.end)} ${hm(p.end)} · ${s.sl.length} Schichten à ${dur(p.len)} · ${p.adf} AdF</p>
    ${p.einsatz ? `<p>Einsatz: <b>${esc(p.einsatz.bez)}</b></p>` : ''}${p.ort ? `<p>Ort: <b>${esc(p.ort)}</b></p>` : ''}${p.ver ? `<p>Verantwortlich: <b>${esc(verText(p))}</b></p>` : ''}${p.note ? `<p>Hinweis: ${esc(p.note)}</p>` : ''}</div>${qr}</header>
    <table><thead><tr><th class="t">Zeit</th>${FK.map((f, i) => `<th>${f ? esc(f) : 'AdF ' + (i + 1)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p class="fuss">${esc(CFG.feuerwehr || '')} · Stand ${dmy(Date.now())} ${hm(Date.now())} · Besetzt ${s.n}/${s.tot}</p>`;
}
function drQr() {
  const p = P(), u = adfUrl(cur);
  return `<div class="qrb"><img src="logo.png" data-fw-logo alt=""><h1>Brandwache: ${esc(p.title)}</h1><p>${dm(p.start)} ${hm(p.start)} – ${dm(p.end)} ${hm(p.end)}${p.ort ? ' · ' + esc(p.ort) : ''}</p>${SP.req(p).length ? `<p>Pro Schicht: <b>${esc(reqText(p))}</b></p>` : ''}${p.ver ? `<p>Verantwortlich: <b>${esc(verText(p))}</b></p>` : ''}${qrSvg(u, 10)}
    <p><b>1.</b> QR-Code mit dem Handy scannen &nbsp; <b>2.</b> Name wählen &nbsp; <b>3.</b> Schichten wählen und speichern</p><p class="fuss">${esc(u)}</p></div>`;
}
const drQuer = () => DR.q != null ? DR.q : drArt === 'plan' && P().adf > 3;
function renderDruck() {
  const quer = drQuer(), [k, l] = FORM[DR.g] || FORM.A4, B = quer ? l : k, H = quer ? k : l, bl = $('#drBlatt');
  document.querySelectorAll('#vDruck [data-g]').forEach(b => { b.classList.toggle('on', b.dataset.g === DR.g); b.setAttribute('aria-pressed', b.dataset.g === DR.g); });
  document.querySelectorAll('#vDruck [data-q]').forEach(b => { const on = !!b.dataset.q === quer; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#drSeite').textContent = `@page{size:${DR.g} ${quer ? 'landscape' : 'portrait'};margin:12mm}`;
  bl.style.cssText = `width:${B - 24}mm;font-size:${DR.g === 'A3' ? 17 : 12}px`; $('#drPapier').style.cssText = `width:${B}mm;min-height:${H}mm;padding:12mm`;
  if (window.FWPlattform && FWPlattform.logo && FWPlattform.logo()) bl.querySelectorAll('img[data-fw-logo]').forEach(i => { i.src = FWPlattform.logo(); });
  const mm = 96 / 25.4, z = Math.min(1, ($('#drFl').clientWidth - 24) / (B * mm)), n = Math.max(1, Math.ceil((bl.offsetHeight / mm - 1) / (H - 24)));
  const pp = $('#drPapier'); pp.style.transform = `scale(${z})`; pp.style.marginBottom = `${-(1 - z) * pp.offsetHeight}px`; pp.style.marginLeft = `${Math.max(0, ($('#drFl').clientWidth - 24 - B * mm * z) / 2)}px`;
  $('#drInfo').textContent = `${DR.g} ${quer ? 'quer' : 'hoch'} · ${n === 1 ? '1 Seite' : 'ca. ' + n + ' Seiten'}`;
}
function openDruck(art) { drArt = art; $('#drBlatt').innerHTML = art === 'qr' ? drQr() : drPlan(); $('#vDruck').hidden = false; document.documentElement.classList.add('druck'); $('#drFl').scrollTop = 0; renderDruck(); $('#drZu').focus();
  history.pushState({ druck: 1 }, '', location.href); }
function zuDruck() { $('#vDruck').hidden = true; $('#drBlatt').innerHTML = ''; document.documentElement.classList.remove('druck'); }
// «Zurück» in der App, Wischen/Zurück-Taste und Esc schliessen nur die Vorschau
$('#drZu').onclick = () => { if (history.state && history.state.druck) history.back(); else zuDruck(); };
addEventListener('popstate', () => { if (!$('#vDruck').hidden) zuDruck(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#vDruck').hidden) $('#drZu').click(); });
addEventListener('resize', () => { if (!$('#vDruck').hidden) renderDruck(); });
$('#vDruck').addEventListener('click', e => {
  const b = e.target.closest('[data-g],[data-q]'); if (!b) return;
  if (b.dataset.g) DR.g = b.dataset.g; else DR.q = !!b.dataset.q;
  try { localStorage.setItem('schicht-druck', JSON.stringify(DR)); } catch (x) {} renderDruck();
});
$('#drGo').onclick = () => window.print();
$('#bPrint').onclick = () => openDruck('plan');

/* ---------- Löschen ---------- */
$('#bDel').onclick = () => confirmBox('Plan löschen?', `«${P().title}» mit allen Einträgen löschen? Das kann nicht rückgängig gemacht werden.`, async () => {
  const id = cur, p = P();
  if (p.published) { if (!cloud.user) return needLogin(() => $('#bDel').click()); try { await cloudDelPlan(id); if (p.jn) journal(p, 'weg', `Brandwache-Plan gelöscht: ${p.title}`); } catch (e) { return msg('Löschen in der Synchronisation fehlgeschlagen.'); } }
  delete DB.plaene[id]; save(); go('dash'); msg('Plan gelöscht.');
}, 'Löschen');
$('#bEdit').onclick = () => openForm(cur);
$('#bBack').onclick = () => go('dash');

/* ================= QR / Firebase (optional) ================= */
const cloud = { ready: null, user: null, F: null, fs: null, Au: null, auth: null, unsubs: [], err: '', pending: false };
const adfUrl = id => new URL('eintragen.html?p=' + encodeURIComponent(id), location.href).href;
function qrSvg(text, cell) { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag(cell || 8, 2); }

function initCloud() {
  if (!CFG.firebase) return Promise.reject(new Error('nofb'));
  if (cloud.ready) return cloud.ready;
  cloud.ready = (async () => {
    const [appM, Au, F] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]));
    const app = appM.initializeApp(CFG.firebase, 'schicht');
    const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    // Eine Anmeldung für alle Apps (shared/fwzugriff.js)
    if (window.FWZugriff && FWZugriff.verbinden) await FWZugriff.verbinden(appM, Au).catch(() => {});
    let fs; try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    Object.assign(cloud, { F, fs, Au, auth });
    await new Promise(res => { let first = true; Au.onAuthStateChanged(auth, u => { cloud.user = u && !u.isAnonymous ? u : null; renderSync(); if (cloud.user && window.FWStamm && !cloud.stamm) { cloud.stamm = FWStamm.watch(F, fs, () => namenNeu()); telWatch(); } if (cloud.user) alleWatch(); if (first) { first = false; res(); } }); });
  })();
  cloud.ready.catch(() => { cloud.ready = null; });
  return cloud.ready;
}
function telWatch() {
  const { F, fs } = cloud;
  F.onSnapshot(F.doc(fs, 'config', 'telefone'), d => { cloud.tel = (d.exists() && d.data().nr) || {}; namenNeu(); if (!$('#vForm').hidden) verHolen(); if (cur && P()) { if (cloud.merge) cloud.merge(); else renderPlan(); } }, () => { cloud.tel = cloud.tel || {}; });
  F.onSnapshot(F.doc(fs, 'config', 'schaden'), d => { cloud.mailTel = String((d.exists() && d.data().mail && d.data().mail.tel) || ''); }, () => {});
}
// Höchstens 3 Sek. auf die Nummern warten, bevor die Namensliste veröffentlicht wird
const telBereit = async () => { for (let i = 0; i < 30 && !cloud.tel; i++) await new Promise(r => setTimeout(r, 100)); };
let afterLogin = null;
async function needLogin(then) {
  try { await initCloud(); } catch (e) { return msg(navigator.onLine ? 'Synchronisation nicht verfügbar.' : 'Keine Internetverbindung.'); }
  if (cloud.user) return then && then();
  afterLogin = then; $('#lErr').textContent = ''; $('#dLogin').showModal();
}
$('#bLoginX').onclick = () => { afterLogin = null; $('#dLogin').close(); };
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await cloud.Au.signInWithEmailAndPassword(cloud.auth, f.email.value.trim(), f.pw.value); f.pw.value = ''; $('#dLogin').close();
    const t = afterLogin; afterLogin = null; if (cur && P() && P().published) cloudWatch(cur); t && t(); }
  catch (err) { $('#lErr').textContent = /invalid|wrong|user-not-found/.test(err.code || '') ? 'E-Mail oder Passwort falsch.' : 'Anmeldung fehlgeschlagen (' + (err.code || err.message) + ').'; }
});

const fail = e => { cloud.err = e && e.code === 'permission-denied' ? 'Kein Zugriff – Firestore-Regeln prüfen' : 'Sync-Fehler: ' + (e && (e.code || e.message)); renderSync(); };
const PD = id => cloud.F.doc(cloud.fs, 'sp_plaene', id);
const pubMeta = p => ({ title: p.title, ort: p.ort || '', ver: p.ver || '', note: p.note || '', start: p.start, end: p.end, len: p.len, adf: p.adf, req: SP.req(p), offen: !!p.offen, namen: p.offen ? namenListe() : [],
  eid: p.einsatz ? p.einsatz.el_id || 'fw' + p.einsatz.t : '',   // für das Einsatzdisplay ELW: QR-Code beim richtigen Einsatz (shared/fwelw.js)
  qr: hatQr(p), fertig: p.fertig || 0, eT: p.einsatz ? p.einsatz.t : 0, eBez: p.einsatz ? p.einsatz.bez || '' : '', jn: p.jn || 0, created: p.created || 0,
  org: CFG.feuerwehr || '', upd: p.upd || Date.now() });

/* Seit 1.6.0 ist jeder Plan ab dem Erstellen auf allen Geräten (Bastian 2026-12-29: Widget «Brandwache» im Einsatzleiter und bei der FU).
   Der QR-Code bleibt freiwillig: erst «QR-Code erstellen» setzt offen = true, vorher sieht ihn ohne Anmeldung niemand. */
const eint = e => ({ slot: e.slot, pos: e.pos, name: e.name, src: e.src || 'manuell', t: e.t || Date.now(), ...(e.uid ? { uid: e.uid } : {}) });
function hochladen(id) {
  const p = DB.plaene[id]; if (!p || p.published || !cloud.user) return; const { F } = cloud;
  p.published = true; p.upd = Date.now(); if (p.qr === undefined) p.qr = false; save(); nlSig[id] = '';
  const nein = e => { if (e && e.code === 'permission-denied') { p.published = false; save(); } fail(e); };
  F.setDoc(PD(id), pubMeta(p)).catch(nein); verWeg(id);
  for (const [k, e] of Object.entries(p.eintraege)) F.setDoc(F.doc(PD(id), 'eintraege', k), eint(e)).catch(fail);
  if (p.jn) journal(p, 'auf', `Brandwache-Plan eröffnet: ${dm(p.start)} ${hm(p.start)} bis ${dm(p.end)} ${hm(p.end)}, ${slots(p).length} Schichten à ${dur(p.len)}, ${p.adf} AdF${p.ver ? ', verantwortlich ' + p.ver : ''}`, p.created);
  if (cur === id) { cloudWatch(id); renderPlan(); }
}
// Telefon des Verantwortlichen nur im geschützten Teil (kontakte/_ver, nur für angemeldete Konten lesbar), nie im öffentlichen Plan
function verWeg(id) { const p = DB.plaene[id]; if (!p || !p.published || !cloud.user) return; cloud.F.setDoc(cloud.F.doc(PD(id), 'kontakte', '_ver'), { name: p.ver || '', tel: p.verTel || '', t: Date.now() }).catch(fail); }
async function publish() {
  const id = cur, p = P();
  await needLogin(async () => { hochladen(id); await telBereit(); p.qr = true; p.offen = true; save(); cloudMeta(id); renderPlan(); openQR(); });
}
/* Einträge im Journal des Einsatzes: eröffnet, abgeschlossen, wieder geöffnet, gelöscht. Feste Nummer pro Ereignis = nie doppelt. */
const wer = () => { let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
  if (z) { const ro = z.admin ? 'Administrator' : (z.rolle || ''), n = (z.name || '').trim(), r = n && n !== ro ? (ro ? `${ro} (${n})` : n) : ro; if (r) return r; } return cloud.user ? cloud.user.email.split('@')[0] : 'Schichtplanung'; };
async function journal(p, art, text, t) {
  const E = p.einsatz; if (!E || !E.t || !cloud.user) return; const { F, fs } = cloud, eid = E.el_id || 'fw' + E.t, id = `bw-${Object.keys(DB.plaene).find(k => DB.plaene[k] === p) || p._id || cur}-${art}`, ref = F.doc(fs, 'journale', eid), jetzt = Date.now();
  const holen = r => Promise.race([F.getDoc(r).then(d => d.exists() ? d.data() : {}), new Promise(x => setTimeout(() => x(null), 4000))]).catch(() => null);
  const J = await holen(ref); if (J && J.closed) return;   // geschlossenes Journal bleibt unverändert
  if (J && !J.start) F.setDoc(ref, { title: E.bez || '', ort: p.ort || '', el: '', fu: wer(), start: E.t, end: null, closed: false, createdBy: wer(), fw: 'fw-' + E.t }, { merge: true }).catch(() => {});
  F.setDoc(F.doc(fs, 'journale', eid, 'eintraege', id), { id, t: t || jetzt, text, src: 'schicht', who: wer(), dev: 'Schichtplanung', created: jetzt }).catch(fail);
}
function fertig(v) { needLogin(() => {
  const id = cur, p = P(), s = stats(p); hochladen(id); p.fertig = v ? Date.now() : 0; if (v) p.offen = false; save(); cloudMeta(id); renderPlan();
  journal(p, (v ? 'zu-' : 'wieder-') + Date.now(), v ? `Brandwache-Plan abgeschlossen: ${s.n} von ${s.tot} Plätzen besetzt` : 'Brandwache-Plan wieder geöffnet'); msg(v ? 'Plan abgeschlossen.' : 'Plan wieder geöffnet.'); }); }
$('#bFertig').onclick = () => { const s = stats(P()), n = s.tot - s.n; confirmBox('Plan abschliessen?', (n ? `Noch ${n === 1 ? '1 Platz ist' : n + ' Plätze sind'} frei. ` : 'Alle Plätze sind besetzt. ') + 'Danach kann sich niemand mehr eintragen. Wieder öffnen ist möglich.', () => fertig(true), 'Abschliessen'); };

/* Pläne der anderen Geräte: alle, die laufen, kommen oder vor höchstens 3 Tagen zu Ende gingen */
const TAGE3 = 3 * 86400000, planSubs = {}; let planOff = null;
const demo = () => !!(window.FWDemo && FWDemo.on);
function ausCloud(id, d) {
  const p = DB.plaene[id], t = d.eT || +(/^fw(\d+)$/.exec(d.eid || '') || [])[1] || 0;
  if (p && !((d.upd || 0) > (p.upd || 0))) { if (!p.published) { p.published = true; } return; }
  const n = { title: d.title || '', ort: d.ort || '', ver: d.ver || '', note: d.note || '', start: d.start, end: d.end, len: d.len, adf: d.adf, req: d.req || [], offen: !!d.offen, qr: d.qr !== undefined ? !!d.qr : true, fertig: d.fertig || 0, jn: d.jn || 0, upd: d.upd || 0, published: true, created: d.created || d.upd || 0,
    einsatz: t ? { t, bez: d.eBez || (p && p.einsatz && p.einsatz.bez) || d.title || '', ...(d.eid !== 'fw' + t ? { el_id: d.eid } : {}) } : null };
  if (!p) DB.plaene[id] = { ...n, verTel: '', eintraege: {} }; else { if (p.ver !== n.ver) p.verTel = ''; Object.assign(p, n); }
}
function alleWatch() {
  if (planOff || !cloud.user) return; const { F, fs } = cloud;
  if (!demo()) for (const [id, p] of Object.entries(DB.plaene)) if (!p.published && p.end > Date.now()) hochladen(id);
  planOff = F.onSnapshot(F.query(F.collection(fs, 'sp_plaene'), F.where('end', '>', Date.now() - TAGE3)), { includeMetadataChanges: true }, q => {
    const da = new Set(); q.docs.forEach(d => { da.add(d.id); if (!d.metadata.hasPendingWrites) ausCloud(d.id, d.data()); });
    // auf einem anderen Gerät gelöscht (nur mit Antwort vom Server, sonst wäre «offline» = gelöscht)
    if (!q.metadata.fromCache && !demo()) for (const [id, p] of Object.entries(DB.plaene)) if (p.published && p.upd && !da.has(id) && p.end > Date.now() - TAGE3 + 3600000) { delete DB.plaene[id]; if (cur === id) { go('dash'); msg('Der Plan wurde auf einem anderen Gerät gelöscht.'); } }
    save();
    for (const id of Object.keys(planSubs)) if (!da.has(id)) { planSubs[id](); delete planSubs[id]; }
    da.forEach(id => { if (!planSubs[id] && DB.plaene[id]) planSubs[id] = F.onSnapshot(F.collection(PD(id), 'eintraege'), e => { const p = DB.plaene[id]; if (!p || cur === id) return; const n = {}; e.docs.forEach(x => { const o = p.eintraege[x.id]; n[x.id] = { ...x.data(), tel: (o && o.name === x.data().name && o.tel) || '' }; }); p.eintraege = n; save(); if (!$('#vDash').hidden) renderDash(); }, () => {}); });
    if (!$('#vDash').hidden) renderDash(); else if (cur && !$('#vPlan').hidden && DB.plaene[cur]) renderPlan();
    if (wantP && DB.plaene[wantP]) { const w = wantP; wantP = null; if (!cur) go('plan', w); }
  }, fail);
  F.onSnapshot(F.doc(fs, 'config', 'schicht'), d => { if (!d.exists() && d.metadata.fromCache) return; stdCfg = d.exists() ? { fkt: d.data().fkt, adf: d.data().adf } : {}; try { localStorage.setItem('schicht-std', JSON.stringify(stdCfg)); } catch (e) {} }, () => {});
}
async function cloudMeta(id) { const p = DB.plaene[id]; if (!p || !p.published || !cloud.user) return; await telBereit(); if (DB.plaene[id] !== p) return; nlSig[id] = p.offen ? JSON.stringify(namenListe()) : ''; p.upd = Date.now(); save(); cloud.F.setDoc(PD(id), pubMeta(p)).catch(fail); }
function cloudPut(id, k, e) { const p = DB.plaene[id]; if (!p || !p.published || !cloud.user) return; cloud.F.setDoc(cloud.F.doc(PD(id), 'eintraege', k), { slot: e.slot, pos: e.pos, name: e.name, src: 'manuell', t: e.t }).catch(fail); }
function cloudDel(id, k) { const p = DB.plaene[id]; if (!p || !p.published || !cloud.user) return; cloud.F.deleteDoc(cloud.F.doc(PD(id), 'eintraege', k)).catch(fail); }
// Einträge nach einer Planänderung in einem Zug verschieben/entfernen (Selbsteintrag behält uid, damit sich der AdF weiter austragen kann)
function cloudUmsetzen(id, alt, next) {
  const p = DB.plaene[id]; if (!p || !p.published || !cloud.user) return; const { F, fs } = cloud, R = k => F.doc(PD(id), 'eintraege', k);
  const weg = Object.keys(alt).filter(k => !next[k]), neu = Object.entries(next).filter(([k, e]) => alt[k] !== e && JSON.stringify(alt[k]) !== JSON.stringify(e));
  if (!weg.length && !neu.length) return;
  const dat = e => ({ slot: e.slot, pos: e.pos, name: e.name, src: e.src || 'manuell', t: e.t || Date.now(), ...(e.uid ? { uid: e.uid } : {}) });
  if (F.writeBatch && weg.length + neu.length <= 450) { const b = F.writeBatch(fs); for (const k of weg) b.delete(R(k)); for (const [k, e] of neu) b.set(R(k), dat(e)); b.commit().catch(fail); return; }
  for (const k of weg) F.deleteDoc(R(k)).catch(fail); for (const [k, e] of neu) F.setDoc(R(k), dat(e)).catch(fail);
}
async function cloudDelPlan(id) {
  await initCloud(); const { F } = cloud;
  for (const sub of ['eintraege', 'kontakte']) { const q = await F.getDocs(F.collection(PD(id), sub)); await Promise.all(q.docs.map(d => F.deleteDoc(d.ref))); }
  await F.deleteDoc(PD(id));
}
function cloudUnwatch() { cloud.unsubs.forEach(u => u()); cloud.unsubs = []; cloud.kont = {}; cloud.merge = null; }
async function cloudWatch(id) {
  cloudUnwatch(); try { await initCloud(); } catch (e) { renderSync(); return; }
  if (!cloud.user || cur !== id) { renderSync(); return; }
  const { F } = cloud; let ents = null; namenNeu();
  // Telefon: von Hand gemeldete Nummer dieses AdF, sonst aus der Liste
  const tel = e => { const k = e.uid && cloud.kont[e.uid]; return (k && k.tel && (!k.name || k.name === e.name) && k.tel) || telVon(e.name); };
  const merge = () => {
    const p = DB.plaene[id]; if (!p || !ents) return;
    const next = {};
    for (const d of ents) { const e = d.data(), old = p.eintraege[d.id]; next[d.id] = { ...e, tel: tel(e) || (old && old.name === e.name && old.tel) || '' }; }
    p.eintraege = next; save(); cloud.err = ''; if (cur === id) renderPlan(); renderSync();
  };
  cloud.merge = merge;
  const o = { includeMetadataChanges: true };
  cloud.unsubs.push(F.onSnapshot(F.collection(PD(id), 'eintraege'), o, q => { ents = q.docs; cloud.pending = q.metadata.hasPendingWrites; merge(); }, fail));
  cloud.unsubs.push(F.onSnapshot(F.collection(PD(id), 'kontakte'), q => { cloud.kont = {}; q.docs.forEach(d => { if (d.id !== '_ver') cloud.kont[d.id] = d.data(); else { const p = DB.plaene[id], v = d.data(); if (p && v.name === p.ver && !d.metadata.hasPendingWrites) p.verTel = v.tel || ''; } }); merge(); }, fail));
}
document.addEventListener('click', e => {
  if (e.target.closest('#bPub')) publish();
  if (e.target.closest('#bQR')) openQR();
  if (e.target.closest('#bLock')) setOffen(false);
  if (e.target.closest('#bUnlock')) setOffen(true);
  if (e.target.closest('#bAuf')) fertig(false);
});
function setOffen(v) { needLogin(() => { P().offen = v; save(); cloudMeta(cur); renderPlan(); msg(v ? 'Eintragen per QR wieder offen.' : 'Eintragen per QR geschlossen.'); }); }
function openQR() {
  const u = adfUrl(cur);
  $('#qrBody').innerHTML = (window.qrcode ? qrSvg(u, 7) : '<p class="err">QR-Modul nicht geladen.</p>') +
    `<p class="mute" style="margin:8px 0 0">AdF scannen den Code, wählen ihren Namen aus der Liste, dann ihre Schichten, und speichern.</p><p class="mute" style="word-break:break-all;font-size:13px">${esc(u)}</p>`;
  $('#dQR').showModal();
}
$('#bQrClose').onclick = () => $('#dQR').close();
$('#bQrCopy').onclick = async () => { try { await navigator.clipboard.writeText(adfUrl(cur)); msg('Link kopiert.'); } catch (e) { msg('Kopieren nicht möglich.'); } };
$('#bQrPrint').onclick = () => { if (!window.qrcode) return; $('#dQR').close(); openDruck('qr'); };

/* ---------- Sync-Anzeige ---------- */
function renderSync() {
  // Status immer sichtbar wie in allen Apps (Bastian 2026-12-27); «Live» nur bei einem veröffentlichten Plan
  const el = $('#sync'), p = cur && P(), live = !!(p && p.published);
  el.hidden = false; let cls, t;
  if (!cloud.F) { cls = cloud.fail ? 'err' : ''; t = cloud.fail ? (navigator.onLine ? 'Keine Verbindung' : 'Offline') : 'Startet …'; }
  else if (!cloud.user) { cls = 'warn'; t = live ? 'Anmelden für Live-Einträge' : 'Nicht angemeldet'; }
  else if (cloud.err) { cls = 'err'; t = cloud.err; }
  else if (!navigator.onLine) { cls = 'warn'; t = 'Offline'; }
  else if (cloud.pending) { cls = 'warn'; t = 'Wird gesendet …'; }
  else { cls = 'ok'; t = live ? 'Live' : 'Synchronisiert'; }
  el.className = 'sync ' + cls; el.textContent = t; el.title = t;
  el.style.cursor = cloud.user ? '' : 'pointer';
}
$('#sync').onclick = () => { if (!cloud.user) return needLogin(); if (window.FWSync) FWSync.open({ F: cloud.F, fs: cloud.fs, user: cloud.user.email, onDone: () => { cloud.err = ''; renderSync(); } }); };
addEventListener('online', renderSync); addEventListener('offline', renderSync);
// Verbindung gleich beim Öffnen aufbauen, damit der Status stimmt (gemeinsame Anmeldung der Startseite)
initCloud().then(renderSync, () => { cloud.fail = true; renderSync(); });
renderSync();

/* ---------- Start ---------- */
const m = location.hash.match(/p=([\w-]+)/);
if (m && DB.plaene[m[1]]) go('plan', m[1]); else { wantP = m ? m[1] : null; go('dash'); }
/* Logo: in einer Unterseite → Dashboard, im Dashboard → Startseite */
$('#aHome').onclick = e => { if ($('#vDash').hidden) { e.preventDefault(); go('dash'); } };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

/* Grunddaten (Einstellungen): Personen als Vorschläge bei «Verantwortlich» */
if (window.FWStamm) FWStamm.vorschlaege(['#fVer']);
