/* Personen aus Excel oder CSV importieren (Bastian 2026-12-29: «Bei den Einstellungen, Personen, will ich eine Importfunktion»).
   Die Datei wird nur auf diesem Gerät gelesen und nirgends hochgeladen oder gespeichert. Übernommen werden nur Grad, Name, Vorname und
   Mobilnummer, dazu die Gruppe der Liste; alle anderen Spalten (Adresse, Geburtsdatum …) bleiben draussen.
   Atemschutz-Nummern (Bastian 21:34: «sonst müssen jährlich die QR-Codes gewechselt werden»): wer bleibt, behält seine Nummer immer. Wer beim
   Jahresimport («ganze Mannschaft») fehlt, gibt sie frei; nach der Sperrfrist (Einstellung) bekommt sie ein neuer AdF mit Atemschutz.
   Ganz neue Nummern nur auf ausdrücklichen Wunsch. Aus der Datei kommt eine Nummer nur, wenn die Person noch keine hat (erster Import).
   Mehrere Listen auf einmal (Bastian 21:26: «Liste Maschinisten und Liste Offiziere … doppelte Namen, wo du vereinen musst»): jede Liste kann allen
   darin eine Funktion geben; wer in mehreren Listen steht, wird eine Person mit allen Funktionen. Funktionen kommen dazu, keine fällt weg.
   Regeln: gleiche Person = gleicher Vorname und Name (ü = ue, auch vertauscht). Ähnliche Namen nur auf Nachfrage. Leere Zellen löschen nichts, fehlende Personen bleiben in der Liste.
   FWPersImport.start(host): host = { personen(), tel() | null, sichern(neueListe, { id: nummer }, text), uid(), gruppen(), daten() } */
