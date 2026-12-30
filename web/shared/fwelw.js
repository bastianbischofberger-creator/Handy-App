/* Einsatzdisplay ELW – Feuerwehr RTL (Bastian 2026-12-22).
   Der Bildschirm (TV) im ELW öffnet einfach einen festen Link: elw/anzeige.html?k=<Schlüssel>. Ohne Anmeldung.
   Eingestellt wird in der Kachel «Einsatzdisplay ELW» (elw/): welcher Einsatz, welche Felder, in welcher Reihenfolge.

   Speicher:
   - config/elw = { key, felder: ['skizze', …] (Reihenfolge = Reihenfolge auf dem Bildschirm), einsatz: 'auto' | 'aus' | '<el_einsaetze-ID>', upd, by }
   - sh_freigaben/<key> = { art: 'elw', aktiv: true, bis: in 10 Jahren, data: {…}, upd } – gleiche Sammlung wie «Einsatzdaten teilen»,
     damit der TV ohne neue Firestore-Regel lesen kann (anonym nur dieses eine Dokument, solange aktiv). Neuer Link = altes Dokument aktiv:false.
   Abgelegt wird NUR, was angewählt ist. Nie: Notizen des Einsatzleiters, Namen der Atemschutz-Trupps, Bilder, Pläne.

   Wer schreibt die Daten? Jedes angemeldete Gerät, auf dem der Einsatzleiter oder die Kachel «Einsatzdisplay ELW» offen ist
   (FWElw.sender). Es liest die gleichen Daten wie der Einsatzleiter und schreibt eine Kopie der gewählten Felder (nur wenn geändert,
   sonst alle 2 Min. ein Lebenszeichen). Mehrere Geräte schreiben das Gleiche – das schadet nicht. */
