/* Zeitachse – Teil der App «Zeit- und Schichtplanung» (Bastian 2027-01-02, Vorlage «2.3 Zeitplanung»: Zeitachse mit Zeilen «WAS»,
   getrennt nach Intern (Stab) und Extern (Formationen, Partner), mögliche Fixpunkte).

   Grundsatz: nichts doppelt erfassen. Auf der Zeitachse erscheint von selbst, was schon eine Uhrzeit hat:
     - Rapporte (el_einsaetze.rap, Feld «Rapporte» / App «Absprache- und Lagerapport»)
     - Lagebeurteilung im Führungsrhythmus (el_einsaetze.rh = { int, last })
     - Pendenzen mit Frist «bis» (journale/{id}/pendenzen, shared/fwpend.js) – abhaken hier = abhaken überall
     - Schichten der Brandwache dieses Einsatzes (sp_plaene, gleiche App)
     - Nachaufgebot / Alarmstufe (journale/{id}.nach.auf: aufgeboten t, vor Ort tv)
     - Sonnenuntergang und -aufgang, berechnet aus Ort und Datum (Formel, offline, keine Daten von aussen)
   Die Mittel-App hat bewusst keine Zeiten (Bastian: «die Zeiten stimmen ja nicht») und erscheint darum nicht.

   Von Hand: eigene Fixpunkte, gespeichert in journale/{Journal-ID}/zeitplan/{id} = { id, kat, txt, t, by, upd, done: { t, by } | null }
   und journale/{Journal-ID}/zeitplan/meta = { h (Stunden sichtbar, 12, 24, 36 …), upd }. Bestehende Regel journale/** (Konten).
   Zur Uhrzeit wird ein Fixpunkt gelb («fällig»), nach 30 Min. rot. Erst «✓ Erledigt» schreibt ins Journal, mit der echten Uhrzeit
   (Bastian 2027-01-02: «wie wird das bestätigt, dass Verpflegung dann auch ist?»). Feste ID zp-<id>, also nur einmal.

   Ohne offenen Einsatz (Bastian: «ja», z. B. einen Grossanlass vorbereiten): «Anlässe», Liste in config/zeitplan { anl: { <id>: { bez, ort, t, upd, by } } },
   Fixpunkte in journale/zp<id>/zeitplan (ohne Journal-Dokument, also in keiner Journal-Liste; kein Journaleintrag).
   Der Einsatzleiter gibt den Einsatz vor (fw-einsatz): ist einer offen, zeigt die Zeitachse ihn.

   Zeitraum (Bastian): ab Einsatzstart 12 Stunden, «＋ 12 Std.» erweitert um jeweils 12 Stunden (für alle Geräte gleich).
   Recht: App «Zeit- und Schichtplanung» › «Zeitachse bearbeiten» (eigenes Häkchen, Bastian 2027-01-02). Ansehen = App öffnen. */
(function () {
'use strict';
const { esc, hm, dm, pad } = window.SP;
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const H = 3600000, FAELLIG = 30 * 60000;
const X = () => window.SPX;

/* ---------- Zeilen der Zeitachse (wie die Vorlage) ---------- */
const ZEILEN = [
  { g: 'i', id: 'rap', n: 'Rapporte / Termine' },
  { g: 'i', id: 'fue', n: 'Führungstätigkeiten' },
  { g: 'i', id: 'bes', n: 'Beschlüsse / Kontrollen' },
  { g: 'e', id: 'grap', n: 'Gemeinsame Rapporte' },
  { g: 'e', id: 'mit', n: 'Eintreffen weiterer Mittel' },
  { g: 'e', id: 'res', n: 'Reservebildung' },
  { g: 'e', id: 'abl', n: 'Ablösungen' },
  { g: 'e', id: 'mat', n: 'Materialnachschub' },
  { g: 'e', id: 'lic', n: 'Beleuchtung für die Nacht' },
  { g: 'e', id: 'ver', n: 'Verpflegung' },
  { g: 'e', id: 'med', n: 'Medieninformation / Informationsfluss' },
  { g: 'e', id: 'wei', n: 'Weiteres' }
];
/* Fixpunkt-Arten zum Auswählen. «Rapport» geht in die Rapport-Liste des Einsatzes (gleich wie das Feld «Rapporte»), nicht doppelt. */
const KAT = [
  { id: 'rapport', z: 'rap', n: 'Rapport (Lagerapport …)', rap: true },
  { id: 'termin', z: 'rap', n: 'Termin (intern)' },
  { id: 'fue', z: 'fue', n: 'Führungstätigkeit' },
  { id: 'bes', z: 'bes', n: 'Beschluss / Kontrolle' },
  { id: 'grap', z: 'grap', n: 'Gemeinsamer Rapport mit Partnern' },
  { id: 'mit', z: 'mit', n: 'Eintreffen weiterer Mittel' },
  { id: 'res', z: 'res', n: 'Reservebildung' },
  { id: 'abl', z: 'abl', n: 'Ablösung' },
  { id: 'mat', z: 'mat', n: 'Materialnachschub' },
  { id: 'lic', z: 'lic', n: 'Beleuchtung für die Nacht' },
  { id: 'ver', z: 'ver', n: 'Verpflegung' },
  { id: 'med', z: 'med', n: 'Medieninformation' },
  { id: 'inf', z: 'med', n: 'Informationsfluss' },
  { id: 'wei', z: 'wei', n: 'Weiteres' }
];
const katVon = id => KAT.find(k => k.id === id) || KAT[KAT.length - 1];

/* ---------- Sonnenauf- und -untergang (Sonnengleichung, auf etwa 1–2 Minuten genau) ---------- */
const RAD = Math.PI / 180;
function sonne(tag, lat, lng) {
  const d = new Date(tag); d.setHours(12, 0, 0, 0);
  const n = Math.round(d.getTime() / 86400000 + 2440587.5 - 2451545.0 + 0.0008);
  const J = n - lng / 360, M = (357.5291 + 0.98560028 * J) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545.0 + J + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD);
  const sd = Math.sin(L * RAD) * Math.sin(23.4397 * RAD), cd = Math.cos(Math.asin(sd));
  const cw = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sd) / (Math.cos(lat * RAD) * cd);
  if (cw < -1 || cw > 1) return null;
  const w = Math.acos(cw) / RAD / 360, ms = j => (j - 2440587.5) * 86400000;
  return { auf: ms(Jt - w), unter: ms(Jt + w) };
}
window.SP.sonne = sonne;

