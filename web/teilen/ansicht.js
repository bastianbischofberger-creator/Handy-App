/* Ansicht für Empfänger einer Freigabe (Nachbarwehr, Polizei, Rettungsdienst …). Anonyme Anmeldung, liest nur die
   eine Freigabe aus dem Link – live, solange sie aktiv und gültig ist.
   Aufbau wie der Einsatzleiter (Bastian 2026-12-22): roter Kopf mit Einsatz, Adresse, Uhr und Live-Status, darunter
   zuklappbare Felder. Gezeigt wird nur, was freigegeben ist. Alles NUR ZUM ANSEHEN: keine Knöpfe zum Bearbeiten,
   keine Schnellwahl, keine Links in die internen Apps.
   Einzige Eingaben (Bastian 2026-12-25, nur wenn beim Teilen angehakt): zuoberst «Auftrag erhalten» bestätigen (sh_ok, eine pro Gerät,
   Name freiwillig) und melden, mit welchen Fahrzeugen sie anrücken (sh_rueck, eine pro Freigabe, bis zur Ankunft änderbar).
   Nach AdF wird nicht gefragt. «Seite geöffnet» zählt nicht als Bestätigung (Mailprogramme öffnen Links manchmal selbst),
   steht aber seit 2026-12-29 als «… hat Auftrag geöffnet» im Journal (sh_auf, siehe geoeffnet()). */
