/* Rückmeldungen auf «Einsatzdaten teilen» (Bastian 2026-12-25).
   Wer den Link bekommt (z. B. Nachbarwehr per Mail), sieht zuoberst «Auftrag erhalten – bestätigen» und danach
   «Mit was rückt ihr an?» (Anzahl Fahrzeuge, welche, Eintreffen in ca. … Min). Nach AdF wird NICHT gefragt
   (Bastian: das wissen sie beim Ausrücken meist noch nicht; die FU trägt AdF und Fahrzeuge danach korrekt ein und prüft). Beides sind Optionen beim
   Teilen (Felder «ok» und «rueck» in shared/fwteilen.js), Standard eingeschaltet.
   «Geöffnet» allein zählt NICHT als Bestätigung: Mailprogramme rufen Links manchmal selbst auf. Es zählt erst der Tipp auf den Knopf.
   Seit 2026-12-29 (Bastian) steht das Öffnen aber im Journal: «Feuerwehr Thal hat Auftrag geöffnet» (einmal pro Freigabe,
   erst wenn die Seite 3 Sekunden sichtbar war). Autor dieser Journaleinträge = Name der Wehr (emp), nie «System»
   und nie zuerst der Personenname (der freiwillige Name bleibt in Klammern im Text).

   Firestore (Regeln in firebase/firestore.rules):
     sh_auf/{Freigabe-Schlüssel}_{Geräte-uid} = { k, fw, emp, t, uid }        Seite geöffnet (eine pro Gerät, nur Journal)
     sh_ok/{Freigabe-Schlüssel}_{Geräte-uid} = { k, fw, emp, name, t, uid }   Bestätigung, eine pro Gerät (gleicher Link an mehrere → jede Person eigen)
     sh_rueck/{Freigabe-Schlüssel}            = { k, fw, emp, fzn, fz, min, name, t, uid }   eine Meldung pro Freigabe, bis zur Ankunft änderbar
   Empfänger (anonym) dürfen nur schreiben, solange die Freigabe aktiv und gültig ist und das Feld freigegeben ist.

   Auf den Geräten mit Konto (Einsatzleiter, FU, Alarmstufe, Mittel, Teilen):
     FWRueck.start({ F, fs, fw: 'fw-<t>', mittel: () => journal.mittel, putMittel: patch => …, entry: (id, t, text, wer) => …, who, may })
       (wer = Autor des Journaleintrags = Name der Wehr)
       liest Freigaben, Bestätigungen und Meldungen zum Einsatz, schreibt die gemeldete Anzahl Fahrzeuge in die Mittel
       (mittel.ex[…].fzn, anzSrc 'rueck' = «noch prüfen») – ausser die FU hat die Zahl von Hand gesetzt (anzSrc 'hand'): die bleibt –
       und hält Bestätigung und Meldung im Journal fest (feste Eintrags-ID → nie doppelt, auch wenn mehrere Geräte offen sind).
     FWRueck.info(name) → { shares, will, ok: [{ name, t }], r }   r = letzte Meldung
     FWRueck.status(name, st) → { k: 'auf'|'ok'|'weg'|'vor', lab }   aufgeboten → Auftrag erhalten → unterwegs → vor Ort
     FWRueck.meldTxt(r) → «2 Fahrzeuge (TLF, HLF) · 12 AdF · ca. 15 Min» */