/* ---------- Zustand ---------- */
const S = { key: '', E: null, anl: null, el: null, jr: null, pend: [], fp: [], meta: {}, un: [], anlList: {}, anlUn: null, gewaehlt: '' };
const darf = () => { try { const z = window.FWZugriff && FWZugriff.read(); if (!z || z.admin) return true; return FWZugriff.darf('schicht', 'zeit'); } catch (e) { return true; } };
const angemeldet = () => !!(X() && X().cloud.user);
const zu = () => !!((S.jr && S.jr.closed) || (S.el && S.el.closed));
const mayEdit = () => darf() && angemeldet() && !zu();

function stop() { S.un.forEach(u => { try { u(); } catch (e) {} }); S.un = []; S.el = S.jr = null; S.pend = []; S.fp = []; S.meta = {}; }
const fail = e => { if (X()) X().msg(e && e.code === 'permission-denied' ? 'Kein Zugriff (Konto oder Rolle prüfen).' : 'Speichern fehlgeschlagen.'); };

/* Was wird gezeigt? Offener Einsatz (vom Einsatzleiter vorgegeben), sonst der gewählte Anlass, sonst die Liste der Anlässe */
function ziel() {
  const E = X().einsatz();
  if (E) return { key: E.el_id || 'fw' + E.t, E, anl: null };
  const a = S.gewaehlt && S.anlList[S.gewaehlt];
  return a ? { key: 'zp' + S.gewaehlt, E: null, anl: { id: S.gewaehlt, ...a } } : { key: '', E: null, anl: null };
}
function verbinden() {
  const z = ziel(), c = X().cloud;
  if (z.key === S.key && (S.un.length || !c.user)) { S.E = z.E; S.anl = z.anl; return; }
  stop(); S.key = z.key; S.E = z.E; S.anl = z.anl;
  if (!S.key || !c.user || !c.F) return;
  const { F, fs } = c, k = S.key;
  if (S.E && S.E.el_id) S.un.push(F.onSnapshot(F.doc(fs, 'el_einsaetze', S.E.el_id), d => { if (k !== S.key) return; S.el = d.exists() ? d.data() : null; render(); }, () => {}));
  if (S.E) S.un.push(F.onSnapshot(F.doc(fs, 'journale', k), d => { if (k !== S.key) return; S.jr = d.exists() ? d.data() : null; render(); }, () => {}));
  if (S.E) S.un.push(F.onSnapshot(F.collection(fs, 'journale', k, 'pendenzen'), q => { if (k !== S.key) return; S.pend = q.docs.map(d => d.data()).filter(p => p && p.id); render(); }, () => {}));
  S.un.push(F.onSnapshot(F.collection(fs, 'journale', k, 'zeitplan'), q => { if (k !== S.key) return; S.fp = []; S.meta = {};
    q.docs.forEach(d => { if (d.id === 'meta') S.meta = d.data() || {}; else { const x = d.data(); if (x && x.t) S.fp.push(x); } }); render(); }, fail));
}
function anlWatch() {
  const c = X().cloud; if (S.anlUn || !c.user || !c.F) return;
  S.anlUn = c.F.onSnapshot(c.F.doc(c.fs, 'config', 'zeitplan'), d => { S.anlList = (d.exists() && d.data().anl) || {}; try { localStorage.setItem('zp-anl', JSON.stringify(S.anlList)); } catch (e) {} render(); }, () => {});
}
try { S.anlList = JSON.parse(localStorage.getItem('zp-anl')) || {}; } catch (e) {}
try { S.gewaehlt = sessionStorage.getItem('zp-gew') || ''; } catch (e) {}