const CFG = window.SH_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dhm = t => { const d = new Date(t), n = new Date(); return (d.toDateString() === n.toDateString() ? '' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. `) + hm(t); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const k = new URLSearchParams(location.search).get('k') || '';
const tick = () => { $('#clock').textContent = hm(Date.now()); }; tick(); setInterval(tick, 10000);

function ende(t, s) {
  $('#badge').textContent = 'Nicht verfügbar'; $('#badge').className = 'sync err'; $('#info').hidden = true;
  if (map) { map.remove(); map = null; }
  $('#main').innerHTML = `<div class="card end"><b>${esc(t)}</b><span class="mute">${esc(s)}</span></div>`;
  $('#rq').hidden = true;
}
if (!/^[a-z0-9]{20,40}$/.test(k)) ende('Ungültiger Link', 'Bitte den Link bzw. QR-Code der Feuerwehr erneut verwenden.');
else boot();

let map = null, lay = null, sh = null, fit = true, online = false, FB = null;
async function boot() {
  try {
    const [appM, Au, F] = await (window.FWDemo && FWDemo.tester ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    const app = appM.initializeApp(CFG.firebase, 'teilen-ansicht');
    const auth = Au.getAuth(app);
    if (!auth.currentUser) await Au.signInAnonymously(auth);
    const fs = F.getFirestore(app);
    FB = { F, fs, uid: auth.currentUser.uid };
    // Schon bestätigt / gemeldet? (auch von einer anderen Person der gleichen Organisation: die Fahrzeugmeldung gilt pro Link)
    F.getDoc(F.doc(fs, 'sh_ok', k + '_' + FB.uid)).then(d => { if (d.exists()) { RQ.ok = d.data(); RQ.name = RQ.name || RQ.ok.name || ''; rqRender(); } }).catch(() => {});
    F.getDoc(F.doc(fs, 'sh_rueck', k)).then(d => { if (d.exists()) { RQ.r = d.data(); if (!RQ.edit) { RQ.fzn = RQ.r.fzn; RQ.fz = RQ.r.fz || ''; RQ.min = RQ.r.min ?? null; } rqRender(); } }).catch(() => {});
    F.onSnapshot(F.doc(fs, 'sh_freigaben', k), { includeMetadataChanges: true }, d => {
      online = !d.metadata || !d.metadata.fromCache;
      if (!d.exists()) return ende('Freigabe nicht gefunden', 'Der Link ist ungültig oder wurde gelöscht.');
      sh = d.data(); render(); rqRender(); geoeffnet();
    }, () => ende('Freigabe beendet oder abgelaufen', 'Die Feuerwehr hat diese Freigabe beendet oder sie ist nicht mehr gültig.'));
  } catch (e) { ende('Keine Verbindung', 'Bitte Internetverbindung prüfen und die Seite neu laden.'); }
}
addEventListener('online', () => sh && renderBadge()); addEventListener('offline', () => sh && renderBadge());
setInterval(() => { if (sh) { if (Date.now() > sh.bis) ende('Freigabe abgelaufen', 'Die Gültigkeit dieser Freigabe ist abgelaufen.'); else renderBadge(); } }, 30000);

/* «Auftrag geöffnet» fürs Journal der Einsatzleitung (Bastian 2026-12-29). Zählt NICHT als Bestätigung.
   Einmal pro Gerät, nur wenn «Auftrag erhalten» angefragt ist und die Seite 3 Sekunden sichtbar war
   (Mailprogramme, die Links selbst prüfen, sollen möglichst nichts auslösen). */
let aufT = 0, aufDone = false;
function geoeffnet() {
  if (aufDone || aufT || !FB || !sh || !sh.aktiv || Date.now() > sh.bis || !(sh.felder || []).includes('ok') || navigator.webdriver) return;
  const go = () => {
    aufT = 0; if (document.visibilityState !== 'visible') return;
    const mk = 'sh-auf-' + k; try { if (localStorage.getItem(mk)) { aufDone = true; return; } } catch (e) {}
    aufDone = true;
    FB.F.setDoc(FB.F.doc(FB.fs, 'sh_auf', k + '_' + FB.uid), { k, fw: sh.fw ?? null, emp: sh.emp, uid: FB.uid, t: Date.now() })
      .then(() => { try { localStorage.setItem(mk, '1'); } catch (e) {} }, () => {});
  };
  aufT = setTimeout(go, 3000);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') geoeffnet(); else if (aufT) { clearTimeout(aufT); aufT = 0; } });

/* ---------- Rückmeldung an die Einsatzleitung ---------- */
const RQ = { ok: null, r: null, name: (() => { try { return localStorage.getItem('sh-rq-name') || ''; } catch (e) { return ''; } })(), fzn: null, fz: '', min: null, edit: false, busy: '', err: '' };
function rqRender() {
  const box = $('#rq'), f = sh && sh.felder || [], wOk = f.includes('ok'), wR = f.includes('rueck');
  if (!sh || !sh.aktiv || Date.now() > sh.bis || (!wOk && !wR)) { box.hidden = true; return; }
  const a = document.activeElement; if (a && box.contains(a) && a.matches('input')) return;   // nicht neu zeichnen, solange jemand tippt
  box.hidden = false;
  const ok = RQ.ok, r = RQ.r, num = v => v == null || v === '' ? '' : v;
  const cOk = !wOk ? '' : ok ? `<div class="rqc done"><h2>✓ Auftrag erhalten</h2><p class="rqok">Bestätigt um ${hm(ok.t)}${ok.name ? ' von ' + esc(ok.name) : ''}.</p><p class="mute small">Die Einsatzleitung sieht das. Die Einsatzdaten unten bleiben laufend aktuell.</p></div>`
    : `<div class="rqc"><h2>Auftrag erhalten?</h2><p>Bitte zuerst bestätigen, dass ihr den Auftrag erhalten habt. Die Einsatzleitung sieht dann «Auftrag erhalten».</p>
      <label for="rqName">Name / Funktion (freiwillig)</label><input id="rqName" maxlength="60" autocomplete="name" value="${esc(RQ.name)}" placeholder="z. B. Kdt Muster">
      <button type="button" class="rqb" id="rqOk"${RQ.busy === 'ok' ? ' disabled' : ''}>✓ Auftrag erhalten</button>${RQ.err === 'ok' ? '<p class="rqerr">Senden ging nicht. Bitte Internet prüfen und nochmals tippen.</p>' : ''}</div>`;
  const cR = !wR ? '' : `<div class="rqc${r ? ' done' : ''}"><h2>Mit welchen Fahrzeugen rückt ihr an?</h2>
      ${r ? `<p class="rqok">Gemeldet um ${hm(r.t)}${r.name ? ' von ' + esc(r.name) : ''}: ${esc([r.fzn != null ? r.fzn + ' Fahrzeug' + (r.fzn === 1 ? '' : 'e') : '', r.fz, r.min ? 'in ca. ' + r.min + ' Min' : ''].filter(Boolean).join(' · '))}</p><p class="mute small">Ändert sich etwas, unten anpassen und nochmals melden.</p>` : '<p>Die Einsatzleitung plant damit. Die Anzahl Personen braucht es nicht.</p>'}
      <label for="rqFzn">Anzahl Fahrzeuge</label><div class="row"><button type="button" data-rqd="-1" aria-label="Eins weniger">−</button><input id="rqFzn" type="number" inputmode="numeric" min="0" max="99" value="${num(RQ.fzn)}" placeholder="–"><button type="button" data-rqd="1" aria-label="Eins mehr">+</button></div>
      <label for="rqFz">Welche Fahrzeuge</label><input id="rqFz" maxlength="200" value="${esc(RQ.fz)}" placeholder="z. B. TLF, HLF, ADL">
      <label for="rqMin">Eintreffen in ca. … Minuten (freiwillig)</label><input id="rqMin" type="number" inputmode="numeric" min="0" max="600" value="${num(RQ.min)}" placeholder="z. B. 15">
      ${wOk ? '' : `<label for="rqName2">Name / Funktion (freiwillig)</label><input id="rqName2" maxlength="60" value="${esc(RQ.name)}">`}
      <button type="button" class="rqb" id="rqSend"${RQ.busy === 'r' ? ' disabled' : ''}>${r ? 'Änderung melden' : 'Fahrzeuge melden'}</button>${RQ.err === 'r' ? '<p class="rqerr">Senden ging nicht. Bitte Internet prüfen und nochmals tippen.</p>' : RQ.err === 'r0' ? '<p class="rqerr">Bitte Anzahl oder welche Fahrzeuge angeben.</p>' : ''}</div>`;
  box.innerHTML = cOk + cR;
}
const rqVal = () => {
  const n = id => { const e = $(id); if (!e) return undefined; const v = e.value.trim(); return v === '' ? null : Math.max(0, Math.round(+v) || 0); };
  if ($('#rqFzn')) { const v = n('#rqFzn'); RQ.fzn = v == null ? null : Math.min(99, v); }
  if ($('#rqMin')) { const v = n('#rqMin'); RQ.min = v == null ? null : Math.min(600, v); }
  if ($('#rqFz')) RQ.fz = $('#rqFz').value.trim().slice(0, 200);
  const nm = $('#rqName') || $('#rqName2'); if (nm) { RQ.name = nm.value.trim().slice(0, 60); try { localStorage.setItem('sh-rq-name', RQ.name); } catch (e) {} }
};
$('#rq').addEventListener('input', () => { RQ.edit = true; rqVal(); });
$('#rq').addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!a || !$('#rq').contains(a)) rqRender(); }, 0));
$('#rq').addEventListener('click', async e => {
  const d = e.target.closest('[data-rqd]'); if (d) { rqVal(); RQ.edit = true; RQ.fzn = Math.max(0, Math.min(99, (RQ.fzn || 0) + +d.dataset.rqd)); $('#rqFzn').value = RQ.fzn; return; }
  if (!FB || !sh) return;
  const base = { k, fw: sh.fw ?? null, emp: sh.emp, uid: FB.uid };
  if (e.target.closest('#rqOk')) {
    rqVal(); RQ.busy = 'ok'; RQ.err = ''; rqRender();
    const o = { ...base, name: RQ.name, t: Date.now() };
    try { await FB.F.setDoc(FB.F.doc(FB.fs, 'sh_ok', k + '_' + FB.uid), o); RQ.ok = o; } catch (x) { RQ.err = 'ok'; }
    RQ.busy = ''; return rqRender();
  }
  if (e.target.closest('#rqSend')) {
    rqVal(); if (RQ.fzn == null && !RQ.fz) { RQ.err = 'r0'; return rqRender(); }
    RQ.busy = 'r'; RQ.err = ''; rqRender();
    const o = { ...base, name: RQ.name, fz: RQ.fz, t: Date.now(), ...(RQ.fzn != null ? { fzn: RQ.fzn } : {}), ...(RQ.min ? { min: RQ.min } : {}) };
    try { await FB.F.setDoc(FB.F.doc(FB.fs, 'sh_rueck', k), o); RQ.r = o; RQ.edit = false; } catch (x) { RQ.err = 'r'; }
    RQ.busy = ''; return rqRender();
  }
});

function renderBadge() {
  const min = Math.round((Date.now() - sh.upd) / 60000), b = $('#badge');
  if (!navigator.onLine) { b.className = 'sync warn'; b.textContent = 'Offline · Stand ' + hm(sh.upd); return; }
  if (sh.mode === 'live') { b.className = 'sync ' + (min <= 3 && online ? 'ok' : 'warn'); b.textContent = min <= 1 ? 'Live · aktuell' : `Live · Stand vor ${min} Min`; }
  else { b.className = 'sync'; b.textContent = 'Stand ' + hm(sh.upd); }
}

/* Zuklappen wie im Einsatzleiter: Titel antippen, pro Gerät gemerkt */
const ZU = 'sh-ansicht-zu';
const zuGet = () => { try { return JSON.parse(localStorage.getItem(ZU)) || {}; } catch (e) { return {}; } };
document.addEventListener('click', e => {
  const h = e.target.closest('.card > h2'); if (!h) return;
  const c = h.parentElement, id = c.dataset.id; if (!id) return;
  c.classList.toggle('zu'); const z = zuGet(); z[id] = c.classList.contains('zu'); try { localStorage.setItem(ZU, JSON.stringify(z)); } catch (x) {}
  if (id === 'karte' && map && !z[id]) setTimeout(() => map.invalidateSize(), 50);
});
const card = (id, title, body, cls, n) => `<section class="card${cls ? ' ' + cls : ''}${zuGet()[id] ? ' zu' : ''}" data-id="${id}"><h2><span class="zuI"></span>${esc(title)}${n ? `<span class="n">${esc(n)}</span>` : ''}</h2>${body}</section>`;

/* Absprachepunkte: Adresse aus der Freigabe, sonst bei swisstopo nachschlagen (öffentlich) */
const adrC = {};
function adr(ll, known) {
  if (known) return known;
  const key = ll[0].toFixed(5) + ',' + ll[1].toFixed(5);
  if (key in adrC) return adrC[key] || 'Koordinaten ' + key.replace(',', ', ');
  adrC[key] = ''; if (window.LAGE_TYPEN) LAGE_TYPEN.addressAt(ll[0], ll[1]).then(a => { if (a) { adrC[key] = a; render(); } }).catch(() => {});
  return 'Koordinaten ' + key.replace(',', ', ');
}

function render() {
  if (!sh.aktiv || Date.now() > sh.bis) return ende('Freigabe beendet', sh.endGrund || 'Die Gültigkeit dieser Freigabe ist abgelaufen.');
  const d = sh.data || {}, LT = window.LAGE_TYPEN, out = [];
  renderBadge();
  // Kopf: Einsatz, Adresse, Einsatzleiter, Alarmzeit
  $('#hT').innerHTML = `${esc(d.einsatz || 'Einsatzdaten')}<small>${esc([d.adresse, d.el ? 'EL ' + d.el : '', d.alarm ? 'Alarm ' + dhm(d.alarm) : ''].filter(Boolean).join(' · ') || (window.FWPlattform ? FWPlattform.name() : ''))}</small>`;
  document.title = (d.einsatz ? d.einsatz + ' – ' : '') + 'Einsatzdaten';
  $('#info').hidden = false;
  $('#info').innerHTML = `<span>Einsatzdaten für <b>${esc(sh.emp)}</b></span><span class="ro">${(sh.felder || []).some(x => x === 'ok' || x === 'rueck') ? 'Nur Ansicht · Rückmeldung oben' : 'Nur Ansicht'}</span><span class="mute">Gültig bis ${sh.bisArt === 'ende' ? 'Einsatzende' : dhm(sh.bis)}${sh.mode === 'live' ? ' · wird laufend aktualisiert' : ' · Momentaufnahme'}</span>`;

  if (d.asue && d.asue.notfall) out.push('<div class="not full">ATEMSCHUTZ-NOTFALL</div>');
  let sk = null; try { sk = d.skizze ? JSON.parse(d.skizze) : null; } catch (e) {}
  const apSet = (d.ap || []).filter(r => r.ll || r.pts);
  const hatKarte = d.lat != null || sk || apSet.length || (d.sperren && d.sperren.length);
  if (hatKarte) out.push(card('karte', sk ? 'Lage' : 'Karte', '<div id="map"></div>', 'w2'));
  if (d.lage) out.push(card('lage', 'Lagemeldung', `<div class="lage">${esc(d.lage)}</div>`));
  if (d.tel || d.el) out.push(card('kontakt', 'Einsatzleitung', `${d.el ? `<p style="margin:0 0 8px">Einsatzleiter: <b>${esc(d.el)}</b></p>` : ''}${d.tel ? `<a class="tel" href="tel:${esc(d.tel.replace(/[^\d+]/g, ''))}">📞 ${esc(d.tel)}</a>` : ''}`));
  if (d.treff) out.push(card('treff', 'Treffpunkt / Zufahrt', `<div style="font-weight:600;font-size:17px">${esc(d.treff)}</div>`));
  if (d.ap && LT) {
    const rows = LT.SYMBOL_TYPES.map(t => {
      const r = d.ap.find(x => x.id === t.id) || {}; let info, cls = '';
      if (r.pts && r.pts.length > 1) info = `<span class="apA"><em>Von</em> ${esc(adr(r.pts[0], r.von))}</span><span class="apA"><em>Bis</em> ${esc(adr(r.pts[r.pts.length - 1], r.bis))}</span>`;
      else if (r.ll) info = `<span class="apA">${esc(adr(r.ll, r.adr))}</span>`;
      else { info = '<span class="apA apNo">noch nicht gesetzt</span>'; cls = ' leer'; }
      return `<div class="apR${cls}"><span class="apI">${LT.svgDoc(t, 30)}</span><span class="apT"><b>${t.nr} ${esc(t.name)}</b>${info}</span></div>`;
    }).join('');
    out.push(card('ap', 'Absprachepunkte', `<div class="apL">${rows}</div>`, '', apSet.length + '/6'));
  }
  if (d.asue) {
    const A = d.asue;
    out.push(card('asue', 'Atemschutz', `<div class="sums"><div><span>Im Gebäude</span><b>${A.innen}</b></div><div><span>Trupps total</span><b>${A.total}</b></div><div><span>Notfall</span><b style="${A.notfall ? 'color:var(--red)' : ''}">${A.notfall ? 'JA' : 'nein'}</b></div></div>${A.trupps.map(t => `<div class="tr"><span><b>Trupp ${esc(t.nr)}</b> ${esc(t.auftrag || '')}</span><span${t.not ? ' style="color:var(--red);font-weight:800"' : ' class="mute"'}>${t.not ? 'NOTFALL' : esc(t.status)}</span></div>`).join('')}`));
  }
  if (d.mittel) {
    const M = d.mittel, G = new Map(); for (const x of M.ex || []) { if (!G.has(x.gruppe)) G.set(x.gruppe, []); G.get(x.gruppe).push(x); }
    out.push(card('mittel', 'Mittel im Einsatz', `<div class="sums"><div><span>Fahrzeuge</span><b>${(M.fz || []).length}</b></div><div><span>AdF</span><b>${M.adf == null ? '–' : M.adf}</b></div><div><span>Extern</span><b>${(M.ex || []).length}</b></div></div>
      ${(M.fz || []).length ? `<div class="sec">EIGENE FAHRZEUGE</div><div class="mtl">${M.fz.map(n => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
      ${[...G].map(([g, l]) => `<div class="sec">${esc(g.toUpperCase())}</div><div class="mtl">${l.map(x => `<span>${esc(x.name)}${x.bem ? ' · ' + esc(x.bem) : ''}</span>`).join('')}</div>`).join('')}
      ${!(M.fz || []).length && !(M.ex || []).length ? '<span class="mute">Noch nichts eingetragen.</span>' : ''}`));
  }
  if (d.journal) out.push(card('journal', sh.felder.includes('jalle') ? 'Journal' : 'Wichtige Meldungen', d.journal.length ? `<ul class="log">${[...d.journal].reverse().map(e => `<li class="${e.prio ? 'p' + (window.FWPlattform ? FWPlattform.prioCls(e) : '') : ''}"><time>${hm(e.t)}</time><span>${esc(e.text)}</span></li>`).join('')}</ul>` : '<span class="mute">Noch keine Einträge.</span>', '', d.journal.length ? String(d.journal.length) : ''));
  if (d.sperren) out.push(card('sperren', 'Strassensperren', d.sperren.length ? d.sperren.map(s => `<div class="tr"><span><b>${esc(s.name)}</b>${s.grund ? ' · ' + esc(s.grund) : ''}${s.uml ? ' · Umleitung signalisiert' : ''}</span><span class="mute">${s.bis ? 'bis ' + dhm(+new Date(s.bis)) : ''}</span></div>`).join('') : '<span class="mute">Keine aktiven Sperren.</span>'));
  if (!out.length) out.push(card('leer', 'Einsatzdaten', '<span class="mute">Die Feuerwehr hat noch keine Daten freigegeben.</span>'));

  const keep = map && $('#map') ? map.getCenter() && { c: map.getCenter(), z: map.getZoom() } : null;
  if (map) { map.remove(); map = null; }
  $('#main').innerHTML = `<div class="wg">${out.join('')}</div><footer>Vertraulich – nur für den Einsatz verwenden · ${esc(window.FWPlattform ? FWPlattform.name() : 'Feuerwehr')}</footer>`;
  if ($('#map') && window.L) drawMap(d, sk, keep);
}