(function () {
  'use strict';
  const FELDER = [
    { id: 'skizze', name: 'Lageskizze', info: 'Karte mit der Lageskizze aus der Lagekarte und den Absprachepunkten (gross, links).', std: true },
    { id: 'asue', name: 'Atemschutz', info: 'Haus mit Stockwerken wie im Einsatzleiter: Trupps mit Druck, Funkkanal und Auftrag, Rückzug und Atemschutznotfall (ohne Namen).', std: true },
    { id: 'ap', name: 'Absprachepunkte', info: 'Die 6 FKS-Punkte mit Adresse.', std: true },
    { id: 'pend', name: 'Pendenzen', info: 'Offene Aufgaben, überfällige rot.', std: true },
    { id: 'mittel', name: 'Mittel im Einsatz', info: 'Fahrzeuge, Anzahl AdF, Partner & Externe (ohne Namen).', std: true },
    { id: 'journal', name: 'Journal', info: 'Die neusten Einträge, Prio-Meldungen gelb.', std: true },
    { id: 'jprio', name: 'Journal: nur Prio-Meldungen', info: 'Statt dem ganzen Journal nur die Prio-Meldungen («!»).', std: false },
    { id: 'qrbilder', name: 'QR-Code: Bilder hochladen', info: 'AdF scannen den Code mit dem Handy und laden Fotos in diesen Einsatz (App «Einsatzbilder»). Nur sichtbar, solange das Hochladen offen ist.', std: true },
    { id: 'qrwache', name: 'QR-Code: Brandwache', info: 'AdF scannen den Code und tragen sich selbst in den Schichtplan ein (App «Schichtplanung / Brandwache»). Nur sichtbar, solange das Eintragen offen ist.', std: false },
    { id: 'wetter', name: 'Wind und Wetter', info: 'Wind (Richtung, Stärke, Böen), Temperatur, Niederschlag am Einsatzort.', std: true }
  ];
  /* Zentrale Steuerung (Bastian 2026-12-23): die FU zeigt Standardanzeige, einen Rapport oder EIN Feld gross.
     el_einsaetze.elwz = { art: 'feld', feld: '<id>', bild: '<Foto-ID>' | null (null = immer das neuste Bild), upd, by }; ohne elwz = Standardanzeige.
     Ein Rapport (rplive) geht vor. Ein einzelnes Bild liegt als eigenes Dokument sh_freigaben/<key>-bild (zu gross für das Hauptdokument). */
  const ZFELDER = [
    { id: 'skizze', name: 'Lageskizze' }, { id: 'bilder', name: 'Bilder' }, { id: 'asue', name: 'Atemschutz' }, { id: 'ap', name: 'Absprachepunkte' },
    { id: 'pend', name: 'Pendenzen' }, { id: 'journal', name: 'Journal' }, { id: 'mittel', name: 'Mittel' }, { id: 'wetter', name: 'Wetter' }, { id: 'qrbilder', name: 'QR-Code Bilder' }, { id: 'qrwache', name: 'QR-Code Brandwache' }
  ];
  const ZIDS = new Set(ZFELDER.map(f => f.id));
  const zeigt = E => E && !E.closed && E.elwz && E.elwz.art === 'feld' && ZIDS.has(E.elwz.feld) ? E.elwz : null;
  const IDS = new Set(FELDER.map(f => f.id));
  const clean = l => { const out = []; for (const k of Array.isArray(l) ? l : []) if (IDS.has(k) && !out.includes(k)) out.push(k); if (out.includes('journal') && out.includes('jprio')) out.splice(out.indexOf('jprio'), 1); return out; };
  const standard = () => FELDER.filter(f => f.std).map(f => f.id);
  const key = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 32); };
  const url = k => new URL((location.pathname.includes('/elw/') ? '' : '../elw/') + 'anzeige.html?k=' + k, location.href).href;
  const ZEHN_JAHRE = 10 * 365 * 86400000;
  const AKTIV_MAX = 3 * 86400000;   // «Automatisch»: nur Einsätze der letzten 3 Tage, die nicht abgeschlossen sind

  /* Welcher Einsatz? cfg.einsatz + Liste der el_einsaetze (neuste zuerst) → ID oder null */
  function waehle(cfg, list) {
    const w = (cfg && cfg.einsatz) || 'auto';
    if (w === 'aus') return null;
    if (w !== 'auto') return w;
    const offen = (list || []).filter(x => x && !x.closed && x.t && Date.now() - x.t < AKTIV_MAX);
    // Läuft in einem offenen Einsatz ein Rapport (App «Rapporte», «Auf ELW zeigen»), zeigt der Bildschirm diesen Einsatz
    // Gleich, wenn die FU dort ein einzelnes Feld auf den Bildschirm geschickt hat (zentrale Steuerung)
    const su = x => Math.max(x.rplive && x.rplive.id ? x.rplive.upd || 1 : 0, zeigt(x) ? x.elwz.upd || 1 : 0);
    const rp = offen.filter(x => su(x) > 0).sort((a, b) => su(b) - su(a))[0];
    if (rp) return rp.id;
    const e = offen[0];
    return e ? e.id : null;
  }

  /* ---------- Sender: läuft im Einsatzleiter, in der Kachel «Einsatzdisplay ELW» und in der App «Rapporte» ----------
     o.einsatz = fester Einsatz statt der Wahl aus config/elw, o.nurLesen = schreibt nie (nur für die Vorschau) */
  function sender(o) {
    const F = o.F, fs = o.fs, soft = () => {};
    const S = { cfg: null, list: [], cur: null, E: null, src: {}, wx: null, last: '', lastT: 0, err: '' };
    const subs = [], src = [];
    const stopSrc = () => { while (src.length) try { src.pop()(); } catch (e) {} };
    const emit = () => { try { o.onState && o.onState(state()); } catch (e) {} };
    const state = () => ({ cfg: S.cfg, list: S.list, cur: S.cur, E: S.E, bi: S.src.bi || null, wache: wache(), fotos: S.src.fotos || [], lastT: S.lastT, err: S.err, data: build() });

    subs.push(F.onSnapshot(F.doc(fs, 'config', 'elw'), d => { S.cfg = d.exists() ? d.data() : null; pick(); later(true); }, e => { S.err = e && e.code || 'Fehler'; emit(); }));
    // Geortete Fahrzeuge + Einsatzleiter (Bastian 2026-12-28): mit der Lageskizze auf den Bildschirm (shared/fwortkarte.js zeichnet)
    S.ort = { pos: {}, cfg: {} };
    subs.push(F.onSnapshot(F.doc(fs, 'ad_state', 'ma-pos'), d => { S.ort.pos = d.exists() ? d.data() : {}; later(); }, soft));
    subs.push(F.onSnapshot(F.doc(fs, 'ad_state', 'ma-cfg'), d => { S.ort.cfg = d.exists() ? d.data() : {}; later(); }, soft));
    subs.push(F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(15)), q => { S.list = q.docs.map(d => ({ id: d.id, ...d.data() })); pick(); later(); }, soft));

    /* QR-Code Brandwache (Bastian 2026-12-29): Schichtpläne, bei denen das Eintragen offen ist. Vorrang hat der Plan zu diesem Einsatz (eid),
       sonst einer ohne Einsatz; Pläne zu einem anderen Einsatz nie. Bei mehreren der, der zuerst beginnt. */
    S.sp = []; S.spE = {}; let spSub = null, spId = null;
    subs.push(F.onSnapshot(F.query(F.collection(fs, 'sp_plaene'), F.where('offen', '==', true), F.limit(30)), q => { S.sp = q.docs.map(d => ({ id: d.id, ...d.data() })); spWatch(); later(); }, soft));
    subs.push(() => spSub && spSub());
    function wache() {
      const now = Date.now(), L = S.sp.filter(p => p.end > now && p.start && p.len > 0).sort((a, b) => a.start - b.start);
      return (S.cur && L.find(p => p.eid === S.cur)) || L.find(p => !p.eid) || null;
    }
    // Einträge des Plans nur zählen (Namen gehen nie auf den Bildschirm)
    function spWatch() {
      const w = wache(), id = w ? w.id : null; if (id === spId) return; spId = id; if (spSub) { spSub(); spSub = null; }
      if (id) spSub = F.onSnapshot(F.collection(fs, 'sp_plaene', id, 'eintraege'), q => { S.spE = { id, l: q.docs.map(d => ({ slot: d.data().slot, pos: d.data().pos })) }; later(); }, soft);
    }
    function teilWache() {
      const w = wache(); if (!w) return { zu: true };
      const now = Date.now(), schritt = w.len * 60000; let plaetze = 0; const offen = new Set();
      for (let a = w.start, n = 0; a < w.end && n < 200; a += schritt, n++) if (Math.min(a + schritt, w.end) > now) { plaetze += w.adf || 0; offen.add(a); }
      const bes = S.spE.id === w.id ? S.spE.l.filter(e => offen.has(e.slot) && e.pos <= w.adf).length : null;
      return { url: new URL('../schicht/eintragen.html?p=' + encodeURIComponent(w.id), location.href).href, title: String(w.title || 'Brandwache').slice(0, 80), start: w.start, end: w.end, frei: bes == null ? null : Math.max(0, plaetze - bes) };
    }
    function pick() {
      const id = o.einsatz || waehle(S.cfg, S.list);   // o.einsatz: fester Einsatz (Vorschau der App «Rapporte», schreibt nie)
      if (id === S.cur) { emit(); return; }
      S.cur = id; S.E = null; S.src = {}; S.wx = null; stopSrc(); spWatch();
      if (id) watch(id);
      emit();
    }
    function watch(id) {
      src.push(F.onSnapshot(F.doc(fs, 'el_einsaetze', id), d => { const neu = d.exists() ? d.data() : null; const ortNeu = !S.E || !neu || S.E.lat !== neu.lat || S.E.lng !== neu.lng;
        // Rapport auf dem Bildschirm (rplive): sofort senden, damit das Blättern ohne Verzögerung ankommt
        const rpNeu = JSON.stringify([S.E && S.E.rplive || null, S.E && S.E.elwz || null]) !== JSON.stringify([neu && neu.rplive || null, neu && neu.elwz || null]);
        S.E = neu; if (S.E && !S.src.asueSub) asue(); if (ortNeu) wetter(); later(rpNeu); }, soft));
      src.push(F.onSnapshot(F.doc(fs, 'lk_skizzen', id), d => { let dr = null; try { dr = d.exists() ? JSON.parse(d.data().d) : null; } catch (e) {} S.src.lk = dr ? { dr, apT: d.data().apT || {} } : null; later(); }, soft));
      src.push(F.onSnapshot(F.doc(fs, 'journale', id, 'lage', 'ap'), d => { S.src.ap = d.exists() ? (d.data().p || null) : null; later(); }, soft));
      src.push(F.onSnapshot(F.doc(fs, 'journale', id), d => { S.src.mittel = d.exists() ? (d.data().mittel || {}) : {}; S.src.fu = d.exists() ? (d.data().fuehrung || null) : null; later(); }, soft));
      src.push(F.onSnapshot(F.query(F.collection(fs, 'journale', id, 'eintraege'), F.orderBy('t', 'desc'), F.limit(40)), q => { S.src.jl = q.docs.map(d => d.data()); later(); }, soft));
      src.push(F.onSnapshot(F.collection(fs, 'journale', id, 'pendenzen'), q => { S.src.pend = q.docs.map(d => d.data()).filter(p => p && p.txt); later(); }, soft));
    }
    function asue() {
      const fwk = S.E.fw || 'fw-' + S.E.t; S.src.asueSub = true;
      let teams = null;
      src.push(F.onSnapshot(F.query(F.collection(fs, 'einsaetze'), F.where('fw', '==', fwk), F.limit(1)), q => {
        if (teams) { teams(); teams = null; }
        const d = q.docs[0]; S.src.teams = d ? [] : null; S.src.may = d && window.FWMayday ? FWMayday.aktiv(d.data()) : null; S.src.floors = d ? d.data().floors || '' : ''; later();
        if (d) { teams = F.onSnapshot(F.collection(fs, 'einsaetze', d.id, 'teams'), qq => { S.src.teams = qq.docs.map(x => x.data()).filter(t => !t.hidden); later(); }, soft); }
      }, soft));
      src.push(() => teams && teams());
      // Standard-Stockwerke der Atemschutzüberwachung (wie im Einsatzleiter)
      src.push(F.onSnapshot(F.doc(fs, 'config', 'settings'), d => { S.src.floorsDef = (d.exists() && d.data().floors) || ''; later(); }, soft));
      // Einsatzbilder zum gleichen Einsatz: QR-Code zum Hochladen (nur solange in «Einsatzbilder» offen)
      src.push(F.onSnapshot(F.query(F.collection(fs, 'bi_einsaetze'), F.where('fw', '==', fwk), F.limit(1)), q => {
        const d = q.docs[0]; S.src.bi = d ? { id: d.id, offen: !!d.data().offen, closed: !!d.data().closed } : null; later();
        // Fotos (nur Angaben, das Bild selbst erst wenn es auf den Bildschirm soll)
        if (fot && fotId !== (d && d.id)) { fot(); fot = null; }
        if (d && !fot) { fotId = d.id; fot = F.onSnapshot(F.query(F.collection(fs, 'bi_einsaetze', d.id, 'fotos'), F.orderBy('t', 'desc'), F.limit(100)), qq => {
          S.src.fotos = qq.docs.map(x => ({ id: x.id, t: x.data().t || 0, by: x.data().by || '', name: x.data().name || '', n: x.data().n || 1 })); later(); }, soft); }
      }, soft));
      let fot = null, fotId = null; src.push(() => fot && fot());
    }
    let wxT = null;
    async function wetter() {
      clearTimeout(wxT); wxT = setTimeout(wetter, 10 * 60000);
      const E = S.E; if (!E || E.lat == null) { S.wx = null; return; }
      try {
        const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${(+E.lat).toFixed(4)}&longitude=${(+E.lng).toFixed(4)}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation&timezone=Europe%2FZurich`).then(r => { if (!r.ok) throw 0; return r.json(); });
        const c = w.current || {};
        S.wx = { temp: c.temperature_2m, wind: c.wind_speed_10m, boe: c.wind_gusts_10m, dir: c.wind_direction_10m, regen: c.precipitation, t: Date.now() };
        later();
      } catch (e) {}
    }

    /* Bausteine (für die Felder und für die Folien der Rapporte) */
    function skizze() {
      const LT = window.LAGE_TYPEN; if (!LT) return null;
      const lk = S.src.lk, dr = JSON.parse(JSON.stringify(lk ? { symbols: lk.dr.symbols || [], lines: lk.dr.lines || [], circles: lk.dr.circles || [], measures: lk.dr.measures || [], pin: lk.dr.pin || null } : { symbols: [], lines: [] }));
      const apT = Object.assign({}, lk && lk.apT); if (S.src.ap) LT.applyAP(dr, S.src.ap, apT);
      return dr;
    }
    function teilAp(dr) {
      const LT = window.LAGE_TYPEN; if (!LT || !dr) return null;
      return LT.SYMBOL_TYPES.map(t => {
        const e = S.src.ap && S.src.ap[t.id] && !S.src.ap[t.id].del ? S.src.ap[t.id] : null;
        if (t.id === 'rettungsachse') { const l = dr.lines.find(x => x.typeId === 'rettungsachse'); return l && l.points.length > 1 ? { id: t.id, p0: [l.points[0].latitude, l.points[0].longitude], p1: [l.points[l.points.length - 1].latitude, l.points[l.points.length - 1].longitude], von: e && e.von || '', bis: e && e.bis || '' } : { id: t.id }; }
        const y = dr.symbols.find(x => x.typeId === t.id); if (!y || !y.coordinate) return { id: t.id };
        const ll = [y.coordinate.latitude, y.coordinate.longitude];
        return { id: t.id, ll, adr: e && e.lat === ll[0] && e.lng === ll[1] ? e.adr || '' : '' };
      });
    }
    function teilAsue() {
      if (!S.src.teams) return null;
      const T = S.src.teams, inn = T.filter(t => t.status === 'innen' || t.status === 'rueckzug');
      // Mayday (shared/fwmayday.js): Trupp-Nummer, Stockwerk, ausgelöst um – ohne Namen
      const M = S.src.may, MT = M && M.tid ? T.find(t => t.id === M.tid) : null;
      const may = M ? { t: M.t, nr: MT ? MT.nr || '' : M.nr || '', stock: MT ? MT.stock || '' : M.stock || '' } : null;
      // Haus wie im Einsatzleiter (Bastian 2026-12-25): Stockwerk, tiefster Druck, Funkkanal und Auftrag pro Trupp – nie Namen
      const druck = t => { const ps = (t.members || []).map(m => m && m.readings && m.readings.length ? m.readings[m.readings.length - 1].p : null).filter(p => typeof p === 'number'); return ps.length ? Math.min(...ps) : null; };
      const basis = t => ({ nr: t.nr || '', auftrag: [t.auftrag, t.zusatz].filter(Boolean).join(' – ').slice(0, 160), kanal: String(t.kanal || '').slice(0, 20), p: druck(t), ...(t.rett ? { rett: true } : {}), ...(t.vb ? { vb: true } : {}) });
      const floors = String(S.src.floors || S.src.floorsDef || 'UG -1, EG, 1. OG, 2. OG, 3. OG, Dach').split(',').map(f => f.trim()).filter(Boolean).slice(0, 20);
      return { innen: inn.length, total: T.length, bereit: T.filter(t => t.status === 'bereit').length, draussen: T.filter(t => t.status === 'draussen').length, floors, notfall: inn.some(t => t.inNot), ...(may ? { may } : {}),
        trupps: inn.map(t => ({ ...basis(t), stock: t.stock || '', rz: t.status === 'rueckzug', tIn: t.tIn || null, not: !!t.inNot, ...(may && may.nr && String(may.nr) === String(t.nr) ? { may: true } : {}) })),
        bereitL: T.filter(t => t.status === 'bereit').slice(0, 20).map(basis) };
    }
    function teilPend() {
      if (!S.src.pend) return null; const now = Date.now();
      return S.src.pend.filter(p => !p.done).sort((a, b) => ((a.bis && a.bis < now) ? 0 : 1) - ((b.bis && b.bis < now) ? 0 : 1) || (a.bis || 9e15) - (b.bis || 9e15) || (a.t || 0) - (b.t || 0))
        .slice(0, 20).map(p => ({ txt: String(p.txt).slice(0, 200), wer: String(p.wer || '').slice(0, 60), bis: p.bis || null }));
    }
    function teilMittel() {
      if (!S.src.mittel) return null;
      const m = S.src.mittel, ob = v => v && typeof v === 'object' ? v : {};
      return { fz: Object.values(ob(m.fz)).filter(x => x && x.ein && x.name).map(x => x.name).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })),
        adf: typeof m.adf === 'number' && m.adf >= 0 ? m.adf : null,
        ex: Object.values(ob(m.ex)).filter(x => x && x.ein && !x.weg && x.name).map(x => ({ name: x.name, gruppe: x.gruppe || 'Partner' })) };
    }
    const rapListe = () => (S.E && Array.isArray(S.E.rap) ? S.E.rap : []).filter(x => x && x.id && x.t).slice().sort((a, b) => a.t - b.t);

    /* Rapport als Folien (shared/fwrapport.js): Rapport R, seine Folien und die Einsatzdaten, die diese Folien brauchen.
       Läuft auf dem Bildschirm nur, wenn ihn jemand in der App «Rapporte» von Hand startet (el_einsaetze.rplive). */
    // eigene = Folien statt der gespeicherten (Vorschau in der App während dem Schreiben, auch ausgeblendete)
    function rapport(id, idx, eigene) {
      const E = S.E, RP = window.FWRapport; if (!E || !RP) return null;
      const L = rapListe(), R = L.find(x => x.id === id); if (!R) return null;
      const roh = eigene ? RP.clean(eigene) : RP.sichtbar(E.rpf && E.rpf[id] && E.rpf[id].folien);
      const folien = roh.map(f => ({ typ: f.typ, titel: f.titel, text: f.text, ...(f.bau && f.bau.length ? { bau: f.bau } : {}), ...(f.img && RP.bildArt && RP.bildArt(f) ? { img: f.img } : {}) }));
      // Typ der Folie und angewählte Bausteine (Bastian 2026-12-23: «Punkte wie Mittel anwählen») bestimmen, welche Daten mitkommen
      const ty = new Set(folien.flatMap(f => [f.typ].concat(f.bau || []))), i = L.indexOf(R);
      const rp = { id, art: String(R.art || 'Rapport').slice(0, 60), t: R.t, ort: String(R.ort || '').slice(0, 60), idx: Math.max(0, Math.min(folien.length - 1, +idx || 0)), folien,
        e: { bez: E.bez || '', adr: E.adr || '', el: E.el || '', t: E.t || null, stufe: E.stufe || '', ...(E.lat != null && (ty.has('karte') || ty.has('luftbild')) ? { lat: E.lat, lng: E.lng } : {}) } };
      if (ty.has('lage') && S.wx) rp.wx = S.wx;
      if (ty.has('ap')) { const a = teilAp(skizze()); if (a) rp.ap = a; }
      if (ty.has('asue')) { const a = teilAsue(); if (a) rp.asue = a; }
      if (ty.has('mittel')) { const m = teilMittel(); if (m) rp.mittel = m; }
      if (ty.has('pend')) rp.pend = teilPend() || [];
      if (ty.has('prio')) { rp.prio = (S.src.jl || []).filter(e => e && e.prio && e.text).slice(0, 10).map(e => ({ t: e.t, text: String(e.text).slice(0, 300), ...(e.prio && (e.pa === 'verm' || e.pa === 'gef') ? { pa: e.pa } : {}) })); }
      if (ty.has('fuehrung')) { const u = S.src.fu, s = (v, n) => String(v || '').slice(0, n || 80);
        rp.fu = u && u.aktiv ? { aktiv: true, gel: s(u.gel), gelOrg: s(u.gelOrg, 60), bl: s(u.bl), blStv: s(u.blStv), blPol: s(u.blPol), blSan: s(u.blSan),
          ab: (Array.isArray(u.ab) ? u.ab : []).slice(0, 12).map(a => ({ name: s(a && a.name, 60), ao: s(a && a.ao), stv: (Array.isArray(a && a.stv) ? a.stv : []).slice(0, 4).map(x => s(x)) })) } : { aktiv: false }; }
      // Vorbereitetes Bild der aktuellen Folie (Bilder/Einsatzplan): geht als eigenes Dokument auf den Bildschirm
      const cur = roh[rp.idx]; if (cur && cur.img && RP.bildArt && RP.bildArt(cur)) rp.bild = { fid: cur.id, upd: cur.img.upd || 0 };
      if (ty.has('naechster')) { const n = L[i + 1]; rp.next = n ? { art: String(n.art || 'Rapport').slice(0, 60), t: n.t, ort: String(n.ort || '').slice(0, 60) } : null; }
      return rp;
    }

    /* Gewählte Felder; «QR-Code Bilder» (neu 2026-12-23) ist bei bisherigen Einstellungen an, bis jemand die Felder ändert (cfg.qrb) */
    function felderEff() { const l = clean(S.cfg && S.cfg.felder); if (S.cfg && Array.isArray(S.cfg.felder) && !S.cfg.qrb && !l.includes('qrbilder')) l.push('qrbilder'); return l; }
    /* Daten für den Bildschirm – nur gewählte Felder */
    function build() {
      const E = S.E, f = new Set(felderEff()), d = {};
      if (!E || !S.cur) return d;
      d.e = { bez: E.bez || '', adr: E.adr || '', el: E.el || '', t: E.t || null, stufe: E.stufe || '', closed: !!E.closed };
      if (E.lat != null) { d.e.lat = E.lat; d.e.lng = E.lng; }
      // Rapporte (Bastian 2026-12-23): immer im Kopf des Bildschirms, nur die kommenden (und der laufende, 15 Min.)
      if (Array.isArray(E.rap)) { const now = Date.now(); const r = E.rap.filter(x => x && x.t && x.t + 15 * 60000 > now).sort((a, b) => a.t - b.t).slice(0, 3).map(x => ({ art: String(x.art || 'Rapport').slice(0, 60), t: x.t, ort: String(x.ort || '').slice(0, 60) })); if (r.length) d.rap = r; }
      // Laufender Rapport (von Hand gestartet): rechts neben der Karte statt der Felder
      if (E.rplive && E.rplive.id && !E.closed) { const rp = rapport(E.rplive.id, E.rplive.idx); if (rp && rp.folien.length) { d.rp = rp;
        if (rp.bild) { rp.bildFid = 'rp:' + rp.bild.fid + ':' + rp.bild.upd; rpBildSenden(rp.bild.fid, rp.bildFid); } delete rp.bild; } }
      // Zentrale Steuerung: ein Feld gross – dieses Feld immer mitsenden, auch wenn es sonst nicht angewählt ist
      const Z = !d.rp && zeigt(E);
      if (Z) { d.z = { feld: Z.feld }; if (Z.feld === 'journal') f.add('journal'); else if (Z.feld !== 'bilder') f.add(Z.feld);
        if (Z.feld === 'bilder') { const L = (S.src.fotos || []).slice().reverse(), i = Z.bild ? L.findIndex(x => x.id === Z.bild) : -1, k = i >= 0 ? i : L.length - 1, p = L[k];
          if (p) { d.z.foto = { id: p.id, t: p.t, by: String(p.by).slice(0, 80), nr: k + 1, n: L.length }; bildSenden(p); } else d.z.foto = null; } }
      if (f.has('skizze') || f.has('ap')) {
        const dr = skizze();
        if (dr && f.has('skizze')) d.skizze = JSON.stringify(dr);
        if (dr && f.has('ap')) d.ap = teilAp(dr);
      }
      if (f.has('skizze') && S.ort) { const now = Date.now(), p = {};
        for (const [id, x] of Object.entries(S.ort.pos || {})) if (x && !x.aus && typeof x.lat === 'number' && typeof x.lng === 'number' && x.t && now - x.t < 12 * 3600e3)
          p[id] = { lat: x.lat, lng: x.lng, t: x.t, name: String(x.name || '').slice(0, 40), sym: String(x.sym || '').slice(0, 12) };
        if (Object.keys(p).length) d.ort = { pos: p, cfg: { orange: +S.ort.cfg.orange || 0, rot: +S.ort.cfg.rot || 0 } }; }
      if (f.has('asue')) { const a = teilAsue(); if (a) d.asue = a; }
      if (f.has('pend')) { const p = teilPend(); if (p) d.pend = p; }
      if (f.has('mittel')) { const m = teilMittel(); if (m) d.mittel = m; }
      if ((f.has('journal') || f.has('jprio')) && S.src.jl) d.journal = S.src.jl.filter(e => e && e.text && (f.has('journal') || e.prio)).slice(0, 25).map(e => ({ t: e.t, text: String(e.text).slice(0, 300), prio: !!e.prio, ...(e.prio && (e.pa === 'verm' || e.pa === 'gef') ? { pa: e.pa } : {}) }));
      if (f.has('wetter') && S.wx) d.wx = S.wx;
      // QR-Code Bilder (Bastian 2026-12-23): für bisherige Einstellungen ohne dieses Feld automatisch an (cfg.qrb = schon entschieden)
      if (f.has('qrbilder')) { const b = S.src.bi; d.qrb = b && b.offen && !b.closed ? { url: new URL('../bilder/upload.html?e=' + encodeURIComponent(b.id), location.href).href } : { zu: true }; }
      if (f.has('qrwache')) d.qrw = teilWache();
      return d;
    }

    /* Ein Bild für den Bildschirm: aus den Teilen (chunks) laden, auf max. 1920 px verkleinern, als eigenes Dokument ablegen */
    let bildId = null;
    async function bildSenden(p) {
      const k = S.cfg && S.cfg.key, bi = S.src.bi; if (!k || o.nurLesen || !bi || bildId === p.id) return;
      bildId = p.id;
      try {
        const q = await F.getDocs(F.collection(fs, 'bi_einsaetze', bi.id, 'fotos', p.id, 'chunks'));
        const b64 = [...q.docs].sort((a, b) => a.id.localeCompare(b.id)).map(x => x.data().d).join('');
        if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) throw new Error('leer');
        const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode();
        const sc = Math.min(1, 1920 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        let qu = .8, url = c.toDataURL('image/jpeg', qu); while (url.length > 850000 && qu > .35) { qu -= .1; url = c.toDataURL('image/jpeg', qu); }
        if (bildId !== p.id) return;
        await F.setDoc(F.doc(fs, 'sh_freigaben', k + '-bild'), { art: 'elw', emp: 'Einsatzdisplay ELW (Bild)', aktiv: true, bis: Date.now() + ZEHN_JAHRE, fid: p.id, img: url, upd: Date.now() });
      } catch (e) { if (bildId === p.id) bildId = null; S.err = 'Bild konnte nicht auf den Bildschirm geschickt werden'; emit(); }
    }

    /* Bild einer Rapport-Folie (in der App «Rapporte» vorbereitet, journale/<Einsatz>/rpbild/<Folie>) auf den Bildschirm */
    async function rpBildSenden(fid, tag) {
      const k = S.cfg && S.cfg.key, cur = S.cur; if (!k || o.nurLesen || bildId === tag) return;
      bildId = tag;
      try {
        const x = await F.getDoc(F.doc(fs, 'journale', cur, 'rpbild', fid)), url = x.exists() ? String(x.data().img || '') : '';
        if (!url.startsWith('data:image/jpeg')) throw new Error('leer');
        if (bildId !== tag) return;
        await F.setDoc(F.doc(fs, 'sh_freigaben', k + '-bild'), { art: 'elw', emp: 'Einsatzdisplay ELW (Bild)', aktiv: true, bis: Date.now() + ZEHN_JAHRE, fid: tag, img: url, upd: Date.now() });
      } catch (e) { if (bildId === tag) bildId = null; S.err = 'Bild der Folie konnte nicht auf den Bildschirm geschickt werden'; emit(); }
    }

    /* Firestore nimmt kein undefined, kein NaN und keine Liste direkt in einer Liste: vorher bereinigen */
    function sauber(v, inList) {
      if (v === undefined || typeof v === 'function') return undefined;
      if (typeof v === 'number') return isFinite(v) ? v : null;
      if (Array.isArray(v)) { const a = v.map(x => sauber(x, true)).filter(x => x !== undefined); return inList ? Object.assign({}, a) : a; }
      if (v && typeof v === 'object') { const o = {}; for (const [k2, x] of Object.entries(v)) { const y = sauber(x, false); if (y !== undefined) o[k2] = y; } return o; }
      return v;
    }

    /* Schreiben: 2 Sek. nach einer Änderung (gesammelt), sonst alle 2 Min. ein Lebenszeichen */
    let t = null;
    function later(now) { clearTimeout(t); t = setTimeout(write, now ? 300 : 2000); emit(); }
    async function write() {
      const k = S.cfg && S.cfg.key; if (!k || o.nurLesen) return;
      if (!navigator.onLine) return;
      const data = sauber(build()) || {}, felder = felderEff(), j = JSON.stringify([data, felder]);
      if (j === S.last && Date.now() - S.lastT < 110000) return;
      const ref = F.doc(fs, 'sh_freigaben', k), go = d => F.updateDoc(ref, { data: d, felder, upd: Date.now() });
      try { await go(data); S.last = j; S.lastT = Date.now(); S.err = ''; }
      catch (e) {
        // Ein einzelnes fehlerhaftes Feld soll nicht die ganze Übertragung blockieren: ohne dieses Feld nochmals senden
        let ok = false;
        if (e && e.code === 'invalid-argument') for (const key of Object.keys(data).filter(x => x !== 'e')) {
          const d = Object.assign({}, data); delete d[key];
          try { await go(d); ok = true; S.last = j; S.lastT = Date.now(); S.err = 'Feld «' + key + '» konnte nicht übertragen werden, der Rest ist auf dem Bildschirm.'; break; } catch (e2) {}
        }
        if (!ok) S.err = e && e.code || 'Fehler';
      }
      emit();
    }
    const beat = setInterval(write, 60000);
    return { state, write, rapport: (id, idx, eigene) => sauber(rapport(id, idx, eigene)), get einsatz() { return S.E; }, stop() { clearInterval(beat); clearTimeout(t); clearTimeout(wxT); stopSrc(); subs.forEach(u => { try { u(); } catch (e) {} }); } };
  }

  /* Neuen Link anlegen (oder erneuern): altes Dokument sperren, neues anlegen, config/elw setzen */
  async function neuerLink(F, fs, cfg, by) {
    const k = key(), now = Date.now(), felder = clean(cfg && cfg.felder || standard());
    await F.setDoc(F.doc(fs, 'sh_freigaben', k), { art: 'elw', emp: 'Einsatzdisplay ELW', mode: 'live', felder, bisArt: 'elw', bis: now + ZEHN_JAHRE, aktiv: true, created: now, upd: now, by, fw: null, dev: 'elw', rechte: {}, data: {} });
    await F.setDoc(F.doc(fs, 'config', 'elw'), { key: k, felder, einsatz: (cfg && cfg.einsatz) || 'auto', upd: now, by }, { merge: true });
    if (cfg && cfg.key && cfg.key !== k) { await F.updateDoc(F.doc(fs, 'sh_freigaben', cfg.key), { aktiv: false, endGrund: 'Neuer Link für das Einsatzdisplay erstellt', upd: now }).catch(() => {});
      await F.updateDoc(F.doc(fs, 'sh_freigaben', cfg.key + '-bild'), { aktiv: false, img: '', upd: now }).catch(() => {}); }
    return k;
  }

  window.FWElw = { FELDER, ZFELDER, zeigt, clean, standard, waehle, sender, neuerLink, url };
})();