/* ---------- Zeitraum ---------- */
const startVon = () => { const t = S.E ? S.E.t : S.anl ? S.anl.t : Date.now(); return Math.floor(t / H) * H; };   // volle Stunde vor dem Start
const stunden = () => Math.max(12, Math.min(14 * 24, Math.round(+S.meta.h || 12)));
const ort = () => { const d = window.FWPlattform ? FWPlattform.home([47.4702, 9.5935]) : [47.4702, 9.5935];
  const la = S.E && S.E.lat != null ? +S.E.lat : S.el && S.el.lat != null ? +S.el.lat : d[0], ln = S.E && S.E.lng != null ? +S.E.lng : S.el && S.el.lng != null ? +S.el.lng : d[1];
  return [isFinite(la) ? la : d[0], isFinite(ln) ? ln : d[1]]; };

/* ---------- Punkte sammeln ---------- */
function punkte(A, B) {
  const P = [], now = Date.now();
  const rein = t => t >= A && t <= B;
  // Rapporte
  for (const r of (S.el && Array.isArray(S.el.rap) ? S.el.rap : [])) if (r && r.t && rein(r.t))
    P.push({ z: 'rap', t: r.t, txt: r.art + (r.ort ? ' · ' + r.ort : ''), art: 'auto', q: 'rap', st: r.t + 15 * 60000 < now ? 'ok' : '', info: 'Aus dem Feld «Rapporte». Kommt zur Uhrzeit von selbst ins Journal.', ref: r });
  // Pendenzen mit Frist
  for (const p of S.pend) if (p.bis && rein(p.bis))
    P.push({ z: 'bes', t: p.bis, txt: p.txt + (p.wer ? ' (' + p.wer + ')' : ''), art: 'pend', st: p.done ? 'ok' : p.bis < now ? 'rot' : '', ref: p });
  // Nachaufgebot / Alarmstufe
  const auf = S.jr && S.jr.nach && S.jr.nach.auf || {};
  for (const a of Object.values(auf)) { if (!a || !a.t) continue;
    if (a.st === 'ab') { if (rein(a.t)) P.push({ z: 'mit', t: a.ta || a.t, txt: (a.name || 'Nachaufgebot') + ' abbestellt', art: 'auto', q: 'nach', st: 'weg' }); continue; }
    if (a.tv && rein(a.tv)) P.push({ z: 'mit', t: a.tv, txt: (a.name || 'Nachaufgebot') + ' vor Ort', art: 'auto', q: 'nach', st: 'ok' });
    else if (rein(a.t)) P.push({ z: 'mit', t: a.t, txt: (a.name || 'Nachaufgebot') + ' aufgeboten', art: 'auto', q: 'nach', st: '' }); }
  // eigene Fixpunkte
  for (const f of S.fp) if (rein(f.t)) { const k = katVon(f.kat);
    P.push({ z: k.z, t: f.t, txt: f.txt || k.n, art: 'fp', st: f.done ? 'ok' : f.t + FAELLIG < now ? 'rot' : f.t <= now ? 'gelb' : '', ref: f }); }
  return P.sort((a, b) => a.t - b.t);
}
// Schichten der Brandwache(n) dieses Einsatzes als Balken
function schichten(A, B) {
  if (!S.E) return [];
  const out = [];
  for (const [id, p] of Object.entries(X().plaene())) {
    if (p.geloescht || X().eidVon(p) !== S.key) continue;
    const E = p.eintraege || {};
    for (const s of SP.slots(p)) { if (s.b <= A || s.a >= B) continue;
      const n = Object.values(E).filter(e => e.slot === s.a && e.pos >= 1 && e.pos <= p.adf).length;
      out.push({ id, a: Math.max(s.a, A), b: Math.min(s.b, B), n, adf: p.adf, title: p.title, s }); }
  }
  return out;
}
// Lagebeurteilung im Führungsrhythmus: geplante Zeitpunkte ab der letzten Beurteilung
function rhythmus(A, B) {
  const r = S.el && S.el.rh; if (!r || !r.int) return null;
  const out = []; for (let t = (r.last || S.E.t) + r.int * 60000; t <= B && out.length < 400; t += r.int * 60000) if (t >= A) out.push(t);
  return { int: r.int, last: r.last, ts: out };
}

