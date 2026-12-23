/* Demo-Szenario (nur im Demo-Modus geladen, siehe fwdemo.js).
   Zwei Beispielfälle, beide frei erfunden:
   1) «DEMO Brand Mehrfamilienhaus», Hauptstrasse 12, Rheineck – aktiver Einsatz der Startseite:
      Atemschutz mit mehreren Trupps, Checklisten beim Einsatzleiter, Einsatzjournal, Einsatzbilder, Alarm auf dem Alarmdisplay.
   2) «DEMO Unwetter Rheintal» – Mehrfachereignis mit Aufträgen in Rheineck, Thal und Lutzenberg,
      alle paar Minuten kommt ein neuer Auftrag dazu, die bestehenden laufen Reko → Disposition → vor Ort → abgeschlossen.
   Mit opt.plan (Einstellungen › Muster / Demo › «Demo-Einsatz auslösen») spielt Fall 1 stattdessen beim gewählten Musterplan
   (Stichwort, Adresse, Ort und Plan aus FWMuster.alarm); Atemschutz und Bilder nur bei Brand/BMA/Chemie.
   build(t0) liefert eine Liste von Schritten { id, at, run(c) }. Jeder Schritt wird genau einmal ausgeführt, sobald seine Zeit da ist
   (auch nachträglich, wenn die App eine Weile zu war). Der Demo-Start t0 liegt mitten im Einsatz: Alarm war 22 Min. vorher. */