(function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const obj = v => v && typeof v === 'object' ? v : {};
  const num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
  let O = null, cur = null, subs = [], D = { sh: [], ok: [], r: [], auf: [] }, cbs = new Set();
  // Schon geschriebene Journal-Einträge (pro Gerät gemerkt, damit nicht bei jedem Öffnen neu geschrieben wird)
  const DK = 'fw-rueck-journal';
  const done = (() => { try { return new Set(JSON.parse(localStorage.getItem(DK)) || []); } catch (e) { return new Set(); } })();
  const busy = new Set(), write = (id, t, text, wer) => { if (done.has(id) || busy.has(id)) return; busy.add(id); Promise.resolve(O.entry(id, t, text, String(wer || '').slice(0, 60))).then(() => doneAdd(id), () => {}).finally(() => busy.delete(id)); };
  const doneAdd = id => { done.add(id); try { localStorage.setItem(DK, JSON.stringify([...done].slice(-400))); } catch (e) {} };
  const listeners = () => { cbs.forEach(f => { try { f(); } catch (e) {} }); try { if (window.FWMittel) FWMittel.render(); if (window.FWNach) FWNach.render(); } catch (e) {} };

  function stop() { subs.forEach(u => { try { u(); } catch (e) {} }); subs = []; cur = null; D = { sh: [], ok: [], r: [], auf: [] }; }
  /* Mehrmals aufrufbar; gleicher Einsatz → nur die Optionen auffrischen */
  function start(o) {
    O = o || O; if (!O || !O.F || !O.fs) return;
    const fw = O.fw || null;
    if (fw === cur) return sync();
    stop(); cur = fw; if (!fw) return listeners();
    const F = O.F, fs = O.fs, q = c => F.query(F.collection(fs, c), F.where('fw', '==', fw));
    const soft = () => {};   // Regeln noch nicht veröffentlicht oder offline: einfach nichts zeigen
    subs.push(F.onSnapshot(q('sh_freigaben'), s => { D.sh = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.art !== 'elw'); sync(); }, soft));
    subs.push(F.onSnapshot(q('sh_ok'), s => { D.ok = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.t - b.t); sync(); }, soft));
    subs.push(F.onSnapshot(q('sh_auf'), s => { D.auf = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.t - b.t); sync(); }, soft));
    subs.push(F.onSnapshot(q('sh_rueck'), s => { D.r = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.t - b.t); sync(); }, soft));
  }
  const onChange = f => { cbs.add(f); return () => cbs.delete(f); };

  function info(name) {
    const n = norm(name); if (!n) return null;
    const sh = D.sh.filter(x => norm(x.emp) === n), ok = D.ok.filter(x => norm(x.emp) === n), r = D.r.filter(x => norm(x.emp) === n);
    if (!sh.length && !ok.length && !r.length) return null;
    return { shares: sh.length, will: sh.some(x => (x.felder || []).includes('ok')), ok: ok.map(x => ({ name: x.name || '', t: x.t || 0 })),
      r: r.length ? r.reduce((a, b) => ((b.t || 0) > (a.t || 0) ? b : a)) : null, geteilt: sh.length ? Math.min(...sh.map(x => x.created || x.upd || 0)) : 0 };
  }
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  function meldTxt(r) {
    if (!r) return '';
    const fzn = num(r.fzn), adf = num(r.adf), m = num(r.min);
    return [fzn != null ? plural(fzn, 'Fahrzeug', 'Fahrzeuge') + (r.fz ? ' (' + r.fz + ')' : '') : (r.fz || ''), adf != null ? adf + ' AdF' : '', m ? 'ca. ' + m + ' Min' : ''].filter(Boolean).join(' · ');
  }
  /* Journal: «rückt an mit 2 Fahrzeugen (TLF, HLF), Eintreffen in ca. 15 Min» */
  function jTxt(r) {
    const fzn = num(r.fzn), m = num(r.min), fz = fzn != null ? fzn + (fzn === 1 ? ' Fahrzeug' : ' Fahrzeugen') + (r.fz ? ' (' + r.fz + ')' : '') : (r.fz || '');
    return (fz ? 'rückt an mit ' + fz : 'rückt an') + (m ? ', Eintreffen in ca. ' + m + ' Min' : '');
  }
  const okTxt = ok => ok.length ? 'Auftrag erhalten ' + hm(ok[0].t) + (ok.filter(x => x.name).length ? ' (' + ok.filter(x => x.name).map(x => x.name).join(', ') + ')' : '') : '';
  /* Status einer aufgebotenen Organisation. st = Status aus der Alarmstufe ('auf'|'vor'|'ab') oder aus den Mitteln */
  function status(name, st) {
    if (st === 'vor') return { k: 'vor', lab: 'vor Ort' };
    const I = info(name);
    if (I && I.r) return { k: 'weg', lab: 'unterwegs (gemeldet ' + hm(I.r.t) + ')' };
    if (I && I.ok.length) return { k: 'ok', lab: okTxt(I.ok) };
    return { k: 'auf', lab: 'aufgeboten' + (I && I.will ? ' · noch nicht bestätigt' : '') };
  }

  /* Meldungen in die Mittel übernehmen und ins Journal schreiben */
  function sync() {
    listeners();
    if (!O || !cur || (O.may && !O.may())) return;
    const m = obj(O.mittel && O.mittel()), ex = obj(m.ex), S = window.FWStamm, sd = S && S.read(), P = S && S.active(sd) && S.partner ? S.partner(sd) : [];
    // Journal: Bestätigungen und Meldungen (feste ID, einmal pro Gerät gesendet)
    if (O.entry) {
      // Geöffnet: nur das erste Öffnen pro Freigabe (D.auf ist nach Zeit sortiert)
      const aufK = new Set();
      for (const x of D.auf) { if (!x.k || aufK.has(x.k)) continue; aufK.add(x.k);
        write('sha-' + x.k, x.t || Date.now(), `${x.emp} hat Auftrag geöffnet`, x.emp); }
      for (const x of D.ok) { const id = 'sho-' + x.id;
        write(id, x.t || Date.now(), `${x.emp} hat Auftrag erhalten und bestätigt${x.name ? ' (' + x.name + ')' : ''}`, x.emp); }
      for (const r of D.r) { const id = 'shr-' + r.id + '-' + (r.t || 0);
        write(id, r.t || Date.now(), `Rückmeldung ${r.emp}: ${jTxt(r)}${r.name ? ' (' + r.name + ')' : ''}`, r.emp); }
    }
    // Mittel: Zahl aus der Meldung, solange niemand sie von Hand gesetzt hat (Bastian: FU prüft und passt am Schluss an)
    if (!O.putMittel) return;
    const patch = {};
    for (const n of new Set(D.r.map(r => norm(r.emp)))) {
      const r = info(n).r; if (!r) continue;
      const hit = Object.entries(ex).find(([, y]) => y && !y.weg && norm(y.name) === n);
      const fzn = num(r.fzn);
      if (hit) {
        const [id, y] = hit;
        if (y.anzSrc === 'hand' || (y.anzSrc === 'rueck' && (y.anzT || 0) >= (r.t || 0))) continue;
        if (y.anzSrc === 'rueck' && y.fzn === fzn) continue;
        patch[id] = { name: y.name, gruppe: y.gruppe || 'Partner', fzn, anzSrc: 'rueck', anzT: r.t || 0, anzBy: r.emp, ...(!y.bem && r.fz ? { bem: String(r.fz).slice(0, 80) } : {}), ...(y.frei ? { frei: true } : {}) };
      } else {
        // Noch nicht bei den Mitteln: als «unterwegs» eintragen (sie haben gemeldet, dass sie kommen)
        const p = P.find(x => x && norm(x.name) === n), id = p ? p.id : 'r' + r.id.slice(0, 12);
        if (ex[id]) continue;
        patch[id] = { ein: true, war: true, auf: true, name: p ? p.name : r.emp, gruppe: p ? (p.typ || 'Partner') : 'Nachbarwehr', bem: r.fz ? String(r.fz).slice(0, 80) : '', fzn, anzSrc: 'rueck', anzT: r.t || 0, anzBy: r.emp, t: Date.now(), by: 'Rückmeldung', rq: true, ...(p ? {} : { frei: true }) };
      }
    }
    if (Object.keys(patch).length) O.putMittel({ ex: patch });
  }
  window.FWRueck = { start, stop, info, status, meldTxt, okTxt, onChange, sync, data: () => D };
})();