/* ---------- Zeichnen ---------- */
let lastSig = '';
function render() {
  const v = $('#vZeit'); if (!v || v.hidden || !X()) return;
  verbinden(); anlWatch();
  const kopf = $('#zKopf'), body = $('#zBody'), c = X().cloud;
  if (!S.key) { kopf.innerHTML = ''; body.innerHTML = listeHtml(); return; }
  const A = startVon(), h = stunden(), B = A + h * H, now = Date.now();
  const bez = S.E ? S.E.bez : S.anl.bez, start = S.E ? S.E.t : S.anl.t;
  kopf.innerHTML = `<div class="zk"><div><h2>${esc(bez)}</h2><span class="mute">${S.E ? 'Einsatz' : 'Anlass ohne Einsatz'} · Start ${dm(start)} ${hm(start)} · sichtbar ${h} Std. bis ${dm(B)} ${hm(B)}${zu() ? ' · <b>Einsatz geschlossen (nur ansehen)</b>' : ''}</span></div>
    <div class="btns">${mayEdit() ? '<button type="button" class="pri" id="zNeu">＋ Fixpunkt</button>' : ''}${mayEdit() || (!S.E && darf()) ? `<button type="button" id="zMehr" title="Zeitachse um 12 Stunden verlängern">＋ 12 Std.</button>` : ''}
    ${!S.E ? '<button type="button" id="zListe">← Alle Anlässe</button>' + (darf() && c.user ? '<button type="button" class="ghost" id="zAnlDel">Anlass löschen</button>' : '') : ''}</div></div>
    ${!c.user ? '<p class="zhin">Für die Zeitachse bitte anmelden (gleiches Konto wie auf der Startseite). <button type="button" id="zLogin">Anmelden</button></p>' : !darf() ? '<p class="zhin">Nur ansehen: Fixpunkte eintragen braucht das Recht «Zeitachse bearbeiten».</p>' : ''}`;
  const P = punkte(A, B), SL = schichten(A, B), RH = S.E ? rhythmus(A, B) : null, [la, ln] = ort();
  // Nacht: dunkle Streifen zwischen Sonnenunter- und -aufgang
  const nacht = [], sonnen = [];
  for (let d = A - 86400000; d <= B + 86400000; d += 86400000) { const s = sonne(d, la, ln), s2 = sonne(d + 86400000, la, ln); if (!s || !s2) continue;
    const a = Math.max(s.unter, A), b = Math.min(s2.auf, B); if (b > a) nacht.push([a, b]);
    if (s.unter >= A && s.unter <= B) sonnen.push({ t: s.unter, txt: 'Sonnenuntergang', sym: '☾' });
    if (s.auf >= A && s.auf <= B) sonnen.push({ t: s.auf, txt: 'Sonnenaufgang', sym: '☀' }); }
  const pct = t => ((t - A) / (B - A) * 100).toFixed(3) + '%';
  const W = Math.max(body.clientWidth - 170, h * 64);   // Breite der Zeitspur in px (iPad quer: 12 Std. ohne Scrollen)
  const pxMs = W / (B - A);
  // Stundenköpfe
  const stepH = h <= 24 ? 1 : h <= 48 ? 2 : 4;
  let kopfH = ''; for (let t = A; t <= B; t += H * stepH) { const d = new Date(t); kopfH += `<span class="zh" style="left:${pct(t)}">${d.getHours() === 0 || (t === A && d.getHours() < 22) ? `<small>${dm(t)}</small>` : ''}${pad(d.getHours())}</span>`; }
  const gitter = (() => { let g = ''; for (let t = A; t <= B; t += H) g += `<i style="left:${pct(t)}"></i>`; return g; })();
  const nachtHtml = nacht.map(([a, b]) => `<b class="zn" style="left:${pct(a)};width:${((b - a) / (B - A) * 100).toFixed(3)}%"></b>`).join('');
  const jetzt = now >= A && now <= B ? `<b class="zj" style="left:${pct(now)}"></b>` : '';
  // Punkte pro Zeile in Bahnen legen (damit sich Beschriftungen nicht überdecken)
  const chip = (p, i, b) => { const sym = p.art === 'pend' ? '◆' : p.q === 'nach' ? '▼' : p.q === 'rap' ? '▲' : '●';
    return `<button type="button" class="zp ${p.art}${p.st ? ' z-' + p.st : ''}" data-i="${i}" style="left:${pct(p.t)};top:${4 + b * 32}px" title="${esc(hm(p.t) + ' ' + p.txt)}"><em>${sym}</em><time>${hm(p.t)}</time> ${esc(p.txt)}</button>`; };
  const bahnen = L => { const ende = []; return L.map(p => { const x = (p.t - A) * pxMs, w = 60 + Math.min(p.txt.length, 34) * 7.2; let b = 0; while (ende[b] != null && ende[b] > x - 4) b++; ende[b] = x + w; return { p, b }; }); };
  const zeile = Z => {
    let inh = '', n = 1;
    if (Z.id === 'fue' && RH) inh += RH.ts.map(t => `<i class="zr" style="left:${pct(t)}" title="Lagebeurteilung ${hm(t)}"></i>`).join('') + (RH.ts.length ? `<span class="zrl" style="left:${pct(RH.ts[0])}">Lagebeurteilung alle ${RH.int} Min.</span>` : '');
    if (Z.id === 'abl') inh += SL.map(s => `<button type="button" class="zs${s.n >= s.adf ? ' voll' : ''}" data-plan="${esc(s.id)}" style="left:${pct(s.a)};width:${((s.b - s.a) / (B - A) * 100).toFixed(3)}%" title="${esc(s.title)} · ${hm(s.s.a)}–${hm(s.s.b)} · ${s.n}/${s.adf} besetzt">${hm(s.s.a)} · ${s.n}/${s.adf}</button>`).join('');
    if (Z.id === 'lic') inh += sonnen.map(s => `<span class="zsun" style="left:${pct(s.t)}" title="${s.txt} (berechnet aus dem Ort)">${s.sym} ${hm(s.t)}</span>`).join('');
    const L = bahnen(P.filter(p => p.z === Z.id));
    const off = (Z.id === 'fue' && RH && RH.ts.length) || (Z.id === 'abl' && SL.length) || (Z.id === 'lic' && sonnen.length) ? 1 : 0;
    for (const { p, b } of L) { inh += chip(p, P.indexOf(p), b + off); n = Math.max(n, b + off + 1); }
    return `<div class="zz" style="--n:${n}"><div class="zl">${esc(Z.n)}</div><div class="zt" style="width:${W}px">${gitter}${nachtHtml}${inh}${jetzt}</div></div>`;
  };
  const gruppe = (g, t) => `<div class="zg"><div class="zl">${t}</div><div class="zt" style="width:${W}px">${jetzt}</div></div>` + ZEILEN.filter(z => z.g === g).map(zeile).join('');
  const html = `<div class="zs-wrap" id="zWrap"><div class="zax"><div class="zz zkopf"><div class="zl">WAS</div><div class="zt" style="width:${W}px">${kopfH}${jetzt}</div></div>
    ${gruppe('i', 'Intern <small>Stab</small>')}${gruppe('e', 'Extern <small>Formationen, Partner</small>')}</div></div>
    <p class="mute zleg">▲ Rapport · ◆ Pendenz mit Frist · ▼ Nachaufgebot · ● Fixpunkt · <span class="zleg-n"></span> Nacht (Sonne berechnet aus dem ${S.E && (S.E.lat != null || (S.el && S.el.lat != null)) ? 'Einsatzort' : 'Startort der Feuerwehr'}) · rote Linie = jetzt.
    Gelb = fällig, rot = überfällig, grün = erledigt. Antippen für Details.${S.E ? ' <a href="#" id="zBw">＋ Brandwache planen</a>' : ''}</p>`;
  const sig = html;
  if (sig === lastSig) return; lastSig = sig;
  const w = $('#zWrap'), sx = w ? w.scrollLeft : null;
  body.innerHTML = html; body._P = P;
  const w2 = $('#zWrap');
  if (sx != null) w2.scrollLeft = sx;
  else if (now > A && now < B) w2.scrollLeft = Math.max(0, (now - A) * pxMs - w2.clientWidth / 3);   // «jetzt» ins Bild
}
function listeHtml() {
  const L = Object.entries(S.anlList).filter(([, a]) => a && a.bez).sort((a, b) => b[1].t - a[1].t), c = X().cloud;
  return `<div style="padding:0 16px 6px"><h2>Zeitachse</h2><p class="mute" style="margin:0 0 12px">Im Moment ist kein Einsatz offen. Sobald der Einsatzleiter einen Einsatz eröffnet, zeigt die Zeitachse diesen von selbst.
    Ohne Einsatz kann man hier einen Anlass planen, zum Beispiel einen Grossanlass.</p>
    ${!c.user ? '<p class="zhin">Bitte zuerst anmelden. <button type="button" id="zLogin">Anmelden</button></p>' : ''}
    <div class="dash">${darf() && c.user ? '<button type="button" class="tile new" id="zAnlNeu"><b>＋ Neuer Anlass</b><span class="mute">Bezeichnung, Ort und Startzeit</span></button>' : ''}
    ${L.map(([id, a]) => `<button type="button" class="tile" data-anl="${esc(id)}" style="border-color:#0f7b8a"><h3>${esc(a.bez)}</h3><span class="d">Start ${dm(a.t)} ${hm(a.t)}${a.ort ? ' · ' + esc(a.ort) : ''}</span></button>`).join('')}</div>
    ${!L.length ? '<p class="empty">Noch kein Anlass geplant.</p>' : ''}</div>`;
}

