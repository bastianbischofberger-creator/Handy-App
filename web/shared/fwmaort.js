/* Ortung des Fahrzeugs (App Maschinist) – gemeinsam für Maschinist und Navi (Route & Sperren).
   Bastian 2026-12-28: «Wenn die Routenapp läuft und offen ist, läuft die Ortung oder?» → ja: Ist die Ortung auf diesem Gerät
   eingeschaltet, sendet auch das Navi den Standort weiter. Eine Web-App kann nur senden, solange eine dieser Seiten offen ist.
   Gerät: localStorage fw-ma-ort (true/false), fw-ma-fz (Fahrzeug-ID), fw-ma-fzname, fw-ma-last { lat, lng, t } (letzte Sendung, seitenübergreifend).
   Server: config/ma-pos { <Fahrzeug-ID>: { lat, lng, acc, t, name, by, quelle, aus? } } (config/* lesen und schreiben alle Konten).
     FWMaOrt.an()                                     → Ortung auf diesem Gerät ein und Fahrzeug gewählt?
     FWMaOrt.senden(F, fs, pos, { by, quelle, jetzt }) → Promise<true|false> (gesendet?) – höchstens alle 15 s, sonst alle 30 s oder ab 25 m
     FWMaOrt.aus(F, fs, fzId, by)                     → «aus» melden
     FWMaOrt.folge(F, fs, { by, quelle })            → eigene Standort-Abfrage, sendet solange an; gibt stop() zurück
     FWMaOrt.einsatz(E | null)                        → aktuellen Einsatz merken (fw-ma-einsatz, schreibt die App Maschinist)
     FWMaOrt.status(F, fs, { st, by, auto })          → Status in Mittel + Eintrag ins Einsatzjournal → 'ok' | 'doppelt' | 'kein'
   Für spätere Anzeigen (Lagekarte, ELW, Depot – Bastian 2026-12-28: «muss noch genau definiert werden», NICHT gebaut):
     config/ma-pos           aktueller Standort pro Fahrzeug (siehe oben)
     journale/{Einsatz}/ma_spur/{Fahrzeug-ID} { name, p: [{ lat, lng, t }] } – Verlauf während eines offenen Einsatzes
   Automatisch «TLF am Einsatzort» (Bastian 2026-12-28): Ortung ein und näher als 100 m am Einsatzort → Status «vor Ort» + Journal,
   nur einmal pro Ankunft (nicht, wenn schon «vor Ort» gemeldet ist – egal ob per Knopf oder Ortung). */
(function () {
  'use strict';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const an = () => get('fw-ma-ort') === true && !!get('fw-ma-fz');
  const dist = (a, b) => { const R = 6371e3, r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * R; };
  let busy = false;
  async function senden(F, fs, pos, o) {
    o = o || {}; const id = get('fw-ma-fz');
    if (!an() || !F || !fs || !pos || busy) return false;
    const now = Date.now(), last = get('fw-ma-last');
    if (!o.jetzt && last && last.id === id && (now - last.t < 15000 || (now - last.t < 30000 && dist(last, pos) < 25))) return false;
    const d = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), acc: Math.round(pos.acc || 0), t: now, name: get('fw-ma-fzname') || '', by: o.by || '', quelle: o.quelle || '' };
    busy = true; set('fw-ma-last', { id, lat: d.lat, lng: d.lng, t: now });
    try { await F.setDoc(F.doc(fs, 'config', 'ma-pos'), { [id]: d }, { merge: true }); }
    catch (e) { set('fw-ma-last', last); busy = false; throw e; }
    busy = false;
    const E = ein();
    if (E) {
      F.setDoc(F.doc(fs, 'journale', E.id, 'ma_spur', id), { name: d.name, p: F.arrayUnion({ lat: d.lat, lng: d.lng, t: now }) }, { merge: true }).catch(() => {});
      if (typeof E.lat === 'number' && typeof E.lng === 'number' && dist(E, d) <= NAH && (pos.acc || 0) <= 150) status(F, fs, { st: 'vorort', by: o.by, auto: true }).catch(() => {});
    }
    return true;
  }
  /* ---------- Einsatz und Status ---------- */
  const NAH = 100;   // m um den Einsatzort = «am Einsatzort»
  const LAB = { ausgerueckt: 'Ausgerückt', vorort: 'vor Ort', bereit: 'Einsatzbereit' };
  function einsatz(E) {
    if (!E) return set('fw-ma-einsatz', null);
    set('fw-ma-einsatz', { id: E.id, lat: E.lat, lng: E.lng, bez: E.bez || '', adr: E.adr || '', el: E.el || '', t: E.t || 0, fw: E.fw || '', seen: Date.now() });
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
      if (o.st === 'vorort' && x && x.st === 'vorort') return 'doppelt';   // gleiche Ankunft schon gemeldet (Knopf oder Ortung)
      const now = Date.now(), by = o.by || '';
      if (!J) await F.setDoc(ref, { title: E.bez || 'Einsatz', ort: E.adr || '', el: E.el || '', fu: by, start: E.t || now, end: null, closed: false, createdBy: by, fw: E.fw || 'fw-' + E.t }, { merge: true });
      await F.setDoc(ref, { mittel: { fz: { [id]: { ein: o.st !== 'bereit', war: true, name, t: now, by, st: o.st, stT: now, auto: !!o.auto } } } }, { merge: true });
      const jid = now.toString(36) + Math.random().toString(36).slice(2, 8);
      await F.setDoc(F.doc(fs, 'journale', E.id, 'eintraege', jid), { id: jid, t: now, text: o.auto ? `${name} am Einsatzort` : `${name} Status ${LAB[o.st] || o.st}`,
        src: 'text', who: o.auto ? (name + ' (Ortung)') : by, dev: 'Maschinist ' + name, created: now });
      return 'ok';
    } finally { stBusy = false; }
  }
  function aus(F, fs, id, by) {
    if (!F || !fs || !id) return Promise.resolve();
    return F.setDoc(F.doc(fs, 'config', 'ma-pos'), { [id]: { aus: true, t: Date.now(), by: by || '' } }, { merge: true }).catch(() => {});
  }
  function folge(F, fs, o) {
    if (!('geolocation' in navigator) || !an()) return () => {};
    let pos = null;
    const w = navigator.geolocation.watchPosition(p => { pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; senden(F, fs, pos, o).catch(() => {}); },
      () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    const iv = setInterval(() => { if (pos) senden(F, fs, pos, o).catch(() => {}); }, 30000);
    return () => { navigator.geolocation.clearWatch(w); clearInterval(iv); };
  }
  window.FWMaOrt = { an, senden, aus, folge, einsatz, status, LAB };
})();
