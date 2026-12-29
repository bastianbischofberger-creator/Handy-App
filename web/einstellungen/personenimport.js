/* Personen aus Excel oder CSV importieren (Bastian 2026-12-29: «Bei den Einstellungen, Personen, will ich eine Importfunktion»).
   Die Datei wird nur auf diesem Gerät gelesen und nirgends hochgeladen oder gespeichert. Übernommen werden nur Vorname, Name, Grad,
   Funktion, Atemschutz-Nr. und Telefon; alle anderen Spalten (Adresse, Geburtsdatum …) bleiben draussen.
   Regeln: gleiche Person = gleicher Vorname und Name. Leere Zellen löschen nichts, fehlende Personen bleiben in der Liste.
   FWPersImport.start(host): host = { personen(), tel() | null, sichern(neueListe, { id: nummer }, text), uid(), grade } */
(function () {
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
const key = p => norm(p.vorname) + '|' + norm(p.name), $ = s => document.querySelector(s), MAX = 3000;
const FELD = { name: 'Name', vorname: 'Vorname', voll: 'Name und Vorname in einer Spalte', grad: 'Grad', fkt: 'Funktion', nr: 'Atemschutz-Nr.', tel: 'Telefon' };
// Überschriften, die zu einem Feld gehören (ohne Umlaute, klein). Reihenfolge = Vorrang, z. B. Mobile vor Telefon privat
const KOPF = {
  vorname: ['vorname', 'rufname', 'vornamen'], name: ['name', 'nachname', 'familienname', 'zuname'],
  voll: ['name vorname', 'nachname vorname', 'name und vorname', 'vorname name', 'vorname und name', 'vorname nachname', 'adf', 'person', 'mitglied', 'vollstandiger name'],
  grad: ['grad', 'dienstgrad', 'rang'], fkt: ['funktion', 'funktionen', 'fkt', 'aufgabe', 'charge'],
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
function abgleich(rows, W, alt, tel) {
  const da = new Map(); alt.forEach(p => { const k = key(p); da.set(k, da.has(k) ? null : p); }); const seen = new Set(), nrs = new Map(alt.filter(p => p.nr).map(p => [String(p.nr), p.id])), out = [], raus = [];
  rows.forEach((r, i) => { if (i <= W.kopf) return; const g = f => W.map[f] === undefined ? '' : (r[W.map[f]] || ''), n = W.map.voll !== undefined ? teilen(g('voll'), W.vorn) : { name: g('name'), vorname: g('vorname') };
    if (!n.name && !n.vorname) return; const wer = [n.name, n.vorname].filter(Boolean).join(' ');
    if (!n.name || !n.vorname) return raus.push(`${wer}: Vorname oder Name fehlt`);
    const o = { vorname: n.vorname.slice(0, 60), name: n.name.slice(0, 60) }, k = key(o); if (seen.has(k)) return raus.push(`${wer}: steht doppelt in der Datei`); if (da.get(k) === null) return raus.push(`${wer}: gibt es in der App mehrmals, bitte dort von Hand ändern`); seen.add(k);
    const x = da.get(k), hin = [], G = g('grad'), neu = { grad: GRAD[norm(G)] || G.slice(0, 20), fkt: g('fkt').slice(0, 80), nr: g('nr').slice(0, 20) };
    if (neu.nr && nrs.has(neu.nr) && nrs.get(neu.nr) !== (x ? x.id : k)) { hin.push(`Atemschutz-Nr. ${neu.nr} ist schon vergeben`); neu.nr = ''; } else if (neu.nr) nrs.set(neu.nr, x ? x.id : k);
    let T = ''; const roh = g('tel'); if (roh) { T = nummer(roh); if (!T) hin.push(`Telefon «${roh.slice(0, 30)}» stimmt nicht`); else if (!tel) { T = ''; hin.push('Telefon noch nicht geladen'); } }
    const ae = []; for (const f of ['grad', 'fkt', 'nr']) if (neu[f] && neu[f] !== (x && x[f] || '')) ae.push([f, x && x[f] || '', neu[f]]);
    if (T && T !== FWTel.norm(x && tel && tel[x.id])) ae.push(['tel', x && tel && tel[x.id] ? FWTel.fmt(tel[x.id]) : '', FWTel.fmt(T)]);
    out.push({ i, o, x, ae, hin, art: !x ? 'neu' : ae.length ? 'ae' : 'gl' }); });
  return { out, raus, fehlen: alt.filter(p => !p.muster && !seen.has(key(p))).length };
}

/* ---------- Fenster ---------- */
let H = null, B = [], sh = 0, W = null, R = null, aus = new Set(), dlg = null;
const buchst = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
function bauen() {
  if (dlg) return; const st = document.createElement('style');
  st.textContent = `#dImp{width:min(760px,96vw);max-height:94vh;overflow:auto;padding:18px 20px;box-sizing:border-box}#dImp .ziel{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:4px 12px}#dImp .ziel label{margin:0}#dImp ul{list-style:none;margin:8px 0;padding:0;max-height:38vh;overflow:auto;border:1px solid var(--line,#ddd);border-radius:10px}
#dImp li label{display:flex;gap:10px;align-items:flex-start;padding:8px 12px;margin:0;border-bottom:1px solid var(--line,#ddd);cursor:pointer;font-weight:400}#dImp li input{width:22px;height:22px;flex:none;margin:1px 0 0;min-height:0}#dImp li span{flex:1;min-width:0;overflow-wrap:anywhere}#dImp li small{display:block;color:var(--mute,#5b6166)}#dImp li small.w{color:var(--red,#c8102e)}
#dImp li em{font-style:normal;font-weight:700;font-size:12.5px;border-radius:999px;padding:2px 9px;flex:none;background:#dff1e4;color:#14532d}#dImp li em.ae{background:#fff0c2;color:#5c4300}#dImp .sum{font-weight:700;margin:12px 0 0}#dImp details{margin:6px 0}`;
  document.head.appendChild(st); dlg = document.createElement('dialog'); dlg.id = 'dImp'; dlg.innerHTML = `<h2 style="margin-top:0">Personen importieren</h2><div id="impI"></div><p class="err" id="impE" role="status"></p><div class="bar" style="justify-content:flex-end"><button type="button" id="impX">Abbrechen</button><button type="button" class="pri" id="impOk" hidden>Übernehmen</button></div><input type="file" id="impF" accept=".xlsx,.xlsm,.xls,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>`;
  document.body.appendChild(dlg); $('#impX').onclick = () => dlg.close(); dlg.addEventListener('close', () => { B = []; R = null; W = null; });   // Daten der Datei nicht behalten
  $('#impF').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('#impE').textContent = ''; try { B = await lesen(f); sh = 0; let n = -1; B.forEach((s, i) => { const x = spalten(s.rows).n; if (x > n) { n = x; sh = i; } }); W = spalten(B[sh].rows); aus.clear(); zeigen(); } catch (x) { $('#impE').textContent = x.message || 'Die Datei lässt sich nicht lesen.'; } };
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'datei') $('#impF').click(); if (b.dataset.a === 'alle') { aus = new Set(b.dataset.v === '1' ? [] : R.out.filter(x => x.art !== 'gl').map(x => x.i)); liste(); } });
  dlg.addEventListener('change', e => { const t = e.target; if (t.dataset.f) { if (t.value === '') delete W.map[t.dataset.f]; else W.map[t.dataset.f] = +t.value; if (t.value !== '') { if (t.dataset.f === 'voll') { delete W.map.name; delete W.map.vorname; } if (['name', 'vorname'].includes(t.dataset.f)) delete W.map.voll; } zeigen(); }
    else if (t.id === 'impS') { sh = +t.value; W = spalten(B[sh].rows); aus.clear(); zeigen(); } else if (t.id === 'impV') { W.vorn = t.checked; zeigen(); } else if (t.id === 'impK') { W.kopf = t.checked ? 0 : -1; zeigen(); } else if (t.dataset.i) { t.checked ? aus.delete(+t.dataset.i) : aus.add(+t.dataset.i); knopf(); } });
  $('#impOk').onclick = fertig;
}
function anfang() { $('#impI').innerHTML = `<p>Wähle deine Mannschaftsliste als Excel (.xlsx) oder CSV. Danach siehst du eine Vorschau, gespeichert wird erst mit «Übernehmen».</p><p class="info">Übernommen werden nur Vorname, Name, Grad, Funktion, Atemschutz-Nr. und Telefon. Andere Spalten wie Adresse oder Geburtsdatum werden ignoriert. Die Datei bleibt auf diesem Gerät.</p><button type="button" class="pri" data-a="datei">Datei wählen …</button>`; $('#impOk').hidden = true; $('#impE').textContent = ''; }
function zeigen() {
  const rows = B[sh].rows, k = W.kopf >= 0 ? rows[W.kopf] : [], nC = Math.min(60, Math.max(...rows.slice(0, 200).map(r => r.length))), bsp = c => { const r = rows.slice(W.kopf + 1).find(x => x[c]); return r ? r[c] : ''; };
  const opt = f => `<option value="">nicht importieren</option>` + Array.from({ length: nC }, (_, c) => { const t = k[c] || bsp(c); return t ? `<option value="${c}"${W.map[f] === c ? ' selected' : ''}>${buchst(c)}: ${esc(t.slice(0, 40))}</option>` : ''; }).join('');
  $('#impI').innerHTML = `<div class="bar"><button type="button" data-a="datei">Andere Datei …</button>${B.length > 1 ? `<label style="flex:1 1 200px;margin:0">Tabellenblatt<select id="impS">${B.map((s, i) => `<option value="${i}"${i === sh ? ' selected' : ''}>${esc(s.name)} (${s.rows.length} Zeilen)</option>`).join('')}</select></label>` : ''}</div>
    <details${W.n < 3 ? ' open' : ''}><summary><b>Spalten zuordnen</b></summary><div class="ziel">${Object.keys(FELD).map(f => `<label>${FELD[f]}<select data-f="${f}">${opt(f)}</select></label>`).join('')}</div>
    ${W.map.voll !== undefined ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="impV" style="width:22px;height:22px;min-height:0;margin:0"${W.vorn ? ' checked' : ''}>Der Vorname steht vor dem Namen</label>` : ''}
    ${W.kopf <= 0 ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="impK" style="width:22px;height:22px;min-height:0;margin:0"${W.kopf === 0 ? ' checked' : ''}>Die erste Zeile ist die Titelzeile</label>` : ''}</details><div id="impL"></div>`;
  liste();
}
function liste() {
  const ok = W.map.voll !== undefined || (W.map.name !== undefined && W.map.vorname !== undefined); $('#impE').textContent = '';
  if (!ok) { R = null; $('#impL').innerHTML = '<p class="sum">Bitte wählen, in welchen Spalten Name und Vorname stehen.</p>'; $('#impOk').hidden = true; return; }
  R = abgleich(B[sh].rows, W, H.personen(), H.tel()); const Z = a => R.out.filter(x => x.art === a).length, L = R.out.filter(x => x.art !== 'gl' || x.hin.length);
  $('#impL').innerHTML = `<p class="sum">${Z('neu')} neu · ${Z('ae')} geändert · ${Z('gl')} unverändert${R.raus.length ? ` · ${R.raus.length} ausgelassen` : ''}</p>${R.fehlen ? `<p class="mute" style="margin:2px 0">${R.fehlen === 1 ? '1 Person aus der App steht' : R.fehlen + ' Personen aus der App stehen'} nicht in der Datei. Es wird niemand gelöscht.</p>` : ''}
    ${L.length ? `<div class="bar" style="margin:6px 0 0"><button type="button" data-a="alle" data-v="1">Alle wählen</button><button type="button" data-a="alle" data-v="0">Keine</button></div><ul>${L.map(x => `<li><label>${x.art === 'gl' ? '' : `<input type="checkbox" data-i="${x.i}"${aus.has(x.i) ? '' : ' checked'}>`}<span><b>${esc(x.o.name)} ${esc(x.o.vorname)}</b><small>${x.ae.map(([f, a, b]) => `${FELD[f]}: ${x.x && a ? esc(a) + ' → ' : ''}<b>${esc(b)}</b>`).join(' · ')}</small>${x.hin.map(h => `<small class="w">${esc(h)}, wird nicht übernommen</small>`).join('')}</span>${x.art === 'gl' ? '' : `<em class="${x.art}">${x.art === 'neu' ? 'Neu' : 'Geändert'}</em>`}</label></li>`).join('')}</ul>` : ''}
    ${R.raus.length ? `<details><summary>${R.raus.length} ausgelassene Zeilen</summary><ul>${R.raus.map(t => `<li style="padding:6px 12px">${esc(t)}</li>`).join('')}</ul></details>` : ''}`; knopf();
}
const wahl = () => R ? R.out.filter(x => x.art !== 'gl' && !aus.has(x.i)) : [];
function knopf() { const n = wahl().length, b = $('#impOk'); b.hidden = !n; b.textContent = n === 1 ? '1 Person übernehmen' : `${n} Personen übernehmen`; }
function fertig() {
  // Nochmals gegen den aktuellen Stand abgleichen: vielleicht hat inzwischen jemand anders etwas geändert
  R = abgleich(B[sh].rows, W, H.personen(), H.tel()); const X = wahl(); if (!X.length) return liste();
  const l = H.personen().map(p => ({ ...p })), nr = {}; let n = 0;
  for (const x of X) { const w = Object.fromEntries(x.ae.filter(a => a[0] !== 'tel').map(a => [a[0], a[2]])), t = x.ae.find(a => a[0] === 'tel'); let id = x.x && x.x.id;
    if (id) Object.assign(l.find(p => p.id === id), w, { muster: false }); else { id = H.uid(); n++; l.push({ id, ...x.o, grad: '', nr: '', fkt: '', ...w }); } if (t) nr[id] = t[2]; }
  const g = X.length - n, e = H.sichern(l, nr, `Importiert: ${n} neu, ${g} geändert`); if (e) { $('#impE').textContent = e; return; } dlg.close();
}
window.FWPersImport = { start(host) { H = host; bauen(); aus.clear(); anfang(); dlg.showModal(); }, _t: { lesen, spalten, abgleich, nummer, teilen } };
})();