/* ---------- Bedienung ---------- */
document.addEventListener('click', e => {
  if (!e.target.closest('#vZeit') && !e.target.closest('#dZp') && !e.target.closest('#dZa')) return;
  const t = e.target;
  if (t.closest('#zLogin')) return X().needLogin(() => { lastSig = ''; render(); });
  if (t.closest('#zNeu')) return fpDialog(null);
  if (t.closest('#zMehr')) return mehr();
  if (t.closest('#zListe')) { S.gewaehlt = ''; try { sessionStorage.removeItem('zp-gew'); } catch (x) {} lastSig = ''; return render(); }
  if (t.closest('#zAnlNeu')) return anlDialog(null);
  if (t.closest('#zBw')) { e.preventDefault(); return dispatchEvent(new Event('sp-neu')); }
  const an = t.closest('[data-anl]'); if (an) { S.gewaehlt = an.dataset.anl; try { sessionStorage.setItem('zp-gew', S.gewaehlt); } catch (x) {} lastSig = ''; return render(); }
  const pl = t.closest('[data-plan]'); if (pl) return X().go('plan', pl.dataset.plan);
  const zp = t.closest('.zp[data-i]'); if (zp) { const P = $('#zBody')._P || []; return detail(P[+zp.dataset.i]); }
});
function mehr() {
  const c = X().cloud; if (!c.user) return X().needLogin(mehr);
  const h = stunden() + 12; S.meta = { ...S.meta, h };
  c.F.setDoc(c.F.doc(c.fs, 'journale', S.key, 'zeitplan', 'meta'), { h, upd: Date.now() }, { merge: true }).catch(fail);
  lastSig = ''; render(); X().msg(`Zeitachse zeigt jetzt ${h} Stunden.`);
}