(function () {
'use strict';
const M = 60000;
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const durMS = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
const jHash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) | 0; return (h >>> 0).toString(36); };
const rng = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Bilder für «Einsatzbilder» (gezeichnet, klar als Demo beschriftet) ---------- */
function drawFoto(kind, title, t, ort) {
  const W = 640, H = 480, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const thermal = kind === 'waerme';
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, thermal ? '#0b1440' : '#3a4048'); sky.addColorStop(1, thermal ? '#1d2a6b' : '#8a8f96'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (!thermal) { g.fillStyle = '#5d6a5a'; g.fillRect(0, 380, W, 100); g.fillStyle = '#6f6f6f'; g.fillRect(0, 410, W, 70); }
  // Haus
  g.fillStyle = thermal ? '#26357e' : '#d9cdb8'; g.fillRect(150, 150, 300, 240);
  g.fillStyle = thermal ? '#1b2766' : '#7b3b2a'; g.beginPath(); g.moveTo(130, 155); g.lineTo(300, 60); g.lineTo(470, 155); g.closePath(); g.fill();
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { g.fillStyle = thermal ? '#2e3f92' : '#3d4a57'; g.fillRect(175 + k * 70, 175 + r * 70, 40, 45); }
  const glow = (x, y, rad, inner, outer) => { const gr = g.createRadialGradient(x, y, 2, x, y, rad); gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
  if (thermal) { glow(265, 200, 70, '#fff3a0', 'rgba(255,90,0,0)'); glow(330, 190, 45, '#ffd34d', 'rgba(255,60,0,0)'); glow(220, 260, 30, '#ff9a2e', 'rgba(200,30,0,0)'); }
  if (kind === 'rauch' || kind === 'brand') { for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${60 + i * 6},${60 + i * 6},${64 + i * 6},.55)`; g.beginPath(); g.arc(250 + Math.sin(i) * 40 + i * 8, 170 - i * 14, 30 + i * 3, 0, 7); g.fill(); } }
  if (kind === 'brand' || kind === 'rauch') { glow(265, 197, 34, '#ffe066', 'rgba(255,80,0,0)'); glow(335, 197, kind === 'brand' ? 30 : 16, '#ffb703', 'rgba(255,60,0,0)'); }
  if (kind === 'luefter') { g.fillStyle = '#c8102e'; g.fillRect(270, 330, 60, 55); g.strokeStyle = '#222'; g.lineWidth = 4; g.beginPath(); g.arc(300, 357, 22, 0, 7); g.stroke(); }
  if (kind === 'leiter' || kind === 'ankunft' || kind === 'brand') { // Fahrzeug
    g.fillStyle = '#c8102e'; g.fillRect(kind === 'leiter' ? 430 : 40, 330, 170, 70); g.fillStyle = '#e8e8e8'; g.fillRect(kind === 'leiter' ? 560 : 170, 342, 32, 24);
    g.fillStyle = '#111'; for (const dx of [30, 130]) { g.beginPath(); g.arc((kind === 'leiter' ? 430 : 40) + dx, 402, 15, 0, 7); g.fill(); }
    if (kind === 'leiter') { g.strokeStyle = '#ddd'; g.lineWidth = 8; g.beginPath(); g.moveTo(480, 335); g.lineTo(340, 205); g.stroke(); }
  }
  if (kind === 'nach') { g.fillStyle = 'rgba(20,20,20,.55)'; g.fillRect(245, 175, 110, 45); }
  // Beschriftung
  g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, H - 54, W, 54);
  g.fillStyle = '#f2b705'; g.fillRect(0, H - 54, 92, 54); g.fillStyle = '#16181a'; g.font = 'bold 22px sans-serif'; g.fillText('DEMO', 14, H - 20);
  g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.fillText(title, 106, H - 28); g.font = '15px sans-serif'; g.fillText('Beispielbild · ' + (ort || 'Hauptstrasse 12, Rheineck') + ' · ' + hm(t), 106, H - 9);
  const full = c.toDataURL('image/jpeg', 0.6).split(',')[1];
  const tc = document.createElement('canvas'); tc.width = 240; tc.height = 180; tc.getContext('2d').drawImage(c, 0, 0, 240, 180);
  return { full, thumb: tc.toDataURL('image/jpeg', 0.6), w: W, h: H };
}

function build(T, opt) {
  const S = []; const step = (id, at, run) => S.push({ id, at, run });
  const tA = T - 22 * M, FWK = 'fw-' + tA, JID = 'fw' + tA;
  // Ausgelöst aus Einstellungen › Muster / Demo bei einem Musterplan: Alarm genau dort (opt.plan = id des Plans)
  const AP = opt.plan && window.FWMuster && FWMuster.alarm ? FWMuster.alarm(opt.plan) : null;
  const ART = AP ? AP.art : 'brand', HAUS = !AP || ['brand', 'bma', 'chemie'].includes(ART);
  const E = AP ? { bez: 'DEMO ' + AP.stw, adr: AP.adr, el: 'Hptm Marco Demo', lat: AP.lat, lng: AP.lng, t: tA, demo: true }
    : { bez: 'DEMO Brand Mehrfamilienhaus', adr: 'Hauptstrasse 12, 9424 Rheineck', el: 'Hptm Marco Demo', lat: 47.46695, lng: 9.59135, t: tA, demo: true };
  const PLAN = AP ? AP.id : 'muster-mfh-rheineck', STUFE = AP ? AP.stufe : 'Stufe 2', BEM = AP ? AP.bem : 'Starke Rauchentwicklung, Person am Fenster im 2. OG gemeldet';
  // Route ab Depot (Luftlinie, für die Anzeige genügt das)
  const DEP = { la: 47.4655, lo: 9.5905 }, KM = Math.hypot((E.lng - DEP.lo) * 75250, (E.lat - DEP.la) * 111320) / 1000;
  const ROUTE = AP ? { dep: 'Depot Rheineck', depPos: DEP, min: +(2 + KM * 1.4).toFixed(1), km: +(KM * 1.3).toFixed(1), path: [[DEP.la, DEP.lo], [E.lat, E.lng]].map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(';'), sperrBahn: 0 }
    : { dep: 'Depot Rheineck', depPos: DEP, min: 2.4, km: 0.5, path: '47.46550,9.59050;47.46600,9.59080;47.46650,9.59110;47.46695,9.59135', sperrBahn: 0 };
  const ASUE = 'demo-asue', MF = 'demo-mf', MFJ = 'mf' + MF;
  const mfUrl = new URL('../mehrfach/checkin.html', opt.base).href;

  /* ---------- Journal-Helfer ---------- */
  let jn = 0;
  const J = (t, text, src, who, prio) => { const id = 'demo-j' + (++jn); step('j' + jn, t, c => c.set(`journale/${JID}/eintraege/${id}`, { id, t, text, src: src || 'text', who: who || 'Demo-Journalführer', dev: 'Demo', created: t, ...(prio ? { prio: true } : {}) })); };

  /* ---------- Grundlage (sofort) ---------- */
  step('init', T - 30 * M, c => {
    try { localStorage.setItem('fw-einsatz', JSON.stringify(E)); } catch (e) {}
    // Muster-Einsatzpläne (inkl. PDF) + Index für «Einsatzplan vorhanden»
    if (window.FWMuster) { try { localStorage.setItem('fw-plaene', JSON.stringify({ t: T, list: FWMuster.index() })); } catch (e) {}
      FWMuster.saveAll((p, d) => Promise.resolve(c.set(p, d)), 'Demo').catch(() => {}); }
    // Muster-Artikel fürs Wiki (mit PDF und Suchtext)
    if (window.FWMusterWiki) FWMusterWiki.saveAll((p, d) => Promise.resolve(c.set(p, d)), 'Demo').catch(() => {});
    c.set(`journale/${JID}`, { title: E.bez, ort: E.adr, el: E.el, fu: 'Demo-Journalführer', start: tA, end: null, closed: false, createdBy: 'Demo', fw: FWK });
    c.set(`bi_einsaetze/${JID}`, { title: E.bez, ort: E.adr, el: E.el, fw: FWK, created: tA, closed: false, offen: true });
    c.set(`einsaetze/${ASUE}`, { created: tA + 4 * M, start: tA + 8 * M, end: null, closed: false, ereignis: E.bez, ort: E.adr, asue: 'Gfr Sandra Huber', aso: 'Lt Nadine Frei', el: E.el, fw: FWK, floors: 'UG -1, EG, 1. OG, 2. OG, 3. OG, Dach' });
    // Checklisten-Vorlagen: Standard + Beispiele
    const CL = (window.FWCL && FWCL.DEFAULTS) || [];
    CL.forEach(d => c.set(`cl_vorlagen/${d.id}`, { ...d, muster: true, upd: tA - 86400e3, by: 'Demo' }));
    EXTRA_CL.forEach(d => c.set(`cl_vorlagen/${d.id}`, { ...d, upd: tA - 86400e3, by: 'Demo' }));
    c.set(`el_einsaetze/${JID}`, { bez: E.bez, adr: E.adr, el: E.el, lat: E.lat, lng: E.lng, t: tA, fw: FWK, stufe: STUFE, closed: false, ticks: {}, extra: ['cl-demo-as'], hidden: [], rh: { int: 10, last: T - 3 * M }, rap: [{ id: 'demo-rap1', art: 'Abspracherapport', t: tA + 20 * M, ort: 'ELW', by: 'Demo' }, { id: 'demo-rap2', art: '1. Lagerapport', t: Math.ceil((T + 25 * M) / (5 * M)) * 5 * M, ort: 'ELW', by: 'Demo' }], created: tA + M, by: 'demo@fw-rtl.demo' });
    // Alarmdisplay: ein Demo-Bildschirm und der Alarm (bis 10 Min. nach Demo-Start, danach zeigt der TV das Mehrfachereignis)
    c.set('ad_screens/demo-tv', { code: 'DEMO01', t: T - 86400e3, seen: T + 365 * 86400e3, ua: 'Demo', paired: true, name: 'Demo-TV Depot Rheineck', layout: 'karte' });
    c.set('ad_state/current', { aktiv: true, test: false, t: tA, bis: T + 10 * M, stw: E.bez, stufe: STUFE, adr: E.adr, bem: BEM, lat: E.lat, lng: E.lng, plaene: window.FWMuster ? FWMuster.hits(PLAN) : [], route: ROUTE, by: 'demo@fw-rtl.demo' });
    c.set('ad_state/ruhe', { text: 'DEMO – Beispielanzeige', mfOn: true });
  });

  /* ---------- Einsatzjournal (Brand) ---------- */
  if (!AP) {
  J(tA, 'Alarmierung: Brand Mehrfamilienhaus, Hauptstrasse 12, Rheineck – Person im 2. OG gemeldet', 'auto', 'Alarm');
  J(tA + 5 * M, 'Ankunft TLF: starke Rauchentwicklung aus 2. OG, eine Person am Fenster');
  J(tA + 6 * M, 'Entschluss EL: Menschenrettung über Treppenhaus mit AS-Trupp 1, Autodrehleiter in Stellung bringen', 'text', 'Hptm Marco Demo');
  J(tA + 10 * M, 'Polizei vor Ort, Hauptstrasse zwischen Bahnhofstrasse und Thalerstrasse gesperrt');
  J(tA + 14 * M, 'Rettungsdienst vor Ort, Patientensammelstelle beim Parkplatz Rathaus');
  J(tA + 18 * M, 'Strom im Gebäude abgeschaltet, Elektrizitätswerk informiert');
  J(T + 1 * M, 'Trupp 1: eine Person aus dem 2. OG gerettet und dem Rettungsdienst übergeben', 'text', 'Hptm Marco Demo', true);
  J(T + 5 * M, 'Lage: Brand im 2. OG unter Kontrolle, Rauch im Dachstock');
  J(T + 9 * M, 'Lüfter am Hauseingang in Betrieb (Überdruckbelüftung)');
  J(T + 12 * M, 'Nachbarhaus Nr. 14 kontrolliert: keine Rauchausbreitung');
  J(T + 16 * M, 'Feuer aus', 'text', 'Hptm Marco Demo', true);
  J(T + 21 * M, 'Wärmebildkamera: Glutnester in der Zwischendecke 2. OG, Trupp 4 öffnet Decke');
  J(T + 27 * M, 'Gemeinde informiert: Notunterkunft für 6 Bewohner im Hotel organisiert');
  J(T + 36 * M, 'Polizei übernimmt Brandermittlung, Brandobjekt bleibt gesperrt');
  J(T + 46 * M, 'Ablösung der Mannschaft, Verpflegung im Depot Rheineck bestellt');
  J(T + 62 * M, 'Brandwache bis morgen 07:00 Uhr organisiert (2 AdF pro Schicht)');
  J(T + 75 * M, 'Material retabliert, Fahrzeuge wieder einsatzbereit');
  } else {
    // Journal passend zum Musterplan (kurz und allgemein)
    const TX = {
      brand: ['Ankunft TLF: Rauch sichtbar, Erkundung läuft', 'Entschluss EL: Brandbekämpfung mit AS-Trupps, Riegelstellung zu den Nachbargebäuden', 'Feuer unter Kontrolle', 'Feuer aus', 'Nachkontrolle mit Wärmebildkamera'],
      bma: ['Ankunft TLF: BMA-Tableau abgefragt, Melder lokalisiert', 'Erkundung mit AS-Trupp im betroffenen Geschoss', 'Ursache gefunden: leichte Rauchentwicklung, keine Ausbreitung', 'Räume belüftet, BMA zurückgestellt', 'Übergabe an Betreiber'],
      vu: ['Ankunft: Unfallstelle abgesichert, Fahrbahn durch Polizei gesperrt', 'Entschluss EL: Brandschutz aufbauen, Personen betreuen', 'Eingeklemmte Person befreit und dem Rettungsdienst übergeben', 'Auslaufende Betriebsstoffe gebunden', 'Fahrbahn gereinigt, Übergabe an Polizei und Strassenunterhalt'],
      wasser: ['Ankunft: Ufer abgesucht, Boot angefordert', 'Entschluss EL: Ufer in Abschnitte aufteilen, Seerettung alarmiert', 'Sperre / Suche im Wasser im Gang', 'Lage stabil, Einsatz läuft weiter', 'Übergabe an Polizei'],
      chemie: ['Ankunft: Gefahrenbereich abgesperrt (Windrichtung beachten)', 'Entschluss EL: Chemiewehr aufgeboten, Dekontaminationsplatz einrichten', 'Austritt gestoppt, Stoff gebunden', 'Messungen unauffällig', 'Übergabe an Betreiber und Fachstelle'],
      tech: ['Ankunft: Bahn informiert, Strom der Fahrleitung abgeschaltet und geerdet', 'Entschluss EL: Gleisbereich ausleuchten, Bergung vorbereiten', 'Person geborgen und dem Rettungsdienst übergeben', 'Gleis frei gemeldet', 'Übergabe an Polizei']
    }[ART] || [];
    J(tA, `Alarmierung: ${AP.stw}, ${E.adr} – ${BEM}`, 'auto', 'Alarm');
    J(tA + 3 * M, `Einsatzplan vorhanden: ${AP.plan}`, 'auto', 'Einsatzpläne');
    [tA + 6 * M, tA + 8 * M, T + 6 * M, T + 18 * M, T + 40 * M].forEach((t, i) => TX[i] && J(t, TX[i], 'text', i === 1 ? 'Hptm Marco Demo' : undefined, i === 2));
    J(T + 75 * M, 'Material retabliert, Fahrzeuge wieder einsatzbereit');
  }

  /* ---------- Führungsrhythmus beim Einsatzleiter ---------- */
  for (let k = 1; k <= 9; k++) { const t = T - 3 * M + k * 10 * M;
    step('rh' + k, t, c => { if (c.get(`el_einsaetze/${JID}`)) c.merge(`el_einsaetze/${JID}`, { rh: { int: 10, last: t }, upd: t }); });
    J(t, 'Lagebeurteilung erfolgt (nächste in 10 Min.)', 'auto', 'Einsatzleiter'); }   // gleicher Text wie der Einsatzleiter (Führungsrhythmus)

  /* ---------- Checklisten abhaken (beim Einsatzleiter) ---------- */
  const allCl = [...((window.FWCL && FWCL.DEFAULTS) || []), ...EXTRA_CL];
  const tickPlan = [];
  for (const cid of ['cl-brand', 'cl-demo-as']) {
    const c0 = allCl.find(x => x.id === cid); if (!c0 || !window.FWCL) continue;
    const items = FWCL.items(c0.text);
    items.forEach((it, i) => { const frac = (i + 1) / items.length; if (frac > 0.92) return; // die letzten Punkte bleiben offen
      tickPlan.push({ t: tA + 3 * M + Math.round(frac * 50 * M) + (cid === 'cl-demo-as' ? 2 * M : 0), cid, name: c0.name, it }); });
  }
  tickPlan.sort((a, b) => a.t - b.t).forEach((x, i) => {
    step('tick' + i, x.t, c => { const p = `el_einsaetze/${JID}`, d = c.get(p); if (!d) return; d.ticks = d.ticks || {};
      d.ticks[x.cid + '~' + x.it.id] = { t: x.t, by: 'Hptm Marco Demo', cl: x.name, txt: x.it.text, pf: !!x.it.pflicht, sec: x.it.sec || '' }; d.upd = x.t; c.set(p, d); });
    J(x.t, `☑ Checkliste ${x.name}: ${x.it.text}`, 'checkliste', 'Hptm Marco Demo');
  });

  /* ---------- Atemschutz: mehrere Trupps ---------- */
  const DEFR = 8;
  let ln = 0;
  const alog = (t, text) => { const id = 'demo-a' + (++ln); step('alog' + ln, t, c => c.set(`einsaetze/${ASUE}/log/${id}`, { t, text, dev: 'Atemschutzüberwacher' })); };
  const team = (id, t, T0) => step('team-' + id + '-' + (++ln), t, c => c.set(`einsaetze/${ASUE}/teams/${id}`, clone(T0)));
  function trupp(o) {
    const Tm = { id: o.id, nr: o.nr, kanal: o.kanal, auftrag: o.auftrag, zusatz: '', stock: '', rett: !!o.rett, equip: o.equip || [], status: 'bereit', members: o.mem.map(([name, p0]) => ({ name, p0, full: p0 >= 300, readings: [], pArr: null })), tIn: null, tOut: null, hidden: false };
    team(o.id, o.reg, Tm); alog(o.reg, `Trupp ${o.nr} registriert (${o.rett ? 'Rettungstrupp' : o.auftrag}): ${o.mem.map(m => m[0]).join(', ')}`);
    if (o.tin == null) return;
    const s1 = clone(Tm); s1.status = 'innen'; s1.tIn = o.tin; s1.stock = o.stock; s1.members.forEach(m => { m.readings = [{ t: o.tin, p: m.p0 }]; });
    team(o.id, o.tin, s1); alog(o.tin, `Trupp ${o.nr} Eingang (Funk ${o.kanal}, ${o.stock}, ${o.auftrag}): ${s1.members.map(m => m.name + ' ' + m.p0).join(', ')} bar`);
    J(o.tin, `Atemschutz: Trupp ${o.nr} Eingang ${o.stock} – ${o.auftrag} (${o.mem.map(m => m[0]).join(', ')})`, 'asue', 'Atemschutzüberwachung');
    let cur = s1;
    for (let t = o.tin + 5 * M; t < o.tout; t += 5 * M) {
      if (o.trz && t > o.trz) break;
      const n = clone(cur); n.members.forEach((m, i) => m.readings.push({ t, p: Math.max(60, Math.round(m.p0 - (DEFR + i * 0.7 + (o.rate || 0)) * (t - o.tin) / M)) }));
      team(o.id, t, n); alog(t, `Trupp ${o.nr} Druck: ${n.members.map(m => m.name + ' ' + m.readings[m.readings.length - 1].p).join(', ')} bar`); cur = n;
    }
    if (o.trz) { const n = clone(cur); n.status = 'rueckzug'; team(o.id, o.trz, n); alog(o.trz, `Trupp ${o.nr} Rückzug angetreten`); cur = n; }
    const n = clone(cur); n.status = 'draussen'; n.tOut = o.tout; n.members.forEach((m, i) => m.readings.push({ t: o.tout, p: Math.max(50, Math.round(m.p0 - (DEFR + i * 0.7 + (o.rate || 0)) * (o.tout - o.tin) / M)) }));
    team(o.id, o.tout, n); alog(o.tout, `Trupp ${o.nr} draussen nach ${durMS(o.tout - o.tin)} Min. – ${n.members.map(m => m.name + ' ' + m.readings[m.readings.length - 1].p).join(', ')} bar`);
    J(o.tout, `Atemschutz: Trupp ${o.nr} draussen nach ${Math.round((o.tout - o.tin) / M)} Min.`, 'asue', 'Atemschutzüberwachung');
  }
  alog(tA + 4 * M, 'Einsatz von der Startseite übernommen');
  if (HAUS) {
  trupp({ id: 'demo-t1', nr: '1', kanal: 'K 12', auftrag: 'Menschenrettung', mem: [['Meier', 300], ['Keller', 300]], reg: tA + 5 * M, tin: T - 14 * M, stock: '2. OG', trz: T + 2 * M, tout: T + 6 * M, equip: ['WBK'] });
  trupp({ id: 'demo-t2', nr: '2', kanal: 'K 12', auftrag: 'Brandbekämpfung', mem: [['Huber', 300], ['Graf', 290]], reg: tA + 7 * M, tin: T - 9 * M, stock: '1. OG', trz: T + 8 * M, tout: T + 12 * M });
  trupp({ id: 'demo-t3', nr: '3', kanal: 'K 14', auftrag: 'Rettungstrupp', rett: true, mem: [['Frei', 300], ['Lenz', 300], ['Brunner', 300]], reg: tA + 9 * M });
  trupp({ id: 'demo-t4', nr: '4', kanal: 'K 12', auftrag: 'Brandbekämpfung', mem: [['Koch', 300], ['Weber', 300]], reg: T + 3 * M, tin: T + 6 * M, stock: '2. OG', trz: T + 23 * M, tout: T + 27 * M, rate: 0.5 });
  trupp({ id: 'demo-t5', nr: '5', kanal: 'K 14', auftrag: 'Belüftung, Kontrolle Dachstock', mem: [['Schmid', 300], ['Baumann', 300]], reg: T + 10 * M, tin: T + 13 * M, stock: 'Dach', trz: T + 30 * M, tout: T + 34 * M });
  trupp({ id: 'demo-t6', nr: '6', kanal: 'K 12', auftrag: 'Glutnester ablöschen', mem: [['Meier', 300], ['Keller', 300]], reg: T + 28 * M, tin: T + 32 * M, stock: '2. OG', trz: T + 54 * M, tout: T + 58 * M, rate: -1 });
  step('asue-end', T + 80 * M, c => { const m = c.get(`einsaetze/${ASUE}`); if (m) c.set(`einsaetze/${ASUE}`, { ...m, end: T + 80 * M }); });
  alog(T + 80 * M, 'Atemschutzeinsatz beendet');
  }

  /* ---------- Einsatzbilder ---------- */
  const FOTOS = [
    [T - 16 * M, 'ankunft', 'Ankunft – Rauch aus 2. OG', 'KP', 'kp'], [T - 12 * M, 'leiter', 'Autodrehleiter in Stellung', 'KP', 'kp'], [T - 8 * M, 'brand', 'Brandbekämpfung 2. OG', 'Sdt Weber', 'qr'],
    [T - 3 * M, 'rauch', 'Rauch im Dachstock', 'Sdt Weber', 'qr'], [T + 4 * M, 'brand', 'Löschangriff über Treppenhaus', 'Kpl Brunner', 'qr'], [T + 10 * M, 'luefter', 'Lüfter am Hauseingang', 'KP', 'kp'],
    [T + 19 * M, 'waerme', 'Wärmebild Zwischendecke', 'Wm Graf', 'qr'], [T + 29 * M, 'nach', 'Brandraum nach dem Löschen', 'KP', 'kp'], [T + 44 * M, 'nach', 'Übergabe an Polizei', 'Lt Frei', 'qr']
  ];
  (HAUS ? FOTOS : []).forEach(([t, kind, name, by, src], i) => step('foto' + i, t, c => {
    let im; try { im = drawFoto(kind, name, t, AP ? E.adr.split(',')[0] : ''); } catch (e) { return; }
    const fid = 'demo-f' + i, CH = 700000, parts = []; for (let k = 0; k < im.full.length; k += CH) parts.push(im.full.slice(k, k + CH));
    parts.forEach((d, k) => c.set(`bi_einsaetze/${JID}/fotos/${fid}/chunks/${String(k).padStart(3, '0')}`, { d }));
    c.set(`bi_einsaetze/${JID}/fotos/${fid}`, { name, t, by, w: im.w, h: im.h, n: parts.length, size: im.full.length, thumb: im.thumb, src, uid: 'demo' });
  }));

  /* ---------- Alarmdisplay: zweiter Alarm später ---------- */
  step('ad2', T + 40 * M, c => c.set('ad_state/current', { aktiv: true, test: false, t: T + 40 * M, bis: T + 52 * M, stw: 'DEMO Verkehrsunfall, eingeklemmte Person', stufe: 'Stufe 1', adr: 'Haufen, 9426 Lutzenberg', bem: 'PW gegen Baum, 1 Person eingeklemmt', lat: 47.4618, lng: 9.5795, plaene: window.FWMuster ? FWMuster.hits('muster-schule-lutzenberg') : [], route: { dep: 'Depot Rheineck', depPos: { la: 47.4655, lo: 9.5905 }, min: 6.8, km: 3.1, path: '47.46550,9.59050;47.46480,9.58700;47.46420,9.58300;47.46350,9.58000;47.46180,9.57950', sperrBahn: 0 }, by: 'demo@fw-rtl.demo' }));

  /* ---------- Lagekarte: Lageskizze zum Brand, wird laufend ergänzt ---------- */
  const LK = 'einsatzkarte.', SKID = 'demo-lage';
  const P = (dx, dy) => ({ latitude: +(E.lat + dy / 111320).toFixed(6), longitude: +(E.lng + dx / 75250).toFixed(6) });   // Meter Ost/Nord ab Brandobjekt
  const sym = (id, typeId, dx, dy, x) => ({ id, typeId, coordinate: P(dx, dy), rotation: 0, scale: 1, z: 18, ...(x || {}) });
  const poly = (id, typeId, pts) => ({ id, typeId, points: pts.map(([x, y]) => P(x, y)) });
  const lage = (id, t, fn) => step('lage-' + id, t, c => {
    const ls = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const d = ls(LK + 'skizze.' + SKID, { symbols: [], lines: [] }); fn(d);
    const idx = ls(LK + 'skizzen.v1', []), n = d.symbols.length + d.lines.length + (d.pin ? 1 : 0);
    let sk = idx.find(x => x.id === SKID);
    if (!sk) { sk = { id: SKID, name: E.bez, ort: E.adr, created: tA + 6 * M, fw: FWK, view: [E.lat, E.lng, 17] }; idx.push(sk); put(LK + 'aktiv', SKID); }
    sk.updated = t; sk.n = n; put(LK + 'skizzen.v1', idx); put(LK + 'skizze.' + SKID, d);
    if (ls(LK + 'aktiv', null) === SKID) put(LK + 'zeichnung.v1', d);
    // wie die Lagekarte: Skizze für den Einsatzleiter (Karte «Lage»)
    c.set('lk_skizzen/' + JID, { d: JSON.stringify({ symbols: d.symbols, lines: d.lines, pin: d.pin || null }), t, name: E.bez, n, by: 'Demo-AdF' });
    try { window.dispatchEvent(new Event('fw-demo-lage')); } catch (e) {}
  });
  const addS = (...a) => d => a.forEach(x => { if (!d.symbols.some(y => y.id === x.id)) d.symbols.push(x); });
  const addL = (...a) => d => a.forEach(x => { if (!d.lines.some(y => y.id === x.id)) d.lines.push(x); });
  lage('1', tA + 6 * M, d => { d.pin = { latitude: E.lat, longitude: E.lng, label: E.adr };
    addS(sym('l-el', 'einsatzleitung', -70, -75), sym('l-tlf', 'sig_tlf', -30, -42), sym('l-f', 'sig_f', 4, 6), sym('l-r', 'sig_r', -6, 10),
      sym('l-wind', 'sig_wind', 40, 40, { rotation: 225 }), sym('l-rauch', 'sig_rauch', 18, 24))(d);
    addL(poly('l-gz', 'gefahrenzone', [[-14, -10], [14, -10], [14, 14], [-14, 14]]),
      poly('l-ra', 'rettungsachse', [[-160, -30], [-80, -28], [0, -26], [90, -24]]))(d); });
  if (!AP) lage('2', tA + 10 * M, addS(sym('l-adl', 'sig_adl', 30, -42), sym('l-txt1', 'text', 85, 12, { text: 'Person 2. OG', color: '#D32F2F' })));
  lage('3', tA + 13 * M, addL(poly('l-sz', 'sperrzone', [[-60, -45], [60, -45], [60, 50], [-60, 50]])));
  lage('4', tA + 15 * M, addS(sym('l-psa', 'patientensammelstelle', -110, -60), sym('l-hlf', 'sig_hlf', -90, -42)));
  if (!AP) lage('5', T + 3 * M, d => { d.symbols = d.symbols.filter(x => x.id !== 'l-txt1'); addS(sym('l-txt2', 'text', 85, 12, { text: 'Person gerettet ' + hm(T + M), color: '#2E7D32' }))(d); });
  lage('6', T + 9 * M, addS(sym('l-lue', 'sig_luefter', -2, -17, { rotation: 90 })));
  if (!AP) lage('7', T + 12 * M, addS(sym('l-sus', 'sammelstelle', -95, 30), sym('l-txt3', 'text', -95, 48, { text: '6 Bewohner', color: '#000000' })));
  if (!AP) lage('8', T + 16 * M, d => { d.symbols = d.symbols.filter(x => x.id !== 'l-f' && x.id !== 'l-rauch'); addS(sym('l-txt4', 'text', 85, -2, { text: 'Feuer aus ' + hm(T + 16 * M), color: '#2E7D32' }))(d); });
  lage('9', T + 22 * M, addL(poly('l-vu', 'verkehrsumleitung', [[-220, -70], [160, -70], [160, -10], [-220, -10]])));
  lage('10', T + 30 * M, addS(sym('l-mt', 'sig_mt', -150, -42), sym('l-wr', 'warteraum', -170, -45)));
  if (!AP) lage('11', T + 58 * M, d => { d.lines = d.lines.filter(x => x.id !== 'l-gz'); d.symbols = d.symbols.filter(x => x.id !== 'l-lue' && x.id !== 'l-adl'); addS(sym('l-txt5', 'text', 85, -16, { text: 'Brandwache', color: '#1565C0' }))(d); });

  /* ---------- Mehrfachereignis: läuft immer weiter ---------- */
  mehrfach(T, step, { MF, MFJ, mfUrl });
  return S;
}

/* Checklisten-Beispiele zusätzlich zu den Standardvorlagen */
const EXTRA_CL = [
  { id: 'cl-demo-as', name: 'Atemschutzeinsatz (Beispiel)', prio: 1, trig: 'Brand, Rauch, Atemschutz', text:
`# Vor dem Einsatz
! Atemschutzüberwachung eingerichtet
! Rettungstrupp bereitgestellt
Funkkanal für AS-Trupps festgelegt
# Während
Druckkontrollen alle 10 Min.
Ablösung rechtzeitig planen
Sammelplatz AS-Geräte bezeichnet
# Danach
! Alle Trupps draussen und gemeldet
Geräte retablieren, Flaschen tauschen` },
  { id: 'cl-demo-unwetter', name: 'Unwetter / Elementar (Beispiel)', prio: 2, trig: 'Unwetter, Sturm, Wasser, Hochwasser, Baum, Elementar', text:
`# Lage
! Mehrfachereignisse eröffnet
KP im Depot eingerichtet
Wetterprognose MeteoSchweiz geprüft
# Mittel
Wassersauger und Tauchpumpen verteilt
Sandsäcke beim Werkhof angefordert
# Information
Gemeinde informiert
Infos für den Bildschirm im Depot erfasst` },
  { id: 'cl-demo-oel', name: 'Ölspur (Beispiel)', prio: 3, trig: 'Öl, Ölspur, Chemie', text:
`! Unfallstelle sichern
Ausdehnung der Ölspur erkunden
Ölbindemittel ausbringen
Strasseninspektorat informieren` }
];

/* ---------- Mehrfachereignis simulieren ---------- */
const ORTE = [
  ['Wasser im Gebäude', 'Bahnhofstrasse 5, 9424 Rheineck', 47.4677, 9.5937, 'Keller ca. 20 cm unter Wasser', 'Wassersauger', 'Keller ausgepumpt'],
  ['Baum / Äste', 'Dorfstrasse 20, 9425 Thal', 47.4667, 9.5667, 'Baum liegt halb auf der Fahrbahn', 'Motorsäge', 'Baum zersägt, Strasse frei'],
  ['Strasse blockiert', 'Haufen, 9426 Lutzenberg', 47.4618, 9.5795, 'Geröll und Äste auf der Strasse', 'Pionier', 'Strasse geräumt'],
  ['Wasser im Gebäude', 'Hafenstrasse 8, 9422 Staad', 47.4795, 9.5462, 'Tiefgarage läuft voll', 'Tauchpumpe', 'Tiefgarage leergepumpt'],
  ['Dach / Fassade', 'Rheinstrasse 30, 9424 Rheineck', 47.4642, 9.5948, 'Ziegel lose, Gefahr für Passanten', 'Pionier', 'Dach gesichert, Bereich abgesperrt'],
  ['Baum / Äste', 'Wienacht, 9426 Lutzenberg', 47.4650, 9.5530, 'Ast auf Gartenhaus', 'Motorsäge', 'Ast entfernt'],
  ['Ölspur', 'Buriet, 9425 Thal', 47.4728, 9.5598, 'Ölspur ca. 200 m', 'TLF', 'Ölbindemittel ausgebracht'],
  ['Wasser im Gebäude', 'Thalerstrasse 40, 9424 Rheineck', 47.4661, 9.5858, 'Wasser dringt durch Kellerfenster', 'Wassersauger', 'Kellerfenster abgedichtet, ausgepumpt'],
  ['Dach / Fassade', 'Brenden, 9426 Lutzenberg', 47.4592, 9.5745, 'Blechdach teilweise abgedeckt', 'Pionier', 'Blech gesichert'],
  ['Technische Hilfe', 'Hafen, 9423 Altenrhein', 47.4880, 9.5500, 'Boot hat sich losgerissen', 'MTF', 'Boot gesichert'],
  ['Baum / Äste', 'Kirchgasse, 9425 Thal', 47.4676, 9.5692, 'Grosser Ast auf Parkplatz', 'Motorsäge', 'Ast zersägt'],
  ['Wasser im Gebäude', 'Löwenhof, 9424 Rheineck', 47.4668, 9.5920, 'Liftschacht unter Wasser', 'Tauchpumpe', 'Liftschacht ausgepumpt'],
  ['Strasse blockiert', 'Lutzenbergstrasse, 9426 Lutzenberg', 47.4640, 9.5740, 'Murgang, Strasse verschüttet', 'Pionier', 'Strasse einspurig befahrbar'],
  ['Technische Hilfe', 'Gartenstrasse, 9425 Thal', 47.4655, 9.5640, 'Baugerüst droht umzufallen', 'Pionier', 'Gerüst verankert'],
  ['Wasser im Gebäude', 'Tobel, 9426 Lutzenberg', 47.4570, 9.5650, 'Bach über die Ufer, Keller nass', 'Wassersauger', 'Keller ausgepumpt, Sandsäcke gelegt']
];
const PERS = [['Peter', 'Muster', 'Of'], ['Anna', 'Beispiel', 'Of'], ['Lukas', 'Keller', 'Uof'], ['Sandra', 'Huber', 'Soldat'], ['Reto', 'Brunner', 'Uof'], ['Marco', 'Graf', 'Soldat'], ['Nadine', 'Frei', 'Soldat'], ['Daniel', 'Lenz', 'Soldat'], ['Patrick', 'Koch', 'Uof'], ['Simon', 'Weber', 'Soldat'], ['Michael', 'Schmid', 'Soldat'], ['Laura', 'Baumann', 'Soldat']];
const MITT = [['TLF', 'TLF'], ['Pionier', 'Pionier'], ['MTF 1', 'MTF'], ['MTF 2', 'MTF'], ['Kdo-Fz', 'Kdo-Fz'], ['Wassersauger 1', 'Wassersauger'], ['Wassersauger 2', 'Wassersauger'], ['Tauchpumpe 1', 'Tauchpumpe'], ['Tauchpumpe 2', 'Tauchpumpe'], ['Motorsäge 1', 'Motorsäge'], ['Motorsäge 2', 'Motorsäge'], ['Notstromaggregat', 'Notstromaggregat']];
const pName = i => PERS[i][1] + ' ' + PERS[i][0];
function mehrfach(T, step, k) {
  const R = rng(4242), start = T - 60 * M, END = T + 180 * M;
  const meta = { created: start, start, end: null, closed: false, code: '4711', name: 'DEMO Unwetter Rheintal', el: 'Maj Peter Muster', fu: 'Oblt Anna Beispiel', kp: 'Depot Rheineck', lage: 'Gewitter mit Sturmböen und Starkregen', infos: [] };
  const A = {}, res = {}; const Q = [];
  const push = ev => { let i = Q.length; while (i > 0 && Q[i - 1].t > ev.t) i--; Q.splice(i, 0, ev); };
  // Aufträge: alle ~7 Min. ein neuer, bis 3 Std. nach Demo-Start
  let nr = 0;
  for (let t = start + 3 * M; t <= END; t += Math.round((5 + R() * 5) * M)) {
    const o = ORTE[nr % ORTE.length]; nr++;
    const prio = R() < 0.18 ? 'D' : ['P1', 'P2', 'P2', 'P3'][Math.floor(R() * 4)];
    push({ t, k: 'neu', nr, o, prio });
  }
  push({ t: T + 15 * M, k: 'info', text: 'Verpflegung um ' + hm(T + 75 * M) + ' Uhr im Depot Rheineck' });
  push({ t: T + 35 * M, k: 'info', text: 'Sandsäcke beim Werkhof Thal abholen' });
  push({ t: T + 70 * M, k: 'info', text: 'Unwetterwarnung bis 23 Uhr verlängert' });
  let si = 0, ln = 0; const steps = [];
  const free = (kind, filt) => Object.keys(res).filter(id => res[id].kind === kind && res[id].status === 'verfuegbar' && (!filt || filt(id)));
  const setR = (id, patch, t) => { res[id] = { ...res[id], ...patch, t, unterwegs: null }; return id; };
  const adState = t => ({ aktiv: true, eid: k.MF, name: meta.name, start: meta.start, org: 'Feuerwehr Rheineck-Thal-Lutzenberg', code: meta.code, url: k.mfUrl, infos: meta.infos.map(i => i.text),
    A: Object.values(A).map(a => ({ nr: a.nr, lat: a.lat, lng: a.lng, st: a.status === 'bew' ? (a.sub === 'vorort' ? 'vorort' : 'disp') : a.status, d: a.prio === 'D' && ['offen', 'pendent', 'nach'].includes(a.status) })).sort((x, y) => x.nr - y.nr), t });
  PERS.forEach((p, i) => { res['mp' + i] = { id: 'mp' + i, kind: 'p', status: 'verfuegbar', auftrag: null, t: start }; });
  MITT.forEach((m, i) => { res['mm' + i] = { id: 'mm' + i, kind: 'm', status: 'verfuegbar', auftrag: null, t: start }; });
  const emit = (t, logs, touchA, touchR, metaCh) => {
    const snapA = touchA.map(id => clone(A[id])), snapR = touchR.map(id => clone(res[id])), snapM = metaCh ? clone(meta) : null, ad = adState(t);
    const L = logs.map(text => ({ id: 'demo-m' + (++ln), t, text }));
    steps.push(['mf' + (++si), t, c => {
      if (snapM) c.set(`mf_ereignisse/${k.MF}`, snapM);
      snapA.forEach(a => c.set(`mf_ereignisse/${k.MF}/auftraege/${a.id}`, a));
      snapR.forEach(r => c.set(`mf_ereignisse/${k.MF}/res/${r.id}`, r));
      L.forEach(l => { c.set(`mf_ereignisse/${k.MF}/log/${l.id}`, { t: l.t, text: l.text, dev: 'Demo-KP' });
        const jid = 'mf-' + l.t + '-' + jHash(l.text); c.set(`journale/${k.MFJ}/eintraege/${jid}`, { id: jid, t: l.t, text: l.text, src: 'mf', who: 'Mehrfachereignisse (Demo-KP)', created: l.t }); });
      c.set('ad_state/mf', ad);
    }]);
  };
  // Start: Ereignis, Personal angemeldet, Journal
  steps.push(['mf0', start, c => { c.set(`journale/${k.MFJ}`, { title: meta.name, ort: 'Rheineck, Thal, Lutzenberg', el: meta.el, fu: '', start, end: null, closed: false, createdBy: 'Mehrfachereignisse' }); }]);
  steps.push(['mfset', start - M, c => { if (!c.get('config/mf_settings')) c.set('config/mf_settings', { org: 'Feuerwehr Rheineck-Thal-Lutzenberg',
    personal: PERS.map(([v, n, r], i) => ({ id: 'mp' + i, vorname: v, name: n, rang: r, fkt: ['Einsatzleiter', 'Führungsunterstützung', 'Gruppenführer', 'Maschinistin', 'Gruppenführer', '', '', 'Motorsäge', '', '', '', ''][i], muster: true })),
    mittel: MITT.map(([n, g], i) => ({ id: 'mm' + i, name: n, gattung: g, info: '', muster: true })) }); }]);
  // Grunddaten (Kachel «Einstellungen»): 60 Muster-AdF, Fahrzeuge und Geräte
  steps.push(['stamm', start - M, c => { if (window.FWStamm && !c.get('config/stammdaten')) c.set('config/stammdaten', FWStamm.musterDoc()); }]);
  // Muster-AdF auf die neuen Namen bringen (Demo von früher)
  steps.push(['stamm2', start - M, c => { const d = c.get('config/stammdaten'); if (window.FWStamm && d && d.personen) c.set('config/stammdaten', { ...d, personen: [...d.personen.filter(p => !p.muster), ...FWStamm.musterPersonen()] }); }]);
  // Muster-Feuerwehren bekommen Muster-Mailadressen @example.com (Demo von früher)
  steps.push(['stamm3', start - M, c => { const d = c.get('config/stammdaten'); if (!window.FWStamm || !d || !Array.isArray(d.partner)) return; const MP = FWStamm.musterPartner();
    c.set('config/stammdaten', { ...d, partner: d.partner.map(x => { const m = x.muster && !x.mail && MP.find(y => y.name === x.name); return m && m.mail ? { ...x, mail: m.mail } : x; }) }); }]);
  emit(start, ['Ereignis eröffnet: ' + meta.name, 'KP im Depot Rheineck eingerichtet'], [], Object.keys(res), true);
  while (Q.length) {
    const ev = Q.shift(); const t = ev.t;
    if (ev.k === 'info') { meta.infos.push({ id: 'i' + t, text: ev.text, t }); emit(t, ['Info für den Bildschirm: ' + ev.text], [], [], true); continue; }
    if (ev.k === 'neu') {
      const [art, adr, lat, lng, text, gat, absch] = ev.o, id = 'demo-a' + ev.nr;
      A[id] = { id, nr: ev.nr, tEin: t, quelle: ['Anruf', 'E-Mail', 'Alarm'][ev.nr % 3], art, adresse: adr, lat, lng, prio: ev.prio, melder: ['Fam. Meier', 'Hr. Steiner', 'Fr. Gerber', 'Polizei', 'Gemeinde'][ev.nr % 5], tel: '071 000 00 ' + pad(ev.nr % 100), text, anh: [], status: 'offen', sub: null, assigned: [], gat, absch };
      emit(t, [`Auftrag ${ev.nr} erfasst: ${art}, ${adr}${ev.prio === 'D' ? ' – DRINGEND' : ''}`], [id], [], false);
      if (ev.prio === 'D') push({ t: t + Math.round((1 + R() * 2) * M), k: 'disp', id, tries: 0 });
      else push({ t: t + Math.round((2 + R() * 3) * M), k: 'reko', id });
      continue;
    }
    const a = A[ev.id]; if (!a) continue;
    if (ev.k === 'reko') {
      const p = free('p', id => +id.slice(2) >= 2)[0];
      if (!p) { push({ t: t + 4 * M, k: 'reko', id: a.id }); continue; }
      setR(p, { status: 'einsatz', auftrag: a.id }, t);
      a.status = 'reko'; a.reko = { ids: [p], wer: [pName(+p.slice(2))], t };
      emit(t, [`Auftrag ${a.nr}: Reko durch ${pName(+p.slice(2))}`], [a.id], [p], false);
      push({ t: t + Math.round((3 + R() * 4) * M), k: 'pend', id: a.id });
    } else if (ev.k === 'pend') {
      const ids = (a.reko && a.reko.ids) || []; ids.forEach(p => setR(p, { status: 'verfuegbar', auftrag: null }, t));
      a.status = 'pendent'; a.rekoDone = true; a.reko = { ...a.reko, tEnd: t }; a.bedarf = { adf: 2 + Math.floor(R() * 3), m: { [a.gat]: 1 } }; a.dauer = ['< 30 Min.', '1 h', '2 h'][Math.floor(R() * 3)];
      emit(t, [`Auftrag ${a.nr}: Reko abgeschlossen – Bedarf ${a.bedarf.adf} AdF, ${a.gat}`], [a.id], ids, false);
      push({ t: t + Math.round((2 + R() * 4) * M), k: 'disp', id: a.id, tries: 0 });
    } else if (ev.k === 'disp') {
      const need = (a.bedarf && a.bedarf.adf) || 3;
      const ps = free('p', id => +id.slice(2) >= 2).slice(0, need);
      const ms = free('m', id => MITT[+id.slice(2)][1] === a.gat).slice(0, 1);
      const mt = ms.length ? ms : free('m', id => MITT[+id.slice(2)][1] === 'MTF').slice(0, 1);
      if (ps.length < 2 && ev.tries < 6) { push({ t: t + 4 * M, k: 'disp', id: a.id, tries: ev.tries + 1 }); continue; }
      const all = [...mt, ...ps]; all.forEach(r => setR(r, { status: 'einsatz', auftrag: a.id }, t));
      a.status = 'bew'; a.sub = 'disp'; a.tDisp = t; a.assigned = all;
      emit(t, [`Auftrag ${a.nr} disponiert: ${[...mt.map(m => MITT[+m.slice(2)][0]), ...ps.map(p => pName(+p.slice(2)))].join(', ') || 'ohne Mittel'}`], [a.id], all, false);
      push({ t: t + Math.round((3 + R() * 5) * M), k: 'vorort', id: a.id });
    } else if (ev.k === 'vorort') {
      a.sub = 'vorort'; a.tVorOrt = t; emit(t, [`Auftrag ${a.nr}: vor Ort`], [a.id], [], false);
      push({ t: t + Math.round((10 + R() * 18) * M), k: 'abg', id: a.id });
    } else if (ev.k === 'abg') {
      const rs = a.assigned || []; rs.forEach(r => setR(r, { status: 'verfuegbar', auftrag: null }, t));
      a.status = 'abg'; a.sub = null; a.tAbg = t; a.abschluss = a.absch;
      emit(t, [`Auftrag ${a.nr} abgeschlossen: ${a.absch}`], [a.id], rs, false);
    }
  }
  // Ereignis-Metadaten bleiben gleich, nur Infos ändern sich (emit mit metaCh)
  steps.forEach(([id, at, run]) => step(id, at, run));
}

window.FWDemoSzenario = { build };
})();
