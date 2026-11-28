/* Alarmdisplay – Anzeige auf dem TV. Meldet sich anonym an, zeigt bis zur Kopplung einen Code.
   Danach Ruheanzeige (Uhr, Termine, Sperren, Laufschrift) bzw. bei Alarm Stichwort, Adresse, Karte und Route ab Depot.
   ?vorschau=1 auf einem Gerät mit Konto: Anzeige ohne Kopplung. */
const CFG = window.AD_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const TILE = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Quelle News: SRF – Anzeige mit schriftlicher Zusage */
const VORSCHAU = new URLSearchParams(location.search).has('vorschau');
const S = { scr: null, cur: null, ruhe: {}, mf: null, staff: false, lastAlarm: 0 };
const show = id => ['vPair', 'vRuhe', 'vAlarm', 'vMf'].forEach(v => $('#' + v).hidden = v !== id);

/* ---------- Ton (TV-Browser erlauben Ton erst nach einer Bedienung) ---------- */
let ac = null;
function gong() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const t0 = ac.currentTime;
  [0, .5, 1, 1.5, 2, 2.5].forEach((d, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = i % 2 ? 660 : 880; g.gain.setValueAtTime(.0001, t0 + d); g.gain.exponentialRampToValueAtTime(.25, t0 + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + d + .45); o.connect(g).connect(ac.destination); o.start(t0 + d); o.stop(t0 + d + .5); }); } catch (e) {} }
$('#tap').onclick = () => { $('#tap').hidden = true; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {} try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); } catch (e) {} };
addEventListener('keydown', () => $('#tap').onclick()); addEventListener('click', () => $('#tap').onclick());

/* Dauer verständlich: «45 min», «1 h 05 min», «3 Tage 22 h» */
function dauer(ms) { const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60;
  return d ? `${d} ${d === 1 ? 'Tag' : 'Tage'} ${h} h` : h ? `${h} h ${pad(mi)} min` : `${mi} min`; }
/* ---------- Uhr & Ruheanzeige ---------- */
const WT = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
function tick() {
  const n = new Date(); $('#clock').textContent = hm(n); $('#date').textContent = `${WT[n.getDay()]}, ${n.getDate()}.${n.getMonth() + 1}.${n.getFullYear()}`;
  if (S.cur && S.cur.aktiv) { const s = Math.max(0, Math.floor((Date.now() - S.cur.t) / 1000)); $('#aSince').textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
  if (S.mf && S.mf.start && !$('#vMf').hidden) $('#mDur').textContent = dauer(Date.now() - S.mf.start);
  route();
}
setInterval(tick, 1000);
// gegen Einbrennen: Ruheanzeige verschiebt sich langsam um wenige Pixel
let sh = 0; setInterval(() => { sh = (sh + 1) % 4; $('#ruheIn').style.transform = `translate(${[0, 8, 8, 0][sh]}px,${[0, 0, 8, 8][sh]}px)`; }, 120000);
function renderRuhe() {
  const R = S.ruhe || {}, today = new Date().toISOString().slice(0, 10);
  const t = (R.termine || []).filter(x => x.d >= today).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6);
  $('#termine').innerHTML = t.length ? t.map(x => `<li><b>${esc(x.d.split('-').reverse().slice(0, 2).join('.'))}.</b><span>${esc(x.text)}</span></li>`).join('') : '<li style="color:#9aa7b4">Keine Termine eingetragen</li>';
  const now = Date.now(), sp = (R.sperren || []).filter(s => (!s.bis || +new Date(s.bis) > now));
  $('#spBox').hidden = R.showSp === false;
  $('#sperren').innerHTML = sp.length ? sp.map(s => { const akt = !s.von || +new Date(s.von) <= now; return `<li><b style="color:${akt ? '#ff6b6b' : '#f2b705'}">${akt ? 'AKTIV' : 'ab ' + new Date(s.von).getDate() + '.' + (new Date(s.von).getMonth() + 1) + '.'}</b><span>${esc(s.name)}${s.bis ? ' – bis ' + new Date(s.bis).getDate() + '.' + (new Date(s.bis).getMonth() + 1) + '.' : ''}</span></li>`; }).join('') : '<li style="color:#9aa7b4">Keine Sperren</li>';
  $('#marq').hidden = !R.info; $('#marqT').textContent = R.info || '';
}