/* Journal des Einsatzes (nicht bei Anlässen, nicht bei geschlossenem Einsatz) */
async function journal(id, text, t, src) {
  if (!S.E || zu() || !angemeldet()) return; const { F, fs } = X().cloud, jid = S.key, E = S.E;
  try {
    if (!S.jr) await F.setDoc(F.doc(fs, 'journale', jid), { title: E.bez, ort: E.adr || '', el: '', fu: '', start: E.t, end: null, closed: false, createdBy: X().who(), fw: 'fw-' + E.t }, { merge: true });
    await F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', id), { id, t, text, src: src || 'zeitplan', who: X().who(), dev: 'Zeit- und Schichtplanung', created: t });
  } catch (e) { fail(e); }
}
const fpRef = id => { const { F, fs } = X().cloud; return F.doc(fs, 'journale', S.key, 'zeitplan', id); };
const lab = f => { const k = katVon(f.kat); return f.txt && f.txt !== k.n ? `${k.n}: ${f.txt}` : k.n; };

/* Details eines Punkts */
function detail(p) {
  if (!p) return; const d = $('#dZa'), now = Date.now(), ed = mayEdit();
  let x = '', b = '';
  if (p.art === 'fp') { const f = p.ref;
    x = `<b>${esc(lab(f))}</b><br>geplant ${dm(f.t)} ${hm(f.t)}${f.by ? ' · eingetragen von ' + esc(f.by) : ''}` + (f.done ? `<br><b style="color:var(--ok)">✓ erledigt ${hm(f.done.t)}${f.done.by ? ' · ' + esc(f.done.by) : ''}</b>` : f.t <= now ? `<br><b style="color:${p.st === 'rot' ? 'var(--red)' : 'var(--or)'}">${p.st === 'rot' ? 'überfällig' : 'fällig'}</b>` : '');
    if (ed) b = (f.done ? '<button type="button" data-z="auf">Wieder offen</button>' : '<button type="button" class="ok" data-z="ok">✓ Erledigt</button>') + '<button type="button" data-z="edit">Ändern / Verschieben</button><button type="button" class="ghost" data-z="del">Löschen</button>';
  } else if (p.art === 'pend') { const q = p.ref;
    x = `<b>Pendenz: ${esc(q.txt)}</b>${q.wer ? '<br>Wer: ' + esc(q.wer) : ''}<br>Frist bis ${hm(q.bis)}${q.done ? `<br><b style="color:var(--ok)">✓ erledigt ${hm(q.done.t)}</b>` : q.bis < now ? '<br><b style="color:var(--red)">überfällig</b>' : ''}<br><span class="mute">Gleiche Pendenz wie im Einsatzleiter, im FU und im Journal.</span>`;
    if (ed) b = q.done ? '<button type="button" data-z="pauf">Wieder offen</button>' : '<button type="button" class="ok" data-z="pok">✓ Erledigt</button>';
  } else {
    x = `<b>${esc(p.txt)}</b><br>${dm(p.t)} ${hm(p.t)}<br><span class="mute">${p.q === 'rap' ? 'Aus dem Feld «Rapporte» (FU / Einsatzleiter). Kommt zur Uhrzeit von selbst ins Journal. Ändern dort.' : 'Aus der Alarmstufe / dem Nachaufgebot. Ändern dort.'}</span>`;
    b = p.q === 'rap' ? '<a class="btn" href="../fu/">FU öffnen</a>' : '<a class="btn" href="../alarmstufe/">Alarmstufe öffnen</a>';
  }
  d.querySelector('.za-x').innerHTML = x; d.querySelector('.za-b').innerHTML = b + '<button type="button" data-z="zu">Schliessen</button>';
  d._p = p; d.showModal();
}
$('#dZa').addEventListener('click', async e => {
  const a = e.target.closest('[data-z]'); if (!a) return; const d = $('#dZa'), p = d._p, z = a.dataset.z, c = X().cloud, now = Date.now();
  if (z === 'zu') return d.close();
  d.close(); if (!p) return;
  if (z === 'ok' || z === 'auf') { const f = p.ref, done = z === 'ok' ? { t: now, by: X().who() } : null;
    try { await c.F.setDoc(fpRef(f.id), { done, upd: now }, { merge: true }); } catch (x) { return fail(x); }
    if (done) { journal('zp-' + f.id, `${lab(f)} erledigt (geplant ${hm(f.t)})`, now); X().msg('Erledigt ✓'); }
    else journal('zp-' + f.id + '-w' + now, `${lab(f)} wieder offen (geplant ${hm(f.t)})`, now);
    return; }
  if (z === 'edit') return fpDialog(p.ref);
  if (z === 'del') return X().confirmBox('Fixpunkt löschen?', `«${lab(p.ref)}» um ${hm(p.ref.t)} von der Zeitachse entfernen?`, () => c.F.deleteDoc(fpRef(p.ref.id)).catch(fail), 'Löschen');
  if (z === 'pok' || z === 'pauf') { const q = p.ref, done = z === 'pok' ? { t: now, by: X().who() } : null;
    // gleich wie shared/fwpend.js: Pendenz abhaken + Journaleintrag «Pendenz erledigt: …»
    try { await c.F.setDoc(c.F.doc(c.fs, 'journale', S.key, 'pendenzen', q.id), { ...q, done, upd: now }); } catch (x) { return fail(x); }
    const l = q.txt + (q.wer ? ' (' + q.wer + ')' : '');
    journal('zpp-' + q.id + '-' + now, done ? `Pendenz erledigt: ${l}` : `Pendenz wieder offen: ${l}`, now, 'pendenz');
    if (done) X().msg('Erledigt ✓'); }
});

