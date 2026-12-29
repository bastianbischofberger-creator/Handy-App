/* Ortung des Fahrzeugs (App Maschinist) – gemeinsam für Maschinist und Navi (Route & Sperren).
   Bastian 2026-12-28: «Wenn die Routenapp läuft und offen ist, läuft die Ortung oder?» → ja: Ist die Ortung auf diesem Gerät
   eingeschaltet, sendet auch das Navi den Standort weiter. Eine Web-App kann nur senden, solange eine dieser Seiten offen ist.
   Gerät: localStorage fw-ma-ort (true/false), fw-ma-fz (Fahrzeug-ID), fw-ma-fzname, fw-ma-last { lat, lng, t } (letzte Sendung, seitenübergreifend).
   Server: ad_state/ma-pos { <Fahrzeug-ID>: { lat, lng, acc, t, name, sym, modus, by, quelle, aus? } } (Konten schreiben; Konten +
   gekoppelte Bildschirme lesen – nicht öffentlich). Wann gesendet wird: ad_state/ma-cfg.geraete { <id>|el: { immer, einsatz, uebung, demo } }
   (Einstellungen › Apps › Maschinist; ohne Eintrag: Einsatz, Übung und Demo). Anzeige: shared/fwortkarte.js.
     FWMaOrt.an()                                     → Ortung auf diesem Gerät ein und Fahrzeug gewählt?
     FWMaOrt.senden(F, fs, pos, { by, quelle, jetzt }) → Promise<true|false> (gesendet?) – höchstens alle 15 s, sonst alle 30 s oder ab 25 m
     FWMaOrt.aus(F, fs, fzId, by)                     → «aus» melden
     FWMaOrt.folge(F, fs, { by, quelle })            → eigene Standort-Abfrage, sendet solange an; gibt stop() zurück
     FWMaOrt.einsatz(E | null)                        → aktuellen Einsatz merken (fw-ma-einsatz, schreibt die App Maschinist)
     FWMaOrt.status(F, fs, { st, by, auto })          → Status in Mittel + Eintrag ins Einsatzjournal → 'ok' | 'doppelt' | 'kein'
   Weitere Daten:
     ad_state/ma-pos           aktueller Standort pro Fahrzeug (siehe oben), Schlüssel «el» = Einsatzleiter (FWMaOrt.sendeAls)
     journale/{Einsatz}/ma_spur/{Fahrzeug-ID} { name, p: [{ lat, lng, t }] } – Verlauf während eines offenen Einsatzes
   Automatisch «TLF am Einsatzort» (Bastian 2026-12-28): Ortung ein und näher als der Umkreis am Einsatzort → Status «vor Ort» + Journal,
   einmal pro Ankunft. Kommen Knopf «Vor Ort» und Ortung kurz nacheinander, zählt nur der erste (Einstellungen › Apps › Maschinist). */