function drawMap(d, sk, keep) {
  L.Control.Attribution.prototype.options.prefix = false;
  map = L.map('map', { zoomControl: true });
  const luft = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 20, attribution: '© swisstopo' });
  const karte = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 18, attribution: '© swisstopo' });
  luft.addTo(map); L.control.layers({ Luftbild: luft, Karte: karte }, null, { position: 'topright' }).addTo(map);
  lay = L.layerGroup().addTo(map);
  const LT = window.LAGE_TYPEN, pts = [];
  // Nur Absprachepunkte freigegeben (ohne Skizze): nur diese Symbole zeigen
  let dr = sk;
  if (!dr && d.ap && LT) dr = { symbols: d.ap.filter(r => r.ll).map(r => ({ typeId: r.id, coordinate: { latitude: r.ll[0], longitude: r.ll[1] }, z: 18 })), lines: d.ap.filter(r => r.pts).map(r => ({ typeId: 'rettungsachse', points: r.pts.map(q => ({ latitude: q[0], longitude: q[1] })) })) };
  const draw = () => {
    lay.clearLayers();
    if (dr && LT) LT.drawReadOnly(L, map, lay, dr, { noPin: d.lat != null });
    for (const s of d.sperren || []) { const P = (s.pts || []).map(p => [p.la, p.lo]); if (P.length > 1) L.polyline(P, { color: '#c8102e', weight: 8 }).bindTooltip('Sperre: ' + s.name).addTo(lay);
      const U = (s.uml || []).map(p => [p.la, p.lo]); if (U.length > 1) L.polyline(U, { color: '#1d7a46', weight: 6, dashArray: '2 10' }).bindTooltip('Umleitung').addTo(lay); }
    if (d.lat != null) { const pz = dr ? 18 : 26; L.marker([d.lat, d.lng], { icon: L.divIcon({ className: '', html: `<div style="width:${pz}px;height:${pz}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>`, iconSize: [pz, pz], iconAnchor: [pz / 2, pz] }) }).bindTooltip('Einsatzort').addTo(lay); }
  };
  map.on('zoomend', draw);
  if (dr && LT) { const b = LT.bounds(dr); if (b) pts.push(...b); }
  for (const s of d.sperren || []) for (const p of s.pts || []) pts.push([p.la, p.lo]);
  if (d.lat != null) pts.push([d.lat, d.lng]);
  if (keep && !fit) map.setView(keep.c, keep.z, { animate: false });
  else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(.15), { maxZoom: 18 });
  else if (pts.length) map.setView(pts[0], 17);
  else map.setView([47.4655, 9.5905], 13);
  fit = false;
  draw();
  if (window.ResizeObserver) new ResizeObserver(() => map && map.invalidateSize()).observe($('#map'));
}