/* Fixpunkt eintragen / ändern */
const toLocal = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
let fpEdit = null;
function fpDialog(f) {
  if (!mayEdit()) return; fpEdit = f; const d = $('#dZp');
  d.querySelector('h2').textContent = f ? 'Fixpunkt ändern' : 'Neuer Fixpunkt';
  const kat = d.querySelector('[name=kat]');
  kat.innerHTML = `<optgroup label="Intern (Stab)">${KAT.filter(k => ZEILEN.find(z => z.id === k.z).g === 'i' && (!k.rap || (!f && S.E && S.E.el_id))).map(k => `<option value="${k.id}">${esc(k.n)}</option>`).join('')}</optgroup>
    <optgroup label="Extern (Formationen, Partner)">${KAT.filter(k => ZEILEN.find(z => z.id === k.z).g === 'e').map(k => `<option value="${k.id}">${esc(k.n)}</option>`).join('')}</optgroup>`;
  kat.value = f ? f.kat : 'ver';
  const t0 = f ? f.t : Math.ceil((Date.now() + 15 * 60000) / (15 * 60000)) * 15 * 60000;
  d.querySelector('[name=t]').value = toLocal(t0);
  d.querySelector('[name=txt]').value = f && f.txt !== katVon(f.kat).n ? f.txt : '';
  d.querySelector('.err').textContent = ''; katInfo(); d.showModal();
}
function katInfo() { const d = $('#dZp'), k = katVon(d.querySelector('[name=kat]').value);
  d.querySelector('.zp-info').textContent = k.rap ? 'Der Rapport kommt in die Rapport-Liste des Einsatzes (gleich wie im Feld «Rapporte») und zur Uhrzeit von selbst ins Journal.' : 'Zur Uhrzeit wird der Punkt gelb («fällig»). Mit «✓ Erledigt» kommt er ins Journal, mit der echten Uhrzeit.';
  d.querySelector('[name=txt]').placeholder = k.rap ? 'z. B. 1. Lagerapport' : 'z. B. ' + ({ ver: 'Nachtessen für 40 AdF', med: 'Medienorientierung beim KP', lic: 'Lichtmast aufstellen', mit: 'Zug 2 Nachbarwehr', abl: 'Atemschutz ablösen', mat: 'Schaummittel nachliefern', res: 'Reserve im Depot', grap: 'Rapport mit Polizei und Sanität' }[k.id] || 'Beschreibung'); }