(function () {
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
const falt = s => norm(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'), key = p => falt(p.vorname) + '|' + falt(p.name), dreh = k => k.split('|').reverse().join('|'), $ = s => document.querySelector(s), MAX = 3000;
const FELD = { grad: 'Grad', name: 'Name', vorname: 'Vorname', voll: 'Name und Vorname in einer Spalte', tel: 'Mobilnummer', nr: 'Atemschutz-Nr. (nur beim ersten Import)' }, TXT = { ...FELD, nr: 'Atemschutz-Nr.', fkt: 'Gruppe' };
// Überschriften, die zu einem Feld gehören (ohne Umlaute, klein). Reihenfolge = Vorrang, z. B. Mobile vor Telefon privat
const KOPF = {
  vorname: ['vorname', 'rufname', 'vornamen'], name: ['name', 'nachname', 'familienname', 'zuname'],
  voll: ['name vorname', 'nachname vorname', 'name und vorname', 'vorname name', 'vorname und name', 'vorname nachname', 'adf', 'person', 'mitglied', 'vollstandiger name'],
  grad: ['grad', 'dienstgrad', 'rang'],
  nr: ['atemschutz nr', 'atemschutznummer', 'atemschutz nummer', 'as nr', 'asue nr', 'at nr', 'agt nr', 'pager nr atemschutz'],
  tel: ['mobile', 'mobil', 'handy', 'natel', 'mobiltelefon', 'handynummer', 'mobilnummer', 'mobile privat', 'tel mobile', 'tel mobil', 'telefon mobil', 'telefon mobile', 'mobile nummer', 'mobile nr', 'tel', 'telefon', 'telefonnummer', 'tel nr', 'telefon privat', 'tel p', 'telefon p'] };
const GRAD = { rekrut: 'Rekr', rekr: 'Rekr', soldat: 'Sdt', sdt: 'Sdt', gefreiter: 'Gfr', gefreite: 'Gfr', gfr: 'Gfr', korporal: 'Kpl', kpl: 'Kpl', wachtmeister: 'Wm', wm: 'Wm', feldweibel: 'Fw', fw: 'Fw', fourier: 'Four', four: 'Four', adjutant: 'Adj', adj: 'Adj', leutnant: 'Lt', lt: 'Lt', oberleutnant: 'Oblt', oblt: 'Oblt', hauptmann: 'Hptm', hptm: 'Hptm', major: 'Maj', maj: 'Maj' };

/* ---------- Dateien lesen → [{ name, rows: [[Text, …], …] }] ---------- */
const laden = src => new Promise((ok, no) => { if (window.JSZip) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Modul nicht geladen, bitte Internet prüfen.')); document.head.appendChild(s); });
const xml = t => new DOMParser().parseFromString(t, 'application/xml'), tags = (n, t) => [...n.getElementsByTagNameNS('*', t)];
const text = n => tags(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');   // rPh = Lautschrift
const spalte = ref => { let n = 0; for (const c of /^[A-Z]*/.exec(ref || '')[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const zahl = v => /^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(v) && Number.isFinite(+v) ? (Number.isInteger(+v) ? BigInt(+v).toString() : String(+v)) : v;   // 7.91234567E8 → 791234567
async function xlsx(buf) {
  await laden('../vendor/jszip/jszip.min.js'); let z; try { z = await window.JSZip.loadAsync(buf); } catch (e) { throw new Error('Die Datei lässt sich nicht lesen. Ist sie mit einem Passwort geschützt?'); }
  const hol = async p => { const f = z.file(p); return f ? xml(await f.async('string')) : null; }, wb = await hol('xl/workbook.xml'); if (!wb) throw new Error('Das ist keine Excel-Datei (.xlsx).');
  const rel = {}, rx = await hol('xl/_rels/workbook.xml.rels'); if (rx) tags(rx, 'Relationship').forEach(r => { const t = r.getAttribute('Target'); rel[r.getAttribute('Id')] = t.startsWith('/') ? t.slice(1) : 'xl/' + t; });
  const sx = await hol('xl/sharedStrings.xml'), SS = sx ? tags(sx, 'si').map(text) : [], out = [];
  for (const s of tags(wb, 'sheet')) { if ((s.getAttribute('state') || 'visible') !== 'visible') continue;
    const id = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'), d = await hol(rel[id] || ''); if (!d) continue; const rows = [];
    for (const r of tags(d, 'row')) { const Z = []; let i = -1;
      for (const c of tags(r, 'c')) { const ref = c.getAttribute('r'); i = ref ? spalte(ref) : i + 1; if (i > 200) break; const t = c.getAttribute('t'), v = tags(c, 'v')[0]; const w = t === 'inlineStr' ? text(c) : !v ? '' : t === 's' ? SS[+v.textContent] || '' : t === 'e' ? '' : t === 'str' ? v.textContent : zahl(v.textContent); Z[i] = w.replace(/\s+/g, ' ').trim(); }
      rows.push(Array.from(Z, x => x || '')); }
    out.push({ name: s.getAttribute('name') || 'Tabelle', rows }); }
  return out;
}
function csv(buf) {
  const b = new Uint8Array(buf); let t; if (b[0] === 0xFF && b[1] === 0xFE) t = new TextDecoder('utf-16le').decode(b); else { try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); } }
  t = t.replace(/^\uFEFF/, ''); let sep = (/^sep=(.)\r?\n/i.exec(t) || [])[1]; if (sep) t = t.replace(/^sep=.\r?\n/i, '');
  else { const k = t.split(/\r?\n/).slice(0, 15).join('\n'); sep = [';', '\t', ','].map(c => [c, k.split(c).length]).sort((a, x) => x[1] - a[1])[0][0]; }
  const rows = []; let r = [], f = '', q = false; const zu = () => { r.push(f.replace(/\s+/g, ' ').trim()); f = ''; };
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"' && !f.trim()) { q = true; f = ''; } else if (c === sep) zu(); else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; zu(); rows.push(r); r = []; } else f += c; }
  if (f || r.length) { zu(); rows.push(r); }
  return [{ name: 'CSV', rows }];
}
async function lesen(file) {
  if (file.size > 10e6) throw new Error('Die Datei ist zu gross (höchstens 10 MB).');
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (b[0] === 0xD0 && b[1] === 0xCF) throw new Error('Altes Excel-Format oder mit Passwort geschützt. Bitte in Excel mit «Speichern unter» als .xlsx ohne Passwort speichern.');
  const L = (b[0] === 0x50 && b[1] === 0x4B ? await xlsx(buf) : csv(buf)).map(s => ({ ...s, rows: s.rows.filter(r => r.some(Boolean)) })).filter(s => s.rows.length);
  if (!L.length) throw new Error('In der Datei steht nichts.'); if (L.every(s => s.rows.length > MAX)) throw new Error(`Mehr als ${MAX} Zeilen. Bitte nur die Mannschaftsliste importieren.`);
  return L.filter(s => s.rows.length <= MAX);
}

/* ---------- Spalten erkennen und Zeilen in Personen umwandeln ---------- */
function spalten(rows) {
  let best = { n: 0, kopf: -1, map: {} };
  rows.slice(0, 25).forEach((r, i) => { const map = {}, N = r.map(norm); for (const f of Object.keys(KOPF)) for (const w of KOPF[f]) { const c = N.indexOf(w); if (c >= 0 && !Object.values(map).includes(c)) { map[f] = c; break; } }
    if (map.name !== undefined && map.vorname !== undefined) delete map.voll; else if (map.voll !== undefined) { delete map.name; delete map.vorname; } else if (map.name !== undefined) { map.voll = map.name; delete map.name; }
    const n = Object.keys(map).length; if (n > best.n && (map.voll !== undefined || map.name !== undefined)) best = { n, kopf: i, map, vorn: map.voll !== undefined && /^vorname/.test(N[map.voll]) }; });
  return best;
}
function teilen(s, vorn) { if (s.includes(',')) { const [a, ...b] = s.split(','); return { name: a.trim(), vorname: b.join(',').trim() }; }
  const w = s.split(' ').filter(Boolean); if (w.length < 2) return { name: s, vorname: '' }; return vorn ? { vorname: w[0], name: w.slice(1).join(' ') } : { vorname: w[w.length - 1], name: w.slice(0, -1).join(' ') }; }
function nummer(v) { let x = String(v || '').split(/[;,|]|\s\/\s/)[0].trim(); const d = x.replace(/\D/g, ''); if (/^[1-9]\d{8}$/.test(d) && !x.startsWith('+')) x = '0' + d; else if (/^41[1-9]\d{8}$/.test(d)) x = '+' + d; return FWTel.norm(x); }   // Excel verschluckt die vorderste 0
const teile = s => String(s || '').split(/\s*[,;]\s*/).map(x => x.trim()).filter(Boolean);
const dazu = (alt, neu) => { const A = teile(alt), da = new Set(A.map(norm)); neu.forEach(f => { if (!da.has(norm(f))) { da.add(norm(f)); A.push(f); } }); return A.join(', '); };
/* Gruppe (Übertitel, Einstellungen › Personen › Gruppen) aus einem Text erkennen: Dateiname, Tabellenblatt, Zwischentitel, Spaltentitel.
   «Liste Maschinisten» → Maschinist, «ADL Maschinisten» → ADL-Pilot, «AS» → AdF mit Atemschutz. Die genauste Gruppe gewinnt. */
const wort = t => norm(t).replace(/atemschutz(gerate)?(trager)?/g, 'as ').replace(/\basu\b/g, 'as').replace(/fuhrungsunterst[a-z]*/g, 'fu').replace(/\bkdo\b/g, 'kommando').replace(/\b(adl|autodrehleiter|drehleiter)[ ]?(maschinist|pilot|fahrer)[a-z]*/g, 'adl pilot').split(' ').filter(Boolean).map(w => w.length > 5 ? w.replace(/(innen|in|er|en|e|n|s)$/, '') : w);
const NEBEN = new Set(['adf', 'mit', 'list', 'liste', 'gruppe', 'grupp', 'total', 'mannschaft', 'der', 'die', 'und', 'feuerwehr', 'fw', 'rtl']);
const kern = g => { const w = wort(g), k = w.filter(x => x !== 'adf' && x !== 'mit'); return k.length ? k : w; };
function raten(t, ganz) {
  const T = wort(t); let best = '', bn = 0;
  for (const g of H ? H.gruppen() : []) { const K = kern(g); if (!K.every(k => T.some(x => x === k || (k.length > 5 && x.startsWith(k))))) continue;
    if (ganz && T.some(x => !K.some(k => x === k || (k.length > 5 && x.startsWith(k))) && !NEBEN.has(x) && !/^\d+$/.test(x))) continue;
    const n = K.length * 100 + K.join('').length; if (n > bn) { bn = n; best = g; } }
  return best;
}
const folge = L => { const G = H ? H.gruppen().map(norm) : [], i = f => { const n = G.indexOf(norm(f)); return n < 0 ? 99 : n; }; return [...L].sort((a, b) => i(a) - i(b)); };
const JA = /^(x+|ja|j|1|wahr|true|✓|✔|●|•)$/i;
const titelZeile = r => { const F = r.filter(Boolean); return F.length === 1 ? raten(F[0], true) : ''; };
// Spalten mit einem Gruppennamen als Titel und «x» in der Zelle
const kreuze = (rows, W) => W.kopf < 0 ? [] : rows[W.kopf].map((t, c) => [c, Object.values(W.map).includes(c) ? '' : raten(t, true)]).filter(x => x[1]);
const erkannt = b => [...new Set([...b.rows.map(titelZeile), ...kreuze(b.rows, b.W).map(x => x[1])].filter(Boolean))];
/* Frei gewordene Nummern: Grunddaten asFrei = [{ nr, seit, von }], asSperre = Monate (0 = keine Sperre, Vorgabe 6).
   Frei ab dem Monatsersten, damit ein Import, der etwas früher als im Vorjahr läuft, die Nummer trotzdem bekommt. */
const sperre = d => d && Number.isFinite(d.asSperre) ? d.asSperre : 6, freiAb = (seit, m) => { if (!m) return 0; const x = new Date(seit); return new Date(x.getFullYear(), x.getMonth() + m, 1).getTime(); };
const datum = t => { const x = new Date(t); return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`; };
const istAs = f => teile(f).some(x => /atemschutz|^adf as$/.test(norm(x))), nCmp = (a, b) => String(a).localeCompare(String(b), 'de', { numeric: true });
/* Vielleicht dieselbe Person: gleicher Name und ein Vorname steckt im anderen (Hans / Hans Peter), oder ein einziger Buchstabe anders */
function fast(a, b) {
  if (a === b) return false; const [va, na] = a.split('|'), [vb, nb] = b.split('|');
  if (na === nb) { const A = va.split(' '), Z = vb.split(' '), [k, l] = A.length < Z.length ? [A, Z] : [Z, A]; if (k.length < l.length && k.every(w => l.includes(w))) return true; }
  if (Math.abs(a.length - b.length) > 1 || a.length < 9) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; } return x - i < 1 && y - i < 1;
}
/* LL = Listen { titel, rows, W, fkt }; gl = Map «diese Schreibweise» → «gehört zu» (vom Benutzer bestätigt) */
function abgleich(LL, alt, tel, gl, O) {
  O = O || {}; const muster = alt.filter(p => p.muster);
  const da = new Map(), raus = [], M = new Map(); let doppelt = 0; alt.forEach(p => { const k = key(p); da.set(k, da.has(k) ? null : p); });
  const heim = k => { for (let n = 0; gl && gl.has(k) && n < 9; n++) k = gl.get(k); return k; };
  for (const { titel, rows, W, fkt } of LL) { if (!bereit(W)) continue; const G2 = teile(fkt);
    let ab = ''; const KR = kreuze(rows, W), kz = W.kopf >= 0 ? rows[W.kopf].join('|') : null;
    rows.forEach((r, i) => { const tz = titelZeile(r); if (tz) { ab = tz; return; } if (i <= W.kopf || r.join('|') === kz) return; const g = f => W.map[f] === undefined ? '' : (r[W.map[f]] || ''), n = W.map.voll !== undefined ? teilen(g('voll'), W.vorn) : { name: g('name'), vorname: g('vorname') };
      if (!n.name && !n.vorname) return; n.name = n.name.replace(/^(.+?),\s*(von|vom|van|de|del|della|di|da|zu|zur|von der|van der)$/i, '$2 $1'); const wer = [n.name, n.vorname].filter(Boolean).join(' '), wo = LL.length > 1 ? ` (${titel})` : ''; if (!n.name || !n.vorname) return raus.push(`${wer}${wo}: Vorname oder Name fehlt`);
      const o = { vorname: n.vorname.slice(0, 60), name: n.name.slice(0, 60) }; let k = key(o); const eig = k; k = heim(k); if (!M.has(k) && !da.has(k) && (M.has(dreh(k)) || da.has(dreh(k)))) k = dreh(k);   // Name und Vorname vertauscht
      if (da.get(k) === null) return raus.push(`${wer}${wo}: gibt es in der App mehrmals, bitte dort von Hand ändern`);
      let e = M.get(k); if (e) doppelt++; else M.set(k, e = { k, neuN: o, exakt: false, o: da.get(k) ? { vorname: da.get(k).vorname, name: da.get(k).name } : o, von: new Set(), auch: new Set(), v: { grad: [], nr: [], tel: [] }, fkt: [], hin: [] });
      if (eig === k || dreh(eig) === k) e.exakt = true; else if (gl.has(eig)) e.neuN = o; e.von.add(titel); if (eig !== k && norm(wer) !== norm(e.o.name + ' ' + e.o.vorname)) e.auch.add(wer); const R = g('grad'), dz = (f, w) => { if (w && !e.v[f].includes(w)) e.v[f].push(w); };
      dz('grad', GRAD[norm(R)] || R.slice(0, 20)); dz('nr', g('nr').slice(0, 20)); [...G2, ab, ...KR.filter(([c]) => JA.test(r[c] || '')).map(x => x[1])].filter(Boolean).forEach(f => { if (!e.fkt.some(x => norm(x) === norm(f))) e.fkt.push(f.slice(0, 40)); });
      const roh = g('tel'); if (roh) { const T = nummer(roh); if (T) dz('tel', T); else e.hin.push(`Telefon «${roh.slice(0, 30)}» stimmt nicht, wird nicht übernommen`); } }); }
  // Wer fehlt in der ganzen Mannschaft? → ausgetreten, ausser man behält ihn
  const fehlt = alt.filter(p => !p.muster && !M.has(key(p))), weg = O.ganz ? fehlt.filter(p => !O.behalten.has(p.id)) : [], wegId = new Set(weg.map(p => p.id));
  const bleibt = alt.filter(p => !p.muster && !wegId.has(p.id)), nrs = new Map(bleibt.filter(p => p.nr).map(p => [String(p.nr), key(p)])), m = sperre(O.d), jetzt = Date.now();
  const lager = new Map(((O.d && O.d.asFrei) || []).map(x => [String(x.nr), x])); weg.filter(p => p.nr).forEach(p => lager.set(String(p.nr), { nr: String(p.nr), seit: jetzt, von: `${p.name} ${p.vorname}` })); nrs.forEach((_, n) => lager.delete(n));
  const gesperrt = x => freiAb(x.seit, m) > jetzt, kF = v => falt(v), out = [], brauch = [];
  for (const e of M.values()) { const x = da.get(e.k), ae = [], hin = [...new Set(e.hin)]; for (const f of ['grad', 'tel']) if (e.v[f].length > 1) hin.push(`${TXT[f]} in den Listen verschieden: ${e.v[f].map(w => f === 'tel' ? FWTel.fmt(w) : w).join(' / ')}. Es gilt der erste Wert.`);
    let T = e.v.tel[0] || ''; if (T && !tel) { T = ''; hin.push('Mobilnummer noch nicht geladen, wird nicht übernommen'); }
    // Vom Benutzer bestätigte gleiche Person mit neuem Namen (z. B. Heirat): Name aus der Liste übernehmen
    if (x && !e.exakt) for (const f of ['name', 'vorname']) if (e.neuN[f] !== x[f]) ae.push([f, x[f], e.neuN[f]]);
    const grad = e.v.grad[0] || '', fkt = dazu(x && x.fkt, folge(e.fkt)), z = { k: e.k, o: e.o, x, ae, hin, von: [...e.von], auch: [...e.auch], tel: T };
    if (grad && grad !== (x && x.grad || '')) ae.push(['grad', x && x.grad || '', grad]); if (fkt && fkt !== (x && x.fkt || '')) ae.push(['fkt', x && x.fkt || '', fkt]);
    if (T && T !== FWTel.norm(x && tel && tel[x.id])) ae.push(['tel', x && tel && tel[x.id] ? FWTel.fmt(tel[x.id]) : '', FWTel.fmt(T)]);
    const dn = e.v.nr[0] || ''; if (x && x.nr) { if (dn && dn !== String(x.nr)) hin.push(`Behält die Nr. ${x.nr} (in der Datei steht ${dn})`); } else brauch.push([z, dn, istAs(fkt)]);
    out.push(z); }
  // Nummern vergeben: 1. aus der Datei (erster Import), 2. eigene frühere Nummer (Wiedereintritt), 3. frei gewordene, 4. neue nur auf Wunsch
  const an = z => !O.aus.has(z.k), gib = (z, n, wie) => { nrs.set(n, z.k); lager.delete(n); z.ae.push(['nr', '', n]); z.wie = wie; }; let ohne = [], neuN = 0;
  brauch.sort(([a], [b]) => (a.o.name + ' ' + a.o.vorname).localeCompare(b.o.name + ' ' + b.o.vorname, 'de'));
  let R1 = brauch.filter(([z, dn]) => { if (!dn || !an(z)) return true; const L = lager.get(dn); if (nrs.has(dn)) { z.hin.push(`Atemschutz-Nr. ${dn} aus der Datei ist schon vergeben, wird nicht übernommen`); return true; } if (L && gesperrt(L) && kF(L.von) !== kF(`${z.o.name} ${z.o.vorname}`)) { z.hin.push(`Atemschutz-Nr. ${dn} aus der Datei ist gesperrt bis ${datum(freiAb(L.seit, m))}`); return true; } gib(z, dn, 'aus der Datei'); return false; });
  R1 = R1.filter(([z, , as]) => as && an(z)); R1 = R1.filter(([z]) => { const L = [...lager.values()].find(x => kF(x.von) === kF(`${z.o.name} ${z.o.vorname}`)); if (!L) return true; gib(z, String(L.nr), 'seine frühere Nummer'); return false; });
  const frei = [...lager.values()].filter(x => !gesperrt(x)).map(x => [String(x.nr), x.von]).sort((a, b) => nCmp(a[0], b[0]));
  R1 = R1.filter(([z]) => { const f = frei.shift(); if (!f) return true; gib(z, f[0], f[1] ? `frei von ${f[1]}` : 'frei geworden'); return false; });
  let naechste = Math.max(0, ...[...nrs.keys(), ...lager.keys()].map(n => /^\d+$/.test(n) ? +n : 0)) + 1; if (naechste === 1) naechste = O.d && O.d.asStart || 101; const ersteNeue = naechste;
  if (O.neu) R1 = R1.filter(([z]) => { gib(z, String(naechste++), 'neue Nummer'); neuN++; return false; }); ohne = R1.map(x => x[0]);
  out.forEach(z => { z.art = !z.x ? 'neu' : z.ae.length || O.aus.has(z.k) ? 'ae' : 'gl'; });
  // ähnliche Namen: nur für neue Personen fragen, verglichen mit der App und den anderen Zeilen
  const alle = [...alt.map(p => [key(p), `${p.name} ${p.vorname}`]), ...out.map(x => [x.k, `${x.o.name} ${x.o.vorname}`])];
  const gefragt = new Set(); for (const x of out) if (x.art === 'neu') { const vn = x.k.split('|')[0], heirat = fehlt.find(p => falt(p.vorname) === vn && x.tel && tel && FWTel.norm(tel[p.id]) === x.tel);   // gleicher Vorname und gleiche Mobilnummer
    const t = heirat ? [key(heirat), `${heirat.name} ${heirat.vorname}`] : alle.find(([k]) => fast(x.k, k) && !gefragt.has(k)); if (t) { x.sim = { k: t[0], n: t[1] }; gefragt.add(x.k); } }
  out.sort((a, b) => (a.o.name + ' ' + a.o.vorname).localeCompare(b.o.name + ' ' + b.o.vorname, 'de'));
  return { out, raus, doppelt, fehlt: fehlt.sort((a, b) => (a.name + ' ' + a.vorname).localeCompare(b.name + ' ' + b.vorname, 'de')), weg, lager: [...lager.values()], ohne, neuN, ersteNeue, vergeben: nrs, muster, zu: [...lager.values()].filter(gesperrt).length };
}
const bereit = W => !!W && (W.map.voll !== undefined || (W.map.name !== undefined && W.map.vorname !== undefined));

/* ---------- Fenster ---------- */
let H = null, B = [], R = null, aus = new Set(), gl = new Map(), OP = null, dlg = null;   // B = Listen { titel, rows, W, fkt, an }
const buchst = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
async function dateien(L) {
  const er = []; $('#impE').textContent = '';
  for (const f of L) { try { const S = await lesen(f), stamm = f.name.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, ''); B = B.filter(x => x.datei !== f.name);
    S.forEach(s => { const W = spalten(s.rows), gen = /^(tabelle|sheet|blatt|feuil|csv)\s*\d*$/i.test(s.name); B.push({ datei: f.name, titel: S.length === 1 ? stamm : `${stamm} › ${s.name}`, rows: s.rows, W, an: S.length === 1 || W.n > 0, fkt: raten(gen ? '' : s.name) || (S.length === 1 ? raten(stamm) : '') }); }); }
    catch (x) { er.push(`${f.name}: ${x.message || 'lässt sich nicht lesen.'}`); } }
  if (B.length) zeigen(); $('#impE').textContent = er.join(' ');
}
function bauen() {
  if (dlg) return; const st = document.createElement('style');
  st.textContent = `#dImp{width:min(780px,96vw);max-height:94vh;overflow:auto;padding:18px 20px;box-sizing:border-box}#dImp .ziel{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:4px 12px}#dImp .ziel label{margin:0}#dImp ul{list-style:none;margin:8px 0;padding:0;max-height:38vh;overflow:auto;border:1px solid var(--line,#ddd);border-radius:10px}
#dImp li{border-bottom:1px solid var(--line,#ddd)}#dImp li:last-child{border:0}#dImp li label{display:flex;gap:10px;align-items:flex-start;padding:8px 12px;margin:0;cursor:pointer;font-weight:400}#dImp input[type=checkbox]{width:22px;height:22px;flex:none;margin:1px 0 0;min-height:0}#dImp li span{flex:1;min-width:0;overflow-wrap:anywhere}#dImp li small{display:block;color:var(--mute,#5b6166)}#dImp li small.w{color:var(--red,#c8102e)}
#dImp li em{font-style:normal;font-weight:700;font-size:12.5px;border-radius:999px;padding:2px 9px;flex:none;background:#dff1e4;color:#14532d}#dImp li em.ae{background:#fff0c2;color:#5c4300}#dImp .sum{font-weight:700;margin:12px 0 0}#dImp details{margin:6px 0 0}#dImp .fr{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:0 12px 10px 44px;font-size:14.5px}#dImp .fr button{min-height:38px}
#dImp .li{border:1px solid var(--line,#ddd);border-radius:10px;padding:10px 12px;margin:8px 0 0}#dImp .li.aus{opacity:.6}#dImp .li>label.k{display:flex;gap:10px;align-items:center;margin:0;overflow-wrap:anywhere}#dImp .li>label.k small{font-weight:400}#dImp .li label.g{margin:6px 0 0}`;
  document.head.appendChild(st); dlg = document.createElement('dialog'); dlg.id = 'dImp'; dlg.innerHTML = `<h2 style="margin-top:0">Personen importieren</h2><div id="impI"></div><p class="err" id="impE" role="status"></p><div class="bar" style="justify-content:flex-end"><button type="button" id="impX">Abbrechen</button><button type="button" class="pri" id="impOk" hidden>Übernehmen</button></div><input type="file" id="impF" multiple accept=".xlsx,.xlsm,.xls,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>`;
  document.body.appendChild(dlg); $('#impX').onclick = () => dlg.close(); dlg.addEventListener('close', () => { B = []; R = null; aus.clear(); gl.clear(); OP = null; $('#impI').innerHTML = ''; });   // Daten der Datei nicht behalten
  $('#impF').onchange = async e => { const L = [...e.target.files]; e.target.value = ''; if (L.length) await dateien(L); };
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; if (a === 'datei') $('#impF').click(); if (a === 'alle') { aus = new Set(b.dataset.v === '1' ? [] : R.out.filter(x => x.art !== 'gl').map(x => x.k)); liste(); }
    if (a === 'eins') { gl.set(b.dataset.k, b.dataset.z); liste(); } if (a === 'trenn') { for (const [k, z] of [...gl]) if (z === b.dataset.k) gl.delete(k); liste(); } });
  dlg.addEventListener('change', e => { const t = e.target, b = B[+(t.closest('[data-l]') || { dataset: {} }).dataset.l], W = b && b.W;
    if (t.dataset.k) { t.checked ? aus.delete(t.dataset.k) : aus.add(t.dataset.k); return liste(); } if (t.dataset.w) { t.checked ? OP.behalten.delete(t.dataset.w) : OP.behalten.add(t.dataset.w); return liste(); } if (t.dataset.o) { OP[t.dataset.o] = t.checked; return liste(); } if (!b) return;
    if (t.dataset.f) { const f = t.dataset.f; if (t.value === '') delete W.map[f]; else { W.map[f] = +t.value; if (f === 'voll') { delete W.map.name; delete W.map.vorname; } if (f === 'name' || f === 'vorname') delete W.map.voll; } b.auf = true; }
    else if (t.dataset.s === 'an') b.an = t.checked; else if (t.dataset.s === 'vorn') W.vorn = t.checked; else if (t.dataset.s === 'kopf') W.kopf = t.checked ? 0 : -1; else if (t.dataset.s === 'fkt') { b.fkt = t.value.trim(); return liste(); } zeigen(); });
  $('#impOk').onclick = fertig;
}
function anfang() { $('#impI').innerHTML = `<p>Wähle eine oder mehrere Listen als Excel (.xlsx) oder CSV, zum Beispiel die Mannschaftsliste und dazu die Listen der Maschinisten und Offiziere. Pro Liste wählst du die Gruppe. Gespeichert wird erst mit «Übernehmen».</p><p class="info">Wer in mehreren Listen steht, wird zu einer Person mit allen Gruppen. Es braucht nur Grad, Name, Vorname und Mobilnummer. Die Atemschutz-Nummern verwaltet die App. Andere Spalten wie Adresse oder Geburtsdatum werden ignoriert. Die Dateien bleiben auf diesem Gerät.</p><button type="button" class="pri" data-a="datei">Dateien wählen …</button>`; $('#impOk').hidden = true; $('#impE').textContent = ''; }
function zeigen() {
  const einer = (b, i) => { const { rows, W } = b, k = W.kopf >= 0 ? rows[W.kopf] : [], nC = Math.min(60, Math.max(...rows.slice(0, 200).map(r => r.length))), bsp = c => { const r = rows.slice(W.kopf + 1).find(x => x[c]); return r ? r[c] : ''; };
    const opt = f => `<option value="">nicht importieren</option>` + Array.from({ length: nC }, (_, c) => { const t = k[c] || bsp(c); return t ? `<option value="${c}"${W.map[f] === c ? ' selected' : ''}>${buchst(c)}: ${esc(t.slice(0, 40))}</option>` : ''; }).join('');
    return `<div class="li${b.an ? '' : ' aus'}" data-l="${i}"><label class="k"><input type="checkbox" data-s="an"${b.an ? ' checked' : ''}><span>${esc(b.titel)} <small>${rows.length - W.kopf - 1} Zeilen</small></span></label>${!b.an ? '' : `
      ${(e => e.length ? `<p class="mute" style="margin:6px 0 0">Übertitel in der Liste erkannt: <b>${e.map(esc).join(', ')}</b></p>` : '')(erkannt(b))}
      <label class="g">Alle in dieser Liste gehören zur Gruppe<select data-s="fkt"><option value="">keine</option>${H.gruppen().map(g => `<option${g === b.fkt ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <details${b.auf || !bereit(W) ? ' open' : ''}><summary>Spalten zuordnen${bereit(W) ? '' : ': <b style="color:var(--red,#c8102e)">Name und Vorname wählen</b>'}</summary><div class="ziel">${Object.keys(FELD).map(f => `<label>${FELD[f]}<select data-f="${f}">${opt(f)}</select></label>`).join('')}</div>
      ${W.map.voll !== undefined ? `<label class="k" style="display:flex;gap:8px;margin:6px 0"><input type="checkbox" data-s="vorn"${W.vorn ? ' checked' : ''}>Der Vorname steht vor dem Namen</label>` : ''}${W.kopf <= 0 ? `<label class="k" style="display:flex;gap:8px;margin:6px 0"><input type="checkbox" data-s="kopf"${W.kopf === 0 ? ' checked' : ''}>Die erste Zeile ist die Titelzeile</label>` : ''}</details>`}</div>`; };
  $('#impI').innerHTML = `${B.map(einer).join('')}<div class="bar" style="margin-top:8px"><button type="button" data-a="datei">+ Weitere Liste …</button></div><div id="impL"></div>`; liste();
}
const listen = () => B.filter(b => b.an);
function liste() {
  const LL = listen(); $('#impE').textContent = ''; if (!LL.some(b => bereit(b.W))) { R = null; $('#impL').innerHTML = ''; $('#impOk').hidden = true; return; }
  const ul0 = $('#impL ul.pl'), sc = ul0 ? ul0.scrollTop : 0; R = rechnen(); const Z = a => R.out.filter(x => x.art === a).length, L = R.out.filter(x => x.art !== 'gl' || x.hin.length), viele = LL.length > 1, hak = (o, t) => `<label class="k" style="display:flex;gap:10px;align-items:center;margin:10px 0 0;font-weight:600"><input type="checkbox" data-o="${o}"${OP[o] ? ' checked' : ''}>${t}</label>`;
  const N = R.out.filter(x => x.wie && !aus.has(x.k)), zuViel = R.weg.length > 5 && R.weg.length > .3 * (H.personen().length - R.muster.length);
  const nM = H.personen().filter(p => p.muster).length;
  $('#impL').innerHTML = `${nM ? hak('mweg', `Die ${nM} Musterpersonen entfernen`) : ''}${hak('ganz', 'Das ist die ganze Mannschaft (jährlicher Import)')}
    ${!R.fehlt.length ? '' : !OP.ganz ? `<p class="mute" style="margin:2px 0">${R.fehlt.length === 1 ? '1 Person aus der App steht' : R.fehlt.length + ' Personen aus der App stehen'} in keiner Liste. Solange das Häkchen fehlt, bleiben alle.</p>`
    : `<p class="sum">Nicht mehr auf der Liste: ${R.fehlt.length}</p>${zuViel ? '<p class="err" style="margin:2px 0">Das sind sehr viele. Ist die Liste wirklich vollständig?</p>' : ''}<p class="mute" style="margin:2px 0">Mit Häkchen wird die Person aus der App entfernt und ihre Nummer frei. Häkchen weg = behalten.</p><ul>${R.fehlt.map(p => `<li><label><input type="checkbox" data-w="${esc(p.id)}"${OP.behalten.has(p.id) ? '' : ' checked'}><span><b>${esc(p.name)} ${esc(p.vorname)}</b><small>${esc([p.grad, p.fkt].filter(Boolean).join(' · '))}</small></span>${p.nr ? `<em class="ae">Nr. ${esc(p.nr)}${OP.behalten.has(p.id) ? '' : ' wird frei'}</em>` : ''}</label></li>`).join('')}</ul>`}
    <p class="sum">Atemschutz-Nummern</p><p class="mute" style="margin:2px 0">${H.personen().filter(p => p.nr && !p.muster).length - R.weg.filter(p => p.nr).length} behalten ihre Nummer · ${N.length} neu zugeteilt${R.zu ? ` · ${R.zu} noch gesperrt` : ''}${R.ohne.length ? ` · <b>${R.ohne.length} ohne Nummer</b>` : ''}</p>
    ${R.ohne.length || OP.neu ? hak('neu', `Für die übrigen ${R.ohne.length || R.neuN} neue Nummern anlegen (ab ${R.ersteNeue})`) : ''}${R.ohne.length ? `<p class="mute" style="margin:2px 0">Ohne Nummer bleiben: ${R.ohne.map(x => esc(x.o.name + ' ' + x.o.vorname)).join(', ')}. Sie bekommen eine, sobald eine frei wird.</p>` : ''}
    <p class="sum">${Z('neu')} neu · ${Z('ae')} geändert · ${Z('gl')} unverändert${R.doppelt ? ` · ${R.doppelt} ${R.doppelt === 1 ? 'doppelter Eintrag' : 'doppelte Einträge'} vereint` : ''}${R.raus.length ? ` · ${R.raus.length} ausgelassen` : ''}</p>
    ${L.length ? `<div class="bar" style="margin:6px 0 0"><button type="button" data-a="alle" data-v="1">Alle wählen</button><button type="button" data-a="alle" data-v="0">Keine</button></div><ul class="pl">${L.map(x => `<li><label>${x.art === 'gl' ? '' : `<input type="checkbox" data-k="${esc(x.k)}"${aus.has(x.k) ? '' : ' checked'}>`}<span><b>${esc(x.o.name)} ${esc(x.o.vorname)}</b><small>${x.ae.map(([f, a, b]) => `${TXT[f]}: ${x.x && a ? esc(a) + ' → ' : ''}<b>${esc(b)}</b>${f === 'nr' ? ` (${esc(x.wie)})` : ''}`).join(' · ')}</small>${viele ? `<small>aus: ${x.von.map(esc).join(' + ')}</small>` : ''}${x.auch.length ? `<small>auch geschrieben: ${x.auch.map(esc).join(', ')}</small>` : ''}${x.hin.map(h => `<small class="w">${esc(h)}</small>`).join('')}</span>${x.art === 'gl' ? '' : `<em class="${x.art}">${x.art === 'neu' ? 'Neu' : 'Geändert'}</em>`}</label>
      ${x.sim ? `<div class="fr">Gleiche Person wie <b>${esc(x.sim.n)}</b>?<button type="button" data-a="eins" data-k="${esc(x.k)}" data-z="${esc(x.sim.k)}">Ja, vereinen</button></div>` : [...gl.values()].includes(x.k) ? `<div class="fr">Vereint.<button type="button" data-a="trenn" data-k="${esc(x.k)}">Wieder trennen</button></div>` : ''}</li>`).join('')}</ul>` : ''}
    ${R.raus.length ? `<details><summary>${R.raus.length} ausgelassene Zeilen</summary><ul>${R.raus.map(t => `<li style="padding:6px 12px">${esc(t)}</li>`).join('')}</ul></details>` : ''}`; if (sc && $('#impL ul.pl')) $('#impL ul.pl').scrollTop = sc; knopf();
}
const leute = () => H.personen().filter(p => !(OP.mweg && p.muster));   // Musterpersonen, die entfernt werden, zählen nirgends mit
const rechnen = () => abgleich(listen(), leute(), H.tel(), gl, { ...OP, aus, d: H.daten() });
const wahl = () => R ? R.out.filter(x => x.art !== 'gl' && !aus.has(x.k)) : [];
function knopf() { const n = wahl().length, w = R ? R.weg.length : 0, b = $('#impOk'); b.hidden = !n && !w; b.textContent = [n && (n === 1 ? '1 Person übernehmen' : `${n} Personen übernehmen`), w && `${w} entfernen`].filter(Boolean).join(', '); }
function fertig() {
  // Nochmals gegen den aktuellen Stand abgleichen: vielleicht hat inzwischen jemand anders etwas geändert
  R = rechnen(); const X = wahl(), weg = new Set(R.weg.map(p => p.id)); if (!X.length && !weg.size) return liste();
  if (weg.size && !confirm(`${weg.size === 1 ? 'Diese Person wird' : `Diese ${weg.size} Personen werden`} aus der App entfernt:\n\n${R.weg.slice(0, 25).map(p => `${p.name} ${p.vorname}${p.nr ? `, Nr. ${p.nr}` : ''}`).join('\n')}${weg.size > 25 ? '\n…' : ''}`)) return;
  const l = leute().filter(p => !weg.has(p.id)).map(p => ({ ...p })), nr = {}; let n = 0; if (OP.mweg) H.personen().forEach(p => { if (p.muster && (H.tel() || {})[p.id]) nr[p.id] = ''; }); weg.forEach(id => { nr[id] = ''; });
  for (const x of X) { const w = Object.fromEntries(x.ae.filter(a => a[0] !== 'tel').map(a => [a[0], a[2]])), t = x.ae.find(a => a[0] === 'tel'); let id = x.x && x.x.id;
    if (id) Object.assign(l.find(p => p.id === id), w, { muster: false }); else { id = H.uid(); n++; l.push({ id, ...x.o, grad: '', nr: '', fkt: '', ...w }); } if (t) nr[id] = t[2]; }
  l.forEach(p => { if (p.muster && p.nr && R.vergeben.has(String(p.nr))) p.nr = ''; });   // Musterperson darf keine echte Nummer belegen
  const g = X.length - n, e = H.sichern(l, nr, `Importiert: ${n} neu, ${g} geändert${weg.size ? `, ${weg.size} entfernt` : ''}`, R.lager); if (e) { $('#impE').textContent = e; return; } dlg.close();
}
window.FWPersImport = { sperre, freiAb, datum, start(host) { H = host; B = []; OP = { ganz: false, mweg: true, neu: !host.personen().some(p => p.nr && !p.muster), behalten: new Set() }; bauen(); aus.clear(); gl.clear(); anfang(); dlg.showModal(); }, _t: { lesen, spalten, abgleich, nummer, teilen, raten, fast, key } };
})();