(function () {
  'use strict';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  // Ortung immer an, sobald auf dem Gerät ein Fahrzeug gewählt ist (Bastian 2026-12-29: nicht ausschaltbar)
  const an = () => !!get('fw-ma-fz');
  const dist = (a, b) => { const R = 6371e3, r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * R; };
  /* Wann geortet wird (Bastian 2026-12-28: «Einstellungssache … immer oder nur während Einsatz, Übung/Demo. Und welche Geräte wann»):
     ad_state/ma-cfg.geraete { <Fahrzeug-ID> | el: { immer, einsatz, uebung, demo } }, ohne Eintrag = Einsatz + Übung.
     Kopie auf dem Gerät fw-ma-ortcfg (FWMaOrt.watchCfg). modus(E): 'demo' | 'uebung' | 'einsatz' | '' (kein Einsatz). */
  const STD_G = { immer: false, einsatz: true, uebung: true, demo: true };
  const ortCfg = () => get('fw-ma-ortcfg') || {};
  const regel = id => { const g = (ortCfg().geraete || {})[id]; return g && typeof g === 'object' ? { ...STD_G, ...g } : STD_G; };
  const modus = E => window.FWDemo && FWDemo.on ? 'demo' : E ? (E.uebung ? 'uebung' : 'einsatz') : '';
  const erlaubt = (id, m) => { const g = regel(id); return !!(g.immer || (m && g[m])); };
  function watchCfg(F, fs, cb) { try { return F.onSnapshot(F.doc(fs, 'ad_state', 'ma-cfg'), d => { if (d.exists() || !d.metadata.fromCache) { set('fw-ma-ortcfg', d.exists() ? d.data() : {}); if (cb) cb(); } }, () => {}); } catch (e) { return () => {}; } }
  let busy = false;
  async function senden(F, fs, pos, o) {
    o = o || {}; const id = get('fw-ma-fz');
    if (!an() || !F || !fs || !pos || busy) return false;
    const now = Date.now(), last = get('fw-ma-last');
    const m0 = modus(ein());
    if (!erlaubt(id, m0)) { if (last && last.id === id && !last.aus) { set('fw-ma-last', { ...last, aus: true }); aus(F, fs, id, o.by); } return false; }
    if (!o.jetzt && last && last.id === id && !last.aus && (now - last.t < 15000 || (now - last.t < 30000 && dist(last, pos) < 25))) return false;
    const d = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), acc: Math.round(pos.acc || 0), t: now, name: get('fw-ma-fzname') || '', by: o.by || '', quelle: o.quelle || '', modus: m0 || 'immer', sym: get('fw-ma-fzsym') || '' };
    busy = true; set('fw-ma-last', { id, lat: d.lat, lng: d.lng, t: now });
    try { await F.setDoc(F.doc(fs, 'ad_state', 'ma-pos'), { [id]: d }, { merge: true }); }
    catch (e) { set('fw-ma-last', last); busy = false; throw e; }
    busy = false;
    const E = ein();
    if (E) {
      F.setDoc(F.doc(fs, 'journale', E.id, 'ma_spur', id), { name: d.name, p: F.arrayUnion({ lat: d.lat, lng: d.lng, t: now }) }, { merge: true }).catch(() => {});
      if (typeof E.lat === 'number' && typeof E.lng === 'number') {
        // Eine Ankunft = einmal «am Einsatzort» pro Gerät; erst wer sich wieder weiter als 1,5 × Umkreis entfernt, kann neu ankommen
        const m = dist(E, d), r = cfg().radius;
        if (m <= r && (pos.acc || 0) <= 150 && get('fw-ma-amort') !== E.id) { set('fw-ma-amort', E.id); status(F, fs, { st: 'vorort', by: o.by, auto: true }).catch(() => {}); }
        else if (m > r * 1.5 && get('fw-ma-amort') === E.id) set('fw-ma-amort', null);
      }
    }
    return true;
  }
  /* ---------- Einsatz und Status ---------- */
  /* Einstellungen › Apps › Maschinist (config/maschinist.auto, Kopie auf dem Gerät fw-ma-cfg):
     radius = Umkreis «am Einsatzort» (Standard 100 m), ein = Knopf und Ortung geben nur einen Eintrag, wenn sie weniger als
     min Minuten auseinander liegen (Standard ja, 1 Min.) – der erste gilt. */
  const cfg = () => { const c = get('fw-ma-cfg') || {}; return { radius: Math.max(20, Math.min(1000, +c.radius || 100)), ein: c.ein !== false, min: Math.max(0.5, Math.min(60, +c.min || 1)) }; };
  const setCfg = c => set('fw-ma-cfg', c && typeof c === 'object' ? { radius: c.radius, ein: c.ein, min: c.min } : null);
  const LAB = { ausgerueckt: 'Ausgerückt', vorort: 'vor Ort', bereit: 'Einsatzbereit' };
  function einsatz(E) {
    if (!E) return set('fw-ma-einsatz', null);
    set('fw-ma-einsatz', { id: E.id, uebung: !!E.uebung, lat: E.lat, lng: E.lng, bez: E.bez || '', adr: E.adr || '', el: E.el || '', t: E.t || 0, fw: E.fw || '', seen: Date.now() });
  }
  // Gemerkter Einsatz gilt höchstens 12 Std. seit die App Maschinist ihn zuletzt gesehen hat
  const ein = () => { const E = get('fw-ma-einsatz'); return E && E.id && Date.now() - (E.seen || 0) < 12 * 3600e3 ? E : null; };
  let stBusy = false;
  async function status(F, fs, o) {
    const E = ein(), id = get('fw-ma-fz'), name = get('fw-ma-fzname') || id;
    if (!E || !id || stBusy) return 'kein';
    stBusy = true;
    try {
      const ref = F.doc(fs, 'journale', E.id); let J = null;
      try { const d = await F.getDoc(ref); J = d.exists() ? d.data() : null; } catch (e) {}
      if (J && J.closed) return 'kein';
      const x = J && J.mittel && J.mittel.fz && J.mittel.fz[id];
      const now = Date.now(), by = o.by || '', c = cfg();
      // Knopf und Ortung kurz nacheinander: nur der erste Eintrag zählt (Einstellung)
      if (o.st === 'vorort' && c.ein && x && x.st === 'vorort' && now - (x.stT || 0) < c.min * 60000) return 'doppelt';
      if (!J) await F.setDoc(ref, { title: E.bez || 'Einsatz', ort: E.adr || '', el: E.el || '', fu: by, start: E.t || now, end: null, closed: false, createdBy: by, fw: E.fw || 'fw-' + E.t }, { merge: true });
      await F.setDoc(ref, { mittel: { fz: { [id]: { ein: o.st !== 'bereit', war: true, name, t: now, by, st: o.st, stT: now, auto: !!o.auto } } } }, { merge: true });
      const jid = now.toString(36) + Math.random().toString(36).slice(2, 8);
      await F.setDoc(F.doc(fs, 'journale', E.id, 'eintraege', jid), { id: jid, t: now, text: o.auto ? `${name} am Einsatzort` : `${name} Status ${LAB[o.st] || o.st}`,
        src: 'text', who: o.auto ? 'System' : by, dev: 'Maschinist ' + name, created: now });
      return 'ok';
    } finally { stBusy = false; }
  }
  /* Einsatzleiter (App Einsatzleiter, Bastian 2026-12-28: «Einsatzleiter gehört auf die Karte im Depot»): Standort unter ad_state/ma-pos.el
     und Verlauf journale/{Einsatz}/ma_spur/el, gleich gedrosselt wie die Fahrzeuge. Kein Status, keine Ankunft hier (macht einsatzleiter/app.js). */
  const lastAls = {};
  async function sendeAls(F, fs, id, pos, o) {
    o = o || {}; if (!F || !fs || !pos || !id) return false;
    const now = Date.now(), last = lastAls[id];
    if (last && (now - last.t < 15000 || (now - last.t < 30000 && dist(last, pos) < 25))) return false;
    const d = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), acc: Math.round(pos.acc || 0), t: now, name: o.name || id, by: o.by || '', quelle: o.quelle || '', modus: o.modus || 'immer' };
    lastAls[id] = { lat: d.lat, lng: d.lng, t: now };
    await F.setDoc(F.doc(fs, 'ad_state', 'ma-pos'), { [id]: d }, { merge: true });
    if (o.einsatz) F.setDoc(F.doc(fs, 'journale', o.einsatz, 'ma_spur', id), { name: d.name, p: F.arrayUnion({ lat: d.lat, lng: d.lng, t: now }) }, { merge: true }).catch(() => {});
    return true;
  }
  function aus(F, fs, id, by) {
    if (!F || !fs || !id) return Promise.resolve();
    return F.setDoc(F.doc(fs, 'ad_state', 'ma-pos'), { [id]: { aus: true, t: Date.now(), by: by || '' } }, { merge: true }).catch(() => {});
  }
  function folge(F, fs, o) {
    if (!('geolocation' in navigator) || !an()) return () => {};
    let pos = null;
    const w = navigator.geolocation.watchPosition(p => { pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; senden(F, fs, pos, o).catch(() => {}); },
      () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    const iv = setInterval(() => { if (pos) senden(F, fs, pos, o).catch(() => {}); }, 30000);
    return () => { navigator.geolocation.clearWatch(w); clearInterval(iv); };
  }
  window.FWMaOrt = { an, senden, sendeAls, aus, folge, einsatz, status, cfg, setCfg, LAB, watchCfg, erlaubt, modus, regel, STD_G };
})();