$('#dZp').querySelector('[name=kat]').addEventListener('change', katInfo);
$('#dZp').querySelector('form').addEventListener('submit', async e => {
  e.preventDefault(); const d = $('#dZp'), c = X().cloud;
  if (e.submitter && e.submitter.value === 'x') { d.close(); return; }
  const kat = d.querySelector('[name=kat]').value, k = katVon(kat), t = new Date(d.querySelector('[name=t]').value).getTime(), txt = d.querySelector('[name=txt]').value.trim().slice(0, 160);
  if (!t) { d.querySelector('.err').textContent = 'Uhrzeit fehlt.'; return; }
  if (k.rap) {
    const rap = (S.el && Array.isArray(S.el.rap) ? S.el.rap : []).slice(); rap.push({ id: uid(), art: txt || 'Lagerapport', t, ort: '', by: X().who() });
    try { await c.F.setDoc(c.F.doc(c.fs, 'el_einsaetze', S.E.el_id), { rap }, { merge: true }); } catch (x) { return fail(x); }
    d.close(); X().msg('Rapport geplant.'); return;
  }
  const f = fpEdit ? { ...fpEdit, kat, t, txt: txt || k.n, upd: Date.now() } : { id: uid(), kat, t, txt: txt || k.n, by: X().who(), upd: Date.now(), done: null };
  if (fpEdit && fpEdit.t !== t && fpEdit.done == null) f.done = null;
  try { await c.F.setDoc(fpRef(f.id), f); } catch (x) { return fail(x); }
  d.close(); X().msg(fpEdit ? 'Fixpunkt geändert.' : 'Fixpunkt eingetragen.');
});

/* Anlass ohne Einsatz */
function anlDialog() { const d = $('#dZn'); d.querySelector('form').reset(); d.querySelector('[name=t]').value = toLocal(Math.ceil(Date.now() / H) * H); d.querySelector('.err').textContent = ''; d.showModal(); }
$('#dZn').querySelector('form').addEventListener('submit', async e => {
  e.preventDefault(); const d = $('#dZn'), c = X().cloud;
  if (e.submitter && e.submitter.value === 'x') { d.close(); return; }
  const bez = d.querySelector('[name=bez]').value.trim().slice(0, 120), ortT = d.querySelector('[name=ort]').value.trim().slice(0, 160), t = new Date(d.querySelector('[name=t]').value).getTime();
  if (!bez || !t) { d.querySelector('.err').textContent = 'Bezeichnung und Startzeit ausfüllen.'; return; }
  const id = uid();
  try { await c.F.setDoc(c.F.doc(c.fs, 'config', 'zeitplan'), { anl: { [id]: { bez, ort: ortT, t, upd: Date.now(), by: X().who() } } }, { merge: true }); } catch (x) { return fail(x); }
  d.close(); S.gewaehlt = id; try { sessionStorage.setItem('zp-gew', id); } catch (x) {} lastSig = ''; render();
});
// Anlass löschen (mit allen Fixpunkten)
document.addEventListener('click', e => { if (!e.target.closest('#zAnlDel')) return; const a = S.anl; if (!a) return;
  X().confirmBox('Anlass löschen?', `«${a.bez}» mit allen Fixpunkten löschen?`, async () => { const { F, fs } = X().cloud;
    try { for (const f of S.fp) await F.deleteDoc(fpRef(f.id)); await F.deleteDoc(F.doc(fs, 'journale', S.key, 'zeitplan', 'meta')).catch(() => {});
      await F.updateDoc(F.doc(fs, 'config', 'zeitplan'), { ['anl.' + a.id]: F.deleteField() }); } catch (x) { return fail(x); }
    S.gewaehlt = ''; try { sessionStorage.removeItem('zp-gew'); } catch (x) {} lastSig = ''; render(); }, 'Löschen'); });

/* ---------- Von aussen ---------- */
window.ZP = {
  init() {
    addEventListener('fw-einsatz', () => { lastSig = ''; render(); });
    addEventListener('storage', ev => { if (ev.key === 'fw-einsatz' || ev.key === 'fw-abschluss') { lastSig = ''; render(); } });
    addEventListener('resize', () => { clearTimeout(ZP._r); ZP._r = setTimeout(() => { lastSig = ''; render(); }, 200); });
    setInterval(() => render(), 30000);   // «jetzt»-Linie und fällig/überfällig nachführen
    // Verbindung kommt evtl. erst nach dem Öffnen
    X().initCloud().then(() => { const c = X().cloud; if (c.Au) c.Au.onAuthStateChanged(c.auth, () => { S.key = '__'; stop(); S.anlUn && S.anlUn(); S.anlUn = null; lastSig = ''; render(); }); }, () => {});
  },
  open() { lastSig = ''; render(); },
  render() { render(); },
  sonne
};
})();
