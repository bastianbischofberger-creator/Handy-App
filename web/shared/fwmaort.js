/* Ortung des Fahrzeugs (App Maschinist) – gemeinsam für Maschinist und Navi (Route & Sperren).
   Bastian 2026-12-28: «Wenn die Routenapp läuft und offen ist, läuft die Ortung oder?» → ja: Ist die Ortung auf diesem Gerät
   eingeschaltet, sendet auch das Navi den Standort weiter. Eine Web-App kann nur senden, solange eine dieser Seiten offen ist.
   Gerät: localStorage fw-ma-ort (true/false), fw-ma-fz (Fahrzeug-ID), fw-ma-fzname, fw-ma-last { lat, lng, t } (letzte Sendung, seitenübergreifend).
   Server: config/ma-pos { <Fahrzeug-ID>: { lat, lng, acc, t, name, by, quelle, aus? } } (config/* lesen und schreiben alle Konten).
     FWMaOrt.an()                                     → Ortung auf diesem Gerät ein und Fahrzeug gewählt?
     FWMaOrt.senden(F, fs, pos, { by, quelle, jetzt }) → Promise<true|false> (gesendet?) – höchstens alle 15 s, sonst alle 30 s oder ab 25 m
     FWMaOrt.aus(F, fs, fzId, by)                     → «aus» melden
     FWMaOrt.folge(F, fs, { by, quelle })            → eigene Standort-Abfrage, sendet solange an; gibt stop() zurück */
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
    try { await F.setDoc(F.doc(fs, 'config', 'ma-pos'), { [id]: d }, { merge: true }); return true; }
    catch (e) { set('fw-ma-last', last); throw e; }
    finally { busy = false; }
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
  window.FWMaOrt = { an, senden, aus, folge };
})();