/* ---------- Wetter (Open-Meteo, frei nutzbar, ohne Schlüssel) ---------- */
const ORTE = { Rheineck: [47.4659, 9.5915], Thal: [47.4667, 9.5667], Lutzenberg: [47.4617, 9.5856] };
const WMO = c => c === 0 ? ['☀️', 'Sonnig'] : c <= 2 ? ['🌤️', 'Leicht bewölkt'] : c === 3 ? ['☁️', 'Bedeckt'] : c <= 48 ? ['🌫️', 'Nebel'] : c <= 57 ? ['🌦️', 'Nieselregen'] : c <= 67 ? ['🌧️', 'Regen'] : c <= 77 ? ['🌨️', 'Schnee'] : c <= 82 ? ['🌧️', 'Regenschauer'] : c <= 86 ? ['🌨️', 'Schneeschauer'] : ['⛈️', 'Gewitter'];
const WT2 = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
let wxT = null, wxOrt = '';
async function wetter() {
  const R = S.ruhe || {}, ort = R.wxOrt || 'Thal', on = R.wxOn !== false;
  if (!on) { $('#wx').hidden = true; $('#glatt').hidden = true; return; }
  const [la, lo] = ORTE[ort] || ORTE.Thal;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation&hourly=temperature_2m,precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Europe%2FZurich&forecast_days=4&forecast_hours=12`;
    const w = await fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); });
    const c = w.current, [ic, tx] = WMO(c.weather_code), d = w.daily;
    $('#wxI').textContent = ic; $('#wxT').textContent = Math.round(c.temperature_2m) + '°';
    $('#wxD').textContent = `${ort} · ${tx} · ${Math.round(d.temperature_2m_min[0])}° / ${Math.round(d.temperature_2m_max[0])}°` + (c.wind_gusts_10m >= 50 ? ` · Böen ${Math.round(c.wind_gusts_10m)} km/h` : '');
    $('#wxDays').innerHTML = [1, 2, 3].map(i => `<div>${WT2[new Date(d.time[i]).getDay()]}<b>${WMO(d.weather_code[i])[0]}</b><span>${Math.round(d.temperature_2m_max[i])}°</span> ${Math.round(d.temperature_2m_min[i])}°</div>`).join('');
    // Glätte: Temperatur nahe/unter 0 °C in den nächsten 12 Std. und Niederschlag bzw. Nässe
    const tmin = Math.min(c.temperature_2m, ...w.hourly.temperature_2m), nass = c.precipitation > 0 || w.hourly.precipitation.some(p => p > 0);
    const g = tmin <= 1 && nass ? 'Glättegefahr: um 0 °C mit Niederschlag' : tmin <= 0 ? 'Frost: stellenweise Glätte möglich' : c.wind_gusts_10m >= 70 ? `Sturmböen bis ${Math.round(c.wind_gusts_10m)} km/h.` : '';
    $('#glatt').hidden = !g; $('#glatt').textContent = g ? '⚠ ' + g : '';
    $('#wx').hidden = false;
  } catch (e) { /* ohne Wetter weiter – nächster Versuch in 15 Min. */ }
}
function wetterStart() { const k = (S.ruhe.wxOn !== false) + '|' + (S.ruhe.wxOrt || 'Thal'); if (k === wxOrt) return; wxOrt = k; clearInterval(wxT); wetter(); wxT = setInterval(wetter, 15 * 60000); }

/* ---------- SRF-News (mit Zusage SRF; Feed wird per GitHub Action in Branch «news» abgelegt) ---------- */
const NEWS_URL = 'https://raw.githubusercontent.com/bastianbischofberger-creator/Handy-App/news/news.json';
let news = [], newsI = 0, newsT = null, newsR = null, newsOn = null;
async function newsLaden() {
  try { const j = await fetch(NEWS_URL + '?t=' + Math.floor(Date.now() / 300000)).then(r => { if (!r.ok) throw 0; return r.json(); });
    const alt = Date.now() - 36 * 3600000; news = (j.items || []).filter(x => !x.ts || x.ts > alt).slice(0, 15); if (news.length && $('#news').hidden) newsZeig(); }
  catch (e) { /* nächster Versuch später */ }
  $('#news').hidden = !news.length;
}
function newsZeig() {
  if (!news.length) return; const n = news[newsI++ % news.length], nt = $('#news .nt');
  nt.classList.add('f');
  setTimeout(() => { const z = n.ts ? new Date(n.ts) : null; $('#nZ').textContent = z ? String(z.getHours()).padStart(2, '0') + ':' + String(z.getMinutes()).padStart(2, '0') : '';
    $('#nT').textContent = n.t; $('#nD').textContent = n.d || ''; nt.classList.remove('f'); }, 600);
}
function newsStart() {
  const on = S.ruhe.newsOn !== false; if (on === newsOn) return; newsOn = on;
  clearInterval(newsT); clearInterval(newsR);
  if (!on) { $('#news').hidden = true; return; }
  newsLaden(); newsR = setInterval(newsLaden, 10 * 60000); newsT = setInterval(newsZeig, 18000);
}

/* ---------- Bildergalerie (linke Hälfte der Ruheanzeige) ---------- */
let galT = null, galI = -1, galFront = 'gA', galKey = '';
function galStart() {
  const B = S.bilder || [], on = S.ruhe.galOn !== false && B.length > 0, iv = Math.max(4, S.ruhe.galInt || 10) * 1000;
  $('#galv').hidden = !on; $('#rgrid').classList.toggle('mitgal', on);
  const k = on + '|' + iv + '|' + B.length; if (k === galKey) return; galKey = k;
  clearInterval(galT); if (!on) return;
  galNext(); if (B.length > 1) galT = setInterval(galNext, iv);
}
function galNext() {
  const B = S.bilder || []; if (!B.length || $('#vRuhe').hidden) return;
  galI = (galI + 1) % B.length; const back = galFront === 'gA' ? 'gB' : 'gA', img = $('#' + back);
  img.onload = () => { img.classList.add('on'); $('#' + galFront).classList.remove('on'); galFront = back; };
  img.src = B[galI];
}

/* ---------- Alarm ---------- */
let map = null, lay = null, mapKey = '';
function renderAlarm() {
  const c = S.cur, layout = (S.scr && S.scr.layout) || 'karte';
  $('#aStw').textContent = c.stw; $('#aStufe').textContent = c.stufe || ''; $('#aStufe').hidden = !c.stufe; $('#aZeit').textContent = 'Alarm ' + hm(c.t);
  $('#testMark').hidden = !c.test; $('#aBody').className = 'abody' + (layout === 'text' ? ' text' : '');
  const r = c.route;
  $('#aInfo').innerHTML = `<div class="adr">${esc(c.adr || 'Ort folgt')}</div>
    ${c.bem ? `<div class="bem">${esc(c.bem)}</div>` : ''}
    ${r ? `<div class="kv"><div><small>FAHRZEIT AB ${esc(String(r.dep).toUpperCase())}</small><b>${Math.max(1, Math.round(r.min))} Min.</b></div><div><small>DISTANZ</small><b>${r.km.toFixed(1)} km</b></div></div>` : (c.lat != null && !c.test ? '<div style="color:#9aa7b4;font-size:2.6vh">Route wird berechnet …</div>' : '')}
    ${r && r.sperrBahn ? '<div class="warnb">ACHTUNG: Route über gesperrten Bahnübergang</div>' : ''}
    ${(c.plaene || []).map(p => `<div class="plan"><b>Einsatzplan: ${esc(p.name)}</b><span>${esc((p.tags || []).join(' · '))}</span></div>`).join('')}`;
  // Karte nur neu zeichnen, wenn sich Ort oder Route ändern
  const k = [c.t, c.lat, c.lng, r ? r.path.length : 0, layout].join('|'); if (k === mapKey && map) return; mapKey = k;
  if (!map) { L.Control.Attribution.prototype.options.prefix = false; map = L.map('aMap', { zoomControl: false, attributionControl: true }); L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(map); lay = L.layerGroup().addTo(map); }
  setTimeout(() => map.invalidateSize(), 50);
  lay.clearLayers(); const pts = [];
  if (r && window.FWRoute) { const P = FWRoute.unpackPath(r.path); if (P.length > 1) { L.polyline(P, { color: '#fff', weight: 14, opacity: .9 }).addTo(lay); L.polyline(P, { color: '#1565c0', weight: 8 }).addTo(lay); pts.push(...P); }
    if (r.depPos) L.circleMarker([r.depPos.la, r.depPos.lo], { radius: 12, color: '#fff', weight: 4, fillColor: '#16181a', fillOpacity: 1 }).bindTooltip(esc(r.dep), { permanent: true, direction: 'right' }).addTo(lay); }
  for (const s of (S.ruhe.sperren || [])) { const P = window.FWRoute ? FWRoute.unpackPath(s.pts) : []; const now = Date.now(); if (P.length > 1 && (!s.von || +new Date(s.von) <= now) && (!s.bis || +new Date(s.bis) > now)) L.polyline(P, { color: '#ff3b3b', weight: 10, opacity: .85 }).addTo(lay); }
  if (c.lat != null) { L.circleMarker([c.lat, c.lng], { radius: 18, color: '#fff', weight: 5, fillColor: '#c8102e', fillOpacity: 1 }).addTo(lay); pts.push([c.lat, c.lng]); }
  if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(.12)); else if (pts.length) map.setView(pts[0], 16); else map.setView([47.4655, 9.5905], 13);
}


/* ---------- Mehrfachereignisse (aus der App «Mehrfachereignisse», Dokument ad_state/mf) ----------
   Keine Auftragsdetails auf dem TV (Bastian 28.11.): nur Anzahl pro Status und Punkte mit Nummer auf der Karte. */
const MFC = { offen: ['Offen', '#c8102e'], reko: ['Reko', '#7a3db8'], pendent: ['Pendent', '#f2b705'], disp: ['Disponiert', '#16181a'], vorort: ['Vor Ort tätig', '#1557c0'], nach: ['Nacharbeiten', '#0f766e'], abg: ['Abgeschlossen', '#8f969c'] };
const mfFg = st => st === 'pendent' ? '#1a1a1a' : '#fff';
const mfOn = () => { const m = S.mf; return !!(m && m.aktiv && Date.now() - (m.t || 0) < 48 * 3600000 && S.ruhe.mfOn !== false); };
let mMap = null, mLay = null, mFit = '', mQrKey = '', mMarqKey = '';
function renderMf() {
  const m = S.mf; if (!m) return; const A = m.A || [];
  $('#mName').textContent = m.name || 'Mehrfachereignis';
  const st = m.start ? new Date(m.start) : null, heute = st && st.toDateString() === new Date().toDateString();
  $('#mSeit').textContent = st ? 'läuft seit ' + (heute ? '' : `${WT2[st.getDay()]} ${st.getDate()}.${st.getMonth() + 1}. `) + hm(m.start) + ' Uhr' : '';
  $('#mDur').textContent = m.start ? dauer(Date.now() - m.start) : '';
  const cnt = k => A.filter(a => a.st === k).length;
  $('#mKpi').innerHTML = [['offen', 'Offen', cnt('offen')], ['reko', 'Reko', cnt('reko')], ['pendent', 'Pendent', cnt('pendent')], ['vorort', 'In Bewältigung', cnt('disp') + cnt('vorort')], ['nach', 'Nacharbeiten', cnt('nach')], ['abg', 'Abgeschlossen', cnt('abg')]]
    .map(([k, l, n]) => `<div style="--c:${MFC[k][1]}"><small>${l}</small><b>${n}</b></div>`).join('');
  // QR-Code zur Anmeldung (nur neu zeichnen, wenn sich Link oder Code ändern)
  const qk = (m.url || '') + '|' + (m.code || ''); if (qk !== mQrKey) { mQrKey = qk; let svg = '';
    try { if (window.qrcode && m.url) { const q = window.qrcode(0, 'M'); q.addData(m.url); q.make(); svg = q.createSvgTag(8, 2); } } catch (e) {}
    $('#mQr').innerHTML = `${svg}<div><div class="h">Anmelden im Depot</div><p>1. QR-Code mit dem Handy scannen<br>2. Diesen Code eingeben:</p><b class="c">${esc(m.code || '----')}</b></div>`; }
  // Laufschrift mit Infos aus dem Dashboard
  const inf = (m.infos || []).filter(Boolean), ik = inf.join('|'); if (ik !== mMarqKey) { mMarqKey = ik; $('#mMarq').hidden = !inf.length; $('#mMarqT').textContent = inf.join('   +++   ');
    $('#mMarqT').style.animationDuration = Math.max(20, Math.round(inf.join('   +++   ').length * .35)) + 's'; requestAnimationFrame(marqFit); }
  // Karte
  if (!mMap) { L.Control.Attribution.prototype.options.prefix = false; mMap = L.map('mMap', { zoomControl: false, attributionControl: true }); L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(mMap); mLay = L.layerGroup().addTo(mMap);
    const leg = L.control({ position: 'bottomleft' }); leg.onAdd = () => { const d = L.DomUtil.create('div', 'mleg'); d.innerHTML = Object.values(MFC).map(([l, c]) => `<div><i style="background:${c}"></i>${l}</div>`).join(''); return d; }; leg.addTo(mMap); }
  setTimeout(() => mMap.invalidateSize(), 50);
  mLay.clearLayers(); const pts = [];
  for (const a of A) { if (a.lat == null || a.lng == null) continue; pts.push([a.lat, a.lng]);
    L.marker([a.lat, a.lng], { zIndexOffset: a.st === 'abg' ? -100 : a.d ? 500 : 0, icon: L.divIcon({ className: '', iconSize: [1, 1], html: `<div class="mpin${a.d ? ' blink' : ''}" style="transform:translate(-50%,-50%);background:${MFC[a.st][1]};color:${mfFg(a.st)};${a.st === 'abg' ? 'opacity:.75;' : ''}">${esc(a.nr)}</div>` }) }).addTo(mLay); }
  // Ausschnitt nur anpassen, wenn Aufträge mit Ort dazukommen/wegfallen
  const fk = m.eid + '|' + pts.map(p => p.join(',')).join(';');
  if (fk !== mFit) { mFit = fk; setTimeout(() => { mMap.invalidateSize(); if (pts.length > 1) mMap.fitBounds(L.latLngBounds(pts).pad(.15), { maxZoom: 16 }); else if (pts.length) mMap.setView(pts[0], 16); else mMap.setView([47.4655, 9.5905], 13); }, 80); }
}


/* Laufschrift: kurzer Text steht still in der Mitte (immer sichtbar), langer Text läuft */
function marqFit() { const b = $('#mMarq'), t = $('#mMarqT'); if (b.hidden) return; b.classList.add('fix'); const passt = t.scrollWidth <= b.clientWidth - 40; b.classList.toggle('fix', passt); }
addEventListener('resize', () => requestAnimationFrame(marqFit));

/* ---------- Wetterradar (Test): wechselt links mit den Zählern pro Status (Karte rechts und QR-Code bleiben) ----------
   Quelle RainViewer (frei, Radar der letzten 2 Std., max. Zoom 7 → vergrössert dargestellt). Region Thal SG. */
const RV_URL = 'https://api.rainviewer.com/public/weather-maps.json', THAL = [47.4667, 9.5667];
const WX_BOX = [[47.25, 9.25], [47.68, 9.88]];   // ca. ±25 km um Thal (Bodensee bis Appenzell/Vorarlberg)
const WX_AUF = 30000, WX_RAD = 20000;      // 30 s Zähler, 20 s Radar
let wxMap = null, wxLayers = [], wxFrames = [], wxAnim = null, wxLoadT = 0, wxCycle = 0, wxShown = false, wxErr = '';
const radarOn = () => S.ruhe.radarOn !== false;
async function wxLaden() {
  if (Date.now() - wxLoadT < 9 * 60000) return; wxLoadT = Date.now();
  try { const j = await fetch(RV_URL).then(r => { if (!r.ok) throw 0; return r.json(); });
    const host = j.host || 'https://tilecache.rainviewer.com', past = ((j.radar || {}).past || []).slice(-6);
    if (!past.length) { wxErr = 'Keine Radarbilder erhalten'; return; }
    wxErr = '';
    if (!wxMap) { wxMap = L.map('wxMap', { zoomControl: false, attributionControl: true, zoomSnap: .25 }).fitBounds(WX_BOX);
      L.tileLayer(TILE, { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }).addTo(wxMap);
      L.marker(THAL, { icon: L.divIcon({ className: '', iconSize: [1, 1], html: '<div class="wxpin"></div><span>Thal</span>' }) }).addTo(wxMap); }
    wxLayers.forEach(l => wxMap.removeLayer(l));
    wxFrames = past; wxLayers = past.map(f => L.tileLayer(`${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: 0, maxNativeZoom: 7, maxZoom: 19, zIndex: 5, attribution: 'Radar © <a href="https://www.rainviewer.com">RainViewer</a>' }).addTo(wxMap));
    $('#wxTl').innerHTML = past.map(() => '<i></i>').join('');
  } catch (e) { wxErr = 'Wetterradar zurzeit nicht erreichbar (Internet/Firewall?)'; wxLoadT = Date.now() - 8 * 60000; /* in ~1 Min. nochmals */ }
}
/* Niederschlag in Thal jetzt und in den nächsten 3 Std. (Open-Meteo) – damit «kein Regen» klar ist */
let wxRegenT = 0;
async function wxRegen() {
  if (Date.now() - wxRegenT < 10 * 60000) return; wxRegenT = Date.now();
  try { const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${THAL[0]}&longitude=${THAL[1]}&current=precipitation&hourly=precipitation&forecast_hours=3&timezone=Europe%2FZurich`).then(r => { if (!r.ok) throw 0; return r.json(); });
    const jetzt = w.current.precipitation || 0, bald = (w.hourly.precipitation || []).reduce((a, b) => a + b, 0);
    $('#wxNow').textContent = jetzt > 0 ? `Thal: es regnet (${jetzt.toFixed(1)} mm)` : bald > 0.1 ? `Thal: trocken · Regen in den nächsten 3 Std. möglich` : 'Thal: kein Niederschlag, auch nicht erwartet';
  } catch (e) { wxRegenT = Date.now() - 8 * 60000; $('#wxNow').textContent = ''; }
}
function wxFrame(i) {
  wxLayers.forEach((l, k) => l.setOpacity(k === i ? .75 : 0));
  const f = wxFrames[i]; if (f) $('#wxZeit').textContent = `Region Thal SG · ${hm(f.time * 1000)} Uhr${i === wxFrames.length - 1 ? ' (neustes)' : ''}`;
  [...$('#wxTl').children].forEach((x, k) => x.classList.toggle('on', k <= i));
}
function wxZeig(on) {
  if (on === wxShown) return; wxShown = on; $('#mWx').classList.toggle('on', on); clearInterval(wxAnim);
  if (!on) return;
  if (!wxLayers.length) { $('#wxZeit').textContent = wxErr || 'Radar wird geladen …'; $('#wxTl').innerHTML = ''; return; }
  wxMap.invalidateSize(); wxMap.fitBounds(WX_BOX); wxRegen();
  let i = 0; wxFrame(0); wxAnim = setInterval(() => { i = (i + 1) % (wxLayers.length + 3); wxFrame(Math.min(i, wxLayers.length - 1)); }, 700); // letztes Bild etwas länger
}
setInterval(() => {
  const aktiv = !$('#vMf').hidden && radarOn();
  if (!aktiv) { wxZeig(false); wxCycle = 0; return; }
  wxLaden();
  if (!wxCycle) wxCycle = Date.now() - WX_AUF + 10000;   // erstes Radar schon nach 10 s
  wxZeig((Date.now() - wxCycle) % (WX_AUF + WX_RAD) >= WX_AUF);
}, 1000);

/* ---------- Was wird angezeigt? ---------- */
function route() {
  if (!S.staff && !(S.scr && S.scr.paired)) { show('vPair'); return; }
  const c = S.cur, on = c && c.aktiv && Date.now() < c.bis && (!S.scr || S.scr.layout !== 'ruhe');
  if (on) { if ($('#vAlarm').hidden) { show('vAlarm'); renderAlarm(); } if (c.t !== S.lastAlarm) { S.lastAlarm = c.t; renderAlarm(); gong(); } }
  else if (mfOn() && (!S.scr || S.scr.layout !== 'ruhe')) { if ($('#vMf').hidden) { show('vMf'); mFit = ''; renderMf(); } }
  else if ($('#vRuhe').hidden) { show('vRuhe'); renderRuhe(); }
}

/* ---------- Verbindungsstatus (diskret oben rechts) ---------- */
let stZ = 'wait';
function stat(z) { if (z) stZ = z; const el = $('#st'), off = !navigator.onLine;
  const [c, t] = off ? ['err', 'Offline'] : stZ === 'ok' ? ['ok', 'Verbunden'] : stZ === 'cache' ? ['w', 'Verbinde … (zwischengespeichert)'] : stZ === 'denied' ? ['err', 'Kein Zugriff – Regeln veröffentlichen'] : stZ === 'err' ? ['err', 'Verbindungsfehler'] : stZ === 'pair' ? ['ok', 'Verbunden – wartet auf Kopplung'] : ['w', 'Verbinde …'];
  el.className = c; $('#stT').textContent = t; }
addEventListener('online', () => stat()); addEventListener('offline', () => stat());

/* ---------- Firebase ---------- */
async function boot() {
  let appM, Au, F;
  try { [appM, Au, F] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]); }
  catch (e) { $('#off').hidden = false; stat('err'); setTimeout(() => location.reload(), 60000); return; }
  // Vorschau auf einem Gerät mit Konto: Standard-App (gleiches Login wie die Verwaltung); TV: eigene anonyme App-Instanz
  const app = VORSCHAU ? (appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase)) : appM.initializeApp(CFG.firebase, 'alarmdisplay');
  const auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
  const fs = F.getFirestore(app);
  let user = await new Promise(r => { const u = Au.onAuthStateChanged(auth, x => { u(); r(x); }); });
  if (VORSCHAU && user && !user.isAnonymous) S.staff = true;
  else if (VORSCHAU) {   // Vorschau ohne Anmeldung: nicht als TV registrieren, sondern auf das Login verweisen
    show('vPair'); $('#code').textContent = '🔒';
    $('#vPair p').textContent = 'Vorschau: zuerst in der Kachel «Alarmdisplay» anmelden.';
    $('#vPair p:last-of-type').innerHTML = '<a href="./" style="color:#fff">Zur Anmeldung</a> – danach diese Seite neu laden.';
    return;
  }
  else { if (!user) user = (await Au.signInAnonymously(auth)).user;
    const ref = F.doc(fs, 'ad_screens', user.uid);
    let snap = null; try { snap = await F.getDoc(ref); } catch (e) {}
    if (!snap || !snap.exists()) { const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
      await F.setDoc(ref, { code, t: Date.now(), seen: Date.now(), ua: navigator.userAgent.slice(0, 120) }).catch(() => {}); }
    let lastReload = null;
    F.onSnapshot(ref, d => {
      if (!d.exists()) { location.reload(); return; }          // entfernt → neu anmelden, neuer Code
      if (!d.data().paired) stat('pair');
      const v = d.data(); const was = S.scr && S.scr.paired; S.scr = v; $('#code').textContent = v.code || '······';
      if (lastReload === null) lastReload = v.reload || 0; else if (v.reload && v.reload !== lastReload) location.reload();
      if (v.paired && !was) { listen(); $('#tap').hidden = false; }
      if (S.cur) { mapKey = ''; if (!$('#vAlarm').hidden) renderAlarm(); }
      route();
    }, e => stat(e && e.code === 'permission-denied' ? 'denied' : 'err'));
    setInterval(() => F.updateDoc(ref, { seen: Date.now() }).catch(() => {}), 60000);
    F.updateDoc(ref, { seen: Date.now() }).catch(() => {});
  }
  function listen() {
    if (listen.on) return; listen.on = true;
    F.onSnapshot(F.doc(fs, 'ad_state', 'current'), { includeMetadataChanges: true }, d => { stat(d.metadata.fromCache ? 'cache' : 'ok'); if (d.metadata.hasPendingWrites) return; S.cur = d.exists() ? d.data() : null; $('#off').hidden = true; if (S.cur && !$('#vAlarm').hidden) renderAlarm(); route(); }, e => { $('#off').hidden = false; stat(e && e.code === 'permission-denied' ? 'denied' : 'err'); });
    F.onSnapshot(F.doc(fs, 'ad_state', 'ruhe'), d => { S.ruhe = d.exists() ? d.data() : {}; renderRuhe(); galStart(); wetterStart(); newsStart(); route(); }, () => {});
    F.onSnapshot(F.doc(fs, 'ad_state', 'mf'), d => { S.mf = d.exists() ? d.data() : null; if (mfOn() && !$('#vMf').hidden) renderMf(); route(); }, () => {});
    F.onSnapshot(F.collection(fs, 'ad_bilder'), q => { S.bilder = q.docs.map(d => d.data()).sort((a, b) => (a.n || 0) - (b.n || 0)).map(b => b.d); galStart(); }, () => {});
  }
  if (S.staff) { listen(); $('#tap').hidden = false; }
  route();
}
addEventListener('online', () => $('#off').hidden = true); addEventListener('offline', () => $('#off').hidden = false);
setTimeout(() => location.reload(), 6 * 3600000 + Math.random() * 600000); // alle ~6 Std. frisch laden (Speicher, Updates)
tick(); boot();
window.AD_TEST = { S, route, wxZeig, wxLaden, wxStart: v => { wxCycle = v; }, renderAlarm, renderRuhe, renderMf, galStart, wetter, newsStart };  // nur für automatische Tests
